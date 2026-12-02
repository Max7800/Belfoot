import { describe, expect, it } from "vitest";
import { registerProvider } from "@/modules/football/providers";
import { syncLineups } from "@/modules/football/syncLineups";
import { createFakeSupabase } from "../helpers/fakeSupabase";

describe("réparation des convocations nationales sur une grande compétition", () => {
  it("ne recherche pas de convocations nationales dans les matchs entre clubs connus", async () => {
    registerProvider({ key: "club-only", async fetchMatchPlayerStats() { return []; } });
    const matches = Array.from({ length: 330 }, (_, i) => ({ id: `club-match-${i}`, competition_id: "c", season_id: "s", external_id: String(i + 1), status: "finished", kickoff: new Date(Date.UTC(2026, 10, 30) - i * 3600000).toISOString(), home_club_id: "home", away_club_id: "away", player_stats_synced_at: "2026-11-30T00:00:00Z" }));
    const db = createFakeSupabase({ clubs: [{ id: "nat", source: "club-only", team_type: "national" }], matches, seasons: [{ id: "s", competition_id: "c", label: "2026-2027" }] });
    let queries = 0;
    const from = db.from.bind(db);
    db.from = (table) => {
      const builder = from(table);
      const filter = builder.in.bind(builder);
      builder.in = (column, values) => {
        if (table === "match_player_stats" && column === "match_id") queries++;
        return filter(column, values);
      };
      return builder;
    };
    const result = await syncLineups(db, { id: "c", name: "Test", provider: "club-only", ext: { coverage: { fixtures: { lineups: false, statistics_fixtures: false } } } }, { season: "2026-2027", drain: true });
    expect(result.complete).toBe(true);
    expect(queries).toBe(0);
  });
  it("lit les matchs par petits lots, retrouve un joueur tardif et ne relance pas le fournisseur", async () => {
    let providerCalls = 0;
    registerProvider({ key: "batch-national", async fetchMatchPlayerStats() { providerCalls++; return []; } });
    const clubs = Array.from({ length: 346 }, (_, i) => ({ id: `national-${i}`, source: "batch-national", external_id: String(i), team_type: "national" }));
    const matches = Array.from({ length: 330 }, (_, i) => ({ id: `match-${i}`, competition_id: "c", season_id: "s", external_id: String(i + 1), status: "finished", kickoff: new Date(Date.UTC(2026, 10, 30) - i * 3600000).toISOString(), home_club_id: "national-345", away_club_id: "opponent", player_stats_synced_at: "2026-11-30T00:00:00Z" }));
    const db = createFakeSupabase({
      clubs, matches,
      seasons: [{ id: "s", competition_id: "c", label: "2026-2027" }],
      players: [{ id: "player-1", source: "batch-national", external_id: "123", name: "Joueur" }],
      match_player_stats: [{ id: "row-1", match_id: "match-300", competition_id: "c", club_id: "national-345", player_external_id: "123", player_id: null, player_name: "Joueur", locked: false, starter: true }],
    });
    const batches = [];
    const from = db.from.bind(db);
    db.from = (table) => {
      const builder = from(table);
      const filter = builder.in.bind(builder);
      builder.in = (column, values) => {
        if (table === "match_player_stats" && column === "match_id") batches.push(values.length);
        return filter(column, values);
      };
      return builder;
    };
    const result = await syncLineups(db, { id: "c", name: "Test", provider: "batch-national", ext: { coverage: { fixtures: { lineups: false, statistics_fixtures: false } } } }, { season: "2026-2027", drain: true });
    expect(result.complete).toBe(true);
    expect(batches).toEqual([80, 80, 80, 80, 10]);
    expect(db.rows("match_player_stats")[0].player_id).toBe("player-1");
    expect(db.rows("national_match_callups")[0]).toMatchObject({ match_id: "match-300", national_team_id: "national-345", player_id: "player-1" });
    expect(providerCalls).toBe(0);
  });
  it("interrompt la réparation si un lot de lecture échoue", async () => {
    registerProvider({ key: "batch-failure", async fetchMatchPlayerStats() { return []; } });
    const matches = Array.from({ length: 100 }, (_, i) => ({ id: `m-${i}`, competition_id: "c", season_id: "s", external_id: String(i + 1), status: "finished", kickoff: new Date(Date.UTC(2026, 10, 30) - i * 3600000).toISOString(), player_stats_synced_at: "2026-11-30T00:00:00Z" }));
    const db = createFakeSupabase({
      clubs: [{ id: "nat", source: "batch-failure", external_id: "1", team_type: "national" }], matches,
      seasons: [{ id: "s", competition_id: "c", label: "2026-2027" }],
      players: [{ id: "p", source: "batch-failure", external_id: "123" }],
      match_player_stats: [{ id: "r", match_id: "m-0", competition_id: "c", club_id: "nat", player_external_id: "123", player_id: null, locked: false }],
    });
    const failure = new Error("lecture indisponible");
    let queries = 0;
    const from = db.from.bind(db);
    db.from = (table) => {
      const builder = from(table);
      const filter = builder.in.bind(builder);
      builder.in = (column, values) => {
        if (table === "match_player_stats" && column === "match_id" && ++queries === 2) builder.then = (resolve) => resolve({ data: null, error: failure });
        return filter(column, values);
      };
      return builder;
    };
    await expect(syncLineups(db, { id: "c", name: "Test", provider: "batch-failure", ext: { coverage: { fixtures: { lineups: false, statistics_fixtures: false } } } }, { season: "2026-2027", drain: true })).rejects.toBe(failure);
    expect(db.rows("match_player_stats")[0].player_id).toBeNull();
    expect(db.rows("national_match_callups")).toHaveLength(0);
  });
});
