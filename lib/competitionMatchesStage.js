// Charge le calendrier avant les effectifs et statistiques de la saison.
// Une navigation entre deux lectures ne doit jamais publier l'ancienne saison.
export async function loadCompetitionMatchesStage({ loadMatches, loadClubs, isCurrent, onReady }) {
  const matches = await loadMatches();
  if (!isCurrent()) return null;
  const clubs = await loadClubs(matches);
  if (!isCurrent()) return null;
  onReady({ matches, clubs });
  return { matches, clubs };
}

// Les onglets fondés sur les matchs peuvent être affichés avant les statistiques.
export function competitionTabLoading({ tab, seasonLoading, matchesReady, dataError }) {
  const matchDependent = ["overview", "matchs", "classement", "clubs"].includes(tab);
  return {
    showLoader: (seasonLoading && (!matchDependent || !matchesReady)) || (matchDependent && !matchesReady && !dataError),
    showMatchData: matchDependent && matchesReady,
  };
}
// Ne jamais charger tous les matchs pendant que les saisons de cette
// compétition sont encore en cours de lecture.
export function canLoadCompetitionSeason({ competitionId, seasonsReadyFor, seasons, activeSeason }) {
  return Boolean(competitionId && seasonsReadyFor === competitionId && (!seasons.length || activeSeason));
}
