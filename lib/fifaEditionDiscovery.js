// Identifiants confirmés dans le catalogue FIFA : ils ne sont pas ceux d'API-Football.
export const FIFA_EDITION_DISCOVERY_KEY = "football_fifa_edition_discovery";
export const FIFA_EDITION_TARGETS = [
  { id: "104", label: "Mondial U20", apiFootballId: "490" },
  { id: "17", label: "Coupe du monde", apiFootballId: "1" },
  { id: "102", label: "Mondial U17", apiFootballId: "587" },
  { id: "520", label: "Qualifications Coupe du monde", apiFootballId: null },
  { id: "10005", label: "Mondial des clubs", apiFootballId: "15" },
];

// Une source vide ou incomplète ne permet pas de conclure à l'absence d'édition.
export function parseFifaEditions(payload, target, now = Date.now()) {
  if (!Array.isArray(payload?.Results) || !payload.Results.length || payload.ContinuationToken || payload.ContinuationHash) throw new Error("Catalogue FIFA vide ou incomplet");
  const ids = new Set(), editions = [];
  for (const row of payload.Results) {
    if (String(row?.IdCompetition) !== target.id || !row?.IdSeason || ids.has(String(row.IdSeason))) throw new Error("Édition FIFA incorrecte ou dupliquée");
    ids.add(String(row.IdSeason));
    const start = Date.parse(row.StartDate || ""), end = Date.parse(row.EndDate || "");
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end < now - 30 * 86400000 || start > now + 4 * 366 * 86400000) continue;
    const name = row.Name?.find((item) => item?.Locale?.toLowerCase() === "en-gb")?.Description;
    if (!name) throw new Error("Nom de l'édition FIFA absent");
    editions.push({ id: String(row.IdSeason), name, start: row.StartDate, end: row.EndDate });
  }
  return editions.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
