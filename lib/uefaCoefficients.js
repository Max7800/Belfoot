export const UEFA_COEFFICIENTS_PATH = "/competitions/coefficient-uefa";
export const UEFA_COEFFICIENTS_SOURCE = "https://www.uefa.com/nationalassociations/uefarankings/country/";
export const UEFA_COEFFICIENTS_KEY = "football_uefa_coefficients_auto";
export const UEFA_COEFFICIENTS_ENABLED = "football_uefa_coefficients_enabled";
export const UEFA_ASSOCIATION_COUNT = 55;

const pointsFormat = new Intl.NumberFormat("fr-BE", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

export function formatCoefficient(points) {
  return Number.isFinite(points) ? pointsFormat.format(points) : "—";
}

export function storedUefaCoefficients(settings) {
  const snapshot = settings?.[UEFA_COEFFICIENTS_KEY];
  if (!Array.isArray(snapshot?.entries) || snapshot.entries.length !== UEFA_ASSOCIATION_COUNT ||
      !Array.isArray(snapshot.seasons) || snapshot.seasons.length !== 5 ||
      !Number.isInteger(snapshot.seasonYear) || !Number.isFinite(Date.parse(snapshot.publishedAt)) ||
      !snapshot.entries.some((entry) => entry?.code === "BEL")) return null;
  return snapshot;
}
