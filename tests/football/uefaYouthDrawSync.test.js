import { describe, expect, it, vi } from "vitest";
import { INTERNATIONAL_DRAW_EVENTS, UEFA_DRAW_SNAPSHOTS_KEY, drawWatchEnd, selectYouthDrawEvent, upcomingInternationalDraws, validStoredUefaDraw } from "@/lib/internationalDrawWatch";
const fake = vi.hoisted(() => ({ settings: {} }));
vi.mock("@/lib/siteSettings", () => ({ updateSiteSettings: async (_db, update) => { const patch = update(fake.settings); if (patch) fake.settings = { ...fake.settings, ...patch }; return patch; } }));
const { parseUefaDraw, syncUefaYouthDraws } = await import("@/modules/football/uefaYouthDrawSync");
const event = INTERNATIONAL_DRAW_EVENTS.find((item) => item.category === "u19");
const youthEvents = INTERNATIONAL_DRAW_EVENTS.filter((item) => ["u17", "u19"].includes(item.category));
const build = () => Array.from({ length: 7 }, (_, group) => {
  const teams = Array.from({ length: 4 }, (_, index) => {
    const n = group * 4 + index;
    const code = n === 0 ? "BEL" : `A${String.fromCharCode(65 + Math.floor(n / 26))}${String.fromCharCode(65 + n % 26)}`;
    return { id: String(n), countryCode: code, translations: { countryName: { FR: `Équipe ${n}` } } };
  });
  return { group: { id: `group${group}`, roundId: event.round, competitionId: event.uefaCompetition, seasonYear: event.uefaSeason, phase: "QUALIFYING", teams: teams.map((team) => team.id), translations: { name: { FR: `Groupe ${group + 1}` } } }, items: teams.map((team) => ({ team })) };
});
describe("tirages UEFA de jeunes", () => {
  it("isole le bon tour et valide les 28 équipes", () => {
    const rows = build(), old = structuredClone(rows[0]); old.group.roundId = "ancien";
    const groups = parseUefaDraw([old, ...rows], event);
    expect(groups).toHaveLength(7);
    expect(validStoredUefaDraw(event, groups)).toBe(true);
  });
  it("attend un tour incomplet et rejette une équipe dupliquée", () => {
    expect(parseUefaDraw(build().slice(0, 6), event)).toBeNull();
    const rows = build(); rows[1].items[0].team.countryCode = "BEL";
    expect(() => parseUefaDraw(rows, event)).toThrow();
    const bad = build(); bad[0].group.seasonYear = "2026";
    expect(() => parseUefaDraw(bad, event)).toThrow();
  });
  it("ne lance rien avant la date et conserve un tirage valide après une erreur", async () => {
    fake.settings = {};
    const fetcher = vi.fn(async () => Response.json(build()));
    expect(await syncUefaYouthDraws(null, fake.settings, { events: youthEvents, now: new Date("2026-12-09T10:00:00Z"), fetcher })).toMatchObject({ skipped: true });
    expect(fetcher).not.toHaveBeenCalled();
    const now = new Date("2026-12-10T10:45:00Z");
    expect(await syncUefaYouthDraws(null, fake.settings, { events: youthEvents, now, fetcher })).toMatchObject({ ok: true, event: event.id, groups: 7 });
    const previous = fake.settings[UEFA_DRAW_SNAPSHOTS_KEY][event.id].groups;
    fake.settings[UEFA_DRAW_SNAPSHOTS_KEY]["u17-2027-round2"] = { attemptedAt: "2026-12-11T10:59:00Z" };
    expect(await syncUefaYouthDraws(null, fake.settings, { events: youthEvents, now: new Date("2026-12-11T11:00:00Z"), fetcher: async () => new Response("", { status: 503 }) })).toMatchObject({ ok: false, event: event.id });
    expect(fake.settings[UEFA_DRAW_SNAPSHOTS_KEY][event.id].groups).toEqual(previous);
  });
  it("alterne les deux sources en attente même si le cron ne passe que toutes les 30 minutes", async () => {
    fake.settings = {};
    const fetcher = vi.fn(async () => Response.json([]));
    const first = await syncUefaYouthDraws(null, fake.settings, { events: youthEvents, now: new Date("2026-12-10T12:00:00Z"), fetcher });
    const second = await syncUefaYouthDraws(null, fake.settings, { events: youthEvents, now: new Date("2026-12-10T12:30:00Z"), fetcher });
    expect(first).toMatchObject({ event: "u19-2027-round3", pending: true });
    expect(second).toMatchObject({ event: "u17-2027-round2", pending: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("conserve le tirage complet, signale une réponse partielle et réessaie sans attendre 24 heures", async () => {
    fake.settings = {};
    const first = new Date("2026-12-10T10:45:00Z");
    await syncUefaYouthDraws(null, fake.settings, { events: [event], now: first, fetcher: async () => Response.json(build()) });
    const previous = structuredClone(fake.settings[UEFA_DRAW_SNAPSHOTS_KEY][event.id]);
    const partialAt = new Date("2026-12-11T11:00:00Z");
    expect(await syncUefaYouthDraws(null, fake.settings, { events: [event], now: partialAt, fetcher: async () => Response.json(build().slice(0, 3)) })).toMatchObject({ ok: true, pending: true });
    const state = fake.settings[UEFA_DRAW_SNAPSHOTS_KEY][event.id];
    expect(state).toMatchObject({ groups: previous.groups, observedAt: previous.observedAt, pending: true });
    expect(upcomingInternationalDraws(partialAt.getTime(), fake.settings).find((item) => item.id === event.id).status).toBe("partial");
    const retry = new Date("2026-12-11T17:01:00Z");
    expect(await syncUefaYouthDraws(null, fake.settings, { events: [event], now: retry, fetcher: async () => Response.json(build()) })).toMatchObject({ groups: 7 });
    expect(fake.settings[UEFA_DRAW_SNAPSHOTS_KEY][event.id].pending).toBe(false);
  });
  it("surveille une édition ultérieure selon sa propre date et refuse une date de fin absente", async () => {
    fake.settings = {};
    const future = { ...event, id: "u19-2028-test", uefaSeason: "2028", at: "2027-12-10T10:30:00Z", watchUntil: "2028-04-01T00:00:00Z" };
    const rows = build();
    rows.forEach((row) => { row.group.seasonYear = "2028"; });
    const fetcher = vi.fn(async () => Response.json(rows));
    expect(await syncUefaYouthDraws(null, fake.settings, { events: [future], now: new Date("2027-12-10T11:00:00Z"), fetcher })).toMatchObject({ ok: true, event: future.id, groups: 7 });
    expect(await syncUefaYouthDraws(null, {}, { events: [{ ...future, watchUntil: null }], now: new Date("2027-12-10T11:00:00Z"), fetcher })).toMatchObject({ skipped: true });
    expect(await syncUefaYouthDraws(null, {}, { events: [future], now: new Date("2028-04-01T00:00:00Z"), fetcher })).toMatchObject({ skipped: true });
  });
  it("choisit le tirage actif par catégorie et conserve l'accès à une saison archivée", () => {
    const future = { ...event, id: "u19-2028-test", siteSeason: "2028-2029", at: "2027-12-10T10:30:00Z", watchUntil: "2028-04-01T00:00:00Z" };
    const events = [event, future];
    expect(drawWatchEnd(event)).toBe(Date.parse("2027-04-01T00:00:00Z"));
    expect(selectYouthDrawEvent({ category: "u19", events, now: Date.parse("2028-01-01T00:00:00Z") })?.id).toBe(future.id);
    expect(selectYouthDrawEvent({ competition: { provider: "apifootball", external_id: event.apiCompetition }, season: event.siteSeason, events, now: Date.parse("2028-01-01T00:00:00Z") })?.id).toBe(event.id);
    expect(selectYouthDrawEvent({ category: "u19", events, now: Date.parse("2028-05-01T00:00:00Z") })).toBeNull();
  });
});

describe("tirage des qualifications de l'Euro senior", () => {
  const senior = INTERNATIONAL_DRAW_EVENTS.find((item) => item.category === "senior");
  const rows = () => {
    let n = 0;
    return Array.from({ length: 12 }, (_, group) => {
      const teams = Array.from({ length: group < 6 ? 5 : 4 }, () => {
        const i = n++;
        return { id: String(i + 1), countryCode: i === 0 ? "BEL" : `A${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + i % 26)}`, translations: { countryName: { FR: `Équipe ${i}` } } };
      });
      return { group: { id: `g${group}`, roundId: senior.round, competitionId: "3", seasonYear: "2028", phase: "QUALIFYING", teams: teams.map((team) => team.id), translations: { name: { FR: `Groupe ${group + 1}` } } }, items: teams.map((team) => ({ team })) };
    });
  };
  it("accepte 12 groupes de quatre ou cinq équipes et vérifie leur édition", () => {
    const groups = parseUefaDraw(rows(), senior);
    expect(groups).toHaveLength(12);
    expect(validStoredUefaDraw(senior, groups)).toBe(true);
    const bad = rows(); bad[0].group.seasonYear = "2024";
    expect(() => parseUefaDraw(bad, senior)).toThrow();
    expect(selectYouthDrawEvent({ category: "senior", now: Date.parse("2026-12-07T00:00:00Z") })).toEqual(senior);
  });
  it("attend le tirage, enregistre les groupes complets et ne les remplace pas par une réponse partielle", async () => {
    fake.settings = {};
    const fetcher = vi.fn(async () => Response.json(rows()));
    expect(await syncUefaYouthDraws(null, fake.settings, { events: [senior], now: new Date("2026-12-06T16:59:00Z"), fetcher })).toMatchObject({ skipped: true });
    expect(await syncUefaYouthDraws(null, fake.settings, { events: [senior], now: new Date("2026-12-06T17:01:00Z"), fetcher })).toMatchObject({ event: senior.id, groups: 12 });
    const previous = structuredClone(fake.settings[UEFA_DRAW_SNAPSHOTS_KEY][senior.id]);
    const incomplete = rows(); incomplete[0].items.pop();
    expect(await syncUefaYouthDraws(null, fake.settings, { events: [senior], now: new Date("2026-12-07T17:02:00Z"), fetcher: async () => Response.json(incomplete) })).toMatchObject({ pending: true });
    expect(fake.settings[UEFA_DRAW_SNAPSHOTS_KEY][senior.id].groups).toEqual(previous.groups);
  });
});


it("valide séparément la phase finale de l'Euro U21", () => {
  const final = INTERNATIONAL_DRAW_EVENTS.find((item) => item.category === "u21");
  const rows = build().slice(0, 4);
  for (const row of rows) Object.assign(row.group, { roundId: final.round, competitionId: final.uefaCompetition, seasonYear: final.uefaSeason, phase: "TOURNAMENT" });
  expect(parseUefaDraw(rows, final)).toHaveLength(4);
  rows[0].group.phase = "QUALIFYING";
  expect(() => parseUefaDraw(rows, final)).toThrow();
});
