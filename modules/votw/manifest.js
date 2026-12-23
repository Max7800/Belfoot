// Activé plus tard (une fois football alimenté). Déclaré ici pour figer le design.
const votw = {
  key: "votw",
  label: "Onze & avant-match",
  icon: "star",
  enabled: true, requires: ["football"],
  // Retiré des menus le 23/12/2026 à la demande de Max ; la page /onze reste ouverte.
  nav: [],
  adminPanels: [{ key: "votw-sessions", label: "Onze & avant-match" }],
  migrations: ["0001_init.sql", "0002_session_competition.sql", "0003_vote_integrity.sql", "0004_pre_match_lineups.sql"],
};
export default votw;
