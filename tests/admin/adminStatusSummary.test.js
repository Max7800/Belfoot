import { describe, expect, it } from "vitest";
import { completeList, summarizeStatusData, technicalReadiness } from "@/lib/adminStatusSummary";
describe("état technique lisible", () => {
  it("refuse de traiter une liste tronquée ou en erreur comme complète", () => {
    expect(completeList({ data: [{ id: 1 }], count: 2 })).toBe(false);
    expect(completeList({ data: [], count: 0 })).toBe(true);
    expect(completeList({ data: [], count: 0, error: { message: "indisponible" } })).toBe(false);
    expect(completeList({ data: [], count: null })).toBe(false);
  });
  it("n'affiche pas des valeurs calculées sur des données tronquées ou indisponibles", () => {
    const competitions = { count: 1001, data: [{ id: 1, live_enabled: true }] };
    const seasons = { count: 1, data: [{ label: "2026-2027", public_active: true }] };
    expect(summarizeStatusData(competitions, seasons, { count: null, error: { message: "erreur" } })).toEqual({ competitions: 1001, public_competitions: null, live_competitions: null, seasons: 1, seasons_2026: 1, active_seasons: 1, tracked_players: null });
  });
  it("ne déclare pas les fondations prêtes si le rapport est incomplet ou en erreur", () => {
    const report = { environment: [{ required: true, ok: true }], checks: [{ ok: true }], migrations: [{ applied: true }], errors: [] };
    expect(technicalReadiness(report)).toBe(true);
    expect(technicalReadiness({ ...report, errors: ["lecture impossible"] })).toBe(false);
    expect(technicalReadiness({ ...report, checks: [] })).toBe(false);
    expect(technicalReadiness({ ...report, environment: [{ required: true, ok: false }] })).toBe(false);
    expect(technicalReadiness(null)).toBe(false);
  });
});
