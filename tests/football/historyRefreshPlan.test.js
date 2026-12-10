import { describe, expect, it } from "vitest";
import { planCompetitionArchives, planPlayerHistory, previousSeasons } from "@/lib/historyRefreshPlan";
import { createReport } from "../../scripts/history/plan.mjs";
describe("planification des historiques", () => {
 it("exclut la saison en cours et retient les trois saisons terminées", () => {
  expect(previousSeasons(2026, 3)).toEqual(["2023", "2024", "2025"]);
  expect(planCompetitionArchives([{ id: "jpl", seasons: { 2025: "verified", 2024: "partial" } }], 2026).work.map((r) => r.action)).toEqual(["verify", "repair"]);
 });
 it("dédoublonne et conserve la fenêtre la plus longue", () => {
  const p = planPlayerHistory([{ id: "p", scopes: ["challenger"], seasons: { 2025: "done" } }, { id: "p", scopes: ["belgians"] }], 2026);
  expect(p.players).toBe(1); expect(p.completed).toBe(1); expect(p.work).toHaveLength(9);
  expect(p.work.every((item) => item.action === "verify")).toBe(true);
 });
 it("refuse les états incohérents et les instantanés incomplets", () => {
  expect(() => planPlayerHistory([{ id: "p", scopes: ["belgians"], seasons: { 2025: "done" } }, { id: "p", scopes: ["europa"], seasons: { 2025: "error" } }], 2026)).toThrow(/contradictoires/);
  expect(() => createReport({ currentStartYear: 2026, players: [] })).toThrow(/requises/);
 });
});
