import { describe, expect, it, vi } from "vitest";
import { FIFA_EDITION_DISCOVERY_KEY, FIFA_EDITION_TARGETS } from "@/lib/fifaEditionDiscovery";
import { FIFA_CALENDARS_KEY, fifaCalendarKey, fifaCalendarSource, findFifaCalendarFixture } from "@/lib/fifaOfficialCalendar";
const fake = vi.hoisted(() => ({ settings: {} }));
vi.mock("@/lib/siteSettings", () => ({ updateSiteSettings: async (_db, update) => { const patch = update(fake.settings); if (patch) fake.settings = { ...fake.settings, ...patch }; return patch; } }));
const { parseFifaOfficialCalendar, syncFifaOfficialCalendar } = await import("@/modules/football/fifaOfficialCalendarSync");
const target = FIFA_EDITION_TARGETS.find((t) => t.id === "104");
const edition = { id: "293631", name: "World Cup U20", start: "2027-09-17T00:00:00Z", end: "2027-10-09T00:00:00Z" };
const now = new Date("2026-12-05T00:00:00Z");
const row = { IdCompetition: target.id, IdSeason: edition.id, IdMatch: "123", IdStage: "2", StageName: [{ Locale: "en-GB", Description: "Quarter-final" }], GroupName: [], TimeDefined: true, Date: "2027-09-29T15:00:00Z", Home: { IdTeam: "1", TeamName: [{ Locale: "en-GB", Description: "Belgium" }] }, Away: { IdTeam: "2", TeamName: [{ Locale: "en-GB", Description: "France" }] } };
describe("calendrier FIFA découvert", () => {
  it("accepte une affiche confirmée et ignore les adversaires inconnus", () => {
    const fixtures = parseFifaOfficialCalendar({ Results: [row, { ...row, IdMatch: "124", Away: null }] }, target, edition, now.getTime());
    expect(fixtures).toHaveLength(1);
    expect(fixtures[0].stageLabel).toBe("Quarts de finale");
  });
  it("rejette une autre édition, des doublons et une pagination incomplète", () => {
    expect(() => parseFifaOfficialCalendar({ Results: [{ ...row, IdSeason: "other" }] }, target, edition)).toThrow();
    expect(() => parseFifaOfficialCalendar({ Results: [row, row] }, target, edition)).toThrow();
    expect(() => parseFifaOfficialCalendar({ Results: [row], ContinuationToken: "next" }, target, edition)).toThrow();
  });
  it("enregistre les affiches puis trouve une fiche associée à la bonne édition", async () => {
    fake.settings = { [FIFA_EDITION_DISCOVERY_KEY]: { [target.id]: { editions: [edition] } } };
    expect(await syncFifaOfficialCalendar(null, fake.settings, { now, targets: [target], fetcher: async () => Response.json({ Results: [row] }) })).toMatchObject({ ok: true, fixtures: 1 });
    const found = findFifaCalendarFixture(fifaCalendarSource(target.id, edition.id), "123", fake.settings);
    expect(found).toMatchObject({ apiCompetition: "490", season: "2027-2028", stageLabel: "Quarts de finale" });
    expect(findFifaCalendarFixture(fifaCalendarSource(target.id, "999"), "123", fake.settings)).toBeNull();
    expect(fake.settings[FIFA_CALENDARS_KEY][fifaCalendarKey(target.id, edition.id)].fixtures).toHaveLength(1);
  });
  it("conserve le dernier calendrier en cas d'erreur", async () => {
    fake.settings = { [FIFA_EDITION_DISCOVERY_KEY]: { [target.id]: { editions: [edition] } }, [FIFA_CALENDARS_KEY]: { [fifaCalendarKey(target.id, edition.id)]: { observedAt: "2026-12-04T00:00:00Z", fixtures: [{ id: "old" }] } } };
    const result = await syncFifaOfficialCalendar(null, fake.settings, { now, targets: [target], fetcher: async () => new Response("", { status: 503 }) });
    expect(result.ok).toBe(false);
    expect(fake.settings[FIFA_CALENDARS_KEY][fifaCalendarKey(target.id, edition.id)].fixtures[0].id).toBe("old");
  });
});
