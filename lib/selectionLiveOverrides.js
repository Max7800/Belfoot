// Un maintien explicite, borné dans le temps, complète le suivi automatique
// des sélections. Une date absente, invalide ou expirée n'active rien.
export function pinnedSelectionCompetitions(settings, now = Date.now()) {
  const overrides = settings?.football_live_competition_until;
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) return new Set();
  return new Set(Object.entries(overrides).filter(([id, until]) => {
    const expires = typeof until === "string" ? Date.parse(until) : NaN;
    return Boolean(id) && Number.isFinite(expires) && expires > now;
  }).map(([id]) => id));
}
