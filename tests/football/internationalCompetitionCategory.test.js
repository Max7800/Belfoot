import { describe, expect, it } from "vitest";
import { isInternationalQualification } from "@/lib/internationalCompetitionCategory";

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
