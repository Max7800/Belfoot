import { describe, expect, it } from "vitest";
import { registerProvider } from "@/modules/football/providers";
import { syncSquads } from "@/modules/football/syncSquads";
import { createFakeSupabase } from "../helpers/fakeSupabase";

describe("reprise des effectifs européens", () => {
  it("saute un club étranger éliminé sans perdre ses stats ni décaler le curseur", async () => {
    const calls = [];
    registerProvider({ key: "scope-test", async fetchSquadPlayers(club) { calls.push(club.external_id); return []; } });
    const competition = { id: "comp", name: "Europa", provider: "scope-test", external_id: "3" };
    const clubs = [
      { id: "a", source: "scope-test", external_id: "a", ext: { country: "France" } },
      { id: "b", source: "scope-test", external_id: "b", ext: { country: "Belgium" } },
      { id: "c", source: "scope-test", external_id: "c", ext: { country: "Germany" } },
    ];
    const db = createFakeSupabase({ clubs, seasons: [{ id: "season", competition_id: "comp", label: "2026-2027" }], matches: [
      { competition_id: "comp", season_id: "season", phase: "2nd Qualifying Round", status: "finished", kickoff: "2026-08-01T12:00:00Z", home_club_id: "a", away_club_id: "b" },
      { competition_id: "comp", season_id: "season", phase: "League Stage", home_club_id: "b", away_club_id: "c" },
    ], player_season_stats: [{ id: "saved", club_id: "a", competition_id: "comp", season_id: "season", synced_at: "2026-11-28T00:00:00Z", goals: 4 }] });
    const ctx = { season: "2026-2027", optimizeEuropeanSquads: true, europeBaselineAt: "2026-11-27T00:00:00Z", clubBatchSize: 1 };
    const first = await syncSquads(db, competition, ctx);
    expect(first.progress).toMatchObject({ current: 2, total: 3 });
    expect(calls).toEqual(["b"]);
    const second = await syncSquads(db, competition, { ...ctx, startClubIndex: first.progress.current });
    expect(second.complete).toBe(true);
    expect(calls).toEqual(["b", "c"]);
    expect(db.rows("player_season_stats")[0]).toMatchObject({ id: "saved", club_id: "a", goals: 4 });
    await syncSquads(db, competition, { ...ctx, europeChangedClubIds: ["a"] });
    expect(calls).toEqual(["b", "c", "a"]);
  });
  it("retente une équipe qualifiée si ses statistiques précédentes sont absentes", async () => {
    const calls = [];
    registerProvider({ key: "missing-scope-test", async fetchSquadPlayers(club) { calls.push(club.external_id); return []; } });
    const competition = { id: "comp", name: "Europa", provider: "missing-scope-test", external_id: "3" };
    const db = createFakeSupabase({ clubs: [{ id: "a", source: "missing-scope-test", external_id: "a", ext: { country: "France" } }], seasons: [{ id: "season", competition_id: "comp", label: "2026-2027" }], matches: [{ competition_id: "comp", season_id: "season", phase: "2nd Qualifying Round", status: "finished", kickoff: "2026-08-01T12:00:00Z", home_club_id: "a", away_club_id: null }] });
    await syncSquads(db, competition, { season: "2026-2027", optimizeEuropeanSquads: true, europeBaselineAt: "2026-11-27T00:00:00Z", clubBatchSize: 1 });
    expect(calls).toEqual(["a"]);
  });
});
