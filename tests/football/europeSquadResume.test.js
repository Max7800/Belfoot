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
      { competition_id: "comp", season_id: "season", phase: "2nd Qualifying Round", home_club_id: "a", away_club_id: "b" },
      { competition_id: "comp", season_id: "season", phase: "League Stage", home_club_id: "b", away_club_id: "c" },
    ], player_season_stats: [{ id: "saved", club_id: "a", goals: 4 }] });
    const ctx = { season: "2026-2027", optimizeEuropeanSquads: true, clubBatchSize: 1 };
    const first = await syncSquads(db, competition, ctx);
    expect(first.progress).toMatchObject({ current: 2, total: 3 });
    expect(calls).toEqual(["b"]);
    const second = await syncSquads(db, competition, { ...ctx, startClubIndex: first.progress.current });
    expect(second.complete).toBe(true);
    expect(calls).toEqual(["b", "c"]);
    expect(db.rows("player_season_stats")).toContainEqual({ id: "saved", club_id: "a", goals: 4 });
    await syncSquads(db, competition, { ...ctx, europeChangedClubIds: ["a"] });
    expect(calls).toEqual(["b", "c", "a"]);
  });
});
