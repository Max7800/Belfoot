// Représenter une sélection ne prouve pas une convocation pour la rencontre.
export function clubMatchConcernsPlayer(item, match) {
  return Boolean(item?.club?.id && [match?.home_club_id, match?.away_club_id].includes(item.club.id));
}
