// Métadonnées des pages publiques (titre d'onglet, description, aperçu de
// partage) construites côté serveur. Fonctions pures : les données sont lues
// par les layout.js de chaque route (lib/publicServerClient.js).
import siteConfig from "@/config/site";
import { buildMetadata } from "./seo";
import { frenchNationName } from "./frenchNations";
import { competitionPath } from "./competitionRoutes";
import { COMPETITION_SCOPE_BY_KEY, resolveCompetitionScope } from "./competitionScopes";
import { positionLabel } from "./positions";
import { forumDescriptionParagraphs } from "./forumQueries";

const join = (parts) => parts.filter(Boolean).join(" · ");
const noindex = { robots: { index: false, follow: false } };
// Fiche absente : jamais indexée. Base sans réponse (undefined) : la page existe sans
// doute, aucune consigne de retrait n'est donnée aux moteurs.
const missing = (value, title) => value === undefined ? buildMetadata() : { ...buildMetadata({ title }), ...noindex };

export function playerMetadata(player, club) {
  if (!player) return missing(player, "Joueur introuvable");
  const position = positionLabel(player.position);
  // Nationalités multiples (« RD Congo, Belgium ») : traduites une à une.
  const nationalities = String(player.nationality || "").split(/\s*,\s*/).filter(Boolean).map(frenchNationName).join(", ");
  const description = join([position, club?.name, nationalities]) || `Fiche de ${player.name}`;
  return buildMetadata({ title: `${player.name}${club?.name ? `, ${club.name}` : ""} : statistiques et parcours`, description: `${player.name} : ${description}. Statistiques, matchs et parcours.`, image: player.photo_url || null, path: `/players/${player.id}` });
}

export function clubMetadata(club) {
  if (!club) return missing(club, "Club introuvable");
  const country = frenchNationName(club.country);
  return buildMetadata({ title: `${club.name} : effectif, matchs et statistiques`, description: `${club.name}${country ? ` (${country})` : ""} : effectif, matchs, résultats et statistiques.`, image: club.logo_url || null, path: `/clubs/${club.id}` });
}

export function competitionMetadata(competition, season = null) {
  if (!competition) return missing(competition, "Compétition introuvable");
  const name = competition.header_title?.trim() || competition.name;
  const scope = COMPETITION_SCOPE_BY_KEY[resolveCompetitionScope(competition)]?.label;
  const metadata = buildMetadata({
    title: `${name}${season ? ` ${season}` : ""} : classement, résultats et calendrier`,
    description: `${name}${scope ? ` (${scope})` : ""} : classement, calendrier, résultats et statistiques${season ? ` de la saison ${season}` : ""}.`,
    image: competition.banner_url || competition.logo_url || null,
    path: competitionPath(competition),
  });
  // Compétition masquée : jamais indexée, même quand le site le sera.
  return competition.public_visible === false ? { ...metadata, ...noindex } : metadata;
}

export function competitionTransfersMetadata(competition) {
  if (!competition) return competitionMetadata(null);
  const name = competition.header_title?.trim() || competition.name;
  const metadata = buildMetadata({
    title: `Transferts · ${name}`,
    description: `${name} : arrivées et départs, club par club.`,
    image: competition.banner_url || competition.logo_url || null,
    path: `${competitionPath(competition)}/transferts`,
  });
  // Page sous une fiche de compétition : le modèle « … · Belfoot » ne descend pas jusqu'ici.
  const titled = { ...metadata, title: { absolute: `${metadata.title} · ${siteConfig.name}` } };
  return competition.public_visible === false ? { ...titled, ...noindex } : titled;
}

export function topicMetadata(topic) {
  if (!topic) return { ...buildMetadata({ title: "Sujet introuvable" }), ...noindex };
  return buildMetadata({ title: topic.title, description: `${topic.title} : la discussion des supporters sur Le Noyau, le forum de Belfoot.`, path: `/forum/${topic.id}` });
}

export function forumCategoryMetadata(category) {
  if (!category) return { ...buildMetadata({ title: "Catégorie introuvable" }), ...noindex };
  const description = forumDescriptionParagraphs(category.description)[0] || `${category.name} : les sujets du Noyau, le forum de Belfoot.`;
  return buildMetadata({ title: `${category.name} — Le Noyau`, description, path: `/forum/c/${encodeURIComponent(category.slug)}` });
}

export function matchMetadata(match, home, away, competition) {
  if (!match) return missing(match, "Match introuvable");
  const homeName = home?.name || "?";
  const awayName = away?.name || "?";
  const teams = `${homeName} – ${awayName}`;
  const finished = match.status === "finished" && match.home_score != null && match.away_score != null;
  const date = match.kickoff ? new Date(match.kickoff).toLocaleDateString("fr-BE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" }) : null;
  return buildMetadata({
    // « Gent 2-1 Club Brugge » une fois terminé, « Gent – Club Brugge » sinon.
    title: finished ? `${homeName} ${match.home_score}-${match.away_score} ${awayName}` : teams,
    description: join([competition?.name, date, finished ? `Score final ${match.home_score}-${match.away_score}` : null]) || teams,
    image: home?.logo_url || null,
    path: `/matchs/${match.id}`,
  });
}
