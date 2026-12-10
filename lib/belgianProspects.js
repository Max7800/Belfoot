import { abroadPlayerAge } from "@/lib/abroadAgeFilter";
import { currentSeasonStart, seasonTotals } from "@/lib/belgiansRankings";
import { belgianWatchStatus, hasBelgianNationality } from "@/lib/playerIdentity";
import { PUBLIC_MATCH_FIELDS, PUBLIC_PLAYER_FIELDS, loadPlayerStatsForPlayers, chunkIds } from "@/lib/publicFootballData";
import { readAll, readChunks } from "@/lib/readAll";
import { resolveCurrentClubId } from "@/lib/playerCareer";
import { clubNationalLeagues, resolvePlayerLeague } from "@/lib/playerSnapshot";
import { readOverviewCompetitions } from "@/lib/footballOverviewReads";

// Repérage à partir de données connues : ce n'est pas une prédiction ni une liste exhaustive.
export function selectProspects(players, clubs, stats, callups, now = new Date(), memberships = [], competitions = {}) {
  const selected = new Set(callups.filter((entry) => entry.active).map((entry) => entry.player_id));
  const byPlayer = new Map();
  for (const membership of memberships) {
    if (!byPlayer.has(membership.player_id)) byPlayer.set(membership.player_id, []);
    byPlayer.get(membership.player_id).push(membership);
  }
  const clubLeagues = clubNationalLeagues(stats, competitions);
  return players.flatMap((player) => {
    const age = abroadPlayerAge(player, now);
    if (age === null || age > 21 || (!hasBelgianNationality(player.nationality) && !selected.has(player.id))) return [];
    const currentClubId = resolveCurrentClubId({ player, memberships: byPlayer.get(player.id) || [], clubsById: clubs });
    const club = clubs[currentClubId];
    if (!club || club.team_type === "national") return [];
    const rows = stats.filter((row) => row.player_id === player.id && row.club_id === club.id);
    const sameClub = currentClubId === player.club_id;
    const totals = seasonTotals(rows, sameClub ? player.league_stats : null, now);
    const snapshot = sameClub ? player : { ...player, club_id: currentClubId, competition: null, country: null };
    const league = resolvePlayerLeague({ player: snapshot, statRows: rows, competitionsById: competitions, clubLeagues, club });
    const nationalTeam = clubs[player.national_team_id];
    const otherColors = nationalTeam?.team_type === "national" && nationalTeam.national_category === "senior" && belgianWatchStatus(player, nationalTeam) === "other_colors";
    const official = selected.has(player.id) && !otherColors;
    // Un jeune Belge déjà suivi, ayant du temps de jeu confirmé, peut être
    // intéressant même sous 450 minutes (transfert, blessure ou début de saison).
    const followedWithMinutes = player.tracked === true && totals.minutes > 0;
    if (!selected.has(player.id) && totals.minutes < 450 && !followedWithMinutes) return [];
    return [{ player, age, club, clubNeedsConfirmation: Boolean(player.club_id && !sameClub), competition: league.name, totals, official, followedWithMinutes, otherColors, nationalTeam: otherColors ? nationalTeam.name : null }];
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
  const teamIds = (teamResult.data || []).map((team) => team.id);
  const callupResult = teamIds.length ? await readAll(() => db.from("national_team_callups").select("id,player_id,national_team_id,active,source").eq("active", true).in("national_team_id", teamIds).in("source", ["rbfa", "fifa"])) : { data: [], error: null };
  if (callupResult.error) throw callupResult.error;
  // Les listes officielles peuvent contenir un binational dont l'API ne
  // renseigne pas la nationalité belge. Charger aussi ces joueurs par ID.
  const knownIds = new Set((playerResult.data || []).map((player) => player.id));
  const missingIds = [...new Set((callupResult.data || []).map((row) => row.player_id).filter((id) => id && !knownIds.has(id)))];
  const selectedPlayers = await readChunks(chunkIds(missingIds), (ids) => db.from("players").select(`${PUBLIC_PLAYER_FIELDS},league_stats:ext->league_stats`).in("id", ids).eq("active", true));
  if (selectedPlayers.error) throw selectedPlayers.error;
  const players = [...(playerResult.data || []), ...(selectedPlayers.data || [])];
  const [membershipResult, competitionResult, stats] = await Promise.all([
    readChunks(chunkIds(players.map((player) => player.id)), (ids) => db.from("player_team_seasons").select("id,player_id,club_id,season_start_year,active,is_primary,joined_at,updated_at").in("player_id", ids).eq("active", true).order("player_id")),
    readOverviewCompetitions(db),
    loadPlayerStatsForPlayers(db, players.map((player) => player.id), { sinceSeason: currentSeasonStart(now) }),
  ]);
  if (membershipResult.error) throw membershipResult.error;
  if (competitionResult.error) throw competitionResult.error;
  const memberships = membershipResult.data || [];
  const clubIds = [...new Set([...players.flatMap((player) => [player.club_id, player.national_team_id]), ...memberships.map((row) => row.club_id)].filter(Boolean))];
  const clubResult = await readChunks(chunkIds(clubIds), (ids) => db.from("clubs").select("id,name,logo_url,team_type,national_category,ext").in("id", ids));
  if (clubResult.error) throw clubResult.error;
  const clubs = Object.fromEntries((clubResult.data || []).map((club) => [club.id, club]));
  const competitions = Object.fromEntries((competitionResult.data || []).map((competition) => [competition.id, competition]));
  const prospects = selectProspects(players, clubs, stats, callupResult.data || [], now, memberships, competitions);
  const prospectClubIds = [...new Set(prospects.map((item) => item.club.id))];
  let matches = [];
  let matchesUnavailable = false;
  if (prospectClubIds.length) {
    const result = await db.from("matches").select(PUBLIC_MATCH_FIELDS).or(`home_club_id.in.(${prospectClubIds.join(",")}),away_club_id.in.(${prospectClubIds.join(",")})`).eq("status", "scheduled").gte("kickoff", now.toISOString()).order("kickoff", { ascending: true }).limit(12);
    matchesUnavailable = Boolean(result.error);
    matches = result.data || [];
    const missingIds = [...new Set(matches.flatMap((match) => [match.home_club_id, match.away_club_id]).filter((id) => id && !clubs[id]))];
    if (missingIds.length) {
      const missing = await readChunks(chunkIds(missingIds), (ids) => db.from("clubs").select("id,name,logo_url,team_type,national_category,ext").in("id", ids));
      if (!missing.error) for (const club of missing.data || []) clubs[club.id] = club;
    }
  }
  return { prospects, clubs, matches, matchesUnavailable };
}
