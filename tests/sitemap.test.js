import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/statuses", () => ({ BELFOOT_STATUS_OPTIONS: [] }));

vi.mock("@/lib/supabaseClient", async () => {
  const { createFakeSupabase } = await import("./helpers/fakeSupabase.js");
  const many = (prefix) => Array.from({ length: 1002 }, (_, index) => ({ id: `${prefix}-${String(index).padStart(4, "0")}`, active: true }));
  return { supabase: createFakeSupabase({
    clubs: many("club"), players: many("player"), competitions: [], forum_topics: [],
    entries: [
      { id: "news-1", collection: "news", slug: "victoire", published: true, deleted_at: null, published_at: "2026-12-10T12:00:00Z", updated_at: "2026-12-11T12:00:00Z" },
      { id: "news-2", collection: "news", slug: "brouillon", published: false, deleted_at: null },
      { id: "news-3", collection: "news", slug: "corbeille", published: true, deleted_at: "2026-12-10T10:00:00Z" },
      { id: "news-4", collection: "news", slug: "ancienne-brève", published: true, deleted_at: null },
    ],
  }) };
});

import sitemap, { revalidate } from "@/app/sitemap";

describe("sitemap Belfoot", () => {
  it("inclut toutes les pages au-delà de la limite Supabase et seulement les articles publiés", async () => {
    const entries = new Map((await sitemap()).map((entry) => [new URL(entry.url).pathname, entry]));
    const urls = [...entries.keys()];
    expect(urls.filter((url) => url.startsWith("/clubs/"))).toHaveLength(1002);
    expect(urls.filter((url) => url.startsWith("/players/"))).toHaveLength(1002);
    expect(urls).toContain("/actus/victoire");
    expect(urls).not.toContain("/actus/brouillon");
    expect(urls).not.toContain("/actus/corbeille");
    expect(urls).not.toContain("/recherche");
    expect(urls).toEqual(expect.arrayContaining(["/actus", "/mercato", "/scouting", "/matchs", "/classement", "/espoirs-belges", "/diables-rouges/selection"]));
    expect(entries.get("/actus/victoire").lastModified).toBe("2026-12-11T12:00:00.000Z");
    expect(entries.get("/actus/ancienne-br%C3%A8ve").lastModified).toBeUndefined();
    expect(entries.get("/matchs").lastModified).toBeUndefined();
    expect(revalidate).toBe(3600);
  });
});
