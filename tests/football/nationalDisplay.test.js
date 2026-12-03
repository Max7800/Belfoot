import { describe, expect, it } from "vitest";
import { isDisplayedNationalTeam, pickNationalTabs, requestedNationalTab } from "@/lib/nationalCategories";
import { UEFA_U21_FLAG_CODES, UEFA_U21_NAMES } from "@/lib/uefaDraw";

describe("affichage des sélections", () => {
  it("cache les U16 et U18 sans modifier les sélections ou les autres catégories", () => {
    const teams = ["U16", "U17", "U18", "U19", "U21"].map((age) => ({ id: age, name: `Belgium ${age}`, team_type: "national" }));
    expect(pickNationalTabs(teams).map((team) => team.id)).toEqual(["U21", "U19", "U17"]);
    expect(isDisplayedNationalTeam(teams[0])).toBe(false);
    expect(requestedNationalTab(pickNationalTabs(teams), teams, "U18")).toBeNull();
    expect(teams).toHaveLength(5);
  });
  it("prévoit un drapeau pour chaque équipe possible du tirage U21", () => {
    expect(Object.keys(UEFA_U21_FLAG_CODES).sort()).toEqual(Object.keys(UEFA_U21_NAMES).sort());
    expect(UEFA_U21_FLAG_CODES.England).toBe("gb-eng");
  });
});
