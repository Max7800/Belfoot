import { UNKNOWN_COUNTRY, UNKNOWN_COMPETITION } from "@/lib/unknownLabels";
import { currentSeasonStart, seasonTotals } from "@/lib/belgiansRankings";
import { isRecentPerformance, loadOptionalAbroadPerformances } from "@/lib/abroadExperience";
import { isWomenTeam } from "@/lib/womenTeams";
import { isNationalSelectionClub } from "@/lib/nationalities";
import { belgianWatchStatus, isBelgianFollowed } from "@/lib/playerIdentity";
import { clubNationalLeagues, resolvePlayerCountry, resolvePlayerLeague } from "@/lib/playerSnapshot";
import { PUBLIC_MATCH_FIELDS, PUBLIC_MATCH_PLAYER_STATS_FIELDS, loadMatchesByIds, loadMembershipsForPlayers, loadPlayerStatsForPlayers } from "@/lib/publicFootballData";
import { isMatchFinished } from "@/lib/matchStatus";
import { careerSummary, lastClubMatch, resolveCurrentClubId } from "@/lib/playerCareer";
import { readFollowedPlayers, readOverviewCompetitions } from "@/lib/footballOverviewReads";

const isBelgian = (value) => String(value || "").trim().toLocaleLowerCase("fr").startsWith("belg");
const isBelgianClub = (club) => isBelgian(club?.ext?.country) || isBelgian(club?.ext?.team?.country);

export async function loadAbroadFormData(db, { includeUpcoming = false, strict = false } = {}) {
    const [playerResult, competitionResult] = await Promise.all([
      readFollowedPlayers(db),
      readOverviewCompetitions(db),
    ]);
    if (playerResult.error) throw playerResult.error;
    if (competitionResult.error) throw competitionResult.error;
    // Charger les sélections avant de filtrer : une sélection belge est aussi
    // un lien valide lorsque le fournisseur ne renvoie qu'une autre nationalité.
    const nationalIds = [...new Set((playerResult.data || []).map((player) => player.national_team_id).filter(Boolean))];
    const nationalTeams = {};
    for (let i = 0; i < nationalIds.length; i += 400) {
      const result = await db.from("clubs").select("id,name,team_type,ext").in("id", nationalIds.slice(i, i + 400));
      if (result.error) throw result.error;
      for (const team of result.data || []) nationalTeams[team.id] = team;
    }
    const players = (playerResult.data || []).filter((player) => isBelgianFollowed(player, nationalTeams[player.national_team_id]));
    const playerIds = players.map((player) => player.id);
    const readStats = () => loadPlayerStatsForPlayers(db, playerIds, { sinceSeason: currentSeasonStart() - 1, includeCupSheets: true, strict });
    const readPerformances = () => loadOptionalAbroadPerformances(db, playerIds, PUBLIC_MATCH_PLAYER_STATS_FIELDS, strict ? { batch: 40, parallel: 1 } : undefined);
    // Parcours en club : arrivée au club actuel et clubs précédents sur chaque carte.
    const readMemberships = () => loadMembershipsForPlayers(db, playerIds, strict ? { concurrency: 1 } : undefined);
    // Calcul partagé (strict) : une lecture à la fois. Personne ne l'attend, la base passe avant.
    const [statsRows, performanceResult, membershipRows] = strict
      ? [await readStats(), await readPerformances(), await readMemberships()]
      : await Promise.all([readStats(), readPerformances(), readMemberships()]);
    // Clubs des affectations actives inclus : le club actuel peut différer de club_id (transfert).
    const followedTeamIds = [...new Set([...players.flatMap((player) => [player.club_id, player.national_team_id]), ...membershipRows.filter((row) => row.active).map((row) => row.club_id)].filter(Boolean))];
    const [upcomingResult, performanceMatches] = await Promise.all([
      includeUpcoming && followedTeamIds.length ? db.from("matches").select(PUBLIC_MATCH_FIELDS).or(`home_club_id.in.(${followedTeamIds.join(",")}),away_club_id.in.(${followedTeamIds.join(",")})`).neq("status", "finished").gte("kickoff", new Date().toISOString()).order("kickoff", { ascending: true }).limit(100) : Promise.resolve({ data: [] }),
      loadMatchesByIds(db, (performanceResult.data || []).map((row) => row.match_id)),
    ]);
    if (upcomingResult.error) throw upcomingResult.error;
    const matchMap = new Map([...(upcomingResult.data || []), ...performanceMatches].map((match) => [match.id, match]));
    // Charger UNIQUEMENT les clubs référencés (joueurs + sélections + adversaires des
    // matchs + clubs des stats), par paquets → fini les « Club à renseigner » dus au
    // plafond de 1000 clubs, et ça reste rapide quel que soit le total en base.
    const clubIdSet = new Set(followedTeamIds);
    for (const match of matchMap.values()) { if (match.home_club_id) clubIdSet.add(match.home_club_id); if (match.away_club_id) clubIdSet.add(match.away_club_id); }
    for (const row of [...statsRows, ...membershipRows]) { if (row.club_id) clubIdSet.add(row.club_id); }
    const clubList = [];
    const clubIdArr = [...clubIdSet].filter(Boolean);
    for (let i = 0; i < clubIdArr.length; i += 400) {
      const { data, error } = await db.from("clubs").select("id,name,logo_url,team_type,ext").in("id", clubIdArr.slice(i, i + 400));
      if (error) throw error;
      if (data) clubList.push(...data);
    }
    const stats = {};
    for (const row of statsRows) (stats[row.player_id] ||= []).push(row);
    const memberships = {};
    for (const row of membershipRows) (memberships[row.player_id] ||= []).push(row);
    return {
      players,
      // Tous les joueurs suivis, belges ou non : l'accueil met leurs clubs en avant.
      followedClubIds: (playerResult.data || []).map((player) => player.club_id).filter(Boolean),
      clubs: Object.fromEntries(clubList.map((item) => [item.id, item])),
      competitions: Object.fromEntries((competitionResult.data || []).map((item) => [item.id, item])),
      stats,
      memberships,
      matches: [...matchMap.values()],
      performances: performanceResult.data || [],
      performancesLimited: performanceResult.limited,
      performancesUnavailable: Boolean(performanceResult.unavailable),
      loading: false,
      error: "",
    };
}

export const ABROAD_FORM_DAYS = 28;
const RECENT_APPEARANCE_DAYS = 14;
const DAY_MS = 86400000;

export function buildAbroadForm(data, now = Date.now()) {
    const seasonDate = new Date(now);
    // Championnat national connu de chaque club, d'après toutes les lignes chargées.
    const clubLeagues = clubNationalLeagues(Object.values(data.stats).flat(), data.competitions);
    const matchMap = Object.fromEntries(data.matches.map((match) => [match.id, match]));
    const performancesByPlayer = {};
    for (const row of data.performances) (performancesByPlayer[row.player_id] ||= []).push(row);
    const enriched = data.players.map((player) => {
      // Club actuel d'après les affectations, comme la fiche joueur : club_id est
      // réécrit par le balayage avec le club de la ligue scannée (M. Godts affiché
      // à l'Ajax après son transfert au PSG, 28/10/2026).
      const lastMatch = lastClubMatch(performancesByPlayer[player.id], matchMap, { clubsById: data.clubs, nationality: player.nationality, now: seasonDate });
      const currentClubId = resolveCurrentClubId({ player, memberships: data.memberships[player.id] || [], clubsById: data.clubs, lastMatch, now: seasonDate }) || player.club_id;
      const club = data.clubs[currentClubId];
      // Instantané (championnat, pays) écrit pour l'ancien club : écarté après un transfert.
      const current = currentClubId === player.club_id ? player : { ...player, club_id: currentClubId, competition: null, country: null };
      // La fiche étrangère reste un bilan de club : les lignes de sélection
      // appartiennent au parcours international de la fiche joueur.
      const playerStats = (data.stats[player.id] || []).filter((row) => !isNationalSelectionClub(data.clubs[row.club_id], player.nationality));
      const domesticBelgianClub = playerStats.some((row) => row.club_id === currentClubId && isBelgian(data.competitions[row.competition_id]?.ext?.country));
      // Championnat et pays : statistiques du club actuel, puis championnat du club,
      // puis instantané s'il est valide — jamais « World » ni une coupe d'Europe.
      const league = resolvePlayerLeague({ player: current, statRows: playerStats, competitionsById: data.competitions, clubLeagues, club });
      const resolvedCountry = resolvePlayerCountry({ player: current, club, league: league.competition }) || UNKNOWN_COUNTRY;
      const resolvedCompetition = league.name || UNKNOWN_COMPETITION;
      const totals = seasonTotals(playerStats, current === player ? player.league_stats : null, seasonDate, { clubId: currentClubId, competitions: data.competitions });
      return { player, club, nationalTeam: data.clubs[player.national_team_id], watch: belgianWatchStatus(player, data.clubs[player.national_team_id]), country: resolvedCountry, competition: resolvedCompetition, competitionData: league.competition, totals, career: careerSummary(data.memberships[player.id] || [], currentClubId, data.clubs, { nationality: player.nationality }), domesticBelgianClub };
    }).filter((item) => item.club && item.club.team_type !== "national" && !isWomenTeam(item.club) && !item.domesticBelgianClub && !isBelgianClub(item.club) && !isBelgian(item.country));
    const playerMap = Object.fromEntries(enriched.map((item) => [item.player.id, item]));
    const performances = data.performances
      .map((performance) => ({ performance, item: playerMap[performance.player_id], match: matchMap[performance.match_id] }))
      .filter(({ performance, item, match }) => item && isMatchFinished(match) && isRecentPerformance(match, now)
        && Number(performance.minutes) > 0 && data.clubs[performance.club_id]?.team_type !== "national")
      .sort((a, b) => Date.parse(b.match.kickoff) - Date.parse(a.match.kickoff)
        || (Date.parse(b.performance.synced_at) || 0) - (Date.parse(a.performance.synced_at) || 0));
    const byKey = new Map();
    for (const row of performances) {
      const key = row.performance.player_id + ":" + row.match.id;
      if (!byKey.has(key)) byKey.set(key, row);
    }
    const recentAppearances = [...byKey.values()];
    const byPlayer = {};
    for (const row of recentAppearances) {
      if (!isRecentPerformance(row.match, now, ABROAD_FORM_DAYS)) continue;
      const recent = byPlayer[row.item.player.id] ||= [];
      if (recent.length < 5) recent.push(row);
    }
    const form = enriched.flatMap((item) => {
      const recent = byPlayer[item.player.id] || [];
      if (!isRecentPerformance(recent[0]?.match, now, RECENT_APPEARANCE_DAYS)) return [];
      const goals = recent.reduce((sum, { performance }) => sum + (Number(performance.goals) || 0), 0);
      const assists = recent.reduce((sum, { performance }) => sum + (Number(performance.assists) || 0), 0);
      const ratings = recent.map(({ performance }) => Number(performance.rating)).filter((value) => value > 0);
      const rating = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null;
      const score = recent.reduce((total, { match, performance }) => {
        const elapsedDays = (now - Date.parse(match.kickoff)) / DAY_MS;
        const recency = 0.5 ** (elapsedDays / RECENT_APPEARANCE_DAYS);
        const minutes = Math.min(120, Number(performance.minutes)) / 90;
        const matchRating = Number(performance.rating) || 6;
        return total + ((Number(performance.goals) || 0) * 4 + (Number(performance.assists) || 0) * 3 + minutes * (1 + Math.max(0, matchRating - 6))) * recency;
      }, 0);
      return [{ ...item, recent, ratings, recentCount: recent.length, lastPlayedAt: recent[0].match.kickoff, goals, assists, rating, score }];
    }).sort((a, b) => b.score - a.score || Date.parse(b.lastPlayedAt) - Date.parse(a.lastPlayedAt) || a.player.name.localeCompare(b.player.name, "fr"));
    return { enriched, performances: recentAppearances, form };
}
