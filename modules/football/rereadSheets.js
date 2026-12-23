// Feuilles de match où un joueur a joué sans que rien ne soit compté pour lui
// (unrecorded_match_players : la composition officielle et les remplacements servent de
// témoin). Chaque match est relu deux fois au plus, un par passage : le fournisseur complète
// souvent ses feuilles, ou envoie enfin l'identifiant du joueur. Ce qui reste ensuite est
// montré dans l'administration (État du système), jamais complété au hasard.
// Même chose pour une composition demandée trop tôt (matches_without_lineups).
import { syncLineups } from "./syncLineups";
import { seasonLabel } from "./season";
import { isLeaseLost } from "@/lib/runLease";

export const REREAD_DAYS = 30;
// Rattrapage de la saison, une seule fois : cinq mois en arrière, un mois par contrôle.
export const REREAD_PAST_MONTHS = 5;
export const REREAD_TRIES = 2;
const HOUR = 3600000;
const LIST_EVERY_MS = 12 * HOUR;
// Laisser au fournisseur le temps de finir sa feuille, puis de la corriger.
const FIRST_WAIT_MS = 24 * HOUR;
const NEXT_WAIT_MS = 72 * HOUR;
const FORGET_MS = 45 * 24 * HOUR;

// Matchs à relire maintenant, le plus récent d'abord.
export function rereadQueue(rows, tries = {}, now = Date.now()) {
  const ids = [];
  for (const row of rows) {
    const known = tries[row.match_id];
    const ready = known ? known.count < REREAD_TRIES && now - Date.parse(known.at) >= NEXT_WAIT_MS : now - Date.parse(row.kickoff) >= FIRST_WAIT_MS;
    if (ready && !ids.includes(row.match_id)) ids.push(row.match_id);
  }
  return ids;
}

// Renvoie le nouvel état et une note éventuelle. Deux appels API au plus.
export async function rereadIncompleteSheet(db, state = {}, ctx = {}, now = new Date()) {
  let { queue = [], tries = {}, listedAt = null, past = 0 } = state;
  if (!queue.length) {
    if (now.getTime() - (Date.parse(listedAt || "") || 0) < LIST_EVERY_MS) return { state };
    const skip = past < REREAD_PAST_MONTHS ? (past + 1) * REREAD_DAYS : 0;
    const lists = await Promise.all([0, ...(skip ? [skip] : [])].map((days) => db.rpc("unrecorded_match_players", { p_days: REREAD_DAYS, p_skip: days })));
    lists.push(await db.rpc("matches_without_lineups", { p_days: 100 }));
    const failed = lists.find(({ error }) => error);
    if (failed) throw failed.error;
    tries = Object.fromEntries(Object.entries(tries).filter(([, known]) => now.getTime() - Date.parse(known.at) < FORGET_MS));
    queue = rereadQueue(lists.flatMap(({ data }) => data || []), tries, now.getTime());
    listedAt = now.toISOString();
    past = Math.min(REREAD_PAST_MONTHS, past + 1);
  }
  const [matchId, ...rest] = queue;
  if (!matchId) return { state: { queue: [], tries, listedAt, past } };
  const next = { queue: rest, tries: { ...tries, [matchId]: { count: (tries[matchId]?.count || 0) + 1, at: now.toISOString() } }, listedAt, past };
  const { data: match, error } = await db.from("matches").select("id,competition_id,season_id,status").eq("id", matchId).maybeSingle();
  if (error) throw error;
  if (match?.status !== "finished") return { state: next };
  const [{ data: competition, error: competitionError }, { data: season, error: seasonError }] = await Promise.all([
    db.from("competitions").select("*").eq("id", match.competition_id).maybeSingle(),
    db.from("seasons").select("label").eq("id", match.season_id).maybeSingle(),
  ]);
  if (competitionError || seasonError) throw competitionError || seasonError;
  if (!competition || !season) return { state: next };
  // Composition et feuille ensemble : la première dit qui était titulaire.
  try {
    await syncLineups(db, competition, { ...ctx, season: seasonLabel(season.label), onlyMatchId: matchId, reread: true, drain: true, providerAttempts: 1 });
    return { state: next, note: "feuille incomplète relue" };
  } catch (failure) {
    if (isLeaseLost(failure)) throw failure;
    return { state: next, note: `relecture en échec (${String(failure?.message || failure).slice(0, 80)})` };
  }
}
