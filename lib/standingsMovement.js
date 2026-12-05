import { computeStandings } from "./standings";
import { rankBelgianStandings } from "./belgianStandings";

// Compare au classement établi avant la dernière journée ayant un résultat.
// Si les journées ne sont pas numérotées ou si l'équipe n'existait pas encore
// au classement, il n'y a pas de comparaison suffisamment fiable.
export function standingsMovement(finishedMatches = [], standings = [], competition, season, phase) {
  if (!finishedMatches.length || finishedMatches.some((match) => !Number.isInteger(match.round_number) || match.round_number < 1)) return null;
  const latestRound = Math.max(...finishedMatches.map((match) => match.round_number));
  const previousMatches = finishedMatches.filter((match) => match.round_number < latestRound);
  if (!previousMatches.length) return null;
  const previous = rankBelgianStandings(computeStandings(previousMatches), previousMatches, competition, season, phase);
  const previousPositions = new Map(previous.map((row, index) => [row.club, index + 1]));
  const changes = {};
  standings.forEach((row, index) => {
    const old = previousPositions.get(row.club);
    if (old != null) changes[row.club] = old - (index + 1);
  });
  return { round: latestRound, changes };
}
