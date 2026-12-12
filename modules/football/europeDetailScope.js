// Les tours qualificatifs UEFA précèdent la phase principale. Une phase inconnue
// reste éligible : mieux vaut conserver des détails que masquer un match belge.
export function isEuropeanQualifyingPhase(phase) {
  return /qualifying round/i.test(String(phase || "")) || /^playoff round$/i.test(String(phase || "").trim());
}

export function needsEuropeanMatchDetails(match, clubsById) {
  if (!isEuropeanQualifyingPhase(match.phase)) return true;
  return [match.home_club_id, match.away_club_id].some((id) => {
    const country = clubsById[id]?.ext?.country;
    return !country || /^(world|europe|unknown)$/i.test(String(country).trim()) || /belg/i.test(country);
  });
}

export function optimizeEuropeanDetails(competition) {
  return competition?.provider === "apifootball" && ["3", "848"].includes(String(competition.external_id));
}

function protectedEuropeanClub(club, changedClubIds) {
  const country = String(club?.ext?.country || "").trim();
  return !country || /^(world|europe|unknown)$/i.test(country) || /belg/i.test(country) || changedClubIds.has(club.id);
}

// Aucun club sans pays fiable ou sans matchs identifiés n'est écarté.
export function needsEuropeanSquadRefresh(club, matches, changedClubIds) {
  if (protectedEuropeanClub(club, changedClubIds)) return true;
  const clubMatches = matches.filter((match) => match.home_club_id === club.id || match.away_club_id === club.id);
  return !clubMatches.length || clubMatches.some((match) => !isEuropeanQualifyingPhase(match.phase));
}

// Ne jamais figer un tour qualificatif encore en cours ou inconnu.
export function qualifyingMatchesSettledBefore(club, matches, baselineAt) {
  const baseline = Date.parse(baselineAt || "");
  const own = matches.filter((m) => m.home_club_id === club.id || m.away_club_id === club.id);
  return Number.isFinite(baseline) && own.length > 0 && own.every((m) =>
    isEuropeanQualifyingPhase(m.phase) && m.status === "finished" && Number.isFinite(Date.parse(m.kickoff || "")) && Date.parse(m.kickoff) < baseline - 86400000);
}

// Le dernier lot doit explicitement attester la fin du cycle, dans la même saison.
export function confirmedCompletedSquadCycle(row) {
  const match = String(row?.detail || "").match(/clubs\s+(\d+)\/(\d+)/i);
  return Boolean(match && Number(match[1]) > 0 && Number(match[1]) === Number(match[2]));
}

export const EUROPEAN_MAIN_SWEEP_INTERVAL_MS = 28 * 86400000;

export function europeanSquadCoverageSince(club, matches, changedClubs, baselineAt, incrementalMain) {
  const baseline = Date.parse(baselineAt || "");
  if (!Number.isFinite(baseline) || protectedEuropeanClub(club, changedClubs)) return null;

  const own = matches.filter((m) => m.home_club_id === club.id || m.away_club_id === club.id);
  if (!own.length) return null;
  if (own.every((m) => isEuropeanQualifyingPhase(m.phase))) {
    return qualifyingMatchesSettledBefore(club, own, baselineAt) ? baseline : null;
  }

  if (!incrementalMain || own.some((m) => !m.phase || !["finished", "scheduled"].includes(m.status))) return null;
  const finished = own.filter((m) => m.status === "finished").map((m) => Date.parse(m.kickoff || ""));
  if (!finished.length || finished.some((at) => !Number.isFinite(at))) return null;
  return Math.max(baseline, Math.max(...finished) + 86400000);
}

export function europeanResultSnapshot(matches) {
  return Object.fromEntries(matches.map((m) => [
    m.id, [m.kickoff, m.home_club_id ?? null, m.away_club_id ?? null, m.home_score ?? null, m.away_score ?? null, m.phase ?? null],
  ]));
}

export function europeanCorrectedClubs(before, after, windowStart) {
  const clubs = new Set();
  for (const [matchId, previous] of Object.entries(before || {})) {
    const current = after[matchId];
    if (current && JSON.stringify(previous) === JSON.stringify(current)) continue;
    if (!current && Date.parse(previous[0]) < Date.parse(windowStart)) continue;
    for (const id of [previous[1], previous[2], current?.[1], current?.[2]]) if (id) clubs.add(id);
  }
  return [...clubs];
}
