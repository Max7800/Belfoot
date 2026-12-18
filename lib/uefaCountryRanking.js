export const UEFA_RANKING_STATE = "football_uefa_rankings_auto";
export const UEFA_RANKING_PATH = "/coefficient-uefa";

const pointsFormat = new Intl.NumberFormat("fr-BE", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const countries = new Intl.DisplayNames("fr-BE", { type: "region" });
const britishCountries = { "GB-ENG": "Angleterre", "GB-SCT": "Écosse", "GB-NIR": "Irlande du Nord", "GB-WLS": "Pays de Galles" };
const britishFlags = { "GB-ENG": "gbeng", "GB-SCT": "gbsct", "GB-WLS": "gbwls" };

export function uefaCountryName(code) {
  return britishCountries[code] || countries.of(code);
}

export function uefaCountryFlag(code) {
  if (code === "GB-NIR") return "🇬🇧";
  const flag = britishFlags[code];
  if (flag) return String.fromCodePoint(0x1f3f4, ...[...flag].map((letter) => 0xe0000 + letter.charCodeAt(0)), 0xe007f);
  return String.fromCodePoint(...[...code].map((letter) => 127397 + letter.charCodeAt(0)));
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
