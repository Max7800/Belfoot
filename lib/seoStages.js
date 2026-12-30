import siteConfig from "@/config/site";

// Ouverture à Google par étapes (siteConfig.seo.stage). Chaque étape garde les précédentes.
//   0 fermé ; 1 accueil et articles ; 2 grandes pages et compétitions ; 3 joueurs ;
//   4 clubs, matchs et forum : tout est ouvert.
// Une partie encore fermée est interdite d'exploration, et pas seulement « noindex » : un
// robot qui vient lire « noindex » sur 1 000 fiches les fait toutes calculer.
export const LAST_STAGE = 4;
const SECTION_STAGE = { actualites: 1, pages: 2, competitions: 2, joueurs: 3, clubs: 4, forum: 4 };
const PATH_STAGE = [
  ["/competitions", 2], ["/classement", 2], ["/coefficient-uefa", 2], ["/diables-rouges", 2], ["/belges-a-l-etranger", 2], ["/espoirs-belges", 2], ["/direct", 2],
  ["/joueurs", 3], ["/players/", 3],
  ["/clubs", 4], ["/matchs", 4], ["/forum", 4],
];

export function seoStage(config = siteConfig) {
  const stage = Number(config.seo?.stage);
  return Number.isInteger(stage) ? Math.min(LAST_STAGE, Math.max(0, stage)) : 0;
}

export const isIndexable = (stage = seoStage()) => stage > 0;
export const openSections = (sections, stage = seoStage()) => sections.filter((section) => (SECTION_STAGE[section] ?? LAST_STAGE) <= stage);
export const closedPaths = (stage = seoStage()) => stage ? PATH_STAGE.filter(([, opens]) => opens > stage).map(([path]) => path) : [];
