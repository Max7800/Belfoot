// Maillage des fiches, tiré de l'annuaire partagé : aucune lecture de plus.
const toLink = ({ id, name }) => ({ href: `/players/${id}`, label: name });

export function playersOfClub(directory, clubId, { except = null, limit = 40 } = {}) {
  if (!clubId) return [];
  return (directory?.players || []).filter((player) => player.club?.id === clubId && player.id !== except).slice(0, limit).map(toLink);
}
