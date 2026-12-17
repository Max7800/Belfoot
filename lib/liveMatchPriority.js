import { isBelgianClubMatch } from "./belgianMatchPriority";
import { isEuropeanClubCompetition } from "./competitionType";

function isBelgiumTeam(club) {
  const name = String(club?.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  return Boolean(club?.national_followed && club?.national_category === "senior")
    || ["belgique", "belgium", "belgie"].includes(name);
}

// Calculer la mise en avant avant la limite de l'accueil et avant le filtre du direct.
export function orderLiveMatches(matches, competitions, clubs, followedClubs) {
  return matches.map((match) => {
    const competition = competitions[match.competition_id];
    const home = match.home_club_id;
    const away = match.away_club_id;
    const belgianClubMatch = isEuropeanClubCompetition(competition) && isBelgianClubMatch(match, clubs);
    const highlighted = belgianClubMatch || isBelgiumTeam(clubs[home]) || isBelgiumTeam(clubs[away])
      || (competition?.competition_scope !== "belgique" && (followedClubs.has(home) || followedClubs.has(away)));
    return { match, belgianClubMatch, highlighted };
  }).sort((a, b) => Number(b.belgianClubMatch) - Number(a.belgianClubMatch)
    || Number(b.highlighted) - Number(a.highlighted) || new Date(a.match.kickoff || 0) - new Date(b.match.kickoff || 0));
}
