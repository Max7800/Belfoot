import { describe, expect, it } from "vitest";
import { competitionMatchPath } from "@/lib/competitionRoutes";
import { currentInternationalKnockoutPhase } from "@/lib/competitionType";

describe("navigation dans un tournoi", () => {
  it("renvoie au tour et à la saison du match", () => {
    const url = competitionMatchPath({ slug: "mondial-u17" }, { phase: "Round of 32", season_id: "season-1" });
    const parsed = new URL(url, "https://example.test");
    expect(parsed.pathname).toBe("/competitions/mondial-u17");
    expect(parsed.searchParams.get("tab")).toBe("matchs");
    expect(parsed.searchParams.get("phase")).toBe("Round of 32");
    expect(parsed.searchParams.get("season")).toBe("season-1");
  });
  it("garde un lien simple quand le tour est absent", () => {
    expect(competitionMatchPath({ slug: "pro-league" }, {})).toBe("/competitions/pro-league");
  });
  it("choisit le dernier tour commencé sans anticiper les huitièmes", () => {
    const matches = [
      { phase: "Group Stage", status: "finished", kickoff: "2026-11-25T18:00:00Z" },
      { phase: "Round of 32", status: "finished", kickoff: "2026-11-30T18:00:00Z" },
      { phase: "Round of 16", status: "scheduled", kickoff: "2026-12-03T18:00:00Z" },
    ];
    expect(currentInternationalKnockoutPhase(matches, Date.parse("2026-12-01T12:00:00Z"))).toBe("Round of 32");
    matches[2] = { ...matches[2], status: "live", kickoff: "2026-12-01T11:00:00Z" };
    expect(currentInternationalKnockoutPhase(matches, Date.parse("2026-12-01T12:00:00Z"))).toBe("Round of 16");
    expect(currentInternationalKnockoutPhase(matches.slice(0, 1))).toBeNull();
  });
});
