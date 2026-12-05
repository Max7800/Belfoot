import { describe, expect, it, vi } from "vitest";
import { UEFA_DISCOVERY_KEY, parseUefaEditionMatches, syncUefaEditionDiscovery } from "@/modules/football/uefaEditionDiscovery";

vi.mock("@/lib/siteSettings", () => ({ updateSiteSettings: async (db, update) => {
  const patch = update(db.settings); if (!patch) return null; Object.assign(db.settings, patch); return db.settings;
} }));
vi.mock("@/modules/football/uefaSeasonMapping", () => ({ resolveUefaSeasonMappings: async () => ({ TOURNAMENT: { status: "pending" } }) }));

const target = { id: "13", category: "u21" }, year = 2027, now = new Date("2026-12-05T18:00:00Z");
// Métadonnées observées sur le match UEFA Belgique–Allemagne U21, id 2050943.
const row = { id: "2050943", competition: { id: "13" }, seasonYear: "2027", competitionPhase: "TOURNAMENT", round: {
  id: "2002069", competitionId: "13", seasonYear: "2027", phase: "TOURNAMENT", mode: "GROUP", groupCount: 4, teamCount: 16,
  dateFrom: "2027-06-16T06:00:00+0000", dateTo: "2027-06-23T21:59:59+0000", metaData: { name: "Group Stage" }, translations: { name: { FR: "Phase de groupes" } },
} };

describe("découverte des éditions UEFA", () => {
  it("reconnaît la saison et le tour dans un match officiel U21", () => {
    expect(parseUefaEditionMatches([row], target, year)).toEqual([{ id: "2002069", phase: "TOURNAMENT", mode: "GROUP", name: "Phase de groupes", start: row.round.dateFrom, end: row.round.dateTo, groups: 4, teams: 16 }]);
  });
  it("rejette les matchs d'une autre édition, les doublons et les tours contradictoires", () => {
    expect(() => parseUefaEditionMatches([{ ...row, seasonYear: "2028" }], target, year)).toThrow();
    expect(() => parseUefaEditionMatches([row, row], target, year)).toThrow();
    expect(() => parseUefaEditionMatches([row, { ...row, id: "other", round: { ...row.round, teamCount: 20 } }], target, year)).toThrow();
  });
  it("enregistre les données et conserve le dernier résultat si la source est vide ou en erreur", async () => {
    const db = { settings: {} }, fetcher = vi.fn(async () => Response.json([row]));
    const expectedYear = new Date("2027-01-01T00:00:00Z");
    expect(await syncUefaEditionDiscovery(db, {}, { now: expectedYear, targets: [target], fetcher })).toMatchObject({ ok: true, year: 2027, rounds: 1 });
    const state = db.settings[UEFA_DISCOVERY_KEY]["13:2027"];
    expect(state.rounds[0].id).toBe("2002069");
    const later = new Date(expectedYear.getTime() + 25 * 3600000);
    for (let y = 2028; y <= 2031; y++) db.settings[UEFA_DISCOVERY_KEY][`13:${y}`] = { attemptedAt: later.toISOString() };
    await syncUefaEditionDiscovery(db, db.settings, { now: later, targets: [target], fetcher: async () => Response.json([]) });
    expect(db.settings[UEFA_DISCOVERY_KEY]["13:2027"]).toMatchObject({ rounds: state.rounds, pending: true });
    const last = new Date(later.getTime() + 25 * 3600000);
    for (let y = 2028; y <= 2031; y++) db.settings[UEFA_DISCOVERY_KEY][`13:${y}`] = { attemptedAt: last.toISOString() };
    await syncUefaEditionDiscovery(db, db.settings, { now: last, targets: [target], fetcher: async () => new Response("", { status: 503 }) });
    expect(db.settings[UEFA_DISCOVERY_KEY]["13:2027"]).toMatchObject({ rounds: state.rounds, error: expect.stringContaining("503") });
  });
  it("traite les saisons jamais contrôlées avant de répéter une tentative", async () => {
    const db = { settings: {} }, fetcher = vi.fn(async () => Response.json([]));
    for (let i = 0; i < 5; i++) await syncUefaEditionDiscovery(db, db.settings, { now, targets: [target], fetcher });
    expect(Object.keys(db.settings[UEFA_DISCOVERY_KEY]).sort()).toEqual(["13:2026", "13:2027", "13:2028", "13:2029", "13:2030"]);
    expect(await syncUefaEditionDiscovery(db, db.settings, { now, targets: [target], fetcher })).toEqual({ skipped: true });
  });
});
