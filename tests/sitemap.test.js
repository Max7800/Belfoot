import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/statuses", () => ({ BELFOOT_STATUS_OPTIONS: [] }));
vi.mock("@/lib/supabaseClient", () => ({ supabase: null }));

vi.mock("@/lib/publicServerClient", async (original) => {
  const { createFakeSupabase } = await import("./helpers/fakeSupabase.js");
  const many = (prefix) => Array.from({ length: 1002 }, (_, index) => ({ id: `${prefix}-${String(index).padStart(4, "0")}`, active: true }));
  const db = createFakeSupabase({
    clubs: many("club"), players: many("player"),
    competitions: [{ id: "jpl", slug: "pro-league", public_visible: true }, { id: "hidden", slug: "invisible", public_visible: false }],
    forum_topics: [{ id: "discussion", last_activity: "2026-12-17T15:00:00Z" }, { id: "vide", "forum_posts.deleted_at": "2026-12-17T16:00:00Z" }],
    entries: [
      { id: "news-1", collection: "news", slug: "victoire #1", rubric: "le-fil-belfoot", published: true, deleted_at: null, updated_at: "2026-12-17T16:25:00Z" },
      { id: "news-2", collection: "news", slug: "brouillon", published: false, deleted_at: null },
      { id: "news-3", collection: "news", slug: "supprime", published: true, deleted_at: "2026-12-16T17:00:00Z" },
      { id: "news-4", collection: "news", slug: "seconde-edition", rubric: "le-fil-belfoot", published: true, deleted_at: null },
    ],
  });
  const from = db.from;
  db.from = (table) => {
    const query = from(table);
    const limit = query.limit;
    query.limit = (count, options) => options?.referencedTable ? query : limit(count);
    query.abortSignal = () => query;
    return query;
  };
  return { ...await original(), publicServerClient: vi.fn(() => db) };
});

import { readSitemapSection, sitemapIndexXml, sitemapUrlsetXml, SITEMAP_SECTIONS } from "@/lib/sitemaps";
import { publicServerClient } from "@/lib/publicServerClient";

// Tout ouvert : les étapes ont leur propre test (seoStages.test.js).
const STAGE = 4;
const options = () => ({
  stage: STAGE,
  db: publicServerClient(),
  loadDirectory: async () => ({
    clubs: Array.from({ length: 1002 }, (_, index) => ({ id: `club-${String(index).padStart(4, "0")}` })),
    players: Array.from({ length: 1002 }, (_, index) => ({ id: `player-${String(index).padStart(4, "0")}` })),
  }),
});
const allSections = async (config = options()) => (await Promise.all(SITEMAP_SECTIONS.map((section) => readSitemapSection(section, config)))).flat();

describe("sitemap Belfoot", () => {
  it("reprend le périmètre des annuaires et seulement les articles publiés", async () => {
    const urls = (await allSections()).map(({ path }) => new URL(path, "https://belfoot.example").pathname);
    expect(urls.filter((url) => url.startsWith("/clubs/"))).toHaveLength(1002);
    expect(urls.filter((url) => url.startsWith("/players/"))).toHaveLength(1002);
    expect(urls).toEqual(expect.arrayContaining(["/actus/victoire%20%231", "/forum/discussion", "/competitions/pro-league", "/actus", "/matchs", "/classement", "/espoirs-belges", "/joueurs", "/clubs"]));
    for (const hidden of ["/actus/brouillon", "/actus/supprime", "/forum/vide", "/competitions/invisible", "/recherche", "/proposer", "/mercato", "/scouting"]) expect(urls).not.toContain(hidden);
  });

  it("publie une seule URL par rubrique utilisée et privilégie les vraies dates de modification", async () => {
    const rows = await allSections();
    expect(rows.filter(({ path }) => path === "/actus?rubrique=le-fil-belfoot")).toHaveLength(1);
    expect(rows.some(({ path }) => path === "/actus?rubrique=cafe-belfoot")).toBe(false);
    expect(rows.find(({ path }) => path === "/actus/victoire%20%231").lastModified).toBe("2026-12-17T16:25:00.000Z");
    for (const path of ["/", "/clubs/club-0001", "/players/player-0001", "/actus/seconde-edition"]) {
      expect(rows.find((item) => item.path === path)).not.toHaveProperty("lastModified");
    }
  });

  it("sans service de données, le sitemap statique reste disponible", async () => {
    const rows = await allSections({ stage: STAGE, db: null, loadDirectory: async () => ({ clubs: [], players: [] }) });
    expect(rows.map(({ path }) => path)).toEqual(expect.arrayContaining(["/", "/actus", "/matchs"]));
    expect(rows.some(({ path }) => path.includes("/players/"))).toBe(false);
  });

  it("produit un index canonique et échappe les paramètres XML", () => {
    const env = { SITE_URL: "https://belfoot.example" };
    for (const section of SITEMAP_SECTIONS) expect(sitemapIndexXml(env, STAGE)).toContain(`https://belfoot.example/sitemap-${section}.xml`);
    expect(sitemapUrlsetXml([{ path: "/actus?rubrique=pro-league&page=2" }], env)).toContain("/actus?rubrique=pro-league&amp;page=2");
  });
});
