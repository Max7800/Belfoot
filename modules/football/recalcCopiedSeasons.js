// Saisons passées que le fournisseur a envoyées deux fois (règle : lib/playerSeasons.js).
// Redemander le total ne sert à rien (essais du 31/12/2026 : même copie), mais les feuilles
// de match sont justes : le bilan est recalculé à partir d'elles, une saison de championnat
// par passage. Deux gardes avant d'écrire : chaque match du club a sa feuille, et la méthode
// retrouve les totaux des joueurs non copiés. Rien n'est deviné ; l'ancien bilan reste dans `ext`.
import { readAll } from "@/lib/readAll";
import { copiedSeasons } from "@/lib/playerSeasons";

export const CONTROL_MIN = 10; // joueurs non copiés à retrouver, au moins
export const CONTROL_RATE = 0.85; // part d'entre eux, à deux matchs et deux buts près
const MAX_TRIES = 3;
const WRITES_AT_ONCE = 10;

// Totaux par joueur et par club ; `complete` : les clubs dont aucun match n'est sans feuille.
export function seasonTotals(sheets) {
  const totals = new Map(), complete = new Set(), missing = new Set();
  for (const match of sheets) {
    for (const club of [match.home_ext, match.away_ext]) {
      const lines = (match.players || []).filter((line) => line.team_ext === club);
      complete.add(club);
      // Une vraie feuille compte au moins onze joueurs entrés en jeu.
      if (lines.filter((line) => Number(line.minutes) > 0).length < 11) missing.add(club);
      for (const line of lines) {
        if (!line.player_ext || !(Number(line.minutes) > 0)) continue;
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
  for (const club of missing) complete.delete(club);
  return { totals, complete, missing };
}

const EMPTY = { appearances: 0, lineups: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, ratings: [] };
const near = (row, total) => Math.abs(Number(row.appearances) - total.appearances) <= 2 && Math.abs(Number(row.goals) - total.goals) <= 2;

// Recalcule une saison d'un championnat. Écrit seulement si le contrôle passe.
export async function recalcLeagueSeason(db, provider, { competition, season }, ctx = {}, now = new Date()) {
  const { data: rows, error } = await readAll(() => db.from("player_season_stats")
    .select("id,player_id,club_id,competition_id,season,appearances,lineups,minutes,goals,assists,yellow,red,rating,source,locked,external_id")
    .eq("competition_id", competition.id).eq("source", "apifootball"));
  if (error) throw error;
  const copies = new Set();
  const byPlayer = new Map();
  for (const row of rows || []) byPlayer.set(row.player_id, [...(byPlayer.get(row.player_id) || []), row]);
  for (const list of byPlayer.values()) for (const id of copiedSeasons(list).keys()) copies.add(id);
  const current = (rows || []).filter((row) => String(row.season).match(/\d{4}/)?.[0] === String(season) && !row.locked && row.external_id);
  const targets = current.filter((row) => copies.has(row.id));
  if (!targets.length) return { corrected: 0, kept: 0, control: null };

  const clubIds = [...new Set(current.map((row) => row.club_id).filter(Boolean))];
  const { data: clubs, error: clubsError } = await db.from("clubs").select("id,external_id").in("id", clubIds);
  if (clubsError) throw clubsError;
  const externalOf = Object.fromEntries((clubs || []).map((club) => [club.id, String(club.external_id)]));

  const { totals, complete, missing } = seasonTotals(await provider.fetchSeasonSheets(competition.external_id, season, ctx));
  const totalOf = (row) => totals.get(`${row.external_id}:${externalOf[row.club_id]}`) || EMPTY;
  const controls = current.filter((row) => !copies.has(row.id) && Number(row.appearances) >= 5 && complete.has(externalOf[row.club_id]));
  const found = controls.filter((row) => near(row, totalOf(row))).length;
  const control = `${found}/${controls.length}`;
  const ready = targets.filter((row) => complete.has(externalOf[row.club_id]));
  const result = { control, kept: targets.length, corrected: 0, noMatch: 0, clubsWithoutSheets: missing.size };
  if (controls.length < CONTROL_MIN || found / controls.length < CONTROL_RATE) return { ...result, refused: true };

  for (let index = 0; index < ready.length; index += WRITES_AT_ONCE) {
    const saved = await Promise.all(ready.slice(index, index + WRITES_AT_ONCE).map((row) => {
      const { ratings, ...figures } = totalOf(row);
      const before = Object.fromEntries(["appearances", "lineups", "minutes", "goals", "assists", "yellow", "red", "rating"].map((field) => [field, row[field] ?? null]));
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
    const entry = done[key];
    if (!competitionOf[row.stat_id] || entry?.finished || Number(entry?.tries) >= MAX_TRIES) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const key = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!key) return null;
  const [competitionId, season] = key.split(":");
  const { data: competition, error: competitionError } = await db.from("competitions").select("id,name,external_id").eq("id", competitionId).maybeSingle();
  if (competitionError) throw competitionError;
  return competition?.external_id ? { key, competition, season } : null;
}
