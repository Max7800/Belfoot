import { buildAbroadForm } from "./abroadForm";
import { UNKNOWN_COMPETITION } from "./unknownLabels";

// Partie « Belges » de l'accueil, tirée du même calcul que la page des Belges à
// l'étranger (lib/sharedBelgians.js) : mêmes joueurs, mêmes clubs, même total. Avant
// le 22/12/2026, chaque ouverture téléchargeait environ 4 Mo et refaisait le calcul.
const OTHER_LEAGUES = "Autres championnats";

const slimPlayer = ({ id, name, photo_url, club_id }) => ({ id, name, photo_url, club_id });
const slimClub = (club) => club ? { id: club.id, name: club.name, logo_url: club.logo_url } : null;

// Uniquement ce que l'accueil affiche.
export function homeBelgiansPayload({ followedClubIds, items, form }) {
  const leagues = Object.values(items.reduce((groups, item) => {
    const group = groups[item.competition] ||= { name: item.competition, count: 0, logo: item.competitionData?.logo_url || "" };
    group.count += 1;
    return groups;
  }, {})).sort((a, b) => b.count - a.count);
  return {
    followedClubIds: [...new Set(followedClubIds.filter(Boolean))],
    players: items.map((item) => ({ player: slimPlayer(item.player), club: slimClub(item.club), competition: item.competition })),
    counts: { players: items.length, leagues: leagues.filter(({ name }) => name !== OTHER_LEAGUES).length },
    leagues: leagues.slice(0, 7),
    form: form.map((item) => ({ player: slimPlayer(item.player), club: slimClub(item.club), recentCount: item.recentCount, goals: item.goals, assists: item.assists, rating: item.rating })),
  };
}

// data : résultat de loadAbroadFormData, déjà lu pour la page des Belges.
export function buildHomeBelgians(data, now = Date.now()) {
  const { enriched, form } = buildAbroadForm(data, now);
  const items = enriched.map((item) => ({ ...item, competition: item.competition === UNKNOWN_COMPETITION ? OTHER_LEAGUES : item.competition,
    // Le club affiché sert aussi à retrouver ses matchs.
    player: { ...item.player, club_id: item.club.id } }))
    .sort((a, b) => (b.totals.goals + b.totals.assists) - (a.totals.goals + a.totals.assists) || (b.totals.rating || 0) - (a.totals.rating || 0));
  return homeBelgiansPayload({ followedClubIds: [...(data.followedClubIds || []), ...items.map((item) => item.club.id)], items, form });
}
