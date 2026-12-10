import { describe, expect, it, vi } from "vitest";
import { groupsForCountry, validateProvisionalGroups, UEFA_EURO_2028_PROVISIONAL_KEY } from "@/lib/uefaProvisionalDraw";
import { INTERNATIONAL_DRAW_EVENTS, UEFA_DRAW_SNAPSHOTS_KEY } from "@/lib/internationalDrawWatch";
import { selectUefaDrawState } from "@/lib/uefaDrawSelection";
const fake = vi.hoisted(() => ({ settings: {} }));
vi.mock("@/lib/siteSettings", () => ({ updateSiteSettings: async (_db, update) => { const patch = update(fake.settings); if (patch) fake.settings = { ...fake.settings, ...patch }; return patch; } }));
const { parseEuro2028Article, syncEuro2028Provisional } = await import("@/modules/football/uefaProvisionalSync");
const lines = ["Group A: Winner Spain/France*, Czechia, Poland, Faroe Islands", "Group B: Defeated team Spain/France*, Republic of Ireland, North Macedonia, Armenia", "Group C: Winner Netherlands/Portugal*, Slovenia, Iceland, Bulgaria", "Group D: Defeated team Norway/England*, Serbia, Israel, Estonia", "Group E: Winner Norway/England*, Sweden, Romania, Belarus", "Group F: Winner Belgium/Germany*, Wales, Georgia, Cyprus", "Group G: Defeated team Netherlands/Portugal*, Northern Ireland, Montenegro, Luxembourg, Lithuania", "Group H: Greece, Hungary, Ukraine, Kazakhstan, Liechtenstein", "Group I: Defeated team Belgium/Germany*, Türkiye, Slovakia, San Marino, Azerbaijan", "Group J: Denmark, Switzerland, Scotland, Latvia, Malta", "Group K: Italy, Bosnia and Herzegovina, Albania, Finland, Andorra", "Group L: Croatia, Austria, Kosovo, Moldova, Gibraltar"];
const html = (rows = lines) => `<h1>UEFA EURO 2028 qualifying draw made</h1>${rows.map((line) => `<p><b>${line.split(":")[0]}</b>:${line.split(":").slice(1).join(":")}</p>`).join("")}`;
describe("UEFA Euro 2028 : places conditionnelles", () => {
 it("transmet le tirage enregistré à l'affichage belge, puis privilégie le définitif", async () => {
  fake.settings = { football_uefa_provisional_enabled: true };
  const now = new Date("2026-12-10T00:00:00Z"), event = INTERNATIONAL_DRAW_EVENTS.find((item) => item.id === "euro-2028-qualifying");
  expect(await syncEuro2028Provisional(null, fake.settings, { now, fetcher: async () => new Response(html()) })).toMatchObject({ ok: true, groups: 12 });
  expect(selectUefaDrawState(event, fake.settings, { belgiumOnly: true })).toMatchObject({ type: "provisional", groups: [{ label: "Groupe F" }, { label: "Groupe I" }] });
  let n = 0;
  const groups = Array.from({ length: 12 }, (_, group) => ({ id: `g${group}`, label: `Groupe ${group}`, teams: Array.from({ length: group < 6 ? 5 : 4 }, () => {
   const index = n++; return { id: String(index + 1), code: index === 0 ? "BEL" : `A${String.fromCharCode(65 + Math.floor(index / 26))}${String.fromCharCode(65 + index % 26)}`, name: `Équipe ${index}` };
  }) }));
  fake.settings[UEFA_DRAW_SNAPSHOTS_KEY] = { [event.id]: { observedAt: now.toISOString(), groups } };
  expect(selectUefaDrawState(event, fake.settings, { belgiumOnly: true })).toMatchObject({ type: "verified", groups: [{ id: "g0" }] });
  const fetcher = vi.fn();
  expect(await syncEuro2028Provisional(null, fake.settings, { now: new Date("2026-12-18T00:00:00Z"), fetcher })).toMatchObject({ skipped: true, reason: "tirage définitif connu" });
  expect(fetcher).not.toHaveBeenCalled();
 });
 it("conserve les deux issues sans inventer un groupe acquis", () => {
  const groups = parseEuro2028Article(html()); expect(validateProvisionalGroups(groups)).toBe(true);
  expect(groupsForCountry(groups, "Belgium").map((g) => g.label)).toEqual(["Groupe F", "Groupe I"]);
  expect(groupsForCountry(groups, "Belgium")[0].teams[0]).toMatchObject({ kind: "conditional", outcome: "winner" });
 });
 it("affiche le conditionnel puis privilégie les groupes définitifs, même après une erreur", () => {
  const event = INTERNATIONAL_DRAW_EVENTS.find((item) => item.id === "euro-2028-qualifying");
  const provisional = { observedAt: "2026-12-10T00:00:00Z", groups: parseEuro2028Article(html()) };
  const settings = { [UEFA_EURO_2028_PROVISIONAL_KEY]: provisional };
  expect(selectUefaDrawState(event, settings, { belgiumOnly: true })).toMatchObject({ type: "provisional", groups: [{ label: "Groupe F" }, { label: "Groupe I" }] });
  let n = 0;
  const groups = Array.from({ length: 12 }, (_, group) => ({ id: `g${group}`, label: `Groupe ${group}`, teams: Array.from({ length: group < 6 ? 5 : 4 }, () => {
    const index = n++; return { id: String(index + 1), code: index === 0 ? "BEL" : `A${String.fromCharCode(65 + Math.floor(index / 26))}${String.fromCharCode(65 + index % 26)}`, name: `Équipe ${index}` };
  }) }));
  settings[UEFA_DRAW_SNAPSHOTS_KEY] = { [event.id]: { observedAt: "2027-03-26T00:00:00Z", groups, error: "Source indisponible" } };
  expect(selectUefaDrawState(event, settings, { belgiumOnly: true })).toMatchObject({ type: "verified", error: "Source indisponible", groups: [{ id: "g0" }] });
  groups.pop();
  expect(selectUefaDrawState(event, settings, { belgiumOnly: true })).toMatchObject({ type: "provisional" });
  expect(selectUefaDrawState({ ...event, id: "autre" }, settings)).toBeNull();
 });
 it("refuse une page incomplète ou contradictoire", () => {
  expect(() => parseEuro2028Article(html(lines.slice(0, 11)))).toThrow();
  expect(() => parseEuro2028Article(html(lines.map((line) => line.replace("Defeated team Belgium/Germany", "Winner Belgium/Germany"))))).toThrow();
 });
 it("cesse de lire l'article quand le tirage définitif est enregistré", async () => {
  let n = 0;
  const groups = Array.from({ length: 12 }, (_, group) => ({ id: `g${group}`, label: `Groupe ${group}`, teams: Array.from({ length: group < 6 ? 5 : 4 }, () => {
    const index = n++; return { id: String(index + 1), code: index === 0 ? "BEL" : `A${String.fromCharCode(65 + Math.floor(index / 26))}${String.fromCharCode(65 + index % 26)}`, name: `Équipe ${index}` };
  }) }));
  const settings = { football_uefa_provisional_enabled: true, [UEFA_DRAW_SNAPSHOTS_KEY]: { "euro-2028-qualifying": { observedAt: "2027-03-26T00:00:00Z", groups } } };
  const fetcher = vi.fn(async () => new Response(html()));
  expect(await syncEuro2028Provisional(null, settings, { now: new Date("2027-03-27T00:00:00Z"), fetcher })).toMatchObject({ skipped: true, reason: "tirage définitif connu" });
  expect(fetcher).not.toHaveBeenCalled();
  settings[UEFA_DRAW_SNAPSHOTS_KEY]["euro-2028-qualifying"].groups.pop();
  fake.settings = settings;
  expect(await syncEuro2028Provisional(null, settings, { now: new Date("2027-03-27T00:00:00Z"), fetcher })).toMatchObject({ ok: true, groups: 12 });
 });
 it("préserve le dernier tirage valide après erreur et limite les tentatives", async () => {
  fake.settings = { football_uefa_provisional_enabled: true }; const fetcher = vi.fn(async () => new Response(html()));
  expect(await syncEuro2028Provisional(null, fake.settings, { now: new Date("2026-12-05T00:00:00Z"), fetcher })).toMatchObject({ skipped: true }); expect(fetcher).not.toHaveBeenCalled();
  expect(await syncEuro2028Provisional(null, fake.settings, { now: new Date("2026-12-10T00:00:00Z"), fetcher })).toMatchObject({ ok: true, groups: 12 });
  const groups = fake.settings[UEFA_EURO_2028_PROVISIONAL_KEY].groups;
  expect(await syncEuro2028Provisional(null, fake.settings, { now: new Date("2026-12-10T06:00:00Z"), fetcher })).toMatchObject({ skipped: true });
  expect(await syncEuro2028Provisional(null, fake.settings, { now: new Date("2026-12-18T01:00:00Z"), fetcher: async () => new Response("error", { status: 503 }) })).toMatchObject({ ok: false });
  expect(fake.settings[UEFA_EURO_2028_PROVISIONAL_KEY].groups).toEqual(groups);
  expect(await syncEuro2028Provisional(null, fake.settings, { now: new Date("2026-12-18T06:00:00Z"), fetcher })).toMatchObject({ skipped: true });
 });
 it("ne lit rien sans autorisation et ne sauvegarde pas si le réglage est désactivé pendant la lecture", async () => {
  const fetcher = vi.fn(async () => new Response(html()));
  expect(await syncEuro2028Provisional(null, {}, { now: new Date("2026-12-10T00:00:00Z"), fetcher })).toMatchObject({ skipped: true, reason: "désactivé" });
  expect(fetcher).not.toHaveBeenCalled();
  fake.settings = { football_uefa_provisional_enabled: true };
  const snapshot = structuredClone(fake.settings);
  const result = await syncEuro2028Provisional(null, snapshot, { now: new Date("2026-12-10T00:00:00Z"), fetcher: async () => {
   fake.settings.football_uefa_provisional_enabled = false;
   return new Response(html());
  } });
  expect(result.superseded).toBe(true);
  expect(fake.settings[UEFA_EURO_2028_PROVISIONAL_KEY]).toBeUndefined();
 });
 it("ne remplace pas un tirage définitif arrivé pendant la lecture", async () => {
  let n = 0;
  const groups = Array.from({ length: 12 }, (_, group) => ({ id: `g${group}`, label: `Groupe ${group}`, teams: Array.from({ length: group < 6 ? 5 : 4 }, () => {
   const index = n++; return { id: String(index + 1), code: index === 0 ? "BEL" : `A${String.fromCharCode(65 + Math.floor(index / 26))}${String.fromCharCode(65 + index % 26)}`, name: `Équipe ${index}` };
  }) }));
  fake.settings = { football_uefa_provisional_enabled: true };
  const result = await syncEuro2028Provisional(null, structuredClone(fake.settings), { now: new Date("2026-12-10T00:00:00Z"), fetcher: async () => {
   fake.settings[UEFA_DRAW_SNAPSHOTS_KEY] = { "euro-2028-qualifying": { observedAt: "2026-12-10T00:00:00Z", groups } };
   return new Response(html());
  } });
  expect(result.superseded).toBe(true);
  expect(fake.settings[UEFA_EURO_2028_PROVISIONAL_KEY]).toBeUndefined();
 });
});
