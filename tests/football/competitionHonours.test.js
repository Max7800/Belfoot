import { describe, expect, it } from "vitest";
import { competitionHonours, clubCompetitionHonours, mergeClubHonours } from "@/lib/competitionHonours";

describe("palmarès de la Pro League", () => {
  const honours = competitionHonours({ id: "72bd27e6-04d2-4aa9-b6d7-622efbdb611f" });
  it("couvre les éditions depuis la création sans inventer les années de guerre", () => {
    expect(honours.editions).toHaveLength(123);
    expect(honours.editions[0]).toMatchObject({ season: "2025-2026", winner: "Club Bruges" });
    expect(honours.editions.at(-1)).toMatchObject({ season: "1895-1896", winner: "FC Liège" });
    expect(new Set(honours.editions.map((row) => row.season)).size).toBe(123);
    expect(honours.editions.some((row) => [1915, 1940, 1945].includes(row.endYear))).toBe(false);
    expect(honours.editions.find((row) => row.endYear === 1983)?.winner).toBe("Standard de Liège");
    expect(honours.editions.find((row) => row.endYear === 1997)?.winner).toBe("Lierse SK");
  });
  it("compte les titres des éditions recensées et distingue les compétitions", () => {
    expect(honours.ranking.reduce((sum, row) => sum + row.titles, 0)).toBe(123);
    expect(honours.ranking.find((row) => row.winner === "Anderlecht")?.titles).toBe(34);
    expect(honours.ranking.find((row) => row.winner === "Club Bruges")?.titles).toBe(20);
    expect(honours.ranking.find((row) => row.winner === "SK Beveren")?.titles).toBe(2);
    expect(competitionHonours({ id: "another-competition", external_id: "144" })).toBeNull();
  });
  it("alimente le club identifié sans doubler une entrée manuelle ni confondre les clubs disparus", () => {
    const linked = clubCompetitionHonours("1dd8dc41-0a5d-4e53-9d7e-b7024cdffca1");
    expect(linked[0].count).toBe(34);
    expect(mergeClubHonours([{ title: "Champion de Belgique", count: 33 }, { title: "Coupe de Belgique", count: 9 }], linked)).toHaveLength(2);
    expect(clubCompetitionHonours("97f2b450-320e-42bd-a97d-5d29c5bf7372")).toEqual([]);
  });
});
