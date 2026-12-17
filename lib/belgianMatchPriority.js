export const isBelgianClubCountry = (value) => ["belgium", "belgique", "belgië"].includes(String(value || "").trim().toLowerCase());

export function isBelgianClub(club) {
  return club?.team_type !== "national" && isBelgianClubCountry(club?.country ?? club?.ext?.country);
}

export function isBelgianClubMatch(match, clubs = {}) {
  return [match?.home_club_id, match?.away_club_id].some((id) => isBelgianClub(clubs[id]));
}

// Conserver l'ordre chronologique d'origine à l'intérieur de chaque groupe.
export function prioritizeBelgianMatches(matches = [], clubs = {}, enabled = true) {
  if (!enabled) return [...matches];
  const belgian = [], other = [];
  for (const match of matches) (isBelgianClubMatch(match, clubs) ? belgian : other).push(match);
  return [...belgian, ...other];
}
