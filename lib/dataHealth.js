// Contrôles de public.data_health(), en clair pour l'administration. `alert` : visible sur
// le site ; `watch` : se règle d'habitude tout seul, à regarder si le nombre grimpe.
export const HEALTH_CHECKS = [
  { key: "live_stuck", level: "alert", title: "Matchs restés « en direct »", text: "Commencés depuis plus de quatre heures. À corriger dans Compétitions, Matchs." },
  { key: "overdue", level: "alert", title: "Matchs passés sans résultat", text: "La date est dépassée de six heures : reportés, ou résultat pas encore lu." },
  { key: "no_stats", level: "alert", title: "Matchs sans statistiques de joueurs", text: "Terminés depuis un jour et demi, dans une compétition où nous les recevons." },
  { key: "two_clubs", level: "alert", title: "Belges dans deux équipes premières", text: "Un départ n’a pas été enregistré. La fiche montre l’arrivée la plus récente." },
  { key: "twins", level: "alert", title: "Peut-être deux fiches pour un joueur", text: "Même nom, même date de naissance, même club. De vrais jumeaux restent ici." },
  { key: "no_lineups", level: "watch", title: "Matchs sans composition", text: "Le fournisseur ne l’avait pas au premier essai. Redemandée deux fois, automatiquement." },
  { key: "club_country", level: "watch", title: "Clubs sans pays", text: "Leurs Belges n’apparaissent ni en Belgique ni à l’étranger. Un club complété par passage." },
  { key: "copied_season", level: "watch", title: "Saisons passées à vérifier", text: "Le fournisseur a envoyé deux fois la même saison. L’ancienne est hors des totaux tant qu’elle n’a pas été recalculée depuis les feuilles de match." },
  { key: "no_club", level: "watch", title: "Belges sans club", text: "Sans contrat, ou club inconnu du fournisseur." },
];

export function dataHealthReport(rows) {
  if (!Array.isArray(rows)) return null;
  const found = Object.fromEntries(rows.map((row) => [row.check_key, row]));
  return HEALTH_CHECKS.map((check) => ({ ...check, total: Number(found[check.key]?.total) || 0, examples: found[check.key]?.examples || [] }));
}
