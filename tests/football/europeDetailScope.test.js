import { describe, expect, it } from "vitest";
import { isEuropeanQualifyingPhase, needsEuropeanMatchDetails, needsEuropeanSquadRefresh, optimizeEuropeanDetails } from "@/modules/football/europeDetailScope";

describe("détails européens", () => {
  const clubs = { be: { ext: { country: "Belgium" } }, nl: { ext: { country: "Netherlands" } }, fr: { ext: { country: "France" } } };
  const match = (phase, home_club_id, away_club_id) => ({ phase, home_club_id, away_club_id });
  it("limite les qualifications étrangères et garde les matchs belges", () => {
    expect(needsEuropeanMatchDetails(match("2nd Qualifying Round", "nl", "fr"), clubs)).toBe(false);
    expect(needsEuropeanMatchDetails(match("Playoff round", "be", "fr"), clubs)).toBe(true);
    expect(needsEuropeanMatchDetails(match("League Stage", "nl", "fr"), clubs)).toBe(true);
  });
  it("conserve les phases et clubs inconnus et les barrages de phase finale", () => {
    expect(needsEuropeanMatchDetails(match("2nd Qualifying Round", "missing", "fr"), clubs)).toBe(true);
    expect(needsEuropeanMatchDetails(match(null, "nl", "fr"), clubs)).toBe(true);
    expect(isEuropeanQualifyingPhase("Knockout Round Play-offs")).toBe(false);
  });
  it("ne modifie que les deux compétitions visées", () => {
    expect(optimizeEuropeanDetails({ provider: "apifootball", external_id: "3" })).toBe(true);
    expect(optimizeEuropeanDetails({ provider: "apifootball", external_id: "848" })).toBe(true);
    expect(optimizeEuropeanDetails({ provider: "apifootball", external_id: "2" })).toBe(false);
  });
});

describe("effectifs européens après une première passe", () => {
  const foreign = { id: "foreign", ext: { country: "France" } };
  const belgian = { id: "be", ext: { country: "Belgium" } };
  const qualifying = { phase: "2nd Qualifying Round", home_club_id: "foreign", away_club_id: "be" };
  it("conserve les statistiques du club éliminé sans actualisation répétée", () => {
    expect(needsEuropeanSquadRefresh(foreign, [qualifying], new Set())).toBe(false);
    expect(needsEuropeanSquadRefresh(foreign, [qualifying], new Set(["foreign"]))).toBe(true);
    expect(needsEuropeanSquadRefresh(belgian, [qualifying], new Set())).toBe(true);
  });
  it("actualise les qualifiés et protège les données incertaines", () => {
    expect(needsEuropeanSquadRefresh(foreign, [qualifying, { ...qualifying, phase: "League Stage" }], new Set())).toBe(true);
    expect(needsEuropeanSquadRefresh(foreign, [], new Set())).toBe(true);
    expect(needsEuropeanSquadRefresh({ ...foreign, ext: {} }, [qualifying], new Set())).toBe(true);
    expect(needsEuropeanSquadRefresh(foreign, [{ ...qualifying, phase: null }], new Set())).toBe(true);
  });
});
