import { buildAbroadForm, loadAbroadFormData } from "./abroadForm";
import { currentSeasonStart, seasonTotals } from "./belgiansRankings";
import { loadHomeClubs } from "./homeClubs";
import { readFollowedPlayers } from "./footballOverviewReads";
import { isBelgianFollowed } from "./playerIdentity";
import { clubNationalLeagues, resolvePlayerCountry, resolvePlayerLeague } from "./playerSnapshot";
import { loadPlayerStatsForPlayers } from "./publicFootballData";

// Partie « Belges » de l'accueil, calculée une fois pour tous les visiteurs
// (app/api/public/belges-accueil). Avant le 22/12/2026, chaque ouverture
// téléchargeait environ 4 Mo de données brutes et refaisait le calcul.
const normal = (value) => String(value || "").trim().toLocaleLowerCase("fr");
const isBelgian = (value) => normal(value).startsWith("belg");
const OTHER_LEAGUES = "Autres championnats";

export function resolveHomePlayers(players, clubs, competitionsById, stats, now = new Date()) {
  const statsByPlayer = {};
  for (const row of stats) (statsByPlayer[row.player_id] ||= []).push(row);
  const clubLeagues = clubNationalLeagues(stats, competitionsById);
  return players.filter((player) => isBelgianFollowed(player, clubs[player.national_team_id])).map((player) => {
    const rows = statsByPlayer[player.id] || [];
    const club = clubs[player.club_id];
    const domesticBelgianClub = rows.some((row) => row.club_id === player.club_id && isBelgian(competitionsById[row.competition_id]?.ext?.country));
    const league = resolvePlayerLeague({ player, statRows: rows, competitionsById, clubLeagues });
    const country = resolvePlayerCountry({ player, club, league: league.competition }) || "";
    const totals = seasonTotals(rows, player.league_stats, now, { clubId: player.club_id, competitions: competitionsById });
    return { player, club, totals, country,
      competition: league.name || OTHER_LEAGUES, competitionData: league.competition, domesticBelgianClub };
  }).filter((item) => item.club && item.club.team_type !== "national" && !item.domesticBelgianClub
    && !isBelgian(item.club?.ext?.country || item.club?.ext?.team?.country) && !isBelgian(item.country))
    .sort((a, b) => (b.totals.goals + b.totals.assists) - (a.totals.goals + a.totals.assists) || (b.totals.rating || 0) - (a.totals.rating || 0));
}

const slimPlayer = ({ id, name, photo_url, club_id }) => ({ id, name, photo_url, club_id });
const slimClub = (club) => club ? { id: club.id, name: club.name, logo_url: club.logo_url } : null;

// Uniquement ce que l'accueil affiche.
export function homeBelgiansPayload({ players, items, form, limited = false, unavailable = false }) {
  const leagues = Object.values(items.reduce((groups, item) => {
    const group = groups[item.competition] ||= { name: item.competition, count: 0, logo: item.competitionData?.logo_url || "" };
    group.count += 1;
    return groups;
  }, {})).sort((a, b) => b.count - a.count);
  return {
    followedClubIds: [...new Set(players.map((player) => player.club_id).filter(Boolean))],
    players: items.map((item) => ({ player: slimPlayer(item.player), club: slimClub(item.club), competition: item.competition })),
    counts: { players: items.length, leagues: leagues.filter(({ name }) => name !== OTHER_LEAGUES).length },
    leagues: leagues.slice(0, 7),
    form: form.map((item) => ({ player: slimPlayer(item.player), club: slimClub(item.club), recentCount: item.recentCount, goals: item.goals, assists: item.assists, rating: item.rating })),
    limited, unavailable,
  };
}

export async function loadHomeBelgians(db) {
  // L'une après l'autre : personne n'attend ce calcul, la base passe avant.
  const data = await loadAbroadFormData(db, { strict: true });
  const { data: players, error } = await readFollowedPlayers(db);
  if (error) throw error;
  const stats = await loadPlayerStatsForPlayers(db, players.map((player) => player.id), { sinceSeason: currentSeasonStart(), strict: true });
  const clubs = await loadHomeClubs(db, players.flatMap((player) => [player.club_id, player.national_team_id]));
  return homeBelgiansPayload({ players, items: resolveHomePlayers(players, clubs, data.competitions, stats), form: buildAbroadForm(data).form,
    limited: Boolean(data.performancesLimited), unavailable: Boolean(data.performancesUnavailable) });
}
