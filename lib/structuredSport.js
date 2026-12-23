// Données structurées (schema.org) des fiches. Uniquement des faits affichés sur la page.
import { absoluteUrl } from "./siteUrl";
import { nationalityList } from "./playerIdentity";
import { frenchNationName } from "./frenchNations";

const context = "https://schema.org";
const team = (club) => club?.name ? { "@type": "SportsTeam", name: club.name, sport: "Football", ...(club.id && { url: absoluteUrl(`/clubs/${club.id}`) }), ...(club.logo_url && { logo: club.logo_url }) } : undefined;

export function playerStructuredData(player) {
  const nationality = nationalityList(player.nationality).map((name) => ({ "@type": "Country", name: frenchNationName(name) }));
  return { "@context": context, "@type": "Person", name: player.name, url: absoluteUrl(`/players/${player.id}`), jobTitle: "Footballeur",
    image: player.photo_url || undefined, nationality: nationality.length ? nationality : undefined, affiliation: team(player.club) };
}

export const clubStructuredData = (club) => ({ "@context": context, ...team(club) });

export function matchStructuredData({ match, home, away }) {
  if (!match.kickoff || !home?.name || !away?.name) return null;
  const status = { postponed: "EventPostponed", cancelled: "EventCancelled" }[match.status] || "EventScheduled";
  return { "@context": context, "@type": "SportsEvent", name: `${home.name} – ${away.name}`, url: absoluteUrl(`/matchs/${match.id}`), sport: "Football",
    startDate: new Date(match.kickoff).toISOString(), eventStatus: `${context}/${status}`, homeTeam: team(home), awayTeam: team(away) };
}
