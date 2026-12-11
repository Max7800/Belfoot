import { isMatchLive, isMatchOver } from "./matchStatus";
import { isMatchPending } from "./matchdays";

// Limiter les cartes au tour choisi ; un direct ne doit pas figurer deux fois.
export function knockoutOverview(matches = [], now = Date.now(), prioritize = (rows) => rows) {
  const live = matches.filter((match) => isMatchLive(match) && !isMatchOver(match, now) && isMatchPending(match, now));
  const finished = matches.filter((match) => isMatchOver(match, now)).sort((a, b) => Date.parse(b.kickoff || 0) - Date.parse(a.kickoff || 0));
  const upcoming = matches.filter((match) => !isMatchLive(match) && isMatchPending(match, now)).sort((a, b) => (Date.parse(a.kickoff || "") || Infinity) - (Date.parse(b.kickoff || "") || Infinity));
  return { live, results: prioritize([...live, ...finished]).slice(0, 10), upcoming: prioritize(upcoming).slice(0, 10) };
}
