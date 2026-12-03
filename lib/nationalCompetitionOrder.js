import { isKnockoutPhase } from "./competitionType";
import { phaseLabel } from "./phaseLabels";

// Libellé de la phase du match réellement affiché, sans déduire une qualification.
export function nationalFeaturedKnockoutStage(match) {
  const phase = [match?.phase, match?.round_raw].find((value) => value && isKnockoutPhase(value));
  return phase ? phaseLabel(phase) : null;
}

// Reprendre uniquement le même tour de la même édition ; afficher au plus un
// match par affiche quand une confrontation comporte plusieurs manches.
export function nationalStageFixtures(stageMatch, matches = [], teamId = null, now = Date.now(), limit = 4) {
  if (!stageMatch?.competition_id || !stageMatch?.season_id) return [];
  const field = isKnockoutPhase(stageMatch.phase) ? "phase" : isKnockoutPhase(stageMatch.round_raw) ? "round_raw" : null;
  if (!field) return [];
  const candidates = matches.filter((match) => match?.id && match.competition_id === stageMatch.competition_id && match.season_id === stageMatch.season_id && match[field] === stageMatch[field] && match.home_club_id && match.away_club_id);
  const distance = (match) => {
    const time = Date.parse(match.kickoff || "");
    return Number.isFinite(time) ? Math.abs(time - now) : Infinity;
  };
  candidates.sort((a, b) => Number(a.id !== stageMatch.id) - Number(b.id !== stageMatch.id) || distance(a) - distance(b) || String(a.id).localeCompare(String(b.id)));
  const pairs = new Set(), unique = [];
  for (const match of candidates) {
    const pair = [match.home_club_id, match.away_club_id].sort().join(":");
    if (!pairs.has(pair)) { pairs.add(pair); unique.push(match); }
  }
  return unique.sort((a, b) => Number(b.home_club_id === teamId || b.away_club_id === teamId) - Number(a.home_club_id === teamId || a.away_club_id === teamId) || distance(a) - distance(b)).slice(0, limit);
}

// Un prochain tour confirmé dans la même édition prend le relais du groupe ;
// un amical ou une autre édition ne remplace jamais le contexte affiché.
export function nationalStageMatch(featured, upcoming = []) {
  if (!featured || featured.status !== "finished") return featured || null;
  const next = upcoming.find((match) => match.competition_id && match.season_id && match.competition_id === featured.competition_id && match.season_id === featured.season_id);
  return next && nationalFeaturedKnockoutStage(next) ? next : featured;
}

// Proximité du rassemblement : on privilégie une compétition active ou imminente,
// puis la dernière jouée. Le classement ne dépend pas de l'ordre d'arrivée SQL.
export function competitionRecency(matches = [], now = Date.now()) {
  const dates = matches.map((match) => Date.parse(match.kickoff || "")).filter(Number.isFinite);
  const past = dates.filter((date) => date <= now).sort((a, b) => b - a)[0] ?? null;
  const future = dates.filter((date) => date > now).sort((a, b) => a - b)[0] ?? null;
  const active = (past !== null && now - past <= 21 * 86400000) || (future !== null && future - now <= 21 * 86400000);
  return { active, past, future };
}

export function sortNationalCompetitions(tables = [], now = Date.now()) {
  return [...tables].sort((a, b) => {
    const x = competitionRecency(a.matches, now); const y = competitionRecency(b.matches, now);
    if (x.active !== y.active) return x.active ? -1 : 1;
    if (x.active && y.active) {
      const dx = Math.min(x.past === null ? Infinity : now - x.past, x.future === null ? Infinity : x.future - now);
      const dy = Math.min(y.past === null ? Infinity : now - y.past, y.future === null ? Infinity : y.future - now);
      if (dx !== dy) return dx - dy;
    }
    return (y.past ?? -Infinity) - (x.past ?? -Infinity) || (x.future ?? Infinity) - (y.future ?? Infinity) || String(a.compId).localeCompare(String(b.compId));
  });
}

// La compétition du dernier résultat apparaît d'abord si elle possède un groupe.
export function prioritizeResultCompetition(tables = [], competitionId, now = Date.now()) {
  const ordered = sortNationalCompetitions(tables, now);
  const index = ordered.findIndex((table) => table.compId === competitionId);
  if (index > 0) ordered.unshift(ordered.splice(index, 1)[0]);
  return ordered;
}

// Le match affiché détermine l'édition à lire, même si une édition ultérieure
// possède déjà des rencontres au calendrier.
export function nationalStandingSeason(matches = [], featuredMatch) {
  if (featuredMatch?.competition_id && featuredMatch.season_id && matches.some((match) =>
    match.competition_id === featuredMatch.competition_id && match.season_id === featuredMatch.season_id)) {
    return featuredMatch.season_id;
  }
  return [...matches].filter((match) => match.season_id && Number.isFinite(Date.parse(match.kickoff || "")))
    .sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff))[0]?.season_id ?? null;
}

export function orderNationalStandings(tables = [], featuredMatch, now = Date.now()) {
  const ordered = sortNationalCompetitions(tables, now);
  const index = featuredMatch?.competition_id && featuredMatch?.season_id
    ? ordered.findIndex((table) => table.compId === featuredMatch.competition_id && table.seasonId === featuredMatch.season_id)
    : -1;
  if (index > 0) ordered.unshift(ordered.splice(index, 1)[0]);
  return { tables: ordered, matchesFeatured: index >= 0 };
}
