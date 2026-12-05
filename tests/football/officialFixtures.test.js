import { describe, expect, it } from "vitest";
import { findLinkedMatch, findOfficialFixture, officialFixturePath } from "@/lib/officialFixtures";
import { FIFA_U17_FIXTURES_KEY, FIFA_U17_OFFICIAL_SOURCE } from "@/lib/fifaU17Fixtures";

const fixtures = [["Japan", "France"], ["Italy", "Brazil"], ["Mali", "Senegal"], ["Spain", "Argentina"]].map(([home, away], i) => ({ id: `m${i}`, kickoff: "2026-12-07T13:00:00Z", home: { id: `h${i}`, name: home }, away: { id: `a${i}`, name: away } }));
const settings = { [FIFA_U17_FIXTURES_KEY]: { observedAt: "2026-12-05T07:00:00Z", stages: { "292953": fixtures } } };
const clubs = { jp: { name: "Japon U17" }, fr: { name: "France U17" } };
const match = { id: "real", home_club_id: "jp", away_club_id: "fr", kickoff: "2026-12-07T13:00:00Z", phase: "Quarter-finals" };

describe("liaison des affiches officielles", () => {
  it("ne lit que les sources et tours officiels valides", () => {
    expect(officialFixturePath(FIFA_U17_OFFICIAL_SOURCE, "m0")).toBe("/matchs/officiel/fifa-u17-2026/m0");
    expect(findOfficialFixture(FIFA_U17_OFFICIAL_SOURCE, "m0", settings)).toMatchObject({ stageLabel: "Quarts de finale", fixture: { id: "m0" } });
    expect(findOfficialFixture("autre", "m0", settings)).toBeNull();
    expect(findOfficialFixture(FIFA_U17_OFFICIAL_SOURCE, "absent", settings)).toBeNull();
    expect(findOfficialFixture(FIFA_U17_OFFICIAL_SOURCE, "m0", { [FIFA_U17_FIXTURES_KEY]: { observedAt: "x", stages: { "292953": fixtures.slice(0, 3) } } })).toBeNull();
  });
  it("relie une seule fiche du bon tour et ne devine jamais en cas d'ambiguïté", () => {
    const official = findOfficialFixture(FIFA_U17_OFFICIAL_SOURCE, "m0", settings);
    expect(findLinkedMatch(official, [match], clubs)).toEqual({ status: "linked", id: "real" });
    expect(findLinkedMatch(official, [{ ...match, kickoff: "2026-12-07T15:00:00Z" }], clubs)).toEqual({ status: "time_conflict", id: "real" });
    expect(findLinkedMatch(official, [match, { ...match, id: "autre" }], clubs)).toEqual({ status: "ambiguous" });
    expect(findLinkedMatch(official, [{ ...match, phase: "Semi-finals" }], clubs)).toEqual({ status: "missing" });
    expect(findLinkedMatch(official, [{ ...match, kickoff: "2026-12-12T13:00:00Z" }], clubs)).toEqual({ status: "missing" });
  });
});
