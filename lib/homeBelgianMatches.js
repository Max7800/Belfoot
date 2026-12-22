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

// Matchs en cours ou à venir des clubs suivis, avec tous les Belges concernés.
export function homeBelgianUpcoming(matches = [], players = [], now = new Date(), limit = 4) {
  const nowMs = now.getTime();
  const byClub = new Map();
  for (const item of players) if (item.player?.club_id) byClub.set(item.player.club_id, [...(byClub.get(item.player.club_id) || []), item]);
  return matches.filter((match) => !isMatchFinished(match) && isMatchPending(match, nowMs) && (isMatchLive(match) || Date.parse(match.kickoff) >= nowMs))
    .map((match) => ({ match, players: [...(byClub.get(match.home_club_id) || []), ...(byClub.get(match.away_club_id) || [])].map((item) => item.player) }))
    .filter((row) => row.players.length)
    .sort((a, b) => Date.parse(a.match.kickoff) - Date.parse(b.match.kickoff))
    .slice(0, limit);
}
