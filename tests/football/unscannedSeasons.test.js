import { describe, expect, it } from "vitest";
import { createFakeSupabase } from "../helpers/fakeSupabase";
import { readUnscannedSeason, unscannedQueue } from "@/modules/football/unscannedSeasons";

const NOW = new Date("2027-01-02T10:00:00Z");
const clubs = {
  kz: { id: "kz", name: "Aktobe", source: "apifootball", external_id: "50", team_type: "first_team", ext: { country: "Kazakhstan" } },
  be: { id: "be", name: "Gand", team_type: "first_team", ext: { country: "Belgium" } },
  w: { id: "w", name: "Como W", team_type: "first_team", ext: { country: "Italy" } },
  none: { id: "none", name: "Inconnu", team_type: "first_team", ext: {} },
};
const player = (id, club_id, extra = {}) => ({ id, name: id, external_id: id, source: "apifootball", nationality: "Belgium", club_id, tracked: true, active: true, duplicate_of: null, ext: {}, ...extra });

describe("saison des Belges hors des championnats balayés", () => {
  it("file : hommes belges à l'étranger, une fois par semaine, les plus anciens d'abord", () => {
    const players = [player("a", "kz"), player("b", "be"), player("c", "w"), player("d", "none"), player("e", "kz", { nationality: "France" }), player("f", "kz"), player("g", "kz")];
    expect(unscannedQueue(players, clubs, { a: "2026-12-20T00:00:00Z", f: "2027-01-01T00:00:00Z" }, NOW.getTime())).toEqual(["g", "a"]);
  });
  it("un joueur et un appel par passage, saison en cours, sans relire la liste avant un jour", async () => {
    const db = createFakeSupabase({ clubs: Object.values(clubs), players: [player("a", "kz"), player("g", "kz"), player("s", "kz", { ext: { league_stats: { appearances: 3 } } })] });
    const calls = [];
    const provider = { async fetchPlayerCareerSeason(target, ctx) {
      calls.push(`${target.id}:${ctx.season}`);
      if (target.id === "g") throw new Error("API indisponible");
      return [{ season: "2026", player: { nationality: "Belgium", position: "Defender" }, team: { external_id: "50", name: "Aktobe", country: "Kazakhstan", national: false },
        competition: { external_id: "389", name: "Premier League", country: "Kazakhstan", type: "league" }, stats: { appearances: 20, lineups: 19, minutes: 1700, goals: 1, assists: 0, yellow: 2, red: 0, rating: null }, ext: { substitutes: { in: 1, out: 2, bench: 1 } } }];
    } };
    const first = await readUnscannedSeason(db, provider, undefined, { historyWork: true }, NOW);
    expect(calls).toEqual(["a:2026"]);
    expect(first.note).toBe("saison de a : 1 ligne");
    expect(db.rows("player_season_stats")).toMatchObject([{ player_id: "a", club_id: "kz", season: "2026", appearances: 20, minutes: 1700 }]);
    const second = await readUnscannedSeason(db, provider, first.state, {}, NOW);
    expect(second.note).toContain("non lue");
    expect(second.state).toMatchObject({ queue: [], done: { a: NOW.toISOString(), g: NOW.toISOString() } });
    expect((await readUnscannedSeason(db, provider, second.state, {}, new Date(NOW.getTime() + 3600000))).state).toBe(second.state);
    const later = await readUnscannedSeason(db, provider, second.state, {}, new Date(NOW.getTime() + 8 * 86400000));
    expect(later.state.queue).toEqual(["g"]);
    expect(calls).toHaveLength(3);
  });
});
