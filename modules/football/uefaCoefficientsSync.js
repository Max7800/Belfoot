import { currentSeasonStart } from "@/lib/belgiansRankings";
import { updateSiteSettings } from "@/lib/siteSettings";
import { UEFA_ASSOCIATION_COUNT, UEFA_COEFFICIENTS_ENABLED, UEFA_COEFFICIENTS_KEY } from "@/lib/uefaCoefficients";

const API = "https://comp.uefa.com/v2/coefficients";
const WEEK = 7 * 86_400_000;
const MAX_BYTES = 500_000;
const EUROPEAN_LEAGUE_IDS = new Set(["2", "3", "848"]);
const brusselsClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Brussels", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const brusselsDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels", dateStyle: "short" });

function validPoints(value) {
  return Number.isFinite(value) && value >= 0 && value < 1000;
}

export function parseUefaCoefficients(payload, seasonYear, now) {
  const data = payload?.data;
  const stamp = Date.parse(data?.lastUpdateDate);
  if (!Number.isFinite(stamp) || stamp > now.getTime() ||
      Number(payload?.meta?.collection?.totalElements) !== UEFA_ASSOCIATION_COUNT ||
      !Array.isArray(data?.members) || data.members.length !== UEFA_ASSOCIATION_COUNT) {
    throw new Error("Classement UEFA incomplet ou non daté");
  }
  const seasons = Array.from({ length: 5 }, (_, index) => seasonYear - 4 + index);
  const entries = data.members.map(({ member, overallRanking: overall, seasonRankings }) => {
    const code = member?.countryCode;
    const nation = member?.countryName;
    const points = overall?.totalValue;
    if (!/^[A-Z]{3}$/.test(code || "") || typeof nation !== "string" || !nation.trim() ||
        overall?.targetSeasonYear !== seasonYear || overall.baseSeasonYear !== seasons[0] ||
        !Number.isInteger(overall.position) || !validPoints(points) ||
        !Number.isInteger(overall.numberOfTeams) || overall.numberOfTeams < 0 ||
        !Number.isInteger(overall.numberOfTeamsStillInPlaying) || overall.numberOfTeamsStillInPlaying < 0 ||
        overall.numberOfTeamsStillInPlaying > overall.numberOfTeams || !Array.isArray(seasonRankings)) {
      throw new Error("Ligne du classement UEFA incohérente");
    }
    const bySeason = new Map(seasonRankings.map(({ seasonYear: year, totalValue }) => [year, totalValue]));
    if (bySeason.size !== seasonRankings.length ||
        [...bySeason].some(([year, value]) => !seasons.includes(year) || !validPoints(value))) {
      throw new Error("Coefficients par saison incohérents");
    }
    return {
      code, nation: nation.trim(), rank: overall.position, points,
      trend: overall.trend === "UP" ? "up" : overall.trend === "DOWN" ? "down" : "steady",
      clubs: overall.numberOfTeams, remaining: overall.numberOfTeamsStillInPlaying,
      seasons: seasons.map((year) => bySeason.get(year) ?? null),
    };
  }).sort((a, b) => a.rank - b.rank);
  const codes = new Set(entries.map(({ code }) => code));
  if (!codes.has("BEL") || codes.size !== entries.length ||
      entries.some((entry, index) => entry.rank !== index + 1 || (index > 0 && entry.points > entries[index - 1].points))) {
    throw new Error("Ordre ou associations UEFA incohérents");
  }
  return { seasonYear, seasons, publishedAt: new Date(stamp).toISOString(), entries };
}

async function fetchRanking(seasonYear, fetcher) {
  const url = new URL(API);
  url.search = new URLSearchParams({
    coefficientRange: "OVERALL", coefficientType: "MEN_ASSOCIATION", language: "FR",
    page: "1", pagesize: String(UEFA_ASSOCIATION_COUNT), seasonYear: String(seasonYear),
  }).toString();
  const response = await fetcher(url.href, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok || !response.body) throw new Error(`Source UEFA indisponible (${response.status})`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new Error("Réponse UEFA trop volumineuse");
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(text + decoder.decode());
}

function skipReason(settings, now) {
  if (settings?.[UEFA_COEFFICIENTS_ENABLED] === false) return "désactivé";
  const clock = Object.fromEntries(brusselsClock.formatToParts(now).map(({ type, value }) => [type, value]));
  if (clock.weekday !== "Thu" || clock.hour !== "23" || Number(clock.minute) < 50) return "hors du créneau du jeudi";
  const attemptedAt = Date.parse(settings?.[UEFA_COEFFICIENTS_KEY]?.attemptedAt);
  return Number.isFinite(attemptedAt) && brusselsDate.format(attemptedAt) === brusselsDate.format(now)
    ? "créneau déjà traité" : null;
}

export async function syncUefaCoefficients(db, settings, {
  now = new Date(), fetcher = fetch, competitions = [], finishedMatches = [], liveMatches = [],
} = {}) {
  const reason = skipReason(settings, now);
  if (reason) return { skipped: true, reason };
  const europeanIds = new Set(competitions
    .filter((competition) => competition.provider === "apifootball" && EUROPEAN_LEAGUE_IDS.has(String(competition.external_id)))
    .map((competition) => competition.id));
  if (liveMatches.some((match) => europeanIds.has(match.competition_id))) return { skipped: true, reason: "match européen en cours" };
  const end = now.getTime();
  if (!finishedMatches.some((match) => {
    const kickoff = Date.parse(match.kickoff);
    return europeanIds.has(match.competition_id) && kickoff > end - WEEK && kickoff <= end;
  })) {
    return { skipped: true, reason: "aucun match européen récent terminé" };
  }

  const attemptedAt = now.toISOString();
  const claimed = await updateSiteSettings(db, (current) => skipReason(current, now) ? null : {
    [UEFA_COEFFICIENTS_KEY]: { ...current[UEFA_COEFFICIENTS_KEY], attemptedAt },
  });
  if (!claimed) return { skipped: true, reason: "tentative déjà enregistrée" };

  const previous = claimed[UEFA_COEFFICIENTS_KEY];
  const seasonYear = currentSeasonStart(now) + 1;
  let snapshot, error;
  try {
    snapshot = parseUefaCoefficients(await fetchRanking(seasonYear, fetcher), seasonYear, now);
    if (previous.publishedAt && snapshot.publishedAt < previous.publishedAt) {
      throw new Error("Relevé UEFA antérieur au classement enregistré");
    }
  } catch (e) { error = String(e?.message || "Source UEFA indisponible").slice(0, 200); }

  const saved = await updateSiteSettings(db, (current) => {
    const state = current[UEFA_COEFFICIENTS_KEY];
    if (current[UEFA_COEFFICIENTS_ENABLED] === false || state?.attemptedAt !== attemptedAt) return null;
    return {
      [UEFA_COEFFICIENTS_KEY]: error ? { ...state, error } : { ...snapshot, attemptedAt, checkedAt: attemptedAt, error: null },
    };
  });
  return { ok: !error, superseded: !saved, ...(error ? { error } : { associations: snapshot.entries.length, publishedAt: snapshot.publishedAt }) };
}
