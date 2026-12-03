import { describe, expect, it } from "vitest";
import { getCompetitionType, isKnockoutPhase, competitionPhases } from "@/lib/competitionType";
import { phaseGroups } from "@/lib/groupedStandings";
import { homeCompetitionFormat, homeCurrentTournamentPhase } from "@/lib/homeCompetitionFormat";

describe("coupe avec phase de groupes", () => {
  const cup = { competition_type: "cup", ext: { providerType: "Cup" } };
  const match = (home, away) => ({ phase: "Group Stage", home_club_id: home, away_club_id: away, status: "finished", home_score: 1, away_score: 0 });
  const matches = [match("a", "b"), match("a", "c"), match("b", "c"), match("d", "e"), match("d", "f"), match("e", "f"), { phase: "Round of 16" }];

  it("traite les groupes comme un classement et les tours suivants comme une élimination", () => {
    expect(getCompetitionType(cup, matches)).toBe("hybrid");
    expect(isKnockoutPhase("Group Stage")).toBe(false);
    expect(isKnockoutPhase("Round of 16")).toBe(true);
    expect(competitionPhases(matches, "hybrid")).toEqual(["Group Stage", "Round of 16"]);
    expect(phaseGroups(cup, "2026-2027", matches.filter((m) => m.phase === "Group Stage"), {})).toHaveLength(2);
  });

  it("conserve le tableau classique des coupes sans groupes", () => {
    expect(getCompetitionType(cup, [{ phase: "Round of 16" }, { phase: "Final" }])).toBe("cup");
  });

  it("reconnaît les tours en français sans confondre les qualifications", () => {
    for (const phase of ["16es de finale", "32es de finale", "8e de finale", "Seizièmes de finale"]) {
      expect(isKnockoutPhase(phase)).toBe(true);
    }
    expect(isKnockoutPhase("16e tour de qualification")).toBe(false);
    const fixtures = [{ phase: "Phase de groupes" }, { phase: "16es de finale" }, { phase: "8es de finale" }];
    expect(getCompetitionType(cup, fixtures)).toBe("hybrid");
    expect(competitionPhases(fixtures, "hybrid")).toEqual(["Phase de groupes", "16es de finale", "8es de finale"]);
    expect(getCompetitionType({}, fixtures.slice(1))).toBe("cup");
  });

  it("reconnaît les groupes du Mondial sur l'accueil même avec des tours éliminatoires", () => {
    expect(homeCompetitionFormat({ name: "Coupe du monde U17" }, matches)).toEqual({ cup: true, groupPhase: "Group Stage", leaguePhase: null, knockout: false });
    expect(homeCompetitionFormat(cup, [{ phase: "Final" }]).knockout).toBe(true);
  });

  it("affiche la phase de ligue sans compter les tours de qualification", () => {
    const matches = [{ phase: "League Stage", status: "finished" }, { phase: "2nd Qualifying Round", status: "finished" }, { phase: "Final" }];
    expect(homeCompetitionFormat({ name: "Ligue des champions", competition_type: "cup" }, matches))
      .toEqual({ cup: true, groupPhase: null, leaguePhase: "League Stage", knockout: false });
    expect(homeCompetitionFormat(cup, [{ phase: "Phase de ligue" }]).leaguePhase).toBe("Phase de ligue");
  });

  it("met le tour commencé en avant sur l'accueil sans anticiper le tour futur", () => {
    const now = Date.parse("2026-12-01T12:00:00Z");
    const fixtures = [
      { phase: "Group Stage", status: "finished", kickoff: "2026-11-25T18:00:00Z" },
      { phase: "Round of 32", status: "finished", kickoff: "2026-11-30T18:00:00Z" },
      { phase: "Round of 16", status: "scheduled", kickoff: "2026-12-03T18:00:00Z" },
    ];
    expect(homeCurrentTournamentPhase({ competition_scope: "international" }, fixtures, now)).toBe("Round of 32");
    expect(homeCurrentTournamentPhase({ competition_scope: "europe" }, fixtures, now)).toBeNull();
    fixtures[2] = { ...fixtures[2], status: "live", kickoff: "2026-12-01T11:00:00Z" };
    expect(homeCurrentTournamentPhase({ competition_scope: "international" }, fixtures, now)).toBe("Round of 16");
  });
});
