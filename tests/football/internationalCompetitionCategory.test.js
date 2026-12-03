import { describe, expect, it } from "vitest";
import { isInternationalQualification, matchesInternationalFilter, sortInternationalCompetitions } from "@/lib/internationalCompetitionCategory";

describe("qualifications internationales", () => {
  it("reconnaît les qualifications françaises et celles du fournisseur", () => {
    expect(isInternationalQualification({ name: "Qualifications Euro U21" })).toBe(true);
    expect(isInternationalQualification({ name: "Qualifications Coupe du monde (Europe)" })).toBe(true);
    expect(isInternationalQualification({ name: "World Cup - Qualification Europe" })).toBe(true);
    expect(isInternationalQualification({ name: "Euro", ext: { providerName: "Euro Qualifying" } })).toBe(true);
  });
  it("laisse les tournois et la Ligue des nations dans la liste générale", () => {
    expect(isInternationalQualification({ name: "Coupe du monde U17" })).toBe(false);
    expect(isInternationalQualification({ name: "Ligue des nations" })).toBe(false);
    expect(isInternationalQualification()).toBe(false);
  });
});

it("filtre les familles de compétitions et garde leurs qualifications", () => {
  expect(matchesInternationalFilter({ name: "Qualifications Euro U21" }, "euro")).toBe(true);
  expect(matchesInternationalFilter({ name: "Coupe du monde U17" }, "world")).toBe(true);
  expect(matchesInternationalFilter({ name: "World Cup - Qualification Europe" }, "world")).toBe(true);
  expect(matchesInternationalFilter({ name: "Ligue des nations" }, "nations")).toBe(true);
  expect(matchesInternationalFilter({ name: "UEFA Nations League" }, "nations")).toBe(true);
  expect(matchesInternationalFilter({ name: "Ligue des nations" }, "world")).toBe(false);
  expect(matchesInternationalFilter({ name: "Euro U21" }, "qualifications")).toBe(false);
});
it("privilégie le direct puis les matchs proches des saisons publiques, sans supprimer les autres", () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  const comps = [{ id: "ancien" }, { id: "avenir" }, { id: "direct" }, { id: "brouillon" }];
  const seasons = comps.map((c) => ({ id: "s-" + c.id, competition_id: c.id, public_active: c.id !== "brouillon", import_status: c.id === "brouillon" ? "draft" : "active" }));
  const matches = [
    { competition_id: "ancien", season_id: "s-ancien", kickoff: "2026-11-01T12:00:00Z", status: "finished" },
    { competition_id: "avenir", season_id: "s-avenir", kickoff: "2026-12-04T12:00:00Z", status: "scheduled" },
    { competition_id: "direct", season_id: "s-direct", kickoff: "2026-12-03T11:00:00Z", status: "live" },
    { competition_id: "brouillon", season_id: "s-brouillon", kickoff: "2026-12-03T11:00:00Z", status: "live" },
  ];
  expect(sortInternationalCompetitions(comps, matches, seasons, now).map((c) => c.id)).toEqual(["direct", "avenir", "ancien", "brouillon"]);
});
