import { describe, expect, it } from "vitest";
import { computeStandings } from "@/lib/standings";
import { standingsMovement } from "@/lib/standingsMovement";

const match = (round_number, home_club_id, away_club_id, home_score, away_score) => ({ round_number, home_club_id, away_club_id, home_score, away_score });

describe("évolution du classement", () => {
  it("compare avec le classement avant la dernière journée entamée", () => {
    const matches = [match(1, "a", "b", 3, 0), match(1, "c", "d", 1, 0), match(2, "b", "a", 5, 0)];
    const result = standingsMovement(matches, computeStandings(matches));
    expect(result.round).toBe(2);
    expect(result.changes.b).toBeGreaterThan(0);
    expect(result.changes.a).toBeLessThan(0);
  });
  it("n'invente pas de position avant la première journée ni sans numéro fiable", () => {
    const first = [match(1, "a", "b", 1, 0)];
    expect(standingsMovement(first, computeStandings(first))).toBeNull();
    const noRound = [...first, match(null, "b", "a", 2, 0)];
    expect(standingsMovement(noRound, computeStandings(noRound))).toBeNull();
  });
  it("n'attribue aucune flèche à une équipe absente du classement précédent", () => {
    const matches = [match(1, "a", "b", 1, 0), match(2, "c", "d", 3, 0)];
    const result = standingsMovement(matches, computeStandings(matches));
    expect(result.changes.c).toBeUndefined();
    expect(result.changes.d).toBeUndefined();
  });
});
