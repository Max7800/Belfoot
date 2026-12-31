// Saisons passées que le fournisseur a envoyées deux fois (règle : lib/playerSeasons.js).
// Redemander le total ne sert à rien (huit essais le 31/12/2026 : même copie), mais les matchs
// sont justes : le bilan est recalculé à partir d'eux, une saison de championnat par passage.
// Gardes avant d'écrire : tous les matchs du club lisibles ; buts des joueurs conformes aux
// scores ; et la méthode retrouve les totaux des joueurs non copiés. Rien n'est deviné ;
// l'ancien bilan reste dans `ext`.
import { readAll } from "@/lib/readAll";
import { copiedSeasons } from "@/lib/playerSeasons";

// À augmenter quand la règle change : les saisons refusées sont alors réessayées.
export const RECALC_RULES = 2;
export const CONTROL_MIN = 10; // joueurs non copiés à retrouver, au moins
export const CONTROL_RATE = 0.85; // part d'entre eux, à deux matchs et deux buts près
export const GOALS_RATE = 0.92; // buts attribués / buts marqués (le reste : contre son camp)
const MAX_TRIES = 3;
const WRITES_AT_ONCE = 10;
const FIELDS = ["appearances", "lineups", "minutes", "goals", "assists"];

// Totaux par joueur et par club ; `complete` : les clubs dont tous les matchs sont lisibles.
export function seasonTotals(matches) {
  const totals = new Map(), clubs = new Set(), missing = [];
  let derived = 0, credited = 0, scored = 0;
  for (const match of matches) {
    for (const { club, goals, players, derived: rebuilt } of match.teams) {
      clubs.add(club);
      const given = (players || []).reduce((sum, line) => sum + (Number(line.goals) || 0), 0);
      if (!players || given > goals) { missing.push({ match: match.id, club }); continue; }
      if (rebuilt) derived++;
      credited += given; scored += goals;
      for (const line of players) {
        if (!line.player_ext || !line.entered) continue;
        const key = `${line.player_ext}:${club}`;
        const total = totals.get(key) || { appearances: 0, lineups: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, ratings: [] };
        total.appearances++;
        if (line.starter) total.lineups++;
        for (const field of ["minutes", "goals", "assists", "yellow", "red"]) total[field] += Number(line[field]) || 0;
        if (Number(line.rating) > 0) total.ratings.push(Number(line.rating));
        totals.set(key, total);
      }
    }
  }
  for (const { club } of missing) clubs.delete(club);
  return { totals, complete: clubs, missing, derived, goalsRate: scored ? credited / scored : 0 };
}

const EMPTY = { appearances: 0, lineups: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, ratings: [] };
const near = (row, total) => Math.abs(Number(row.appearances) - total.appearances) <= 2 && Math.abs(Number(row.goals) - total.goals) <= 2;
const yearOf = (row) => String(row.season).match(/\d{4}/)?.[0];
const same = (a, b) => FIELDS.every((field) => (Number(a[field]) || 0) === (Number(b[field]) || 0));

// Recalcule une saison d'un championnat. Écrit seulement si tous les contrôles passent.
export async function recalcLeagueSeason(db, provider, { competition, season }, ctx = {}, now = new Date()) {
  const { data: rows, error } = await readAll(() => db.from("player_season_stats")
    .select("id,player_id,club_id,competition_id,season,appearances,lineups,minutes,goals,assists,yellow,red,rating,source,locked,external_id")
    .eq("competition_id", competition.id).eq("source", "apifootball"));
  if (error) throw error;
  const current = (rows || []).filter((row) => yearOf(row) === String(season) && !row.locked && row.external_id && Number(row.appearances) > 0);

  // Tous les bilans de ces joueurs : la copie peut venir d'un autre championnat.
  const playerIds = [...new Set(current.map((row) => row.player_id))], byPlayer = new Map();
  for (let index = 0; index < playerIds.length; index += 100) {
    const { data, error: allError } = await readAll(() => db.from("player_season_stats")
      .select("id,player_id,competition_id,season,appearances,lineups,minutes,goals,assists,rating,source,locked").in("player_id", playerIds.slice(index, index + 100)));
    if (allError) throw allError;
    for (const row of data || []) byPlayer.set(row.player_id, [...(byPlayer.get(row.player_id) || []), row]);
  }
  const { data: competitions, error: competitionsError } = await readAll(() => db.from("competitions").select("id,name,competition_type"));
  if (competitionsError) throw competitionsError;
  const competitionsById = Object.fromEntries((competitions || []).map((item) => [item.id, item]));
  const copies = new Set();
  for (const list of byPlayer.values()) for (const id of copiedSeasons(list, competitionsById).keys()) copies.add(id);
  const targets = current.filter((row) => copies.has(row.id));
  if (!targets.length) return { corrected: 0, kept: 0, control: null };

  const clubIds = [...new Set(current.map((row) => row.club_id).filter(Boolean))];
  const { data: clubs, error: clubsError } = await db.from("clubs").select("id,external_id").in("id", clubIds);
  if (clubsError) throw clubsError;
  const externalOf = Object.fromEntries((clubs || []).map((club) => [club.id, String(club.external_id)]));

  const { totals, complete, missing, derived, goalsRate } = seasonTotals(await provider.fetchSeasonSheets(competition.external_id, season, ctx));
  const totalOf = (row) => totals.get(`${row.external_id}:${externalOf[row.club_id]}`) || EMPTY;
  // Témoins : jamais un bilan identique à un autre du même joueur, il peut être faux lui aussi.
  const controls = current.filter((row) => !copies.has(row.id) && Number(row.appearances) >= 5 && complete.has(externalOf[row.club_id])
    && !(byPlayer.get(row.player_id) || []).some((other) => other.id !== row.id && same(other, row)));
  const apart = controls.filter((row) => !near(row, totalOf(row)));
  const found = controls.length - apart.length;
  const ready = targets.filter((row) => complete.has(externalOf[row.club_id]));
  const result = {
    control: `${found}/${controls.length}`, goals: Math.round(goalsRate * 1000) / 10, kept: targets.length, corrected: 0, noMatch: 0, derived,
    missing: missing.slice(0, 12),
    apart: apart.slice(0, 12).map((row) => ({ player: row.external_id, club: externalOf[row.club_id], stored: [row.appearances, row.goals], sheets: [totalOf(row).appearances, totalOf(row).goals] })),
  };
  if (controls.length < CONTROL_MIN || found / controls.length < CONTROL_RATE || goalsRate < GOALS_RATE) return { ...result, refused: true };

  for (let index = 0; index < ready.length; index += WRITES_AT_ONCE) {
    const saved = await Promise.all(ready.slice(index, index + WRITES_AT_ONCE).map((row) => {
      const { ratings, ...figures } = totalOf(row);
      const before = Object.fromEntries([...FIELDS, "yellow", "red", "rating"].map((field) => [field, row[field] ?? null]));
      return db.from("player_season_stats").update({
        ...figures,
        rating: ratings.length ? Number((ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(6)) : null,
        ext: { recalculated_from_sheets: { at: now.toISOString(), before } },
        synced_at: now.toISOString(),
        // Verrouillée : la prochaine lecture du total faux ne l'écrase pas.
        locked: true,
      }).eq("id", row.id).eq("locked", false).select("id");
    }));
    const failed = saved.find((answer) => answer.error);
    if (failed) throw failed.error;
    result.corrected += saved.filter((answer) => answer.data?.length).length;
  }
  result.noMatch = ready.filter((row) => !totalOf(row).appearances).length;
  result.kept = targets.length - result.corrected;
  return result;
}

// Prochaine saison à recalculer, d'après les joueurs suivis encore « à vérifier ».
export async function nextCopiedSeason(db, done = {}) {
  const { data: listed, error } = await db.rpc("copied_season_rows", { p_limit: 500 });
  if (error) throw error;
  if (!listed?.length) return null;
  const { data: stats, error: statsError } = await readAll(() => db.from("player_season_stats").select("id,competition_id").in("id", listed.map((row) => row.stat_id)));
  if (statsError) throw statsError;
  const competitionOf = Object.fromEntries((stats || []).map((row) => [row.id, row.competition_id]));
  const counts = new Map();
  for (const row of listed) {
    const key = `${competitionOf[row.stat_id]}:${row.season}`;
    const entry = done[key]?.rules === RECALC_RULES ? done[key] : null;
    if (!competitionOf[row.stat_id] || entry?.finished || Number(entry?.tries) >= MAX_TRIES) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  // Une saison entière pour un ou deux joueurs coûterait trop d'appels : ils restent « à vérifier ».
  const key = [...counts].filter(([, count]) => count >= 3).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!key) return null;
  const [competitionId, season] = key.split(":");
  const { data: competition, error: competitionError } = await db.from("competitions").select("id,name,external_id").eq("id", competitionId).maybeSingle();
  if (competitionError) throw competitionError;
  return competition?.external_id ? { key, competition, season } : null;
}
