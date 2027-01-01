import { createHash, randomUUID } from "node:crypto";
import { detectSeasonYear, parseSeasonTables, planSeasonTables, planUndo } from "@/lib/seasonTables";
import { selectAllPages } from "@/modules/football/sync";

const STAT_COLUMNS = "id,player_id,club_id,competition_id,season,season_id,source,external_id,appearances,lineups,minutes,goals,assists,yellow,red,rating,locked,ext";

async function byIds(db, table, columns, ids, column = "id") {
  const rows = [];
  const unique = [...new Set(ids.filter(Boolean))];
  for (let from = 0; from < unique.length; from += 150) {
    const { data, error } = await db.from(table).select(columns).in(column, unique.slice(from, from + 150));
    if (error) throw error;
    rows.push(...(data || []));
  }
  return rows;
}

const mostCommon = (values) => {
  const counts = new Map();
  for (const value of values.filter(Boolean)) counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

// Une saison est écrite « 2024 » ou « 2024-2025 » selon l'import : bornes de texte.
const seasonStats = (db, competitionId, year) => selectAllPages(() => db.from("player_season_stats").select(STAT_COLUMNS)
  .eq("competition_id", competitionId).gte("season", String(year)).lt("season", String(year + 1)).is("identity_superseded_by", null).order("id"));

export async function previewSeasonTables(db, { competitionId, year, files }) {
  const { rows, errors } = parseSeasonTables(files);
  const detected = detectSeasonYear(files);
  if (detected && detected !== year) errors.push(`Les fichiers parlent de la saison ${detected}-${detected + 1}, pas de ${year}-${year + 1}.`);
  const stats = await seasonStats(db, competitionId, year);
  if (!stats.length) errors.push("Aucune statistique chez nous pour cette compétition et cette saison.");
  const seasonId = mostCommon(stats.map((row) => row.season_id));
  const [profiles, clubs, candidates, matches] = await Promise.all([
    byIds(db, "players", "id,name,birth_date", stats.map((row) => row.player_id)),
    byIds(db, "clubs", "id,name", stats.map((row) => row.club_id)),
    byIds(db, "players", "id,name,birth_date,tracked", rows.map((row) => row.birth), "birth_date"),
    seasonId ? selectAllPages(() => db.from("matches").select("id,home_club_id,away_club_id,home_score,away_score").eq("competition_id", competitionId).eq("season_id", seasonId).order("id")) : [],
  ]);
  const player = new Map(profiles.map((item) => [item.id, item]));
  const clubName = new Map(clubs.map((item) => [item.id, item.name]));
  const known = {};
  for (const match of matches) {
    if (match.home_score === null || match.home_score === undefined || match.away_score === null || match.away_score === undefined) continue;
    for (const [clubId, goals] of [[match.home_club_id, match.home_score], [match.away_club_id, match.away_score]]) {
      const name = clubName.get(clubId);
      if (!name) continue;
      known[name] ||= { matches: 0, goals: 0 };
      known[name].matches++;
      known[name].goals += Number(goals);
    }
  }
  const batch = `${year}-${createHash("sha256").update(JSON.stringify([competitionId, year, files])).digest("hex").slice(0, 12)}`;
  const plan = planSeasonTables({
    rows, players: candidates, known, competitionId, season: mostCommon(stats.map((row) => row.season)) || String(year), seasonId, batch, at: new Date().toISOString(), newId: randomUUID,
    stats: stats.map((row) => ({ ...row, name: player.get(row.player_id)?.name || "", birth: player.get(row.player_id)?.birth_date || null, club: clubName.get(row.club_id) || "" })),
  });
  // L'empreinte couvre ce qui sera écrit ET les chiffres remplacés : si une synchronisation a
  // changé une ligne depuis l'aperçu, l'écriture est refusée.
  const fingerprint = createHash("sha256").update(JSON.stringify(plan.writes.map(({ id, ext, ...row }) => [ext.manual_check.created ? null : id, row, ext.manual_check.before ?? null]))).digest("hex");
  const { writes, ...report } = plan;
  return { writes, report: { ...report, errors, batch, fingerprint, rows: rows.length, total: writes.length, undoable: stats.filter((row) => row.ext?.manual_check?.batch === batch).length } };
}

export async function applySeasonTables(db, input) {
  const { writes, report } = await previewSeasonTables(db, input);
  if (report.errors.length) return { ok: false, report, error: "Rien n’a été écrit : le tableau contient des erreurs." };
  if (!writes.length) return { ok: false, report, error: "Rien à écrire." };
  if (report.fingerprint !== input.fingerprint) return { ok: false, report, error: "Rien n’a été écrit : les données ont changé depuis le contrôle. Relis le nouveau résultat." };
  // Une seule requête, donc une seule transaction : tout passe ou rien ne passe.
  const { error } = await db.from("player_season_stats").upsert(writes, { onConflict: "id" });
  if (error) throw error;
  return { ok: true, written: writes.length, report };
}

export async function undoSeasonTables(db, { competitionId, year, batch }) {
  const { deletions, writes } = planUndo(await seasonStats(db, competitionId, year), batch);
  if (writes.length) {
    const { error } = await db.from("player_season_stats").upsert(writes, { onConflict: "id" });
    if (error) throw error;
  }
  for (let from = 0; from < deletions.length; from += 150) {
    const { error } = await db.from("player_season_stats").delete().in("id", deletions.slice(from, from + 150));
    if (error) throw error;
  }
  return { ok: true, restored: writes.length, removed: deletions.length };
}
