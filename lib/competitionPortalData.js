import { compareCompetitionPositions } from "./competitionPortalOrder";
import { competitionTypeNeedsPhases, getCompetitionType } from "./competitionType";
import { chunkIds } from "./publicFootballData";
import { readAll, readChunks } from "./readAll";

const PORTAL_FIELDS = "id,name,slug,position,public_visible,competition_scope,competition_type,provider,external_id,ext,logo_url,banner_url,header_title,header_subtitle,portal_title,portal_subtitle,portal_background_url,portal_border_color,portal_overlay";
const DAY = 86_400_000;

export async function loadCompetitionPortal(db) {
  const { data: competitions, error: competitionError } = await readAll(() =>
    db.from("competitions").select(PORTAL_FIELDS).or("public_visible.is.null,public_visible.eq.true"));
  if (competitionError) throw competitionError;

  // Pour les formats déjà établis, getCompetitionType ne lit aucune phase.
  // Les autres conservent leur détection historique, y compris les anciens calendriers.
  const relevantIds = competitions.filter(competitionTypeNeedsPhases).map(({ id }) => id);
  const { data: matches, error } = await readChunks(chunkIds(relevantIds), (ids) =>
    db.from("matches").select("id,competition_id,phase,round_raw").in("competition_id", ids));
  if (error) throw error;

  const matchesByCompetition = new Map();
  for (const match of matches) {
    if (!matchesByCompetition.has(match.competition_id)) matchesByCompetition.set(match.competition_id, []);
    matchesByCompetition.get(match.competition_id).push(match);
  }

  return competitions.map((competition) => ({
    ...competition,
    display_type: getCompetitionType(competition, matchesByCompetition.get(competition.id)),
  })).sort(compareCompetitionPositions);
}

export async function loadInternationalPortalSeasons(db, ids) {
  const { data, error } = await readChunks(chunkIds(ids), (competitionIds) => db.from("seasons")
    .select("id,competition_id,label,public_active,import_status").in("competition_id", competitionIds));
  if (error) throw error;
  return data;
}

export async function loadInternationalPortalActivity(db, ids, now = Date.now()) {
  const from = new Date(now - 14 * DAY).toISOString();
  const to = new Date(now + 14 * DAY).toISOString();
  const { data, error } = await readChunks(chunkIds(ids), (competitionIds) => db.from("matches")
    .select("id,competition_id,season_id,kickoff,status,ext").in("competition_id", competitionIds)
    .gte("kickoff", from).lte("kickoff", to));
  if (error) throw error;
  return data;
}
