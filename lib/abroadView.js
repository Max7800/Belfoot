import { buildAbroadForm, loadAbroadFormData } from "./abroadForm";
import { belgianWatchStatus } from "./playerIdentity";

// Page « Belges à l'étranger » : le calcul est fait une fois côté serveur
// (app/api/public/belges-a-l-etranger) et partagé par tous les visiteurs. Le
// parcours complet et les statistiques brutes, 3 Mo, ne partent plus au téléphone.
const slimClub = (club) => club ? { id: club.id, name: club.name, logo_url: club.logo_url, team_type: club.team_type } : null;
const slimPlayer = (player) => ({ id: player.id, name: player.name, photo_url: player.photo_url, position: player.position, nationality: player.nationality,
  national_team_id: player.national_team_id, club_id: player.club_id, birth_date: player.birth_date, birth: player.birth || null,
  league_stats: player.league_stats?.league_logo ? { league_logo: player.league_stats.league_logo } : null });
const slimMatch = ({ id, competition_id, home_club_id, away_club_id, kickoff, status, home_score, away_score }) => ({ id, competition_id, home_club_id, away_club_id, kickoff, status, home_score, away_score });
const slimPerformance = ({ id, match_id, player_id, club_id, minutes, goals, assists, rating }) => ({ id, match_id, player_id, club_id, minutes, goals, assists, rating });

export function packAbroadView(data, now = Date.now()) {
  const { enriched, performances, form } = buildAbroadForm(data, now);
  const upcoming = data.matches.filter((match) => match.kickoff && match.status !== "finished" && Date.parse(match.kickoff) >= now);
  const matches = new Map([...upcoming, ...performances.map(({ match }) => match)].map((match) => [match.id, slimMatch(match)]));
  const clubIds = new Set([...matches.values()].flatMap((match) => [match.home_club_id, match.away_club_id]));
  const competitionIds = new Set([...matches.values()].map((match) => match.competition_id));
  // « Sous d'autres couleurs » : tous les suivis concernés, en Belgique comme à l'étranger.
  const otherColors = data.players.map((player) => ({ player, club: data.clubs[player.club_id], nationalTeam: data.clubs[player.national_team_id] }))
    .filter(({ player, nationalTeam }) => belgianWatchStatus(player, nationalTeam) === "other_colors")
    .sort((a, b) => a.player.name.localeCompare(b.player.name, "fr"));
  return {
    players: enriched.map((item) => ({ player: slimPlayer(item.player), club: slimClub(item.club), nationalTeam: slimClub(item.nationalTeam), watch: item.watch,
      country: item.country, competition: item.competition, competitionData: item.competitionData ? { logo_url: item.competitionData.logo_url } : null, totals: item.totals, career: item.career })),
    otherColors: otherColors.map(({ player, club, nationalTeam }) => ({ player: slimPlayer(player), club: slimClub(club), nationalTeam: slimClub(nationalTeam), watch: "other_colors" })),
    performances: performances.map(({ performance }) => slimPerformance(performance)),
    form: form.map(({ player, ratings, recentCount, lastPlayedAt, goals, assists, rating }) => ({ playerId: player.id, ratings, recentCount, lastPlayedAt, goals, assists, rating })),
    matches: [...matches.values()],
    clubs: Object.fromEntries([...clubIds].filter((id) => data.clubs[id]).map((id) => [id, slimClub(data.clubs[id])])),
    competitions: Object.fromEntries([...competitionIds].filter((id) => data.competitions[id]).map((id) => [id, { name: data.competitions[id].name }])),
    limited: Boolean(data.performancesLimited), unavailable: Boolean(data.performancesUnavailable),
  };
}

// Rétablit les liens entre joueurs, matchs et performances après le transport.
export function unpackAbroadView(payload) {
  const byId = Object.fromEntries(payload.players.map((item) => [item.player.id, item]));
  const matches = Object.fromEntries(payload.matches.map((match) => [match.id, match]));
  return {
    enriched: payload.players,
    otherColors: payload.otherColors,
    performances: payload.performances.map((performance) => ({ performance, item: byId[performance.player_id], match: matches[performance.match_id] })).filter(({ item, match }) => item && match),
    form: payload.form.map(({ playerId, ...form }) => ({ ...byId[playerId], ...form })),
    matches: payload.matches,
    clubs: payload.clubs,
    competitions: payload.competitions,
    performancesLimited: payload.limited,
    performancesUnavailable: payload.unavailable,
  };
}

export async function loadAbroadView(db) {
  return packAbroadView(await loadAbroadFormData(db, { includeUpcoming: true, strict: true }));
}
