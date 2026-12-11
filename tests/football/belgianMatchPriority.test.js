import { describe, expect, it } from "vitest";
import { isBelgianClubMatch, prioritizeBelgianMatches } from "@/lib/belgianMatchPriority";
import { knockoutOverview } from "@/lib/knockoutOverview";
import { nextMatchday } from "@/lib/matchdays";
const clubs = { bel: { ext: { country: "Belgium" } }, belge: { ext: { country: " Belgique " } }, fr: { ext: { country: "France" } } };
const match = (id, home, away, kickoff, extra = {}) => ({ id, home_club_id: home, away_club_id: away, kickoff, status: "scheduled", ...extra });
describe("priorité des clubs belges en compétitions européennes", () => {
  it("reconnaît les clubs à domicile ou à l'extérieur et garde l'ordre relatif", () => {
    const rows = [match("a", "fr", "fr"), match("b", "fr", "bel"), match("c", "belge", "fr"), match("d", "fr", "missing")];
    expect(isBelgianClubMatch(rows[1], clubs)).toBe(true);
    expect(prioritizeBelgianMatches(rows, clubs).map((m) => m.id)).toEqual(["b", "c", "a", "d"]);
    expect(rows.map((m) => m.id)).toEqual(["a", "b", "c", "d"]);
    expect(prioritizeBelgianMatches(rows, clubs, false).map((m) => m.id)).toEqual(["a", "b", "c", "d"]);
  });
  it("met le club belge dans les dix rencontres du tour avant la limite", () => {
    const now = Date.parse("2026-12-01T12:00:00Z");
    const rows = Array.from({ length: 11 }, (_, i) => match(String(i), "fr", i === 10 ? "bel" : "fr", new Date(now + (i + 1) * 3600000).toISOString()));
    const result = knockoutOverview(rows, now, (items) => prioritizeBelgianMatches(items, clubs));
    expect(result.upcoming).toHaveLength(10);
    expect(result.upcoming[0].id).toBe("10");
    expect(result.upcoming.slice(1).map((m) => m.id)).toEqual(["0","1","2","3","4","5","6","7","8"]);
  });
  it("ne fait pas entrer un match belge d'une autre journée", () => {
    const now = Date.parse("2026-12-01T12:00:00Z");
    const rows = [match("j1", "fr", "fr", "2026-12-03T18:00:00Z", { round_number: 1 }), match("j2", "bel", "fr", "2026-12-10T18:00:00Z", { round_number: 2 })];
    const day = nextMatchday(rows, now);
    expect(prioritizeBelgianMatches(day.matches, clubs).map((m) => m.id)).toEqual(["j1"]);
  });
});
