import { describe, expect, it } from "vitest";
import { knockoutOverview } from "@/lib/knockoutOverview";

const now = Date.parse("2026-12-03T15:00:00Z");
const match = (id, hours, status, extra = {}) => ({ id, kickoff: new Date(now + hours * 3600000).toISOString(), status, home_score: null, away_score: null, ...extra });
describe("vue d'ensemble d'un tour à élimination directe", () => {
  it("montre les directs avant les résultats sans les répéter dans les prochains matchs", () => {
    const live = match("direct", -1, "live", { home_score: 2, away_score: 0 });
    const finished = match("terminé", -4, "finished", { home_score: 1, away_score: 0 });
    const future = match("à venir", 2, "scheduled");
    const postponed = match("reporté", 3, "postponed");
    const stale = match("ancien direct", -48, "live");
    const overview = knockoutOverview([future, finished, live, postponed, stale], now);
    expect(overview.results.map((m) => m.id)).toEqual(["direct", "terminé"]);
    expect(overview.upcoming.map((m) => m.id)).toEqual(["à venir"]);
  });
  it("présente un tour sans match ni résultat sans en inventer", () => {
    expect(knockoutOverview([], now)).toEqual({ live: [], results: [], upcoming: [] });
  });
});
