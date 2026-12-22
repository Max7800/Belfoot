// Nom officiel complet (« Karim Exemple ») et nom du fournisseur (« K. Exemple ») :
// une compatibilité, jamais une preuve d'identité à elle seule.
export const normalizePersonName = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Prénom complet lu sur les feuilles de match (« Kyriani Sabbe » pour « K. Sabbe »). Le
// nom de famille reste celui de la fiche ; deux prénoms différents : on garde l'initiale.
export function withFirstName(playerName, sheetNames = []) {
  const parts = /^(\p{L})\.\s+(\S.*)$/u.exec(String(playerName || "").trim());
  if (!parts) return playerName;
  const names = sheetNames.filter((name) => /^\p{L}[\p{L}'’-]+\s+\S/u.test(name || "") && compatiblePersonNames(name, playerName));
  const first = [...new Map(names.map((name) => [normalizePersonName(name.split(/\s+/)[0]), name.split(/\s+/)[0]])).values()];
  return first.length === 1 ? `${first[0]} ${parts[2]}` : playerName;
}

export function compatiblePersonNames(officialValue, playerValue) {
  const official = normalizePersonName(officialValue).split(" ");
  const player = normalizePersonName(playerValue).split(" ");
  const given = player[0] || "";
  const officialGiven = official[0] || "";
  // Une initiale reste compatible avec le prénom complet, mais deux
  // prénoms complets différents ne doivent jamais être rapprochés.
  if (!(given.length === 1 ? given === officialGiven[0] : given === officialGiven)) return false;
  const officialFamily = official.slice(1);
  const playerFamily = player.slice(1);
  // Un fournisseur peut omettre la fin d'un nom composé. Les mots
  // conservés doivent former le même préfixe complet, jamais une
  // simple sous-chaîne.
  const [short, long] = officialFamily.length <= playerFamily.length ? [officialFamily, playerFamily] : [playerFamily, officialFamily];
  return player.at(-1) === official.at(-1) || (short.length > 0 && short.every((part, i) => part.length >= 3 && part === long[i]));
}
