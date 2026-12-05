import { describe, expect, it, vi } from "vitest";
import { parseUefaCalendar, syncUefaOfficialCalendar } from "@/modules/football/uefaOfficialCalendarSync";
import { UEFA_CALENDARS_KEY, validUefaCalendarFixture } from "@/lib/uefaOfficialCalendar";
import { UEFA_DRAW_SNAPSHOTS_KEY } from "@/lib/internationalDrawWatch";

vi.mock("@/lib/siteSettings", () => ({ updateSiteSettings: async (db, update) => {
  const patch = update(db.settings);
  if (!patch) return false;
  Object.assign(db.settings, patch);
  return true;
} }));

const event = { id: "test", at: "2026-01-01T00:00:00Z", watchUntil: "2028-01-01T00:00:00Z", uefaCompetition: "3", uefaSeason: "2028", round: "55", groups: 1, teams: 4 };
const teams = [{ id: "1", code: "BEL", name: "Belgique" }, { id: "2", code: "FRA", name: "France" }, { id: "3", code: "ITA", name: "Italie" }, { id: "4", code: "ESP", name: "Espagne" }];
const groups = [{ id: "10", label: "Groupe A", teams }];
const row = { id: "m1", competition: { id: "3" }, seasonYear: "2028", round: { id: "55" }, competitionPhase: "QUALIFYING", group: { id: "10" }, homeTeam: { id: "1", countryCode: "BEL" }, awayTeam: { id: "2", countryCode: "FRA" }, kickOffTime: { dateTime: "2027-03-20T19:45:00Z" }, status: "UPCOMING" };
const now = new Date("2026-12-07T00:00:00Z");
const dbWithDraw = () => ({ settings: { [UEFA_DRAW_SNAPSHOTS_KEY]: { test: { observedAt: now.toISOString(), groups } } } });
const response = (rows) => new Response(JSON.stringify(rows), { status: 200 });

describe("UEFA official calendar", () => {
  it("only accepts confirmed fixtures belonging to the validated group", () => {
    const fixtures = parseUefaCalendar([row, { ...row, id: "m2", awayTeam: { id: "4", countryCode: "ENG" } }, { ...row, id: "m3", kickOffTime: { dateTime: "2027-03-20T00:00:00Z" } }, { ...row, id: "m4", status: "FINISHED" }], event, groups);
    expect(fixtures).toHaveLength(1);
    expect(validUefaCalendarFixture(event, fixtures[0], groups)).toBe(true);
    expect(validUefaCalendarFixture(event, { ...fixtures[0], away: teams[0] }, groups)).toBe(false);
  });
  it("accepts only the configured tournament phase", () => {
    const finals = { ...event, phase: "TOURNAMENT" };
    expect(parseUefaCalendar([{ ...row, competitionPhase: "TOURNAMENT" }], finals, groups)).toHaveLength(1);
    expect(() => parseUefaCalendar([row], finals, groups)).toThrow();
  });
  it("ajoute les matchs à élimination confirmés sans inventer les qualifiés", () => {
    const finals = { ...event, phase: "TOURNAMENT", knockout: true };
    const quarter = { ...row, competitionPhase: "TOURNAMENT", round: { id: "60", mode: "KNOCK_OUT", metaData: { type: "QUARTER_FINALS" } }, group: null };
    const unknown = { ...quarter, id: "m2", awayTeam: { ...quarter.awayTeam, isPlaceHolder: true } };
    const fixtures = parseUefaCalendar([quarter, unknown], finals, groups);
    expect(fixtures).toHaveLength(1);
    expect(fixtures[0].stage).toBe("QUARTER_FINALS");
    expect(validUefaCalendarFixture(finals, fixtures[0], groups)).toBe(true);
    expect(validUefaCalendarFixture(finals, { ...fixtures[0], stage: "OTHER" }, groups)).toBe(false);
    expect(() => parseUefaCalendar([{ ...quarter, round: { ...quarter.round, metaData: { type: "OTHER" } } }], finals, groups)).toThrow();
  });
  it("rejects another round, season, or duplicate IDs", () => {
    expect(() => parseUefaCalendar([{ ...row, round: { id: "56" } }], event, groups)).toThrow();
    expect(() => parseUefaCalendar([{ ...row, seasonYear: "2027" }], event, groups)).toThrow();
    expect(() => parseUefaCalendar([row, row], event, groups)).toThrow();
  });
  it("waits for a complete draw and saves a verified schedule", async () => {
    const fetcher = vi.fn(async () => response([row]));
    expect(await syncUefaOfficialCalendar({ settings: {} }, {}, { now, fetcher, events: [event] })).toEqual({ skipped: true });
    const db = dbWithDraw();
    expect(await syncUefaOfficialCalendar(db, db.settings, { now, fetcher, events: [event] })).toMatchObject({ ok: true, fixtures: 1 });
    expect(db.settings[UEFA_CALENDARS_KEY].test.fixtures[0].id).toBe("m1");
  });
  it("keeps the previous schedule on an upstream error", async () => {
    const db = dbWithDraw();
    db.settings[UEFA_CALENDARS_KEY] = { test: { fixtures: [{ id: "old" }], observedAt: "2026-12-01T00:00:00Z" } };
    const result = await syncUefaOfficialCalendar(db, db.settings, { now, events: [event], fetcher: async () => { throw new Error("offline"); } });
    expect(result.ok).toBe(false);
    expect(db.settings[UEFA_CALENDARS_KEY].test.fixtures[0].id).toBe("old");
  });
  it("does not save a schedule if the draw changes while fetching", async () => {
    const db = dbWithDraw(), snapshot = structuredClone(db.settings);
    const fetcher = async () => { db.settings[UEFA_DRAW_SNAPSHOTS_KEY].test.groups = []; return response([row]); };
    const result = await syncUefaOfficialCalendar(db, snapshot, { now, fetcher, events: [event] });
    expect(result.superseded).toBe(true);
    expect(db.settings[UEFA_CALENDARS_KEY]).toBeUndefined();
  });
});
