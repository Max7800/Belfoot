import { frenchClubName } from "./frenchClubs";

// Équipe première et réserve d'un même club (Genk / Jong Genk). parent_club_id n'est
// renseigné que pour Club NXT (22/12/2026) : le nom complète, avec les réserves qui
// ne portent pas celui de leur club.
const RESERVES = { "club nxt": "club bruges", "rsca futures": "anderlecht", "sl16 fc": "standard liege" };
const ALIASES = {
  gent: "gantoise", bruges: "club bruges", "club brugge": "club bruges", mechelen: "malines", kortrijk: "courtrai",
  "lommel united": "lommel", "psv eindhoven": "psv", "ajax amsterdam": "ajax", barcelone: "barcelona",
};
const GENERIC = new Set(["r", "k", "kv", "fc", "kaa", "krc", "rsc", "kvc", "ksk", "sk", "sv", "vfb", "afc", "de", "du", "la", "pays", "sporting"]);
const RESERVE_WORDS = /\b(jong|ii|iii|b|u\s?\d{2})\b/g;

export function clubFamilyName(name) {
  const plain = frenchClubName(String(name || "").replace(/\s*\([A-Z]{3}\)\s*$/, "")).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\./g, "").replace(/[^a-z0-9]+/g, " ").replace(/\bst\b/g, "saint").trim();
  if (RESERVES[plain]) return RESERVES[plain];
  const base = plain.replace(RESERVE_WORDS, " ").split(" ").filter((word) => word && !GENERIC.has(word)).join(" ");
  return ALIASES[base] || base || plain;
}

export function sameClubFamily(a, b) {
  if (!a || !b || a.team_type === "national" || b.team_type === "national") return false;
  if (a.id && a.id === b.id) return true;
  if (a.id && (a.parent_club_id === b.id || b.parent_club_id === a.id)) return true;
  const name = clubFamilyName(a.name);
  return Boolean(name) && name === clubFamilyName(b.name);
}
