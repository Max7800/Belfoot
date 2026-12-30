import { expect, it, vi } from "vitest";
vi.mock("@/lib/statuses", () => ({ BELFOOT_STATUS_OPTIONS: [] }));
vi.mock("@/lib/supabaseClient", () => ({ supabase: null }));
import { closedPaths, isIndexable, LAST_STAGE, openSections, seoStage } from "@/lib/seoStages";
import { readSitemapSection, SITEMAP_SECTIONS, sitemapIndexXml } from "@/lib/sitemaps";

const env = { SITE_URL: "https://belfoot.example" };
const announced = (stage) => [...sitemapIndexXml(env, stage).matchAll(/sitemap-(\w+)\.xml/g)].map(([, section]) => section);

it("réglage absent, faux ou hors limites : jamais plus ouvert que prévu", () => {
  expect([undefined, null, "", "x", 1.5, -3, 0].map((stage) => seoStage({ seo: { stage } }))).toEqual([0, 0, 0, 0, 0, 0, 0]);
  expect(seoStage({})).toBe(0); expect(seoStage({ seo: { stage: 99 } })).toBe(LAST_STAGE);
  expect(isIndexable(0)).toBe(false); expect(isIndexable(1)).toBe(true);
});

it("ordre d'ouverture : articles, compétitions, joueurs, puis le reste", () => {
  expect(announced(1)).toEqual(["actualites"]);
  expect(announced(2)).toEqual(["pages", "actualites", "competitions"]);
  expect(announced(3)).toEqual(["pages", "actualites", "competitions", "joueurs"]);
  expect(announced(4)).toEqual(SITEMAP_SECTIONS);
});

it("les fiches restent interdites aux robots jusqu'à leur étape ; articles et accueil jamais", () => {
  expect(closedPaths(1)).toEqual(expect.arrayContaining(["/players/", "/clubs", "/matchs", "/competitions", "/forum"]));
  expect(closedPaths(2)).toEqual(["/joueurs", "/players/", "/clubs", "/matchs", "/forum"]);
  expect(closedPaths(3)).toEqual(["/clubs", "/matchs", "/forum"]); expect(closedPaths(4)).toEqual([]);
  for (const stage of [1, 2, 3, 4]) for (const path of ["/", "/actus", "/actus/un-article", "/mentions-legales"]) expect(closedPaths(stage).some((closed) => path.startsWith(closed))).toBe(false);
});

it("aucun sitemap n'annonce une page interdite, à aucune étape", async () => {
  const options = { db: null, loadDirectory: async () => ({ clubs: [{ id: "c" }], players: [{ id: "p" }] }) };
  for (const stage of [1, 2, 3, 4]) {
    const rows = (await Promise.all(openSections(SITEMAP_SECTIONS, stage).map((section) => readSitemapSection(section, { ...options, stage })))).flat();
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.filter(({ path }) => closedPaths(stage).some((closed) => path.startsWith(closed)))).toEqual([]);
    expect(rows.some(({ path }) => path === "/")).toBe(true);
  }
});
