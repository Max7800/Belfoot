import { describe, expect, it } from "vitest";
import { competitionHonours } from "@/lib/competitionHonours";

describe("palmarès de la Pro League", () => {
  const honours = competitionHonours({ id: "72bd27e6-04d2-4aa9-b6d7-622efbdb611f" });
  it("couvre chaque édition de 1974-1975 à 2025-2026 sans saison inventée", () => {
    expect(honours.editions).toHaveLength(52);
    expect(honours.editions[0]).toMatchObject({ season: "2025-2026", winner: "Club Bruges" });
    expect(honours.editions.at(-1)).toMatchObject({ season: "1974-1975", winner: "RWDM" });
    expect(new Set(honours.editions.map((row) => row.season)).size).toBe(52);
    expect(honours.editions.find((row) => row.endYear === 1983)?.winner).toBe("Standard de Liège");
    expect(honours.editions.find((row) => row.endYear === 1997)?.winner).toBe("Lierse SK");
  });
  it("compte seulement les titres présents dans la période et distingue les compétitions", () => {
    expect(honours.ranking.reduce((sum, row) => sum + row.titles, 0)).toBe(52);
    expect(honours.ranking.find((row) => row.winner === "SK Beveren")?.titles).toBe(2);
    expect(competitionHonours({ id: "another-competition", external_id: "144" })).toBeNull();
  });
});
