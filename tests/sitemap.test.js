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

import sitemap, { revalidate } from "@/app/sitemap";
import { publicServerClient } from "@/lib/publicServerClient";

describe("sitemap Belfoot", () => {
  it("inclut toutes les pages au-delà de la limite Supabase et seulement les articles publiés", async () => {
    const urls = (await sitemap()).map(({ url }) => new URL(url).pathname);
    expect(urls.filter((url) => url.startsWith("/clubs/"))).toHaveLength(1002);
    expect(urls.filter((url) => url.startsWith("/players/"))).toHaveLength(1002);
    expect(urls).toEqual(expect.arrayContaining(["/actus/victoire%20%231", "/forum/discussion", "/competitions/pro-league", "/actus", "/mercato", "/scouting", "/matchs", "/classement", "/espoirs-belges"]));
    for (const hidden of ["/actus/brouillon", "/actus/supprime", "/forum/vide", "/competitions/invisible", "/recherche", "/proposer"]) expect(urls).not.toContain(hidden);
    expect(revalidate).toBe(3600);
  });

  it("publie une seule URL par rubrique utilisée et privilégie les vraies dates de modification", async () => {
    const rows = await sitemap();
    expect(rows.filter(({ url }) => new URL(url).search === "?rubrique=le-fil-belfoot")).toHaveLength(1);
    expect(rows.some(({ url }) => new URL(url).search === "?rubrique=cafe-belfoot")).toBe(false);
    expect(rows.find(({ url }) => url.endsWith("/actus/victoire%20%231")).lastModified).toEqual(new Date("2026-12-17T16:25:00Z"));
    for (const path of ["/", "/clubs/club-0001", "/players/player-0001", "/actus/seconde-edition"]) {
      expect(rows.find(({ url }) => new URL(url).pathname === path)).not.toHaveProperty("lastModified");
    }
  });

  it("sans service de données, le sitemap statique reste disponible", async () => {
    publicServerClient.mockReturnValueOnce(null);
    const rows = await sitemap();
    expect(rows.map(({ url }) => new URL(url).pathname)).toEqual(expect.arrayContaining(["/", "/actus", "/matchs"]));
    expect(rows.some(({ url }) => url.includes("/players/"))).toBe(false);
  });
});
