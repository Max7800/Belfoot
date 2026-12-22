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

// Mises en avant : jamais un joueur qui a choisi un autre pays.
export function highlights(items, count = 3) {
  const eligible = items.filter((item) => !item.otherCountry);
  const top = (rows, score) => [...rows].sort((a, b) => score(b) - score(a) || b.totals.minutes - a.totals.minutes).slice(0, count);
  return {
    form: top(eligible.filter((item) => item.form && involvement(item.form) > 0), (item) => involvement(item.form) * 10000 + item.form.minutes),
    minutes: top(eligible.filter((item) => item.totals.minutes > 0), (item) => item.totals.minutes),
    decisive: top(eligible.filter((item) => involvement(item.totals) > 0), (item) => involvement(item.totals) * 100 + (item.totals.goals || 0)),
    gems: top(eligible.filter((item) => ageGroup(item) === "gems" && item.totals.minutes > 0), (item) => item.totals.minutes),
  };
}
