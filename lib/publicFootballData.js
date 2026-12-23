import { publicSeasonState, sortPublicSeasons } from "./publicSeasons";
import { isStatementTimeout, readAll, readChunks } from "./readAll";

export const PUBLIC_MATCH_FIELDS = "id,source,external_id,competition_id,season_id,home_club_id,away_club_id,kickoff,status,home_score,away_score,round_number,round_raw,phase,ext,player_stats_synced_at,lineups_synced_at,events_synced_at";
export const PUBLIC_PLAYER_FIELDS = "id,name,first_name,photo_url,position,nationality,national_team_id,country,club_id,competition,age,birth_date,tracked,active,source,external_id";
export const PUBLIC_PLAYER_STATS_FIELDS = "id,player_id,club_id,competition_id,season,appearances,lineups,minutes,goals,assists,yellow,red,rating";
export const PUBLIC_MATCH_PLAYER_STATS_FIELDS = "id,match_id,competition_id,player_id,player_external_id,player_name,source,club_id,position,starter,minutes,goals,assists,yellow,red,rating,goals_conceded,synced_at,identity_superseded_by,verified_goal_source,verified_goals,verified_assist_source,verified_assists";

export function chunkIds(ids = [], size = 150) {
  const unique = [...new Set(ids.filter(Boolean))];
  const chunks = [];
  for (let index = 0; index < unique.length; index += size) chunks.push(unique.slice(index, index + size));
  return chunks;
}

// Les performances de match peuvent être la seule source de joueurs d'une
// compétition internationale : compléter sans relire les fiches déjà chargées.
export function missingMatchPlayerIds(players = [], matchStats = []) {
  const known = new Set(players.map((player) => player.id));
  return [...new Set(matchStats.map((row) => row.player_id).filter((id) => id && !known.has(id)))];
}

export async function loadCompetitionSeasons(db, competitionId) {
  const { data, error } = await db.from("seasons").select("*").eq("competition_id", competitionId);
  if (error) throw error;
  return sortPublicSeasons(data || []);
}

// Saisons publiques et signal « saisons existantes mais aucune publiée ».
export async function loadPublicSeasonState(db, competitionId) {
  const { data, error } = await db.from("seasons").select("*").eq("competition_id", competitionId);
  if (error) throw error;
  return publicSeasonState(data || []);
}

export async function loadSeasonMatches(db, competitionId, seasonId, { ascending = true } = {}) {
  if (!seasonId) {
    // Sans saison choisie, ne JAMAIS mélanger les campagnes : si la compétition a des
    // saisons (aucune publiée), rien n'est affiché. Le chargement de tous ses matchs
    // reste réservé aux anciens imports sans aucune saison.
    const { count: seasonCount, error: seasonError } = await db.from("seasons").select("id", { count: "exact", head: true }).eq("competition_id", competitionId);
    if (seasonError) throw seasonError;
    if (seasonCount) return [];
  }
  const { data, error } = await readAll(() => {
    let query = db.from("matches").select(PUBLIC_MATCH_FIELDS).eq("competition_id", competitionId);
    if (seasonId) query = query.eq("season_id", seasonId);
    return query.order("kickoff", { ascending });
  });
  if (error) throw error;
  if (data?.length || !seasonId) return data || [];

  // Compatibilité prudente avec les imports historiques antérieurs à season_id : le repli n'est
  // autorisé que si cette compétition ne possède encore aucun match rattaché à une saison.
  const { count, error: countError } = await db.from("matches").select("id", { count: "exact", head: true }).eq("competition_id", competitionId).not("season_id", "is", null);
  if (countError) throw countError;
  if (count) return [];
  const { data: legacy, error: legacyError } = await readAll(() => db.from("matches").select(PUBLIC_MATCH_FIELDS).eq("competition_id", competitionId).is("season_id", null).order("kickoff", { ascending }));
  if (legacyError) throw legacyError;
  return legacy || [];
}

export async function loadClubsForMatches(db, matches = []) {
  const chunks = chunkIds(matches.flatMap((match) => [match.home_club_id, match.away_club_id]));
  if (!chunks.length) return {};
  const { data: rows, error } = await readChunks(chunks, (ids) => db.from("clubs").select("id,name,short_name,logo_url,team_type,parent_club_id,national_followed,ext").in("id", ids));
  if (error) throw error;
  return Object.fromEntries(rows.map((row) => [row.id, row]));
}

// Tri par la colonne filtrée avant id (readAll ajoute id en dernier) : trié par id
// seul, Postgres parcourait toute la table quand une tranche ne trouvait presque
// rien (1,7 s au lieu de 0,2 s mesurés le 30/10/2026 ; 3,5 s par tranche sur la page
// d'une compétition, dont la moitié des matchs étaient encore à jouer).
export async function loadMatchStatsForMatches(db, matchIds = []) {
  const chunks = chunkIds(matchIds);
  if (!chunks.length) return [];
    // Un paquet de 150 matchs compte jusqu'à ~4 000 performances : lecture complète.
  const { data: rows, error } = await readChunks(chunks, (ids) => db.from("match_player_stats").select(PUBLIC_MATCH_PLAYER_STATS_FIELDS).in("match_id", ids).order("match_id"));
  if (error) throw error;
  return rows;
}

export async function loadGoalEventsForMatches(db, matchIds = []) {
  const chunks = chunkIds(matchIds);
  if (!chunks.length) return [];
  const { data, error } = await readChunks(chunks, (ids) => db.from("match_events").select("id,match_id,club_id,type,player_id,player_name,assist_name,detail,source,provider_player_id,provider_assist_id").in("match_id", ids).eq("type", "goal").order("match_id"));
  if (error) throw error;
  return data || [];
}

export async function loadPlayersByIds(db, playerIds = []) {
  const chunks = chunkIds(playerIds);
  if (!chunks.length) return [];
  const { data: rows, error } = await readChunks(chunks, (ids) => db.from("players").select(PUBLIC_PLAYER_FIELDS).in("id", ids));
  if (error) throw error;
  return rows.sort((a, b) => (a.name || "").localeCompare(b.name || "", "fr"));
}

// sinceSeason : seulement les saisons à partir de cette année de début (« 2026 »
// garde « 2026-2027 » et la saison civile « 2026 »). L'accueil et la page Belges
// lisaient les 5 saisons passées importées le 29/10/2026 pour n'en afficher qu'une.
export async function loadPlayerStatsForPlayers(db, playerIds = [], { sinceSeason = null, includeCupSheets = false, strict = false } = {}) {
  const chunks = chunkIds(playerIds, strict ? 60 : 150);
  if (!chunks.length) return [];
  const table = includeCupSheets ? "public_reconciled_player_season_stats" : "public_reconciled_player_season_imports";
  const legacy = includeCupSheets ? "public_player_season_stats" : "player_season_stats";
  const read = (name, retries, concurrency) => readChunks(chunks, (ids) => {
    const query = db.from(name).select(PUBLIC_PLAYER_STATS_FIELDS).in("player_id", ids);
    return (sinceSeason ? query.gte("season", String(sinceSeason)) : query).order("player_id");
  }, { retries, concurrency });
  // strict : résultat gardé en mémoire pour tous les visiteurs. Petits lots, un par
  // un : à froid, trois lots de 150 à la fois dépassaient les 3 secondes accordées
  // (22/12/2026). Jamais de repli sur les anciens cumuls.
  if (strict) {
    const { data, error } = await read(table, 2, 1);
    if (error) throw error;
    return data;
  }
  let result = await read(table, 0);
  // Déploiement progressif / rollback : si la vue n'existe pas encore ou que
  // le budget SQL est dépassé, conserver les données existantes. Pas de repli
  // silencieux sur une erreur de droits ou d'intégrité.
  if (["PGRST205", "42P01"].includes(result.error?.code) || isStatementTimeout(result.error)) result = await read(legacy);
  if (result.error) throw result.error;
  return result.data;
}

export async function loadMatchesByIds(db, matchIds = []) {
  const chunks = chunkIds(matchIds);
  if (!chunks.length) return [];
  const { data: rows, error } = await readChunks(chunks, (ids) => db.from("matches").select(PUBLIC_MATCH_FIELDS).in("id", ids));
  if (error) throw error;
  return rows;
}

// Parcours en club (affectations saison par saison) de plusieurs joueurs.
export async function loadMembershipsForPlayers(db, playerIds = [], { concurrency } = {}) {
  const chunks = chunkIds(playerIds);
  if (!chunks.length) return [];
  const { data: rows, error } = await readChunks(chunks, (ids) => db.from("player_team_seasons").select("id,player_id,club_id,season_start_year,active,is_primary,joined_at,created_at,updated_at").in("player_id", ids).order("player_id"), { concurrency });
  if (error) throw error;
  return rows;
}
