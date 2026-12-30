// =============================================================================
//  IDENTITÉ DU SITE — SITE FOOT (fork du socle). À ajuster : nom, domaine, accent.
// =============================================================================
export const siteConfig = {
  name: "Belfoot",
  shortName: "Belfoot",
  // Adresse du site : lib/siteUrl.js (fournie par Vercel, aucun domaine en dur).
  domain: "belfoot.com",
  // Ouverture à Google par étapes (lib/seoStages.js) : 0 fermé, 1 accueil et articles,
  // 2 compétitions, 3 joueurs, 4 tout. Une étape à la fois, après mesure du calcul et des
  // quotas. L'étape 1 attend les mentions légales et le quota Supabase reparti.
  seo: { stage: 0 },
  description: "L’actualité du football belge : Pro League, Challenger Pro League, Croky Cup, Diables Rouges, espoirs et Belges à l’étranger, avec scores, classements et statistiques.",
  locale: "fr",

  locales: ["fr", "nl", "en"],     // fr par défaut ; nl/en à brancher plus tard
  defaultLocale: "fr",

  socials: { instagram: "", facebook: "", youtube: "", twitch: "", x: "" },

  nav: [
    { label: "Accueil", to: "/" },
    { label: "Actus", to: "/actus" },
    { label: "Proposer", to: "/proposer" },
    // Matchs / Classement sont fournis automatiquement par le module football.
  ],

  theme: {
    accent: "#E30613",             // rouge (placeholder) — à ajuster
    defaultMode: "dark",
    allowVisitorSwitch: true,
  },

  auth: { providers: ["google", "discord", "twitch"], email: true },

  flags: { comments: true },

  modules: { auth: true, search: true, contact: true },
};

export default siteConfig;
