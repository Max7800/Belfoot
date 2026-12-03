import { describe, expect, it } from "vitest";
import { nationalFeaturedKnockoutStage, nationalStageFixtures, nationalStageMatch, sortNationalCompetitions, prioritizeResultCompetition, nationalStandingSeason, orderNationalStandings } from "@/lib/nationalCompetitionOrder";

it("présente quatre affiches au plus du même tour et de la même édition, sans doubler les manches", () => {
  const stage = { id: "belgique", competition_id: "nl", season_id: "2026", phase: "Quarter-finals", home_club_id: "bel", away_club_id: "ger", kickoff: "2027-03-20T20:00:00Z" };
  const fixture = (id, home, away, extras = {}) => ({ ...stage, id, home_club_id: home, away_club_id: away, ...extras });
  const matches = [fixture("retour", "ger", "bel"), fixture("autre", "a", "b"), fixture("trois", "c", "d"), fixture("quatre", "e", "f"), fixture("cinq", "g", "h"), fixture("saison", "i", "j", { season_id: "2028" }), fixture("competition", "k", "l", { competition_id: "autre" }), fixture("tour", "m", "n", { phase: "Semi-finals" }), stage];
  const result = nationalStageFixtures(stage, matches, "bel", Date.parse("2027-03-01"));
  expect(result).toHaveLength(4);
  expect(result[0].id).toBe("belgique");
  expect(result.map((match) => match.id)).not.toContain("retour");
  expect(result.every((match) => match.competition_id === "nl" && match.season_id === "2026" && match.phase === "Quarter-finals")).toBe(true);
});

it("n'invente pas d'affiches si la compétition, l'édition ou le tour manquent", () => {
  expect(nationalStageFixtures({ phase: "Quarter-finals" }, [])).toEqual([]);
  expect(nationalStageFixtures({ competition_id: "nl", season_id: "2026", phase: "Group Stage" }, [])).toEqual([]);
});

it("présente le tour du match affiché sans inventer une progression", () => {
  expect(nationalFeaturedKnockoutStage({ phase: "Round of 16" })).toBe("8es de finale");
  expect(nationalFeaturedKnockoutStage({ phase: "Group Stage", round_raw: "Quarter-finals" })).toBe("Quarts de finale");
  expect(nationalFeaturedKnockoutStage({ phase: "Group Stage" })).toBeNull();
  expect(nationalFeaturedKnockoutStage(null)).toBeNull();
});

it("présente un prochain tour confirmé uniquement dans la même compétition et édition", () => {
  const featured = { id: "ancien", status: "finished", phase: "Group Stage", competition_id: "nl", season_id: "2026" };
  const next = { id: "suivant", status: "scheduled", phase: "Quarter-finals", competition_id: "nl", season_id: "2026" };
  expect(nationalStageMatch(featured, [next])).toBe(next);
  expect(nationalStageMatch(featured, [{ ...next, competition_id: "autre" }])).toBe(featured);
  expect(nationalStageMatch(featured, [{ ...next, season_id: "2028" }])).toBe(featured);
  expect(nationalStageMatch(featured, [{ ...next, phase: "Group Stage" }, next])).toBe(featured);
  expect(nationalStageMatch({ ...featured, status: "scheduled" }, [next]).id).toBe("ancien");
  const live = { ...featured, status: "live" };
  expect(nationalStageMatch(live, [next])).toBe(live);
});

describe("classements d'une sélection", () => {
  it("place le tournoi en cours avant les anciennes qualifications sans muter la liste", () => {
    const now = Date.parse("2026-11-21T12:00:00Z");
    const old = { compId: "qualifs", matches: [{ kickoff: "2026-03-10T12:00:00Z" }] };
    const current = { compId: "mondial", matches: [{ kickoff: "2026-11-20T12:00:00Z" }, { kickoff: "2026-11-26T12:00:00Z" }] };
    const input = [old, current];
    expect(sortNationalCompetitions(input, now).map((item) => item.compId)).toEqual(["mondial", "qualifs"]);
    expect(input[0]).toBe(old);
  });
  it("place la dernière compétition jouée avant les anciennes hors période active", () => {
    const now = Date.parse("2026-11-21T12:00:00Z");
    expect(sortNationalCompetitions([{ compId: "old", matches: [{ kickoff: "2025-01-01" }] }, { compId: "new", matches: [{ kickoff: "2026-03-01" }] }], now).map((item) => item.compId)).toEqual(["new", "old"]);
  });
});

it("retient l'édition du match affiché plutôt qu'une édition future", () => {
  const matches = [
    { competition_id: "nl", season_id: "2026", kickoff: "2026-11-15" },
    { competition_id: "nl", season_id: "2028", kickoff: "2028-09-01" },
  ];
  expect(nationalStandingSeason(matches, matches[0])).toBe("2026");
  expect(nationalStandingSeason(matches, { competition_id: "autre", season_id: "2026" })).toBe("2028");
  expect(nationalStandingSeason(matches, null)).toBe("2028");
});

it("priorise la compétition et la saison du direct ; signale un repli non lié", () => {
  const now = Date.parse("2026-11-21T12:00:00Z");
  const tables = [
    { compId: "qualifs", seasonId: "2026", matches: [{ kickoff: "2026-11-21T11:00:00Z" }] },
    { compId: "mondial", seasonId: "2026", matches: [{ kickoff: "2026-11-20T12:00:00Z" }] },
  ];
  const direct = orderNationalStandings(tables, { competition_id: "mondial", season_id: "2026" }, now);
  expect(direct.tables.map((table) => table.compId)).toEqual(["mondial", "qualifs"]);
  expect(direct.matchesFeatured).toBe(true);
  expect(orderNationalStandings(tables, { competition_id: "mondial", season_id: "2024" }, now).matchesFeatured).toBe(false);
  expect(orderNationalStandings(tables, { competition_id: "amicaux", season_id: "2026" }, now).matchesFeatured).toBe(false);
  expect(orderNationalStandings(tables, { competition_id: "mondial" }, now).matchesFeatured).toBe(false);
});

it("présente le groupe lié au dernier résultat, avec repli si ce match n'a pas de classement", () => {
  const now = Date.parse("2026-11-21T12:00:00Z");
  const tables = [{ compId: "qualifs", matches: [{ kickoff: "2026-11-21T11:00:00Z" }] }, { compId: "mondial", matches: [{ kickoff: "2026-11-20T12:00:00Z" }] }];
  expect(prioritizeResultCompetition(tables, "mondial", now).map((item) => item.compId)).toEqual(["mondial", "qualifs"]);
  expect(prioritizeResultCompetition(tables, "amicaux", now).map((item) => item.compId)).toEqual(["qualifs", "mondial"]);
});
