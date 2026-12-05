import { updateSiteSettings } from "@/lib/siteSettings";
import { resolveUefaSeasonMappings } from "./uefaSeasonMapping";

// Identifiants UEFA observés dans les flux déjà suivis ; aucune équivalence
// API-Football ou saison publique n'est déduite d'un numéro d'édition UEFA.
export const UEFA_DISCOVERY_KEY = "football_uefa_edition_discovery";
export const UEFA_DISCOVERY_TARGETS = [
  { id: "3", category: "senior" }, { id: "13", category: "u21" },
  { id: "24", category: "u19" }, { id: "23", category: "u17" },
];
const PAGE = 100, MAX_PAGES = 5, MAX_BYTES = 4000000, DAY = 86400000;

export function parseUefaEditionMatches(rows, target, year) {
  if (!Array.isArray(rows)) throw new Error("Calendrier UEFA inattendu");
  const ids = new Set(), rounds = new Map();
  for (const row of rows) {
    const round = row?.round;
    if (!row?.id || ids.has(String(row.id)) || String(row?.competition?.id) !== target.id || String(row?.seasonYear) !== String(year)
      || !round?.id || String(round.competitionId) !== target.id || String(round.seasonYear) !== String(year)
      || !["QUALIFYING", "TOURNAMENT"].includes(row.competitionPhase) || row.competitionPhase !== round.phase) throw new Error("Match ou édition UEFA incohérent");
    ids.add(String(row.id));
    const start = Date.parse(round.dateFrom || ""), end = Date.parse(round.dateTo || "");
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || !round.mode) throw new Error("Tour UEFA incomplet");
    const item = { id: String(round.id), phase: round.phase, mode: round.mode, name: round.translations?.name?.FR || round.metaData?.name || "", start: round.dateFrom, end: round.dateTo,
      groups: Number.isInteger(round.groupCount) ? round.groupCount : null, teams: Number.isInteger(round.teamCount) ? round.teamCount : null };
    const existing = rounds.get(item.id);
    if (existing && JSON.stringify(existing) !== JSON.stringify(item)) throw new Error("Tour UEFA ambigu");
    rounds.set(item.id, item);
  }
  return [...rounds.values()].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

async function readMatches(target, year, fetcher) {
  const all = [], deadline = Date.now() + 18000;
  for (let page = 0; page < MAX_PAGES; page++) {
    const remaining = deadline - Date.now();
    if (remaining < 1000) throw new Error("Délai UEFA dépassé");
    const url = new URL("https://match.uefa.com/v5/matches");
    url.search = new URLSearchParams({ competitionId: target.id, seasonYear: String(year), limit: String(PAGE), offset: String(page * PAGE) }).toString();
    const response = await fetcher(url.toString(), { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(Math.min(8000, remaining)) });
    if (!response.ok || !response.body || Number(response.headers.get("content-length")) > MAX_BYTES) throw new Error(`Catalogue UEFA indisponible (${response.status})`);
    const reader = response.body.getReader(), chunks = []; let size = 0;
    try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_BYTES) { await reader.cancel(); throw new Error("Réponse UEFA trop volumineuse"); } chunks.push(value); } } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const rows = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(rows) || rows.length > PAGE) throw new Error("Pagination UEFA invalide");
    all.push(...rows);
    if (rows.length < PAGE) return all;
  }
  throw new Error("Pagination UEFA incomplète");
}

export async function syncUefaEditionDiscovery(db, settings, { now = new Date(), fetcher = fetch, targets = UEFA_DISCOVERY_TARGETS } = {}) {
  const states = settings?.[UEFA_DISCOVERY_KEY] || {}, year = now.getUTCFullYear();
  const choices = Array.from({ length: 5 }, (_, i) => targets.map((target) => ({ target, year: year + i, key: `${target.id}:${year + i}` }))).flat();
  const chosen = choices.filter(({ key }) => now.getTime() - (Date.parse(states[key]?.attemptedAt) || 0) >= DAY)
    .sort((a, b) => (Date.parse(states[a.key]?.attemptedAt) || 0) - (Date.parse(states[b.key]?.attemptedAt) || 0))[0];
  if (!chosen) return { skipped: true };
  const { target, key } = chosen, attemptedAt = now.toISOString(); let rounds, mappings, mappingError, error;
  try {
    const rows = await readMatches(target, chosen.year, fetcher);
    rounds = parseUefaEditionMatches(rows, target, chosen.year);
    if (rounds.length) {
      try { mappings = await resolveUefaSeasonMappings(db, target, rows); }
      catch (e) { mappingError = String(e?.message || "Rapprochement Belfoot indisponible").slice(0, 200); }
    }
  }
  catch (e) { error = String(e?.message || "Catalogue UEFA indisponible").slice(0, 200); }
  const saved = await updateSiteSettings(db, (current) => {
    const currentStates = current[UEFA_DISCOVERY_KEY] || {}, state = currentStates[key] || {};
    if (state.attemptedAt && state.attemptedAt >= attemptedAt) return null;
    const next = error ? { ...state, attemptedAt, error } : rounds.length ? { attemptedAt, observedAt: attemptedAt, category: target.category, rounds, mappings: mappings || state.mappings || {}, mappingError: mappingError || null, pending: false, error: null } : { ...state, attemptedAt, category: target.category, pending: true, error: null };
    return { [UEFA_DISCOVERY_KEY]: { ...currentStates, [key]: next } };
  });
  return { ok: !error && !mappingError, superseded: !saved, competition: target.id, year: chosen.year, ...(error ? { error } : rounds.length ? { rounds: rounds.length, mappings, ...(mappingError ? { mappingError } : {}) } : { pending: true }) };
}
