import { describe, expect, it, vi } from "vitest";
import { FIFA_EDITION_DISCOVERY_KEY, FIFA_EDITION_TARGETS } from "@/lib/fifaEditionDiscovery";
import { FIFA_CALENDARS_KEY, fifaCalendarKey, fifaCalendarSource, findFifaCalendarFixture, fifaQualificationCompetition, isPublicOfficialSeason, fifaStageLabel } from "@/lib/fifaOfficialCalendar";
import { findLinkedMatch } from "@/lib/officialFixtures";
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
  it("conserve une affiche après son coup d'envoi et après la fin de la fenêtre de découverte", async () => {
    fake.settings = { [FIFA_EDITION_DISCOVERY_KEY]: { [target.id]: { editions: [edition] } } };
    const afterKickoff = new Date("2027-09-29T16:00:00Z");
    const result = await syncFifaOfficialCalendar(null, fake.settings, { now: afterKickoff, targets: [target], fetcher: async () => Response.json({ Results: [row] }) });
    expect(result).toMatchObject({ ok: true, fixtures: 1 });
    const snapshot = fake.settings[FIFA_CALENDARS_KEY][fifaCalendarKey(target.id, edition.id)];
    expect(snapshot).toMatchObject({ edition, pending: true });
    fake.settings[FIFA_EDITION_DISCOVERY_KEY][target.id].editions = [];
    expect(findFifaCalendarFixture(fifaCalendarSource(target.id, edition.id), "123", fake.settings)).toMatchObject({ season: "2027-2028", fixture: { id: "123" } });
    expect(findFifaCalendarFixture(fifaCalendarSource(target.id, "999"), "123", fake.settings)).toBeNull();
  });
  it("remplace les affiches par la réponse FIFA complète et conserve le dernier état en cas de réponse vide", async () => {
    fake.settings = { [FIFA_EDITION_DISCOVERY_KEY]: { [target.id]: { editions: [edition] } } };
    await syncFifaOfficialCalendar(null, fake.settings, { now, targets: [target], fetcher: async () => Response.json({ Results: [row] }) });
    const later = new Date(now.getTime() + 7 * 3600000);
    const changed = { ...row, IdMatch: "456" };
    await syncFifaOfficialCalendar(null, fake.settings, { now: later, targets: [target], fetcher: async () => Response.json({ Results: [changed] }) });
    expect(fake.settings[FIFA_CALENDARS_KEY][fifaCalendarKey(target.id, edition.id)].fixtures.map((f) => f.id)).toEqual(["456"]);
    const last = new Date(later.getTime() + 7 * 3600000);
    await syncFifaOfficialCalendar(null, fake.settings, { now: last, targets: [target], fetcher: async () => Response.json({ Results: [] }) });
    expect(fake.settings[FIFA_CALENDARS_KEY][fifaCalendarKey(target.id, edition.id)].fixtures.map((f) => f.id)).toEqual(["456"]);
  });
});

describe("qualifications FIFA", () => {
  it("lit le tour réel dans les parcours de barrages FIFA", () => {
    expect(fifaStageLabel("Round Two", "Path C – Semi-final")).toBe("Demi-finales");
    expect(fifaStageLabel("Round Two", "Path B – Final")).toBe("Finale");
    expect(fifaStageLabel("Round One", "Group J")).toBe("Groupe J");
    expect(fifaStageLabel("Round Two", "Path B – Third place")).toBe("Round Two");
  });
  it("reconnaît les affiches réelles de demi-finale et de finale de 2026", () => {
    const qualifier = { id: "288329", name: "FIFA World Cup 2026™ UEFA Qualifiers", start: "2025-03-21T17:00:00Z", end: "2026-03-31T00:00:00Z" };
    const source = FIFA_EDITION_TARGETS.find((item) => item.id === "520");
    const real = { ...row, IdCompetition: "520", IdSeason: qualifier.id, IdMatch: "400021425", Date: "2026-03-26T17:00:00Z", StageName: [{ Locale: "en-GB", Description: "Round Two" }], GroupName: [{ Locale: "en-GB", Description: "Path C – Semi-final" }], Home: { IdTeam: "43972", TeamName: [{ Locale: "en-GB", Description: "Türkiye" }] }, Away: { IdTeam: "43964", TeamName: [{ Locale: "en-GB", Description: "Romania" }] } };
    const final = { ...real, IdMatch: "400021428", Date: "2026-03-31T18:45:00Z", GroupName: [{ Locale: "en-GB", Description: "Path B – Final" }] };
    const fixtures = parseFifaOfficialCalendar({ Results: [real, final] }, source, qualifier, Date.parse("2026-01-01"));
    expect(fixtures.map((fixture) => fixture.stageLabel)).toEqual(["Demi-finales", "Finale"]);
    const settings = { [FIFA_EDITION_DISCOVERY_KEY]: { "520": { editions: [qualifier] } }, [FIFA_CALENDARS_KEY]: { "520:288329": { observedAt: "2026-01-01T00:00:00Z", fixtures } } };
    const found = findFifaCalendarFixture("fifa-calendar-520-288329", real.IdMatch, settings);
    const match = { id: "candidate", kickoff: real.Date, phase: "Semi-finals", home_club_id: "tur", away_club_id: "rou" };
    const clubs = { tur: { name: "Türkiye" }, rou: { name: "Roumanie" } };
    expect(findLinkedMatch(found, [match], clubs)).toEqual({ status: "linked", id: "candidate" });
    expect(findLinkedMatch(found, [{ ...match, phase: "Final" }], clubs).status).toBe("missing");
  });
  it.each([["UEFA", "32"], ["CAF", "29"], ["AFC", "30"], ["Concacaf", "31"], ["OFC", "33"], ["CONMEBOL", "34"]])("reconnaît la zone %s", (zone, id) => {
    expect(fifaQualificationCompetition(`FIFA World Cup 2026™ ${zone} Qualifiers`)).toEqual({ apiCompetition: id, year: "2026" });
  });
  it("reconnaît les barrages intercontinentaux et refuse les noms ambigus", () => {
    expect(fifaQualificationCompetition("FIFA World Cup 2026™ Play-Off Tournament")?.apiCompetition).toBe("37");
    expect(fifaQualificationCompetition("FIFA World Cup 2026™ UEFA Women Qualifiers")).toBeNull();
  });
  it("relie le vrai Belgique–pays de Galles sans supposer la saison FIFA", () => {
    const qualifier = { id: "288329", name: "FIFA World Cup 2026™ UEFA Qualifiers", start: "2025-03-21T17:00:00Z", end: "2026-03-31T00:00:00Z" };
    const fixture = { id: "400019346", stageId: "1", stageLabel: "Groupe J", kickoff: "2025-06-09T18:45:00Z", home: { id: "43935", name: "Belgium" }, away: { id: "43974", name: "Wales" } };
    const settings = { [FIFA_EDITION_DISCOVERY_KEY]: { "520": { editions: [qualifier] } }, [FIFA_CALENDARS_KEY]: { "520:288329": { observedAt: "2025-06-09T00:00:00Z", fixtures: [fixture] } } };
    const found = findFifaCalendarFixture("fifa-calendar-520-288329", fixture.id, settings);
    expect(found).toMatchObject({ apiCompetition: "32", season: null, qualification: true });
    const match = { id: "e1ddf007-107c-4905-9a2a-0b9e14ab49bd", kickoff: fixture.kickoff, phase: "Group Stage", home_club_id: "bel", away_club_id: "wal" };
    const clubs = { bel: { name: "Belgique" }, wal: { name: "Pays de Galles" } };
    expect(findLinkedMatch(found, [match], clubs)).toEqual({ status: "linked", id: match.id });
    expect(findLinkedMatch(found, [match, { ...match, id: "duplicate" }], clubs).status).toBe("ambiguous");
    expect(findLinkedMatch(found, [{ ...match, phase: "Final" }], clubs).status).toBe("missing");
    expect(findLinkedMatch(found, [{ ...match, kickoff: "2025-06-09T20:45:00Z" }], clubs).status).toBe("time_conflict");
    expect(isPublicOfficialSeason({ import_status: "draft", public_active: false })).toBe(false);
    expect(isPublicOfficialSeason({ import_status: "draft", public_active: true })).toBe(true);
    settings[FIFA_EDITION_DISCOVERY_KEY]["520"].editions[0].end = "2025-01-01T00:00:00Z";
    expect(findFifaCalendarFixture("fifa-calendar-520-288329", fixture.id, settings).apiCompetition).toBeNull();
  });
});
