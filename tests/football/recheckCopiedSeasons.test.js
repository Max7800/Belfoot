import { describe, expect, it } from "vitest";
import { createFakeSupabase } from "../helpers/fakeSupabase";
import { recheckCopiedSeasons } from "@/modules/football/recheckCopiedSeasons";

// Joueur et clubs fictifs.
const seed = () => ({
  players: [{ id: "p1", name: "A. Exemple", external_id: "9", source: "apifootball", nationality: "Belgium", ext: {} }],
  competitions: [{ id: "c1", name: "Championnat", source: "apifootball", provider: "apifootball", external_id: "144", competition_type: "league" }],
  clubs: [{ id: "k1", name: "Nord", source: "apifootball", external_id: "55" }],
  seasons: [{ id: "s23", competition_id: "c1", label: "2023-2024" }],
  player_season_stats: [
    { id: "old", player_id: "p1", competition_id: "c1", club_id: "k1", season: "2023", appearances: 35, lineups: 29, minutes: 2097, goals: 4, assists: 4 },
    { id: "new", player_id: "p1", competition_id: "c1", club_id: "k1", season: "2024", appearances: 35, lineups: 29, minutes: 2097, goals: 4, assists: 4 },
  ],
  season_rechecks: [], player_team_seasons: [],
});
const line = (stats) => ({ season: "2023", player: { nationality: "Belgium", position: "Midfielder" }, team: { external_id: "55", name: "Nord" }, competition: { external_id: "144", name: "Championnat", type: "league" }, stats, ext: {} });
const setup = (answer) => {
  const calls = [];
  const db = createFakeSupabase(seed(), { rpc: { copied_season_rows: async () => ({ data: db.rows("season_rechecks").length ? [] : [{ stat_id: "old", player_id: "p1", season: 2023, copied_from: 2024 }], error: null }) } });
  return { db, calls, provider: { key: "apifootball", fetchPlayerCareerSeason: async (player, ctx) => { calls.push(ctx.season); return answer(); } } };
};
const season = (db, id) => db.rows("player_season_stats").find((row) => row.id === id);

describe("saison copiée redemandée une seule fois", () => {
  it("chiffres différents : l'ancienne saison est réécrite, l'autre intacte, un seul appel", async () => {
    const { db, calls, provider } = setup(() => [line({ appearances: 19, lineups: 12, minutes: 1024, goals: 1, assists: 5 })]);
    const result = await recheckCopiedSeasons(db, provider, {}, { limit: 3 });
    expect(result).toEqual({ done: true, notes: ["saison corrigée : A. Exemple 2023-2024"] });
    expect(season(db, "old")).toMatchObject({ appearances: 19, minutes: 1024, goals: 1, assists: 5 });
    expect(season(db, "new")).toMatchObject({ appearances: 35, minutes: 2097 });
    expect(db.rows("season_rechecks")).toMatchObject([{ player_id: "p1", season: 2023, corrected: true }]);
    expect(calls).toEqual(["2023"]);
  });
  it("même copie, réponse vide ou ligne sans match : rien n'est écrit, la saison n'est plus redemandée", async () => {
    for (const answer of [() => [line({ appearances: 35, lineups: 29, minutes: 2097, goals: 4, assists: 4 })], () => [], () => [line({ appearances: 0, minutes: 0 })]]) {
      const { db, provider } = setup(answer);
      expect((await recheckCopiedSeasons(db, provider)).notes).toEqual(["saison toujours copiée : A. Exemple 2023-2024"]);
      expect(season(db, "old")).toMatchObject({ appearances: 35, minutes: 2097 });
      expect(db.rows("season_rechecks")).toMatchObject([{ corrected: false }]);
    }
  });
  it("fournisseur en panne : rien n'est noté, elle sera redemandée ; migration absente : le suivi continue", async () => {
    const { db, provider } = setup(() => { throw new Error("panne"); });
    expect((await recheckCopiedSeasons(db, provider)).notes[0]).toMatch(/non relue \(panne\)/);
    expect(db.rows("season_rechecks")).toEqual([]);
    const missing = createFakeSupabase(seed(), { rpc: { copied_season_rows: async () => ({ data: null, error: new Error("fonction absente") }) } });
    expect((await recheckCopiedSeasons(missing, provider)).done).toBe(false);
  });
});
