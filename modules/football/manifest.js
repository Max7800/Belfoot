// Manifeste (données pures) — le shell lit ça pour la nav + les panneaux admin.
const football = {
  key: "football",
  label: "Football",
  icon: "trophy",
  enabled: true,
  nav: [
    { label: "Compétitions", to: "/competitions" },
    { label: "Diables", to: "/diables-rouges" },
    { label: "À l’étranger", to: "/belges-a-l-etranger" },
    { label: "Espoirs", to: "/espoirs-belges" },
    // Matchs / Classement sont des onglets internes à Compétitions.
  ],
  adminPanels: [
    { key: "football-clubs", label: "Clubs" },
    { key: "football-matches", label: "Matchs" },
  ],
};
export default football;
