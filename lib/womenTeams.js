// Le fournisseur termine le nom des équipes féminines par « W » (« Como 1907 W »).
// Leurs championnats ne sont pas suivis pour le moment (décision de Max, 01/01/2027).
export const isWomenTeam = (club) => /\sW$/.test(String(club?.name || "").trim());
