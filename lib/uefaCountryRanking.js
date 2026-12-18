export const UEFA_RANKING_STATE = "football_uefa_rankings_auto";
export const UEFA_RANKING_PATH = "/coefficient-uefa";

const pointsFormat = new Intl.NumberFormat("fr-BE", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const countries = new Intl.DisplayNames("fr-BE", { type: "region" });
const britishCountries = { "GB-ENG": "Angleterre", "GB-SCT": "Écosse", "GB-NIR": "Irlande du Nord", "GB-WLS": "Pays de Galles" };

export function uefaCountryName(code) {
  return britishCountries[code] || countries.of(code);
}

// Les coefficients sont stockés en millièmes pour conserver la précision publiée.
export function formatUefaPoints(value) {
  return pointsFormat.format(value / 1000);
}

export function uefaBelgiumEntry(snapshot) {
  return snapshot?.entries?.find?.(({ code }) => code === "BE") || null;
}

export function uefaCountryRankingSource(year) {
  return `https://kassiesa.net/uefa/data/method5/crank${year}.html`;
}
