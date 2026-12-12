import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabaseClient", async () => {
  const { createFakeSupabase } = await import("./helpers/fakeSupabase.js");
  const many = (prefix) => Array.from({ length: 1002 }, (_, index) => ({ id: `${prefix}-${String(index).padStart(4, "0")}`, active: true }));
  return { supabase: createFakeSupabase({
    clubs: many("club"), players: many("player"), competitions: [], forum_topics: [],
    entries: [
      { id: "news-1", collection: "news", slug: "victoire", published: true, deleted_at: null },
      { id: "news-2", collection: "news", slug: "brouillon", published: false, deleted_at: null },
    ],
  }) };
});

import sitemap, { revalidate } from "@/app/sitemap";

describe("sitemap Belfoot", () => {
  it("inclut toutes les pages au-delà de la limite Supabase et seulement les articles publiés", async () => {
    const urls = (await sitemap()).map((entry) => new URL(entry.url).pathname);
    expect(urls.filter((url) => url.startsWith("/clubs/"))).toHaveLength(1002);
    expect(urls.filter((url) => url.startsWith("/players/"))).toHaveLength(1002);
    expect(urls).toContain("/actus/victoire");
    expect(urls).not.toContain("/actus/brouillon");
    expect(urls).toEqual(expect.arrayContaining(["/actus", "/mercato", "/scouting"]));
    expect(revalidate).toBe(3600);
  });
});
