import { describe, expect, it } from "vitest";
import { collapseTwoLeggedTies } from "@/lib/cupTies";

describe("tableau de coupe à deux manches", () => {
  const first = { id: "aller", home_club_id: "a", away_club_id: "b", kickoff: "2026-12-10T18:00:00Z", status: "scheduled", home_score: null, away_score: null };
  const second = { id: "retour", home_club_id: "b", away_club_id: "a", kickoff: "2026-12-17T18:00:00Z", status: "scheduled", home_score: null, away_score: null };
  it("ne transforme pas deux manches à venir en faux 0-0", () => {
    expect(collapseTwoLeggedTies([first, second])[0]).toMatchObject({ home_score: null, away_score: null, legCount: 2 });
  });
  it("cumule les seuls résultats connus dans le sens du match aller", () => {
    const playedFirst = { ...first, status: "finished", home_score: 2, away_score: 1 };
    expect(collapseTwoLeggedTies([playedFirst, second])[0]).toMatchObject({ home_score: 2, away_score: 1, status: "scheduled" });
    const playedSecond = { ...second, status: "finished", home_score: 3, away_score: 0 };
    expect(collapseTwoLeggedTies([playedFirst, playedSecond])[0]).toMatchObject({ home_score: 2, away_score: 4, status: "finished" });
  });
});
