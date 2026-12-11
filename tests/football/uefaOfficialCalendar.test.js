import { describe, expect, it, vi } from "vitest";
import { parseUefaCalendar, syncUefaOfficialCalendar } from "@/modules/football/uefaOfficialCalendarSync";
import { UEFA_CALENDARS_KEY, validUefaCalendarFixture, findUefaOfficialFixture, uefaCalendarStatus } from "@/lib/uefaOfficialCalendar";
import { findLinkedMatch } from "@/lib/officialFixtures";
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
  it("signale la fraîcheur et les erreurs du calendrier conservé", () => {
    const observedAt = "2026-12-06T00:00:00Z";
    expect(uefaCalendarStatus({ observedAt }, now.getTime()).warning).toBeNull();
    expect(uefaCalendarStatus({ observedAt, error: "offline" }, now.getTime()).warning).toMatch(/erreur/);
    expect(uefaCalendarStatus({ observedAt, pending: true }, now.getTime()).warning).toMatch(/sans match/);
    expect(uefaCalendarStatus({ observedAt }, now.getTime() + 72 * 3600000).warning).toMatch(/48 heures/);
    expect(uefaCalendarStatus({}, now.getTime()).observedAt).toBeNull();
    expect(uefaCalendarStatus({ observedAt: "2027-01-01T00:00:00Z" }, now.getTime()).warning).toMatch(/indisponible/);
  });
  it("relie une affiche officielle U21 à la phase de groupes Belfoot sans confusion de tour", () => {
    // Affiche Italie–Finlande et identités issues du calendrier U21 enregistré en production.
    const make = (id, label, values) => ({ id, label, teams: values.map(([teamId, code, name]) => ({ id: teamId, code, name })) });
    const draw = [
      make("2012762", "Groupe A", [["200039", "ENG", "Angleterre"], ["200043", "FRA", "France"], ["200109", "POL", "Pologne"], ["200147", "SRB", "Serbie"]]),
      make("2012763", "Groupe B", [["200002", "ALB", "Albanie"], ["200122", "ESP", "Espagne"], ["200042", "FIN", "Finlande"], ["200066", "ITA", "Italie"]]),
      make("2012764", "Groupe C", [["256370", "CRO", "Croatie"], ["258837", "CZE", "Tchéquie"], ["200049", "GRE", "Grèce"], ["200110", "POR", "Portugal"]]),
      make("2012765", "Groupe D", [["200013", "BEL", "Belgique"], ["200047", "GER", "Allemagne"], ["200095", "NED", "Pays-Bas"], ["200101", "NOR", "Norvège"]]),
    ];
    const fixture = { id: "2050921", groupId: "2012763", kickoff: "2027-06-16T16:00:00Z", home: draw[1].teams[3], away: draw[1].teams[2] };
    const settings = { [UEFA_DRAW_SNAPSHOTS_KEY]: { "euro-u21-2027-finals": { groups: draw } }, [UEFA_CALENDARS_KEY]: { "euro-u21-2027-finals": { observedAt: "2026-12-05T14:03:00Z", fixtures: [fixture] } } };
    const found = findUefaOfficialFixture("uefa-euro-u21-2027-finals", fixture.id, settings);
    expect(found).toMatchObject({ stageLabel: "Groupe B", apiCompetition: "38", season: "2027-2028", groupStage: true });
    const match = { id: "candidate", kickoff: fixture.kickoff, phase: "Group Stage", home_club_id: "ita", away_club_id: "fin" };
    const clubs = { ita: { name: "Italie U21" }, fin: { name: "Finlande U21" } };
    expect(findLinkedMatch(found, [match], clubs)).toEqual({ status: "linked", id: "candidate" });
    expect(findLinkedMatch(found, [{ ...match, phase: "Final" }], clubs).status).toBe("missing");
    expect(findLinkedMatch(found, [match, { ...match, id: "duplicate" }], clubs).status).toBe("ambiguous");
    expect(findLinkedMatch(found, [{ ...match, kickoff: "2027-06-16T18:00:00Z" }], clubs).status).toBe("time_conflict");
  });
  it("only accepts confirmed fixtures belonging to the validated group", () => {
    const fixtures = parseUefaCalendar([row, { ...row, id: "m2", awayTeam: { id: "4", countryCode: "ENG" } }, { ...row, id: "m3", kickOffTime: { dateTime: "2027-03-20T00:00:00Z" } }, { ...row, id: "m4", status: "FINISHED" }], event, groups);
    expect(fixtures.map((fixture) => fixture.id)).toEqual(["m1", "m4"]);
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
  it("conserve une affiche terminée quand un nouveau tour est publié", async () => {
    const finals = { ...event, phase: "TOURNAMENT", knockout: true }, db = dbWithDraw();
    const finished = { ...row, competitionPhase: "TOURNAMENT", status: "FINISHED" };
    const quarter = { ...finished, id: "m2", status: "UPCOMING", round: { id: "60", mode: "KNOCK_OUT", metaData: { type: "QUARTER_FINALS" } }, group: null };
    const result = await syncUefaOfficialCalendar(db, db.settings, { now, events: [finals], fetcher: async () => response([finished, quarter]) });
    expect(result).toMatchObject({ ok: true, fixtures: 2 });
    expect(db.settings[UEFA_CALENDARS_KEY].test.fixtures.map((fixture) => fixture.id)).toEqual(["m1", "m2"]);
  });
  it("conserve l'affiche pendant le direct", () => {
    expect(parseUefaCalendar([{ ...row, status: "LIVE" }], event, groups)).toHaveLength(1);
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
