import { beforeEach, expect, it } from "vitest";
import { rereadIncompleteSheet, rereadQueue } from "@/modules/football/rereadSheets";
import { registerProvider } from "@/modules/football/providers";
import { scanBelgians } from "@/modules/football/scanBelgians";
import { leagueTotals } from "@/modules/football/apifootball";
import { createFakeSupabase } from "../helpers/fakeSupabase";

const NOW = new Date("2026-12-23T12:00:00Z");
const gap = (match_id, kickoff) => ({ match_id, kickoff });
let calls;
beforeEach(() => {
  calls = [];
  registerProvider({ key: "apifootball", async fetchMatchLineups() { calls.push("compo"); return []; }, async fetchMatchPlayerStats() { calls.push("feuille"); return []; } });
});
const seed = (gaps, late = [], extra = {}) => createFakeSupabase({
  competitions: [{ id: "c", provider: "apifootball", name: "Challenger", ext: {} }], seasons: [{ id: "s", competition_id: "c", label: "2026-2027" }],
  matches: [{ id: "m1", external_id: "11", competition_id: "c", season_id: "s", status: "finished", kickoff: "2026-12-18T19:00:00Z", home_club_id: "a", away_club_id: "b", lineups_synced_at: "2026-12-18", player_stats_synced_at: "2026-12-18" }], ...extra,
}, { rpc: { unrecorded_match_players: async () => ({ data: gaps, error: null }), matches_without_lineups: async () => ({ data: late, error: null }) } });

it("attend 24 h, relit deux fois au plus et espace les essais de trois jours", () => {
  const rows = [gap("hier soir", "2026-12-22T19:45:00Z"), gap("neuf", "2026-12-20T18:00:00Z"), gap("neuf", "2026-12-20T18:00:00Z"), gap("relu hier", "2026-12-12"), gap("relu avant", "2026-12-10"), gap("fini", "2026-12-01")];
  const tries = { "relu hier": { count: 1, at: "2026-12-22T12:00:00Z" }, "relu avant": { count: 1, at: "2026-12-19T12:00:00Z" }, fini: { count: 2, at: "2026-12-10T12:00:00Z" } };
  expect(rereadQueue(rows, tries, NOW.getTime())).toEqual(["neuf", "relu avant"]);
});
it("relit la composition et la feuille d'un seul match, puis attend douze heures avant de rechercher", async () => {
  const db = seed([gap("m1", "2026-12-18T19:00:00Z")]);
  const first = await rereadIncompleteSheet(db, undefined, {}, NOW);
  expect(calls.sort()).toEqual(["compo", "feuille"]);
  // Réponse vide du fournisseur : le match garde ses marqueurs et ses chiffres.
  expect(db.rows("matches")[0]).toMatchObject({ lineups_synced_at: "2026-12-18", player_stats_synced_at: "2026-12-18" });
  expect(first.state).toMatchObject({ queue: [], past: 1, tries: { m1: { count: 1 } } });
  await rereadIncompleteSheet(db, first.state, {}, new Date(NOW.getTime() + 3600000));
  expect(calls).toHaveLength(2);
  // Dernier mois, et un mois plus ancien.
  expect(db.rpcCalls.map(({ args }) => args.p_skip ?? args.p_days)).toEqual([0, 30, 100]);
});
it("composition demandée trop tôt : redemandée, puis enregistrée quand le fournisseur l'a", async () => {
  registerProvider({ key: "apifootball", async fetchMatchLineups() { calls.push("compo"); return ["A", "B"].map((team) => ({ team_ext: team, formation: "4-3-3", players: [], ext: {} })); }, async fetchMatchPlayerStats() { calls.push("feuille"); return []; } });
  const cup = { competitions: [{ id: "c", provider: "apifootball", name: "Coupe", ext: { coverage: { fixtures: { lineups: true, statistics_players: false, statistics_fixtures: false } } } }], clubs: [{ id: "a", source: "apifootball", external_id: "A" }, { id: "b", source: "apifootball", external_id: "B" }], match_lineups: [] };
  const db = seed([], [gap("m1", "2026-12-05T19:45:00Z")], cup);
  expect((await rereadIncompleteSheet(db, { past: 5 }, {}, NOW)).note).toBe("feuille incomplète relue");
  expect(calls).toEqual(["compo"]); // Coupe sans statistiques de joueurs : un seul appel.
  expect(db.rows("match_lineups").map((row) => row.club_id)).toEqual(["a", "b"]);
});
it("rattrapage terminé : seul le dernier mois est relu ; vieux essais oubliés ; rien à relire, aucun appel", async () => {
  const db = seed([]);
  const result = await rereadIncompleteSheet(db, { past: 5, tries: { m1: { count: 2, at: "2026-11-01" }, m2: { count: 1, at: "2026-12-10" } } }, {}, NOW);
  expect(result.state).toMatchObject({ queue: [], past: 5, tries: { m2: { count: 1 } } });
  expect(db.rpcCalls.map(({ args }) => args.p_skip ?? args.p_days)).toEqual([0, 100]);
  expect(calls).toEqual([]);
});
it("balayage : garde le bilan de tous les joueurs assez utilisés, belges ou non", async () => {
  const entry = (minutes, extra = {}) => ({ games: { minutes, appearences: 5, rating: "7.0" }, passes: { total: 100, accuracy: 80, key: 4 }, duels: { total: 20, won: 11 }, ...extra });
  const player = (id, minutes) => ({ external_id: id, name: `Joueur ${id}`, nationality: "Netherlands", position: "Defender", team: { external_id: "t", name: "Club", logo_url: null }, league: { id: "88", name: "Eredivisie", country: "Netherlands" }, stats: {}, totals: leagueTotals([entry(minutes)]) });
  registerProvider({ key: "apifootball", async fetchLeaguePlayersPage() { return { players: [player("1", 900), player("2", 269)], pages: 1 }; } });
  const db = createFakeSupabase({ clubs: [], players: [], league_player_totals: [] });
  await scanBelgians(db, { leagues: [{ id: "88", name: "Eredivisie", country: "Netherlands" }], now: NOW, requestLimit: 5 });
  expect(db.rows("players")).toHaveLength(0);
  expect(db.rows("league_player_totals")).toHaveLength(1);
  expect(db.rows("league_player_totals")[0]).toMatchObject({ league_id: "88", season: 2026, player_external_id: "1", minutes: 900, pass_accuracy: 80, key_passes: 4, duels_won: 11, team_name: "Club" });
  // Deux clubs du même championnat : additionnés, précision pondérée par les passes.
  expect(leagueTotals([entry(450), entry(450, { passes: { total: 300, accuracy: 60 } })])).toMatchObject({ minutes: 900, passes: 400, pass_accuracy: 65, rating: 7, duels: 40 });
});
