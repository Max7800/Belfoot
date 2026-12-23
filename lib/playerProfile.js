import { positionGroup } from "./positions";

// Profil d'un joueur : sa place parmi les joueurs du même poste, dans son championnat.
// Un seul fournisseur, les mêmes minutes minimum pour tous, et un classement plutôt qu'une
// note maison : on lit « 3e sur 29 », pas un chiffre inventé.
export const PROFILE_GROUPS = {
  GK: { label: "gardiens", slots: ["GK"] },
  FB: { label: "latéraux", slots: ["LB", "RB"] },
  CB: { label: "défenseurs centraux", slots: ["CB"] },
  CM: { label: "milieux centraux", slots: ["CM"] },
  AM: { label: "ailiers et milieux offensifs", slots: ["LW", "RW", "AM"] },
  ST: { label: "avants-centres", slots: ["ST"] },
};
// En dessous, un rang ne veut rien dire.
const MIN_GROUP = 8;

export const groupOfSlot = (slot) => Object.keys(PROFILE_GROUPS).find((key) => PROFILE_GROUPS[key].slots.includes(slot)) || null;

const per90 = (...keys) => (row) => keys.reduce((sum, key) => sum + row[key], 0) * 90 / row.minutes;
const percent = (part, ...whole) => (row) => { const total = whole.reduce((sum, key) => sum + row[key], 0); return total ? (row[part] * 100) / total : 0; };

const METRICS = {
  decisive: { label: "Buts et passes", value: per90("goals", "assists"), digits: 2 },
  shots: { label: "Tirs", value: per90("shots"), digits: 1 },
  keyPasses: { label: "Passes clés", value: per90("key_passes"), digits: 1 },
  passes: { label: "Passes tentées", value: per90("passes"), digits: 0 },
  accuracy: { label: "Passes réussies", value: percent("passes_ok", "passes"), digits: 0, unit: "%" },
  dribbles: { label: "Dribbles réussis", value: per90("dribbles"), digits: 1 },
  duelsWon: { label: "Duels gagnés", value: percent("duels_won", "duels"), digits: 0, unit: "%" },
  tackles: { label: "Tacles", value: per90("tackles"), digits: 1 },
  interceptions: { label: "Interceptions", value: per90("interceptions"), digits: 1 },
  defence: { label: "Tacles et interceptions", value: per90("tackles", "interceptions"), digits: 1 },
  saves: { label: "Arrêts", value: per90("saves"), digits: 1 },
  saveRate: { label: "Tirs arrêtés", value: percent("saves", "saves", "conceded"), digits: 0, unit: "%" },
  conceded: { label: "Buts encaissés", value: per90("conceded"), digits: 1, lowerIsBetter: true },
  rating: { label: "Note moyenne", value: (row) => Number(row.rating) || 0, digits: 1 },
};
const FIGURES = {
  GK: ["saves", "saveRate", "conceded", "passes", "accuracy", "rating"],
  other: ["decisive", "shots", "keyPasses", "dribbles", "accuracy", "duelsWon", "tackles", "interceptions"],
};
// Axes de la toile : [mesure, nom court, ce qu'elle mesure].
const AXES = {
  GK: [["saveRate", "Efficacité", "tirs arrêtés"], ["saves", "Activité", "nombre d’arrêts"], ["accuracy", "Relance", "passes réussies"], ["passes", "Jeu au pied", "passes tentées"], ["conceded", "Solidité", "peu de buts encaissés"]],
  defence: [["keyPasses", "Création", "passes clés"], ["accuracy", "Relance", "passes réussies"], ["decisive", "Décisif", "buts et passes"], ["dribbles", "Dribble", "dribbles réussis"], ["duelsWon", "Duels", "duels gagnés"], ["defence", "Défense", "tacles et interceptions"]],
  attack: [["decisive", "Décisif", "buts et passes"], ["shots", "Tirs", "nombre de tirs"], ["keyPasses", "Création", "passes clés"], ["dribbles", "Dribble", "dribbles réussis"], ["duelsWon", "Duels", "duels gagnés"], ["defence", "Travail", "tacles et interceptions"]],
};
const figuresOf = (group) => FIGURES[group] || FIGURES.other;
const axesOf = (group) => group === "GK" ? AXES.GK : ["AM", "ST"].includes(group) ? AXES.attack : AXES.defence;

const round = (value, digits) => Math.round(value * 10 ** digits) / 10 ** digits;
const show = (key, row) => ({ label: METRICS[key].label, value: round(METRICS[key].value(row), METRICS[key].digits), digits: METRICS[key].digits, unit: METRICS[key].unit || "" });

function rankIn(rows, key, row) {
  const { value, lowerIsBetter } = METRICS[key];
  const own = value(row);
  return 1 + rows.filter((other) => lowerIsBetter ? value(other) < own - 1e-9 : value(other) > own + 1e-9).length;
}

// rows : joueurs d'un championnat ({ ..., slot }), déjà limités aux temps de jeu suffisants.
export function buildProfile(rows, playerId, league) {
  const row = rows.find((item) => item.id === playerId);
  const group = row && groupOfSlot(row.slot);
  const peers = group ? rows.filter((item) => groupOfSlot(item.slot) === group) : [];
  if (peers.length < MIN_GROUP) return null;
  const keys = figuresOf(group);
  const axes = axesOf(group);
  const ranks = (item) => axes.map(([key]) => rankIn(peers, key, item));
  // Proches : même écart à la moyenne sur les mêmes chiffres.
  const scale = keys.map((key) => {
    const values = peers.map(METRICS[key].value);
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return { mean, spread: Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length) || 1 };
  });
  const place = (item) => keys.map((key, index) => (METRICS[key].value(item) - scale[index].mean) / scale[index].spread);
  const own = place(row);
  const near = peers.filter((item) => item !== row)
    .map((item) => ({ item, distance: Math.hypot(...place(item).map((value, index) => value - own[index])) }))
    .sort((a, b) => a.distance - b.distance).slice(0, 3)
    .map(({ item }) => ({ id: item.id, name: item.name, photo_url: item.photo_url, club: item.club, axes: ranks(item), figures: keys.map((key) => show(key, item).value) }));
  return {
    league, group: { key: group, label: PROFILE_GROUPS[group].label, count: peers.length }, appearances: row.appearances, minutes: row.minutes,
    axes: axes.map(([, label, detail], index) => ({ label, detail, rank: ranks(row)[index] })),
    figures: keys.map((key) => ({ ...show(key, row), rank: rankIn(peers, key, row) })),
    near,
  };
}

// Premier quart, dernier quart, ou au milieu.
export const rankTone = (rank, count) => rank <= Math.ceil(count / 4) ? "high" : rank > count - Math.ceil(count / 4) ? "low" : "middle";

const number = (value) => Number(value) || 0;

// Sans classement (championnat étranger, trop peu de minutes…) : les mêmes chiffres, tirés
// des seuls matchs détaillés du joueur. Rien sous trois matchs pleins.
export function ownFigures(performances, position) {
  const rows = performances.filter((row) => number(row.minutes) > 0 && row.ext?.statistics?.[0]);
  const sum = (pick) => rows.reduce((total, row) => total + number(pick(row, row.ext.statistics[0])), 0);
  const minutes = sum((row) => row.minutes);
  if (minutes < 270) return null;
  const rated = rows.filter((row) => number(row.rating) > 0);
  const totals = {
    minutes, goals: sum((row) => row.goals), assists: sum((row) => row.assists), shots: sum((_, s) => s.shots?.total), passes: sum((_, s) => s.passes?.total),
    passes_ok: sum((_, s) => s.passes?.accuracy), key_passes: sum((_, s) => s.passes?.key), dribbles: sum((_, s) => s.dribbles?.success), tackles: sum((_, s) => s.tackles?.total),
    interceptions: sum((_, s) => s.tackles?.interceptions), duels: sum((_, s) => s.duels?.total), duels_won: sum((_, s) => s.duels?.won), saves: sum((_, s) => s.goals?.saves),
    conceded: sum((_, s) => s.goals?.conceded), rating: rated.length ? rated.reduce((total, row) => total + number(row.rating), 0) / rated.length : 0,
  };
  // Aucune passe ni aucun duel relevé : le détail manque, un zéro serait faux.
  if (!totals.passes || !totals.duels && positionGroup(position).key !== "GK") return null;
  return { appearances: rows.length, minutes, figures: figuresOf(positionGroup(position).key).map((key) => show(key, totals)) };
}
