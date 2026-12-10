import { describe, expect, it } from "vitest";
import { pinnedSelectionCompetitions, prepareSelectionLivePin, removeSelectionLivePin } from "@/lib/selectionLiveOverrides";

describe("maintien temporaire du suivi international", () => {
  it("ne maintient que les identifiants avec une date future valide", () => {
    const now = Date.parse("2026-12-10T16:00:00Z");
    const settings = { football_live_competition_until: {
      active: "2026-12-14T00:00:00Z", expire: "2026-12-10T16:00:00Z", invalide: "jamais", nombre: 42,
    } };
    expect([...pinnedSelectionCompetitions(settings, now)]).toEqual(["active"]);
    expect([...pinnedSelectionCompetitions({}, now)]).toEqual([]);
    expect([...pinnedSelectionCompetitions({ football_live_competition_until: [] }, now)]).toEqual([]);
  });
  it("accepte une échéance bornée et conserve les autres maintiens", () => {
    const now = Date.parse("2026-12-10T16:00:00Z");
    const competitions = [{ id: "wc", name: "Mondial U17", competition_scope: "international", provider: "apifootball" }];
    const result = prepareSelectionLivePin({ autre: "2026-12-20T00:00:00Z" }, competitions, "wc", "2026-12-13T23:00:00Z", now);
    expect(result).toEqual({ autre: "2026-12-20T00:00:00Z", wc: "2026-12-13T23:00:00.000Z" });
    expect(removeSelectionLivePin(result, "wc")).toEqual({ autre: "2026-12-20T00:00:00Z" });
    expect(pinnedSelectionCompetitions({ football_live_competition_until: result }, now).has("wc")).toBe(true);
  });
  it("refuse une compétition non éligible et une échéance manquante, passée ou trop éloignée", () => {
    const now = Date.parse("2026-12-10T16:00:00Z"), competitions = [{ id: "wc", competition_scope: "international", provider: "apifootball" }, { id: "club", competition_scope: "europe", provider: "apifootball" }];
    expect(() => prepareSelectionLivePin({}, competitions, "club", "2026-12-11T00:00:00Z", now)).toThrow(/internationale/);
    for (const date of ["", "invalide", "2026-12-10T16:00:00Z", "2027-01-11T16:00:01Z"]) expect(() => prepareSelectionLivePin({}, competitions, "wc", date, now)).toThrow(/31 prochains jours/);
  });
});
