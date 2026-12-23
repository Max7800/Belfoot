import { expect, it } from "vitest";
import { buildProfile, groupOfSlot, ownFigures, rankTone } from "@/lib/playerProfile";

const player = (id, slot, extra = {}) => ({ id, name: `Joueur ${id}`, photo_url: null, club: { name: "Club", logo_url: null }, slot, appearances: 10, minutes: 900, rating: 7,
  goals: 0, assists: 0, shots: 10, passes: 400, passes_ok: 300, key_passes: 10, dribbles: 10, tackles: 10, interceptions: 10, duels: 100, duels_won: 50, saves: 0, conceded: 0, ...extra });
const league = { name: "Pro League", season: "2026-2027" };
const backs = Array.from({ length: 9 }, (_, index) => player(`d${index}`, index % 2 ? "LB" : "RB", { key_passes: index, tackles: 20 - index }));

it("classe parmi les joueurs du même poste, à égalité même rang", () => {
  const rows = [...backs, player("ailier", "LW", { key_passes: 99 })];
  const best = buildProfile(rows, "d8", league);
  expect(best.group).toEqual({ key: "FB", label: "latéraux", count: 9 });
  expect(best.axes[0]).toEqual({ label: "Création", detail: "passes clés", rank: 1 });
  expect(best.figures.find(({ label }) => label === "Tacles")).toMatchObject({ value: 1.2, rank: 9 });
  expect(best.figures.find(({ label }) => label === "Tirs").rank).toBe(1);
  expect(best.near.map(({ id }) => id)).toEqual(["d7", "d6", "d5"]);
  expect(best.near[0].figures).toHaveLength(best.figures.length);
});
it("gardien : moins de buts encaissés, mieux classé", () => {
  const keepers = Array.from({ length: 8 }, (_, index) => player(`g${index}`, "GK", { saves: 30, conceded: 5 + index }));
  const profile = buildProfile(keepers, "g0", league);
  expect(profile.figures.find(({ label }) => label === "Buts encaissés").rank).toBe(1);
  expect(profile.axes.map(({ label }) => label)).toEqual(["Efficacité", "Activité", "Relance", "Jeu au pied", "Solidité"]);
});
it("pas de classement sans assez de joueurs comparables, ni pour un inconnu", () => {
  expect(buildProfile(backs.slice(0, 7), "d1", league)).toBeNull();
  expect(buildProfile(backs, "absent", league)).toBeNull();
  expect(groupOfSlot(null)).toBeNull();
  expect([rankTone(1, 29), rankTone(8, 29), rankTone(9, 29), rankTone(21, 29), rankTone(22, 29)]).toEqual(["high", "high", "middle", "middle", "low"]);
});
it("à l'étranger : ses propres chiffres, jamais sur des données absentes", () => {
  const sheet = (minutes, passes = 40) => ({ minutes, goals: 1, assists: 0, rating: 7, ext: { statistics: [{ passes: { total: passes, accuracy: "30", key: 2 }, duels: { total: 10, won: 5 }, shots: { total: null } }] } });
  const own = ownFigures([sheet(90), sheet(90), sheet(90), { minutes: 90, goals: 3, ext: {} }], "Midfielder");
  expect(own).toMatchObject({ appearances: 3, minutes: 270 });
  expect(own.figures.find(({ label }) => label === "Buts et passes").value).toBe(1);
  expect(own.figures.find(({ label }) => label === "Passes réussies").value).toBe(75);
  expect(ownFigures([sheet(90), sheet(90)], "Midfielder")).toBeNull();
  expect(ownFigures([sheet(90, null), sheet(90, null), sheet(90, null)], "Midfielder")).toBeNull();
});
