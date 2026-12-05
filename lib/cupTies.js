import { isMatchFinished } from "./matchStatus";

export function collapseTwoLeggedTies(rows) {
  const ties = new Map();
  rows.forEach((match) => {
    const clubs = [match.home_club_id, match.away_club_id].filter(Boolean).sort();
    const key = clubs.length === 2 ? clubs.join(":") : match.id;
    const tie = ties.get(key) || [];
    tie.push(match);
    ties.set(key, tie);
  });
  return [...ties.values()].map((legs) => {
    const ordered = [...legs].sort((a, b) => new Date(a.kickoff || 0) - new Date(b.kickoff || 0));
    if (ordered.length === 1) return ordered[0];
    const first = ordered[0];
    const latest = ordered[ordered.length - 1];
    const scored = ordered.filter((leg) => isMatchFinished(leg) && leg.home_score != null && leg.away_score != null);
    const scoreFor = (clubId) => scored.length ? scored.reduce((total, leg) => total
      + Number(leg.home_club_id === clubId ? leg.home_score : leg.away_club_id === clubId ? leg.away_score : 0), 0) : null;
    return {
      ...latest,
      id: latest.id,
      home_club_id: first.home_club_id,
      away_club_id: first.away_club_id,
      home_score: scoreFor(first.home_club_id),
      away_score: scoreFor(first.away_club_id),
      status: ordered.every(isMatchFinished) ? "finished" : latest.status,
      legCount: ordered.length,
    };
  }).sort((a, b) => new Date(a.kickoff || 0) - new Date(b.kickoff || 0));
}

