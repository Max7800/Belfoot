import { positionGroup } from "./positions";

// Catégories de la page Espoirs. Trois tranches d'âge qui ne se recoupent pas, puis
// trois vues transversales.
export const PROSPECT_VIEWS = [
  { key: "all", label: "Tous", text: "Tous les Belges de 23 ans et moins repérés cette saison." },
  { key: "gems", label: "Pépites", text: "18 ans et moins : les premières minutes chez les pros et les sélections de jeunes." },
  { key: "prospects", label: "Espoirs", text: "De 19 à 21 ans : l’âge où l’on se fait une place." },
  { key: "confirm", label: "À confirmer", text: "22 et 23 ans : la génération qui doit franchir un cap." },
  { key: "devils", label: "Déjà Diables", text: "23 ans et moins, présents dans la dernière liste des Diables Rouges." },
  { key: "abroad", label: "À l’étranger", text: "Ceux qui jouent hors de Belgique." },
  { key: "colors", label: "Autres couleurs", text: "Belges de nationalité, ils ont choisi l’équipe nationale d’un autre pays." },
];

export function ageGroup({ age, maxAge }) {
  const value = age ?? maxAge ?? null;
  if (value === null) return null;
  if (value <= 18) return "gems";
  return age === null || age === undefined ? null : age <= 21 ? "prospects" : "confirm";
}

export function inView(item, view) {
  if (view === "all") return true;
  if (view === "devils") return item.selection?.level === "senior" && item.selection.current;
  if (view === "abroad") return item.abroad === true;
  if (view === "colors") return Boolean(item.otherCountry);
  return ageGroup(item) === view;
}

export const involvement = (totals) => (totals?.goals || 0) + (totals?.assists || 0);

// Mises en avant : jamais un joueur qui a choisi un autre pays. Une équipe de jeunes
// n'est pas un choix définitif.
const playsForBelgium = (item) => !item.otherCountry;

export function highlights(items, count = 3) {
  const eligible = items.filter(playsForBelgium);
  const top = (rows, score) => [...rows].sort((a, b) => score(b) - score(a) || b.totals.minutes - a.totals.minutes).slice(0, count);
  return {
    form: top(eligible.filter((item) => item.form && involvement(item.form) > 0), (item) => involvement(item.form) * 1e6 + (item.form.goals || 0) * 1e4 + item.form.minutes),
    minutes: top(eligible.filter((item) => item.totals.minutes > 0), (item) => item.totals.minutes),
    decisive: top(eligible.filter((item) => involvement(item.totals) > 0), (item) => involvement(item.totals) * 100 + (item.totals.goals || 0)),
    gems: top(eligible.filter((item) => ageGroup(item) === "gems" && item.totals.minutes > 0), (item) => item.totals.minutes),
  };
}

// Onze du moment en 4-3-3 : minutes en club sur 30 jours, un but ou une passe décisive
// valant une heure de jeu. Deuxièmes divisions et réserves comptent pour 70 %.
// Pas de joueur qui porte le maillot de jeunes d'un autre pays. Un poste sans assez de joueurs : pas de onze.
const ELEVEN = [["GK", 1], ["DEF", 4], ["MID", 3], ["FWD", 3]];
const SECOND_TIER = /challenger|eerste divisie|segunda|ligue 2|2\. bundesliga|3\. liga|serie b|championship|1\. lig/i;
const elevenScore = (item) => (item.form.minutes + 60 * involvement(item.form)) * (SECOND_TIER.test(item.competition || "") || item.otherTeam ? 0.7 : 1);

export function bestEleven(items) {
  const eligible = items.filter((item) => playsForBelgium(item) && !item.otherYouth && item.form);
  const lines = ELEVEN.map(([key, count]) => ({
    key,
    players: eligible.filter((item) => positionGroup(item.player.position).key === key)
      .sort((a, b) => elevenScore(b) - elevenScore(a) || b.totals.minutes - a.totals.minutes).slice(0, count),
  }));
  return lines.every((line, index) => line.players.length === ELEVEN[index][1]) ? lines : null;
}
