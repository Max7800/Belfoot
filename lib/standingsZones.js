export function normalizeZones(zones) {
  if (!Array.isArray(zones)) return [];
  return zones.filter((zone) => {
    const from = Number(zone?.from); const to = Number(zone?.to);
    return Number.isFinite(from) && Number.isFinite(to) && from > 0 && to >= from;
  }).map((zone) => ({ ...zone, from: Number(zone.from), to: Number(zone.to) }));
}

// null ou absence : configuration encore héritée sur la phase principale.
// Un objet, même vide, est une configuration explicite propre à la saison.
export function zonesForPhase(competition, season, phase, primaryPhase) {
  if (season && season.zones_by_phase != null) {
    const configured = season.zones_by_phase && typeof season.zones_by_phase === "object" && !Array.isArray(season.zones_by_phase)
      ? season.zones_by_phase[phase]
      : null;
    return normalizeZones(configured);
  }
  return phase === primaryPhase ? normalizeZones(competition?.zones) : [];
}

export function zoneAt(zones, position) {
  return normalizeZones(zones).find((zone) => position >= zone.from && position <= zone.to);
}

// Légende : une entrée par libellé (deux zones « Relégable » — barrage et
// descente directe — s'affichaient deux fois). Première couleur conservée.
export function legendZones(zones) {
  const seen = new Set();
  return normalizeZones(zones).filter((zone) => {
    const key = String(zone.label || "").trim().toLocaleLowerCase("fr");
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
