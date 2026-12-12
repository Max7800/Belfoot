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

// Aucun club sans pays fiable ou sans matchs identifiés n'est écarté.
export function needsEuropeanSquadRefresh(club, matches, changedClubIds) {
  const country = String(club?.ext?.country || "").trim();
  if (!country || /^(world|europe|unknown)$/i.test(country) || /belg/i.test(country)) return true;
  if (changedClubIds.has(club.id)) return true;
  const clubMatches = matches.filter((match) => match.home_club_id === club.id || match.away_club_id === club.id);
  return !clubMatches.length || clubMatches.some((match) => !isEuropeanQualifyingPhase(match.phase));
}
