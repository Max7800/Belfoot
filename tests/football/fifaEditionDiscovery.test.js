import { describe, expect, it, vi } from "vitest";
import { FIFA_EDITION_DISCOVERY_KEY, FIFA_EDITION_TARGETS, parseFifaEditions } from "@/lib/fifaEditionDiscovery";
const fake = vi.hoisted(() => ({ settings: {} }));
vi.mock("@/lib/siteSettings", () => ({ updateSiteSettings: async (_db, update) => { const patch = update(fake.settings); if (patch) fake.settings = { ...fake.settings, ...patch }; return patch; } }));
const { syncFifaEditionDiscovery } = await import("@/modules/football/fifaEditionDiscovery");
const target = FIFA_EDITION_TARGETS[0];
const now = new Date("2026-12-05T00:00:00Z");
const upcoming = { IdCompetition: target.id, IdSeason: "293631", Name: [{ Locale: "en-GB", Description: "FIFA U-20 World Cup 2027" }], StartDate: "2027-09-17T00:00:00Z", EndDate: "2027-10-09T00:00:00Z" };
const old = { ...upcoming, IdSeason: "old", StartDate: "2025-09-17T00:00:00Z", EndDate: "2025-10-09T00:00:00Z" };

describe("découverte des éditions FIFA", () => {
  it("retient l'édition future et ignore l'édition terminée", () => {
    expect(parseFifaEditions({ Results: [upcoming, old] }, target, now.getTime())).toEqual([{ id: "293631", name: "FIFA U-20 World Cup 2027", start: upcoming.StartDate, end: upcoming.EndDate }]);
    expect(parseFifaEditions({ Results: [old] }, target, now.getTime())).toEqual([]);
  });
  it("rejette les éditions mélangées, doublons et pages incomplètes", () => {
    expect(() => parseFifaEditions({ Results: [upcoming], ContinuationToken: "suivant" }, target)).toThrow();
    expect(() => parseFifaEditions({ Results: [upcoming, upcoming] }, target)).toThrow();
    expect(() => parseFifaEditions({ Results: [{ ...upcoming, IdCompetition: "17" }] }, target)).toThrow();
    expect(() => parseFifaEditions({ Results: [] }, target)).toThrow();
  });
  it("enregistre une édition et conserve le dernier résultat en cas d'erreur", async () => {
    fake.settings = {};
    const result = await syncFifaEditionDiscovery(null, fake.settings, { now, targets: [target], fetcher: async () => Response.json({ Results: [upcoming] }) });
    expect(result).toMatchObject({ ok: true, editions: 1 });
    const previous = fake.settings[FIFA_EDITION_DISCOVERY_KEY][target.id];
    expect(previous.editions[0].id).toBe("293631");
    const later = new Date("2026-12-06T00:00:00Z");
    const failed = await syncFifaEditionDiscovery(null, fake.settings, { now: later, targets: [target], fetcher: async () => new Response("", { status: 503 }) });
    expect(failed.ok).toBe(false);
    expect(fake.settings[FIFA_EDITION_DISCOVERY_KEY][target.id].editions).toEqual(previous.editions);
  });
  it("donne un tour aux cibles jamais examinées", async () => {
    fake.settings = {};
    const fetcher = vi.fn(async (url) => { const id = new URL(url).searchParams.get("idCompetition"); return Response.json({ Results: [{ ...old, IdCompetition: id }] }); });
    await syncFifaEditionDiscovery(null, fake.settings, { now, targets: FIFA_EDITION_TARGETS.slice(0, 2), fetcher });
    await syncFifaEditionDiscovery(null, fake.settings, { now, targets: FIFA_EDITION_TARGETS.slice(0, 2), fetcher });
    expect(Object.keys(fake.settings[FIFA_EDITION_DISCOVERY_KEY]).sort()).toEqual(["104", "17"]);
  });
});
