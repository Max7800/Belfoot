import { describe, expect, it, vi } from "vitest";
import { groupsForCountry, validateProvisionalGroups, UEFA_EURO_2028_PROVISIONAL_KEY } from "@/lib/uefaProvisionalDraw";
const fake = vi.hoisted(() => ({ settings: {} }));
vi.mock("@/lib/siteSettings", () => ({ updateSiteSettings: async (_db, update) => { const patch = update(fake.settings); if (patch) fake.settings = { ...fake.settings, ...patch }; return patch; } }));
const { parseEuro2028Article, syncEuro2028Provisional } = await import("@/modules/football/uefaProvisionalSync");
const lines = ["Group A: Winner Spain/France*, Czechia, Poland, Faroe Islands", "Group B: Defeated team Spain/France*, Republic of Ireland, North Macedonia, Armenia", "Group C: Winner Netherlands/Portugal*, Slovenia, Iceland, Bulgaria", "Group D: Defeated team Norway/England*, Serbia, Israel, Estonia", "Group E: Winner Norway/England*, Sweden, Romania, Belarus", "Group F: Winner Belgium/Germany*, Wales, Georgia, Cyprus", "Group G: Defeated team Netherlands/Portugal*, Northern Ireland, Montenegro, Luxembourg, Lithuania", "Group H: Greece, Hungary, Ukraine, Kazakhstan, Liechtenstein", "Group I: Defeated team Belgium/Germany*, Türkiye, Slovakia, San Marino, Azerbaijan", "Group J: Denmark, Switzerland, Scotland, Latvia, Malta", "Group K: Italy, Bosnia and Herzegovina, Albania, Finland, Andorra", "Group L: Croatia, Austria, Kosovo, Moldova, Gibraltar"];
const html = (rows = lines) => `<h1>UEFA EURO 2028 qualifying draw made</h1>${rows.map((line) => `<p><b>${line.split(":")[0]}</b>:${line.split(":").slice(1).join(":")}</p>`).join("")}`;
describe("UEFA Euro 2028 : places conditionnelles", () => {
 it("conserve les deux issues sans inventer un groupe acquis", () => {
  const groups = parseEuro2028Article(html()); expect(validateProvisionalGroups(groups)).toBe(true);
  expect(groupsForCountry(groups, "Belgium").map((g) => g.label)).toEqual(["Groupe F", "Groupe I"]);
  expect(groupsForCountry(groups, "Belgium")[0].teams[0]).toMatchObject({ kind: "conditional", outcome: "winner" });
 });
 it("refuse une page incomplète ou contradictoire", () => {
  expect(() => parseEuro2028Article(html(lines.slice(0, 11)))).toThrow();
  expect(() => parseEuro2028Article(html(lines.map((line) => line.replace("Defeated team Belgium/Germany", "Winner Belgium/Germany"))))).toThrow();
 });
 it("préserve le dernier tirage valide après erreur et limite les tentatives", async () => {
  fake.settings = {}; const fetcher = vi.fn(async () => new Response(html()));
  expect(await syncEuro2028Provisional(null, fake.settings, { now: new Date("2026-12-05T00:00:00Z"), fetcher })).toMatchObject({ skipped: true }); expect(fetcher).not.toHaveBeenCalled();
  expect(await syncEuro2028Provisional(null, fake.settings, { now: new Date("2026-12-10T00:00:00Z"), fetcher })).toMatchObject({ ok: true, groups: 12 });
  const groups = fake.settings[UEFA_EURO_2028_PROVISIONAL_KEY].groups;
  expect(await syncEuro2028Provisional(null, fake.settings, { now: new Date("2026-12-10T06:00:00Z"), fetcher })).toMatchObject({ skipped: true });
  expect(await syncEuro2028Provisional(null, fake.settings, { now: new Date("2026-12-11T01:00:00Z"), fetcher: async () => new Response("error", { status: 503 }) })).toMatchObject({ ok: false });
  expect(fake.settings[UEFA_EURO_2028_PROVISIONAL_KEY].groups).toEqual(groups);
 });
});
