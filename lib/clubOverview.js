import { matchStatusMeta } from "./matchStatus";

// Un aperçu ne doit pas annoncer comme prochain un match passé ou reporté.
export function nextClubFixture(matches = [], now = Date.now()) {
  return matches.filter((match) => {
    const kickoff = Date.parse(match.kickoff || "");
    return Number.isFinite(kickoff) && kickoff >= now && matchStatusMeta(match).key === "scheduled";
  }).sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff))[0] || null;
}

/** Une saison de club peut comprendre plusieurs compétitions aux identifiants distincts. */
export function selectClubSeasonMatches(matches = [], seasons = [], { requestedYear = 0, contextYear = 0, selectedSeasonId = null } = {}) {
  const year = Number(requestedYear) || Number(contextYear);
  if (!year) return [...matches];
  const seasonIds = new Set(seasons.filter((season) => Number((String(season.label || "").match(/\d{4}/) || [0])[0]) === year).map((season) => season.id));
  if (selectedSeasonId && (!contextYear || Number(contextYear) === year)) seasonIds.add(selectedSeasonId);
  return matches.filter((match) => match.season_id && seasonIds.has(match.season_id));
}
