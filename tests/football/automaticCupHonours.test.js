import { describe, expect, it, vi } from "vitest";
import { confirmedCupWinner, saveConfirmedCupWinner } from "@/lib/automaticCupHonours";
import { competitionHonours, clubCompetitionHonours } from "@/lib/competitionHonours";

const id = "a9fdcedd-0bcd-42ed-8457-a401aa365556";
const competition = { id, provider: "apifootball", public_visible: true };
const season = { id: "season", label: "2026-2027" };
const final = { external_id: "77", round: "Final", status: "finished", status_short: "FT", kickoff: "2027-05-30T19:00:00Z", home_ext: "1", away_ext: "2", home_name: "Paris Saint-Germain", away_name: "Chelsea", home_score: 2, away_score: 1, home_winner: true, away_winner: false };
const map = { "1": "b864d38b-b935-4118-ad69-9006e0d31939", "2": "22991949-3ae8-4161-b5a9-c3f7131e468b" };
const args = (matches, extra = {}) => ({ competition, season, matches, clubMap: map, now: Date.parse("2027-05-31T12:00:00Z"), ...extra });

describe("vainqueur automatique de coupe", () => {
  it("accepte une finale terminée et conserve son origine", () => {
    expect(confirmedCupWinner(args([final]))).toEqual({ competition_id: id, season_id: "season", season_label: "2026-2027", club_id: map["1"], winner_name: "Paris Saint-Germain", final_external_id: "77" });
  });
  it("accepte les tirs au but explicites, y compris un score nul aux penalties", () => {
    const shootout = { ...final, home_score: 1, away_score: 1, status_short: "PEN", home_penalties: 0, away_penalties: 3, home_winner: false, away_winner: true };
    expect(confirmedCupWinner(args([shootout])).club_id).toBe(map["2"]);
    expect(confirmedCupWinner(args([{ ...shootout, home_penalties: null }]))).toBeNull();
    expect(confirmedCupWinner(args([{ ...shootout, home_winner: true }]))).toBeNull();
  });
  it("rejette les données partielles, anciennes, contradictoires ou les demi-finales", () => {
    for (const bad of [
      { ...final, round: "Semi-finals" }, { ...final, round: "Final", status: "live" },
      { ...final, status_short: "AWD" }, { ...final, home_score: 1, away_score: 1 },
      { ...final, home_winner: false }, { ...final, away_ext: null }, { ...final, kickoff: "2028-01-01T00:00:00Z" }, { ...final, kickoff: "2026-05-30T19:00:00Z" },
    ]) expect(confirmedCupWinner(args([bad]))).toBeNull();
    expect(confirmedCupWinner(args([final, final]))).toBeNull();
    expect(confirmedCupWinner(args([final], { season: { id: "s", label: "2025-2026" } }))).toBeNull();
    expect(confirmedCupWinner(args([final], { competition: { ...competition, id: "72bd27e6-04d2-4aa9-b6d7-622efbdb611f" } }))).toBeNull();
  });
  it("enregistre sans écraser une édition déjà enregistrée", async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const maybeSingle = vi.fn().mockResolvedValue({ data: { locked: false }, error: null });
    const query = { select: () => query, eq: () => query, maybeSingle };
    const db = { from: vi.fn((table) => table === "matches" ? query : ({ upsert })) };
    expect(await saveConfirmedCupWinner(db, args([final]))).toBe(true);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ final_external_id: "77" }), { onConflict: "competition_id,season_label", ignoreDuplicates: true });
    expect(await saveConfirmedCupWinner(db, args([{ ...final, round: "Semi-finals" }]))).toBe(false);
    expect(upsert).toHaveBeenCalledTimes(1);
    maybeSingle.mockResolvedValueOnce({ data: { locked: true }, error: null });
    expect(await saveConfirmedCupWinner(db, args([final]))).toBe(false);
    expect(upsert).toHaveBeenCalledTimes(1);
  });
  it("ajoute le titre sur les deux pages sans doubler une saison historique", () => {
    const row = { competition_id: id, season_label: "2026-2027", club_id: map["1"], winner_name: "Paris Saint-Germain" };
    const historical = { ...row, season_label: "2025-2026" };
    const honours = competitionHonours(competition, [row, row, historical]);
    expect(honours.editions.filter((x) => x.season === "2026-2027")).toHaveLength(1);
    expect(honours.ranking.find((x) => x.winner === "Paris Saint-Germain").titles).toBe(3);
    expect(clubCompetitionHonours(map["1"], [row]).find((x) => x.title === "Ligue des champions").count).toBe(3);
  });
});
