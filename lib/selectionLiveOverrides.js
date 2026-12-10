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

// Préparer un réglage explicite ; seule une compétition internationale connue
// peut être maintenue. La limite évite une activation oubliée à durée infinie.
export function prepareSelectionLivePin(existing, competitions, id, until, now = Date.now()) {
  const competition = (competitions || []).find((item) => item.id === id && item.competition_scope === "international" && item.provider);
  if (!competition) throw new Error("Choisis une compétition internationale disposant d’un fournisseur.");
  const end = typeof until === "string" ? Date.parse(until) : NaN;
  if (!Number.isFinite(end) || end <= now || end > now + 31 * 86400000) throw new Error("Choisis une date future située dans les 31 prochains jours.");
  const pins = existing && typeof existing === "object" && !Array.isArray(existing) ? existing : {};
  return { ...pins, [id]: new Date(end).toISOString() };
}

export function removeSelectionLivePin(existing, id) {
  const pins = existing && typeof existing === "object" && !Array.isArray(existing) ? existing : {};
  return Object.fromEntries(Object.entries(pins).filter(([key]) => key !== id));
}
