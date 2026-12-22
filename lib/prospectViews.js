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

// Onze du moment en 4-3-3, chacun au poste qu'il occupe vraiment (lib/pitchRole.js) :
// minutes en club sur 30 jours, un but ou une passe décisive valant une heure de jeu.
// Deuxièmes divisions et matchs en réserve comptent pour 70 %. Un milieu offensif prend
// place au milieu. Pas de joueur qui porte le maillot
// de jeunes d'un autre pays. Un poste sans candidat : pas de onze.
const ELEVEN = [["GK"], ["LB", "CB", "CB", "RB"], ["CM", "CM", "CM"], ["LW", "ST", "RW"]];
const SECOND_TIER = /challenger|eerste divisie|segunda|ligue 2|2\. bundesliga|3\. liga|serie b|championship|1\. lig/i;
const elevenScore = (item) => item.form.points * (SECOND_TIER.test(item.competition || "") ? 0.7 : 1);
const elevenSlot = (item) => item.place.slot === "AM" ? "CM" : item.place.slot;

export function bestEleven(items) {
  const eligible = items.filter((item) => playsForBelgium(item) && !item.otherYouth && item.form && item.place);
  const lines = ELEVEN.map((slots) => {
    const chosen = Object.fromEntries([...new Set(slots)].map((slot) => [slot, eligible.filter((item) => elevenSlot(item) === slot)
      .sort((a, b) => elevenScore(b) - elevenScore(a) || b.totals.minutes - a.totals.minutes)
      .slice(0, slots.filter((value) => value === slot).length).sort((a, b) => a.place.flank - b.place.flank)]));
    return slots.map((slot) => ({ slot, item: chosen[slot].shift() }));
  });
  return lines.flat().every((entry) => entry.item) ? lines : null;
}
