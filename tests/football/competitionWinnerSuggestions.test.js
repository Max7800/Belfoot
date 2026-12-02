import { describe, expect, it } from "vitest";
import { loadCupWinnerSuggestions, mergeOfficialChampionsPilot } from "@/lib/competitionWinnerSuggestions";
import championsPilot from "@/lib/uefaChampionsPilot.json";
import { createFakeSupabase } from "../helpers/fakeSupabase";

describe("analyse administrative des finales en base", () => {
  it("propose toutes les saisons UEFA connues depuis la première sans inventer de lien vers un club", () => {
    expect(championsPilot.items).toHaveLength(71);
    expect(new Set(championsPilot.items.map((row) => row.season)).size).toBe(71);
    expect(championsPilot.items[0]).toMatchObject({ season: "1955-1956", winner: "Real Madrid" });
    expect(championsPilot.items.at(-1)).toMatchObject({ season: "2025-2026", winner: "Paris Saint-Germain" });
    expect(championsPilot.items.map((row) => row.season)).toEqual(Array.from({ length: 71 }, (_, i) => `${1955 + i}-${1956 + i}`));
    const items = mergeOfficialChampionsPilot([], { provider: "apifootball", external_id: "2" });
    expect(items).toHaveLength(71);
    expect(items.every((item) => item.source && !item.clubId)).toBe(true);
    expect(mergeOfficialChampionsPilot([], { provider: "apifootball", external_id: "3" })).toEqual([]);
  });
  it("garde un lien existant seulement si les noms concordent et signale les divergences", () => {
    const rows = [
      { season: "1976-1977", status: "candidate", winner: "Liverpool", clubId: "club-1" },
      { season: "1977-1978", status: "candidate", winner: "Autre club", clubId: "club-2" },
    ];
    const result = mergeOfficialChampionsPilot(rows, { provider: "apifootball", external_id: "2" });
    expect(result.find((item) => item.season === "1976-1977")).toMatchObject({ status: "candidate", clubId: "club-1", source: championsPilot.source });
    expect(result.find((item) => item.season === "1977-1978")).toMatchObject({ status: "needs_review", reason: expect.stringContaining("Autre club") });
  });
  it("propose uniquement les saisons importées et ne modifie aucune donnée", async () => {
    const db = createFakeSupabase({ seasons: [{ id: "s1", label: "2024-2025", competition_id: "c" }, { id: "s2", label: "2023-2024", competition_id: "c" }], clubs: [{ id: "a", name: "Club A" }], matches: [{ id: "m", competition_id: "c", season_id: "s1", round_raw: "Final", status: "finished", home_club_id: "a", away_club_id: "b", home_score: 2, away_score: 1, ext: { status_short: "FT" } }] });
    const items = await loadCupWinnerSuggestions(db, { id: "c", competition_type: "cup", ext: { full_competition_seasons: { "2024-2025": "date" } } });
    expect(items).toEqual([{ season: "2024-2025", status: "candidate", winner: "Club A", clubId: "a", matchId: "m" }, { season: "2023-2024", status: "needs_review", reason: "Import complet non confirmé" }]);
    expect(db.rows("matches")).toHaveLength(1);
  });
  it("analyse aussi les finales d'un format mixte", async () => {
    const db = createFakeSupabase({ seasons: [{ id: "s", label: "2024-2025", competition_id: "c" }], clubs: [{ id: "a", name: "Club A" }], matches: [{ id: "m", competition_id: "c", season_id: "s", round_raw: "Final", status: "finished", home_club_id: "a", away_club_id: "b", home_score: 2, away_score: 1, ext: { status_short: "FT" } }] });
    expect(await loadCupWinnerSuggestions(db, { id: "c", competition_type: "hybrid", ext: { full_competition_seasons: { "2024-2025": "date" } } })).toMatchObject([{ season: "2024-2025", status: "candidate", winner: "Club A" }]);
  });
  it("écarte une double finale et une équipe inconnue", async () => {
    const m = { competition_id: "c", season_id: "s", round_raw: "Final", status: "finished", home_club_id: "a", away_club_id: "b", home_score: 2, away_score: 1, ext: { status_short: "FT" } };
    const db = createFakeSupabase({ seasons: [{ id: "s", label: "2024", competition_id: "c" }], matches: [{ ...m, id: "m1" }, { ...m, id: "m2" }], clubs: [] });
    expect(await loadCupWinnerSuggestions(db, { id: "c", competition_type: "cup", ext: { full_competition_seasons: { "2024": "date" } } })).toMatchObject([{ status: "needs_review", reason: "ordre_manches_inconnu" }]);
  });
  it("propose un champion marqué explicitement seulement si tous les matchs sont terminés", async () => {
    const db = createFakeSupabase({ seasons: [{ id: "s", label: "2024", competition_id: "c" }], clubs: [{ id: "a", name: "Club A" }], matches: [{ id: "m", competition_id: "c", season_id: "s", status: "finished" }] });
    const comp = { id: "c", competition_type: "league", ext: { full_competition_seasons: { "2024": "date" }, standings_by_season: { "2024": [{ rows: [{ rank: 1, club: "a", played: 1, description: "Champion" }] }] } } };
    expect(await loadCupWinnerSuggestions(db, comp)).toMatchObject([{ status: "candidate", winner: "Club A" }]);
  });
});
