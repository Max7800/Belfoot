import { htmlToDOM } from "html-react-parser";
import { sameSetting, updateSiteSettings } from "@/lib/siteSettings";
import { UEFA_RANKING_STATE, uefaBelgiumEntry, uefaCountryRankingSource } from "@/lib/uefaCountryRanking";

// Libellés du classement masculin (les quatre associations britanniques sont distinctes).
const codes = new Map(Object.entries({
  England: "GB-ENG", Italy: "IT", Spain: "ES", Germany: "DE", France: "FR", Portugal: "PT", Belgium: "BE",
  Netherlands: "NL", Türkiye: "TR", Turkey: "TR", Greece: "GR", Czechia: "CZ", "Czech Republic": "CZ",
  Denmark: "DK", Poland: "PL", Norway: "NO", Cyprus: "CY", Switzerland: "CH", Austria: "AT",
  Hungary: "HU", Scotland: "GB-SCT", Croatia: "HR", Sweden: "SE", Romania: "RO", Ukraine: "UA",
  Azerbaijan: "AZ", Israel: "IL", Slovenia: "SI", Bulgaria: "BG", Slovakia: "SK", Serbia: "RS",
  Russia: "RU", Iceland: "IS", Ireland: "IE", Armenia: "AM", Latvia: "LV", "Bosnia-Herzegovina": "BA",
  "Bosnia and Herzegovina": "BA", Kosovo: "XK", Finland: "FI", Kazakhstan: "KZ", Liechtenstein: "LI",
  Albania: "AL", Moldova: "MD", "Faroe Islands": "FO", "North Macedonia": "MK", Andorra: "AD", Belarus: "BY",
  Lithuania: "LT", Gibraltar: "GI", Malta: "MT", Georgia: "GE", Estonia: "EE", "Northern Ireland": "GB-NIR",
  Luxembourg: "LU", Montenegro: "ME", Wales: "GB-WLS", "San Marino": "SM",
}));
const ASSOCIATION_COUNT = new Set(codes.values()).size;
const MAX_BYTES = 192_000;

const text = (node) => node?.data ?? (node?.children || []).map(text).join("");
const cells = (row, tag) => row.children.filter((node) => node.name === tag).map((node) => text(node).trim());
const seasonLabel = (year) => `${String(year - 1).slice(-2)}/${String(year).slice(-2)}`;
const currentRankingYear = (now) => now.getUTCFullYear() + Number(now.getUTCMonth() >= 6);
const day = (value) => value?.slice(0, 10);

function findRows(nodes) {
  return nodes.flatMap((node) => node.name === "tr" ? [node] : findRows(node.children || []));
}

function thousandths(value) {
  if (!/^\d{1,3}\.\d{3}$/.test(value)) throw new Error("Coefficient UEFA invalide");
  return Number(value.replace(".", ""));
}

export function parseUefaCountryRanking(html, year) {
  const rows = findRows(htmlToDOM(html));
  const seasons = Array.from({ length: 5 }, (_, index) => seasonLabel(year - 4 + index));
  const expectedHeader = ["#", "", "country", ...seasons, "ranking", "teams"].join("|");
  if (!rows.some((row) => cells(row, "th").join("|").toLowerCase() === expectedHeader)) {
    throw new Error("Saisons du classement UEFA introuvables");
  }
  const seen = new Set();
  const entries = rows.filter((row) => row.attribs?.class === "countryline").map((row, index) => {
    const [rankText, , nation, ...values] = cells(row, "td");
    const rank = Number(rankText);
    const code = codes.get(nation);
    const clubs = /^(?:(\d{1,2})\s*\/\s*)?(\d{1,2})$/.exec(values[6]);
    if (values.length !== 7 || rank !== index + 1 || !code || seen.has(code) || !clubs) {
      throw new Error("Ligne du classement UEFA invalide");
    }
    const points = values.slice(0, 5).map(thousandths);
    const total = thousandths(values[5]);
    const activeClubs = Number(clubs[1] || 0);
    const allClubs = Number(clubs[2]);
    if (activeClubs > allClubs || total !== points.reduce((sum, value) => sum + value, 0)) {
      throw new Error("Cumul du classement UEFA incohérent");
    }
    seen.add(code);
    return { rank, code, points, total, activeClubs, allClubs };
  });
  if (entries.length !== ASSOCIATION_COUNT || entries.some(({ total }, index) => index > 0 && total > entries[index - 1].total)) {
    throw new Error("Classement UEFA incomplet ou désordonné");
  }
  return { year, seasons, entries };
}

async function readHtml(response) {
  if (!response.ok || !response.body) throw new Error(`Source du coefficient UEFA indisponible (${response.status})`);
  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  let html = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return html + decoder.decode();
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) {
        await reader.cancel();
        throw new Error("Classement UEFA trop volumineux");
      }
      html += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
}

export async function syncUefaCountryRanking(db, settings, { now = new Date(), fetcher = fetch } = {}) {
  const previous = settings?.[UEFA_RANKING_STATE] || {};
  const attemptedAt = now.toISOString();
  // Le passage horaire existant suffit. Un contrôle après les matchs européens, le matin.
  if (now.getUTCHours() < 5 || day(previous.attemptedAt) === day(attemptedAt)) return { skipped: true };
  const year = currentRankingYear(now);
  let incoming;
  let failure;
  try {
    const response = await fetcher(uefaCountryRankingSource(year), {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
    });
    const sourceMillis = Date.parse(response.headers.get("last-modified"));
    const sourceUpdatedAt = Number.isFinite(sourceMillis) && sourceMillis <= now.getTime() ? new Date(sourceMillis).toISOString() : null;
    incoming = { ...parseUefaCountryRanking(await readHtml(response), year), sourceUpdatedAt };
  } catch (error) {
    failure = String(error?.message || "Classement UEFA indisponible").slice(0, 200);
  }
  let changed = false;
  const saved = await updateSiteSettings(db, (current) => {
    const state = current[UEFA_RANKING_STATE] || {};
    if (state.attemptedAt && (state.attemptedAt >= attemptedAt || day(state.attemptedAt) === day(attemptedAt))) return null;
    if (failure) return { [UEFA_RANKING_STATE]: { ...state, attemptedAt, error: failure } };
    if (state.year > year || (state.year === year && state.sourceUpdatedAt && incoming.sourceUpdatedAt && incoming.sourceUpdatedAt < state.sourceUpdatedAt)) {
      return { [UEFA_RANKING_STATE]: { ...state, attemptedAt, error: "Source plus ancienne que le classement en ligne" } };
    }
    changed = state.year !== year || !sameSetting(state.entries, incoming.entries);
    const rank = uefaBelgiumEntry(incoming).rank;
    const previousRank = uefaBelgiumEntry(state)?.rank ?? Number(current.rankings?.uefa?.rank);
    const trend = !changed ? state.trend : previousRank > 0 && rank !== previousRank ? (rank < previousRank ? "up" : "down") : "steady";
    return { [UEFA_RANKING_STATE]: { ...incoming, trend, attemptedAt, checkedAt: attemptedAt, error: null } };
  });
  const state = saved?.[UEFA_RANKING_STATE];
  return state ? { ok: !state.error, changed, ...(state.error ? { error: state.error } : { associations: state.entries.length }) } : { skipped: true };
}
