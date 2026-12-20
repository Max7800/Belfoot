import { describe, expect, it } from "vitest";
import { finishedPlayerPerformances, reconcileAbroadSeasonStats } from "@/lib/abroadSeasonReconciliation";
import { competitionTabs } from "@/lib/playerSeasonWidget";

const player = { id: "p", nationality: "Belgium", country: "France", tracked: true, active: true };
const competitions = {
  league: { name: "Ligue 1", competition_scope: "etranger", competition_type: "league" },
  cup: { name: "Coupe de France", competition_scope: "etranger", competition_type: "cup" },
  national: { name: "Ligue des nations", competition_scope: "international", competition_type: "league" },
};
const fixture = (id, extra = {}) => ({ id, home_club_id: "club", away_club_id: "opponent", competition_id: "league", season_id: "s26", status: "finished", ...extra });
const perf = (match_id, minutes, extra = {}) => ({ id: match_id + "-p", player_id: "p", match_id, club_id: "club", minutes, starter: true, goals: 0, assists: 0, yellow: 0, red: 0, synced_at: "2026-12-20", ext: { statistics: [{ games: { minutes }, goals: { total: 0, assists: 0 }, cards: { yellow: 0, red: 0 } }] }, ...extra });
const stat = (extra = {}) => ({ id: "season-row", club_id: "club", competition_id: "league", season: "2026", appearances: 0, minutes: 0, lineups: 0, goals: 0, assists: 0, yellow: 0, red: 0, ...extra });
function reconcile(stats, performances, matches, extra = {}) {
  return reconcileAbroadSeasonStats({ stats, player, competitions, seasons: [{ id: "s26", label: "2026-2027" }, { id: "s25", label: "2025-2026" }], matches, performances, ...extra });
}

describe("rapprochement prudent des bilans à l'étranger", () => {
  it("cas réel : six feuilles, 371 minutes, bilan de saison à zéro ; pas de double addition", () => {
    const minutes = [28, 17, 90, 72, 90, 74];
    const matches = minutes.map((_, i) => fixture(String(i)));
    const performances = minutes.map((m, i) => perf(String(i), m));
    const actual = reconcile([stat()], performances, matches);
    expect(actual).toHaveLength(1);
    expect(actual[0]).toMatchObject({ appearances: 6, minutes: 371, matchSheetFloor: true });
    expect(competitionTabs(actual)[0]).toMatchObject({ appearances: 6, minutes: 371, matchSheetFloor: true });
    expect(reconcile(actual, performances, matches)).toBe(actual);
  });
  it("garde un bilan plus complet ; ne rajoute pas les feuilles déjà incluses", () => {
    const existing = [stat({ appearances: 16, minutes: 1269, lineups: 14, goals: 4 })];
    expect(reconcile(existing, [perf("a", 90)], [fixture("a")])).toBe(existing);
  });
  it("ne relève que les champs attestés dans les feuilles et préserve les autres", () => {
    const existing = [stat({ appearances: 3, minutes: 159, goals: 0, assists: 4 })];
    const raw = { statistics: [{ games: { minutes: 90 }, goals: { total: 2, assists: 0 } }] };
    const actual = reconcile(existing, [perf("a", 90, { goals: 2, ext: raw }), perf("b", 90)], [fixture("a"), fixture("b")]);
    expect(actual[0]).toMatchObject({ appearances: 3, minutes: 180, goals: 2, assists: 4 });
  });
  it("crée un bilan partiel pour une compétition sans ligne de saison mais jamais pour un club ambigu", () => {
    const existing = [stat()];
    const second = perf("a", 30);
    expect(reconcile(existing, [second], [fixture("a", { competition_id: "cup" })]).at(-1)).toMatchObject({ competition_id: "cup", minutes: 30, source: "match-sheets", matchSheetFloor: true });
    const anotherClub = [stat({ club_id: "other" })];
    expect(reconcile(anotherClub, [second], [fixture("a")])).toBe(anotherClub);
    const duplicate = [stat({ duplicateOf: "other-row" })];
    expect(reconcile(duplicate, [second], [fixture("a")])).toBe(duplicate);
    const unassigned = [stat({ club_id: null })];
    expect(reconcile(unassigned, [second], [fixture("a")])).toBe(unassigned);
    const orphan = [stat({ competition_id: null })];
    expect(reconcile(orphan, [second], [fixture("a")])).toBe(orphan);
  });
  it("ignore les matchs non terminés, alias supersédés, compositions seules, équipes non participantes, et saisons anciennes", () => {
    const rows = [perf("future", 90), perf("old", 90), perf("superseded", 90, { identity_superseded_by: "new" }), perf("lineup", 90, { ext: {} }), perf("wrong", 90, { club_id: "not-in-match" }), perf("unknown", 90), perf("national", 90), perf("ok", 31)];
    const matches = [fixture("future", { status: "scheduled" }), fixture("old", { season_id: "s25" }), fixture("superseded"), fixture("lineup"), fixture("wrong"), fixture("unknown", { season_id: "unknown" }), fixture("national", { competition_id: "national" }), fixture("ok")];
    const actual = reconcile([stat()], rows, matches);
    expect(actual[0]).toMatchObject({ appearances: 1, minutes: 31 });
  });
  it("n'intervient pas sur un joueur belge à domicile ou non suivi", () => {
    const stats = [stat()];
    expect(reconcile(stats, [perf("a", 30)], [fixture("a")], { player: { ...player, country: "Belgium" } })).toBe(stats);
    expect(reconcile(stats, [perf("a", 30)], [fixture("a")], { player: { ...player, tracked: false } })).toBe(stats);
  });
});

describe("performances publiques terminées", () => {
  it("une ligne détaillée par rencontre, sans composition future ni doublon supersédé", () => {
    const rows = [perf("complete", null, { synced_at: "2026-12-21" }), perf("complete", 90), perf("complete", 10, { identity_superseded_by: "new" }), perf("future", 90), perf("ambiguous", 90), perf("ambiguous", 90, { club_id: "opponent" })];
    expect(finishedPlayerPerformances(rows, [fixture("complete"), fixture("future", { status: "scheduled" }), fixture("ambiguous")], "p").map((row) => row.minutes)).toEqual([90]);
  });
});
