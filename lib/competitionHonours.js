// Marc Andries, RSSSF, Belgium - List of Champions:
// https://www.rsssf.org/tablesb/belgchamp.html (consulté le 04/12/2026).
// Les noms historiques sont conservés sans rattacher les clubs disparus à leurs successeurs.
// Année de fin de saison ; cet historique ne crée pas de saisons complètes en base.
const PRO_LEAGUE_CHAMPIONS = [
  "RWDM", "Club Bruges", "Club Bruges", "Club Bruges", "SK Beveren", "Club Bruges",
  "Anderlecht", "Standard de Liège", "Standard de Liège", "SK Beveren", "Anderlecht", "Anderlecht", "Anderlecht", "Club Bruges", "KV Malines", "Club Bruges",
  "Anderlecht", "Club Bruges", "Anderlecht", "Anderlecht", "Anderlecht", "Club Bruges", "Lierse SK", "Club Bruges", "Genk", "Anderlecht",
  "Anderlecht", "Genk", "Club Bruges", "Anderlecht", "Club Bruges", "Anderlecht", "Anderlecht", "Standard de Liège", "Standard de Liège", "Anderlecht",
  "Genk", "Anderlecht", "Anderlecht", "Anderlecht", "La Gantoise", "Club Bruges", "Anderlecht", "Club Bruges", "Genk", "Club Bruges",
  "Club Bruges", "Club Bruges", "Antwerp", "Club Bruges", "Union Saint-Gilloise", "Club Bruges",
];

export function competitionHonours(competition) {
  if (competition?.id !== "72bd27e6-04d2-4aa9-b6d7-622efbdb611f") return null;
  const editions = PRO_LEAGUE_CHAMPIONS.map((winner, index) => {
    const endYear = 1975 + index;
    return { endYear, season: `${endYear - 1}-${endYear}`, winner };
  }).reverse();
  const totals = new Map();
  for (const edition of editions) totals.set(edition.winner, (totals.get(edition.winner) || 0) + 1);
  const ranking = [...totals].map(([winner, titles]) => ({ winner, titles }))
    .sort((a, b) => b.titles - a.titles || a.winner.localeCompare(b.winner, "fr"));
  return { editions, ranking, source: "https://www.rsssf.org/tablesb/belgchamp.html" };
}
