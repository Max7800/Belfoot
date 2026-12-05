import { frenchNationName } from "@/lib/frenchNations";
import { readAll } from "@/lib/readAll";
import { loadClubsForMatches } from "@/lib/publicFootballData";

// Correspondances des compétitions déjà identifiées dans Belfoot. L'année UEFA
// n'est jamais utilisée pour fabriquer le label de saison API-Football.
export const UEFA_PROVIDER_COMPETITIONS = {
  "3": { QUALIFYING: "960", TOURNAMENT: "4" },
  "13": { QUALIFYING: "850", TOURNAMENT: "38" },
  "24": { QUALIFYING: "893", TOURNAMENT: "493" },
  "23": { QUALIFYING: "886", TOURNAMENT: "921" },
};
const normalized = (name) => String(frenchNationName(name) || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+u\s*-?\s*(17|19|21)$/i, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const name = (team) => team?.translations?.countryName?.FR || team?.translations?.displayName?.FR || team?.internationalName;

// Une édition n'est reliée à une saison que si deux affiches officielles
// distinctes correspondent chacune à une unique fiche, toutes deux dans cette
// même saison. Une collision ou plusieurs saisons rendent le résultat ambigu.
export function resolveUefaSeasonEvidence(officialRows, matches, clubs, seasons) {
  const evidence = [], used = new Set();
  for (const row of officialRows) {
    if (!row.id || !row.homeTeam?.id || !row.awayTeam?.id || row.homeTeam.isPlaceHolder || row.awayTeam.isPlaceHolder) continue;
    const home = normalized(name(row.homeTeam)), away = normalized(name(row.awayTeam)), kickoff = Date.parse(row.kickOffTime?.dateTime || "");
    if (!home || !away || home === away || !Number.isFinite(kickoff)) continue;
    const hits = matches.filter((m) => m.id && m.season_id && normalized(clubs[m.home_club_id]?.name) === home && normalized(clubs[m.away_club_id]?.name) === away && Math.abs(Date.parse(m.kickoff) - kickoff) <= 5 * 60000);
    if (hits.length > 1) return { status: "ambiguous" };
    if (hits.length === 1 && !used.has(hits[0].id)) { used.add(hits[0].id); evidence.push({ officialId: String(row.id), matchId: hits[0].id, seasonId: hits[0].season_id }); }
  }
  if (new Set(evidence.map((item) => item.seasonId)).size > 1) return { status: "ambiguous" };
  if (evidence.length < 2) return { status: "pending", evidence: evidence.length };
  const season = seasons.find((s) => s.id === evidence[0].seasonId);
  if (!season?.label) return { status: "pending", evidence: evidence.length };
  return { status: "verified", seasonId: season.id, season: season.label, public: Boolean(season.public_active || ["ready", "active"].includes(season.import_status)), evidence: evidence.slice(0, 5) };
}

export async function resolveUefaSeasonMappings(db, target, rows) {
  const configs = UEFA_PROVIDER_COMPETITIONS[target.id] || {}, mappings = {};
  for (const [phase, externalId] of Object.entries(configs)) {
    const official = rows.filter((row) => row.competitionPhase === phase && row.kickOffTime?.dateTime && row.homeTeam?.id && row.awayTeam?.id && !row.homeTeam?.isPlaceHolder && !row.awayTeam?.isPlaceHolder);
    if (official.length < 2) { mappings[phase] = { status: "pending", evidence: 0, externalId }; continue; }
    const times = official.map((row) => Date.parse(row.kickOffTime.dateTime)).filter(Number.isFinite);
    if (times.length < 2) { mappings[phase] = { status: "pending", evidence: 0, externalId }; continue; }
    const comp = await db.from("competitions").select("id").eq("provider", "apifootball").eq("external_id", externalId).maybeSingle();
    if (comp.error) throw comp.error;
    if (!comp.data?.id) { mappings[phase] = { status: "missing_competition", externalId }; continue; }
    const id = comp.data.id, from = new Date(Math.min(...times) - 300000).toISOString(), to = new Date(Math.max(...times) + 300000).toISOString();
    const result = await readAll(() => db.from("matches").select("id,season_id,home_club_id,away_club_id,kickoff").eq("competition_id", id).gte("kickoff", from).lte("kickoff", to));
    if (result.error) throw result.error;
    const matches = result.data || [], clubs = await loadClubsForMatches(db, matches);
    const seasonIds = [...new Set(matches.map((m) => m.season_id).filter(Boolean))];
    let seasons = [];
    if (seasonIds.length) {
      const result = await readAll(() => db.from("seasons").select("id,label,import_status,public_active").eq("competition_id", id).in("id", seasonIds));
      if (result.error) throw result.error;
      seasons = result.data || [];
    }
    mappings[phase] = { ...resolveUefaSeasonEvidence(official, matches, clubs, seasons), competitionId: id, externalId };
  }
  return mappings;
}
