import { describe, expect, it } from "vitest";
import { pinnedSelectionCompetitions } from "@/lib/selectionLiveOverrides";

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
});
