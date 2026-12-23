import siteConfig from "@/config/site";
import { absoluteUrl } from "@/lib/siteUrl";

// Mode d'emploi du site pour les assistants (llmstxt.org) : ce qu'on y trouve, où, et ce
// que veulent dire les chiffres. Texte fixe, aucune lecture de la base.
export const dynamic = "force-static";
export const revalidate = 86400;

const SECTIONS = [
  ["Football belge", [
    ["Pro League", "/competitions/pro-league", "classement, calendrier, résultats, buteurs et passeurs de la première division belge"],
    ["Challenger Pro League", "/competitions/challenger-pro-league", "la deuxième division belge"],
    ["Croky Cup", "/competitions/croky-cup", "la Coupe de Belgique"],
    ["Matchs", "/matchs", "calendrier et résultats"], ["Classements", "/classement", "tous les classements suivis"],
    ["Coefficient UEFA", "/coefficient-uefa", "place de la Belgique et points par saison"],
  ]],
  ["Joueurs belges", [
    ["Belges à l’étranger", "/belges-a-l-etranger", "clubs, matchs, buts, passes et minutes des Belges hors de Belgique"],
    ["Espoirs belges", "/espoirs-belges", "les Belges de 23 ans et moins, en Belgique comme à l’étranger"],
    ["Diables Rouges", "/diables-rouges", "matchs, sélection et classement FIFA, jeunes compris"],
    ["Tous les joueurs", "/joueurs", "annuaire ; chaque fiche contient un résumé, la saison en cours et le parcours"],
    ["Clubs", "/clubs", "effectif, matchs et statistiques de chaque club"],
  ]],
  ["Actualités et communauté", [["Actualités", "/actus", "articles de la rédaction"], ["Le Noyau", "/forum", "forum des supporters"]]],
];

export function llmsText() {
  const sections = SECTIONS.map(([title, links]) => `## ${title}\n\n${links.map(([name, path, text]) => `- [${name}](${absoluteUrl(path)}) : ${text}`).join("\n")}`);
  return `# ${siteConfig.name}

> ${siteConfig.description}

${siteConfig.name} est un site belge francophone consacré au football belge et aux joueurs belges dans le monde.

## Lire les chiffres

- Une saison va de juillet à juin : « 2026-2027 ».
- Sauf mention contraire, matchs, minutes, buts et passes décisives d’un joueur sont ceux de ses clubs, sélections nationales exclues.
- Les résultats et les statistiques sont mis à jour plusieurs fois par jour, les matchs en cours toutes les quelques minutes.
- « Dernier club connu » signifie que rien ne confirme encore le club actuel du joueur.
- Pour citer une donnée, indiquer ${siteConfig.name} et l’adresse de la page.

${sections.join("\n\n")}

## Plan du site

- [Sitemap](${absoluteUrl("/sitemap.xml")})
`;
}

export function GET() {
  return new Response(llmsText(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
