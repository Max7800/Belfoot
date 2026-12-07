import { abroadPlayerAge } from "@/lib/abroadAgeFilter";
import { currentSeasonStart, seasonTotals } from "@/lib/belgiansRankings";
import { hasBelgianNationality } from "@/lib/playerIdentity";
import { PUBLIC_MATCH_FIELDS, PUBLIC_PLAYER_FIELDS, loadPlayerStatsForPlayers, chunkIds } from "@/lib/publicFootballData";
import { readAll, readChunks } from "@/lib/readAll";

// Repérage à partir de données connues : ce n'est pas une prédiction ni une liste exhaustive.
export function selectProspects(players, clubs, stats, callups, now = new Date()) {
  const selected = new Set(callups.filter((entry) => entry.active).map((entry) => entry.player_id));
  return players.flatMap((player) => {
    const age = abroadPlayerAge(player, now);
    if (age === null || age > 21 || !hasBelgianNationality(player.nationality)) return [];
    const club = clubs[player.club_id];
    if (!club || club.team_type === "national") return [];
    const rows = stats.filter((row) => row.player_id === player.id && row.club_id === club.id);
    const totals = seasonTotals(rows, player.league_stats, now);
    const official = selected.has(player.id);
    // La sélection retient une preuve disponible : minutes en club ou convocation officielle.
    if (!official && totals.minutes < 450) return [];
    return [{ player, age, club, totals, official }];
  }).sort((a, b) => Number(b.official) - Number(a.official) || b.totals.minutes - a.totals.minutes || a.player.name.localeCompare(b.player.name, "fr"));
}

export async function loadBelgianProspects(db, now = new Date()) {
  const cutoff = new Date(Date.UTC(now.getUTCFullYear() - 22, now.getUTCMonth(), now.getUTCDate()));
  const [playerResult, teamResult] = await Promise.all([
    readAll(() => db.from("players").select(`${PUBLIC_PLAYER_FIELDS},league_stats:ext->league_stats`).eq("active", true).ilike("nationality", "%belg%").gte("birth_date", cutoff.toISOString().slice(0, 10))),
    db.from("clubs").select("id,name,national_category").eq("team_type", "national").in("national_category", ["u17", "u19", "u21"]).ilike("name", "%belg%"),
  ]);
  if (playerResult.error) throw playerResult.error;
  if (teamResult.error) throw teamResult.error;
  const players = playerResult.data || [];
  const teamIds = (teamResult.data || []).map((team) => team.id);
  const clubIds = [...new Set(players.map((player) => player.club_id).filter(Boolean))];
  const [clubResult, stats, callupResult] = await Promise.all([
    readChunks(chunkIds(clubIds), (ids) => db.from("clubs").select("id,name,logo_url,team_type,ext").in("id", ids)),
    loadPlayerStatsForPlayers(db, players.map((player) => player.id), { sinceSeason: currentSeasonStart(now) }),
    teamIds.length ? readAll(() => db.from("national_team_callups").select("id,player_id,national_team_id,active,source").eq("active", true).in("national_team_id", teamIds).in("source", ["rbfa", "fifa"])) : Promise.resolve({ data: [], error: null }),
  ]);
  if (clubResult.error) throw clubResult.error;
  if (callupResult.error) throw callupResult.error;
  const clubs = Object.fromEntries((clubResult.data || []).map((club) => [club.id, club]));
  const prospects = selectProspects(players, clubs, stats, callupResult.data || [], now);
  const prospectClubIds = [...new Set(prospects.map((item) => item.club.id))];
  let matches = [];
  if (prospectClubIds.length) {
    const result = await db.from("matches").select(PUBLIC_MATCH_FIELDS).or(`home_club_id.in.(${prospectClubIds.join(",")}),away_club_id.in.(${prospectClubIds.join(",")})`).eq("status", "scheduled").gte("kickoff", now.toISOString()).order("kickoff", { ascending: true }).limit(12);
    if (result.error) throw result.error;
    matches = result.data || [];
    const missingIds = [...new Set(matches.flatMap((match) => [match.home_club_id, match.away_club_id]).filter((id) => id && !clubs[id]))];
    if (missingIds.length) {
      const missing = await readChunks(chunkIds(missingIds), (ids) => db.from("clubs").select("id,name,logo_url,team_type,ext").in("id", ids));
      if (missing.error) throw missing.error;
      for (const club of missing.data || []) clubs[club.id] = club;
    }
  }
  return { prospects, clubs, matches };
}
