import { isMatchFinished, isMatchLive, sameLocalDay } from "./matchStatus";
import { isMatchPending } from "./matchdays";

// Matchs des clubs suivis, pas une confirmation de présence du joueur au match.
export function homeBelgianMatches(matches = [], players = [], now = new Date(), limit = 5) {
  const nowMs = now.getTime();
  const byClub = new Map(players.filter((item) => item.player?.club_id).map((item) => [item.player.club_id, item]));
  return matches.filter((match) => sameLocalDay(match.kickoff, now) && !isMatchFinished(match) && isMatchPending(match, nowMs)
    && (isMatchLive(match) || Date.parse(match.kickoff) >= nowMs)
    && (byClub.has(match.home_club_id) || byClub.has(match.away_club_id)))
    .sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff))
    .map((match) => ({ match, item: byClub.get(match.home_club_id) || byClub.get(match.away_club_id) }))
    .slice(0, limit);
}

// Résultats récents distincts du programme du jour : ne pas les présenter comme
// des rencontres à venir et ne pas prétendre que le joueur a participé.
export function homeBelgianRecentResults(matches = [], players = [], now = new Date(), limit = 5) {
  const byClub = new Map(players.filter((item) => item.player?.club_id).map((item) => [item.player.club_id, item]));
  const nowMs = now.getTime();
  return matches.filter((match) => isMatchFinished(match) && Number.isFinite(Date.parse(match.kickoff))
    && Date.parse(match.kickoff) <= nowMs && Date.parse(match.kickoff) >= nowMs - 48 * 3600000
    && (byClub.has(match.home_club_id) || byClub.has(match.away_club_id)))
    .sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff))
    .slice(0, limit).map((match) => ({ match, item: byClub.get(match.home_club_id) || byClub.get(match.away_club_id) }));
}
