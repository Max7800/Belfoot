// Poste réel d'un titulaire, d'après le système de jeu et sa place « ligne:colonne »
// sur la feuille de match. Colonne 1 = côté gauche de l'équipe (contrôlé le 22/12/2026
// sur A. Hakimi, D. Dumfries, L. Yamal à droite ; J. Doku, F. Dimarco, Vinícius à gauche).
import { positionGroup } from "./positions";

export const ROLE_LABELS = {
  GK: "Gardien", LB: "Latéral gauche", CB: "Défenseur central", RB: "Latéral droit", LWB: "Piston gauche", RWB: "Piston droit",
  CM: "Milieu central", AM: "Milieu offensif", LW: "Ailier gauche", RW: "Ailier droit", ST: "Avant-centre",
};
const MIN_STARTS = 2;

export function pitchRole(formation, grid) {
  const place = /^(\d+):(\d+)$/.exec(String(grid || "").trim());
  if (!place) return null;
  const [line, column] = [Number(place[1]), Number(place[2])];
  if (line === 1) return column === 1 ? { role: "GK", flank: 0.5 } : null;
  if (!/^\d(-\d){2,4}$/.test(String(formation || ""))) return null;
  const lines = formation.split("-").map(Number);
  const index = line - 2;
  const size = lines[index];
  if (lines.reduce((sum, value) => sum + value, 0) !== 10 || !size || column > size) return null;
  const flank = size === 1 ? 0.5 : (column - 1) / (size - 1);
  const wide = (left, right, middle) => ({ role: column === 1 ? left : column === size ? right : middle, flank });
  const backThree = lines[0] === 3;
  if (index === 0) return size === 4 ? wide("LB", "RB", "CB") : size === 5 ? wide("LWB", "RWB", "CB") : { role: "CB", flank };
  if (index === lines.length - 1) return size === 3 ? wide("LW", "RW", "ST") : size <= 2 ? { role: "ST", flank } : null;
  // Milieu à quatre ou cinq : côtés en piston devant trois défenseurs, ailiers sinon.
  if (size >= 4) return backThree ? wide("LWB", "RWB", "CM") : wide("LW", "RW", "CM");
  if (index === 1) return { role: "CM", flank };
  return size === 3 ? wide("LW", "RW", "AM") : { role: "AM", flank };
}

// Défenseur aligné plus haut, ou l'inverse. Entre milieu et attaque, la fiche ne tranche pas.
function changesLine(slot, position) {
  const known = positionGroup(position).key;
  return ["DEF", "MID", "FWD"].includes(known) && (known === "DEF") !== ["LB", "CB", "RB"].includes(slot);
}

// Poste le plus occupé, en minutes, sur les titularisations fournies
// ({ formation, grid, minutes }). Un piston compte comme latéral s'il est défenseur,
// comme ailier sinon (D. Moreira). Moins de deux titularisations à ce poste, ou moins de
// la moitié du temps : inconnu. Il en faut les trois quarts si la place contredit la fiche
// (A. Engels, milieu qui dépanne à droite de la défense).
export function usualRole(starts, position) {
  const defender = positionGroup(position).key === "DEF";
  const slots = new Map();
  for (const start of starts) {
    const found = pitchRole(start.formation, start.grid);
    if (!found) continue;
    const wingBack = /WB$/.test(found.role);
    const slot = wingBack ? found.role[0] + (defender ? "B" : "W") : found.role;
    const entry = slots.get(slot) || { slot, starts: 0, minutes: 0, wingBack: 0, flank: 0 };
    entry.starts += 1;
    entry.minutes += Number(start.minutes) || 0;
    entry.wingBack += wingBack ? 1 : 0;
    entry.flank += found.flank;
    slots.set(slot, entry);
  }
  const best = [...slots.values()].sort((a, b) => b.minutes - a.minutes || b.starts - a.starts)[0];
  const total = [...slots.values()].reduce((sum, entry) => sum + entry.minutes, 0);
  if (!best || best.starts < MIN_STARTS || best.minutes < total * (changesLine(best.slot, position) ? 0.75 : 0.5)) return null;
  return { slot: best.slot, role: best.wingBack * 2 > best.starts ? `${best.slot[0]}WB` : best.slot, flank: Math.round((best.flank / best.starts) * 100) / 100 };
}
