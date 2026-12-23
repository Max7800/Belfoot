// Tranches d'âge qui ne se recoupent pas, puis deux vues transversales.
export const PROSPECT_VIEWS = [
  { key: "all", label: "Tous", text: "" },
  { key: "gems", label: "18 ans et moins", text: "Les pépites : premières minutes chez les pros et sélections de jeunes." },
  { key: "prospects", label: "19 à 21 ans", text: "L’âge où l’on se fait une place." },
  { key: "confirm", label: "22 et 23 ans", text: "La génération qui doit franchir un cap." },
  { key: "devils", label: "Diables Rouges", text: "Ceux qui figurent dans la dernière liste des Diables." },
  { key: "colors", label: "Autre sélection", text: "Belges de nationalité, ils ont choisi l’équipe nationale d’un autre pays." },
];

// Filtre de toute la page : « all », « abroad » ou le nom d'un championnat.
export function inScope(item, scope) {
  if (scope === "all") return true;
  if (scope === "abroad") return item.abroad === true;
  return item.competition === scope;
}

export function ageGroup({ age, maxAge }) {
  const value = age ?? maxAge ?? null;
  if (value === null) return null;
  if (value <= 18) return "gems";
  return age === null || age === undefined ? null : age <= 21 ? "prospects" : "confirm";
}

export function inView(item, view) {
  if (view === "all") return true;
  if (view === "devils") return item.selection?.level === "senior" && item.selection.current;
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
// place au milieu. Pas de joueur qui porte le maillot de jeunes d'un autre pays.
const ELEVEN = [["GK"], ["LB", "CB", "CB", "RB"], ["CM", "CM", "CM"], ["LW", "ST", "RW"]];
const SECOND_TIER = /challenger|eerste divisie|segunda|ligue 2|2\. bundesliga|3\. liga|serie b|championship|1\. lig/i;
const elevenScore = (item) => item.form.points * (SECOND_TIER.test(item.competition || "") ? 0.7 : 1);
const elevenSlot = (item) => item.place.slot === "AM" ? "CM" : item.place.slot;

// Minutes avec l'équipe affichée, sans celles jouées dans l'autre équipe du club.
export const ownMinutes = (item) => item.totals.minutes - (item.otherTeam?.minutes || 0);
// Le total réunit le club et sa réserve : dire où ces minutes ont été jouées. « Anderlecht »
// seul laissait croire que J. Nga Kana y avait joué 1 214 minutes, dont 668 en réserve.
export function minutesByTeam(item) {
  if (!item.otherTeam?.minutes) return item.club.name;
  const own = ownMinutes(item);
  // Espaces insécables : une équipe et ses minutes restent sur la même ligne.
  const part = (name, value) => `${name} ${value.toLocaleString("fr-BE")}`.replace(/\s/g, "\u00a0");
  return own > 0 ? `${part(item.club.name, own)}, ${part(item.otherTeam.name, item.otherTeam.minutes)}` : item.otherTeam.name;
}

// mode « form » : les 30 derniers jours ; « season » : le temps de jeu de la saison.
// Un championnat peut manquer d'un poste : place laissée vide, jusqu'à trois.
export function bestEleven(items, mode = "form") {
  const eligible = items.filter((item) => playsForBelgium(item) && !item.otherYouth && item.place && (mode === "season" ? ownMinutes(item) > 0 : item.form));
  const score = mode === "season" ? ownMinutes : elevenScore;
  const lines = ELEVEN.map((slots) => {
    const chosen = Object.fromEntries([...new Set(slots)].map((slot) => [slot, eligible.filter((item) => elevenSlot(item) === slot)
      .sort((a, b) => score(b) - score(a) || b.totals.minutes - a.totals.minutes)
      .slice(0, slots.filter((value) => value === slot).length).sort((a, b) => a.place.flank - b.place.flank)]));
    return slots.map((slot) => ({ slot, item: chosen[slot].shift() || null }));
  });
  return lines.flat().filter((entry) => entry.item).length >= 8 ? lines : null;
}

// Le onze prêt à afficher : équipe et minutes de la période choisie, rien d'autre.
export function elevenRows(items, mode = "form") {
  return bestEleven(items, mode)?.map((line) => line.map(({ slot, item }) => ({ slot, item: item && {
    player: { id: item.player.id, name: item.player.name, photo_url: item.player.photo_url },
    team: mode === "season" ? item.club.name : item.form.team || item.club.name,
    minutes: mode === "season" ? ownMinutes(item) : item.form.minutes,
  } }))) || null;
}
