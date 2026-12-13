import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/statuses", () => ({ BELFOOT_STATUS_OPTIONS: [] }));

vi.mock("@/lib/supabaseClient", async () => {
  const { createFakeSupabase } = await import("./helpers/fakeSupabase.js");
  const many = (prefix) => Array.from({ length: 1002 }, (_, index) => ({ id: `${prefix}-${String(index).padStart(4, "0")}`, active: true }));
  const match = { competition_id: "c1", season_id: "s1", status: "finished", kickoff: "2026-12-10T20:00:00Z", home_club_id: "club-0001", away_club_id: "club-0002" };
  return { supabase: createFakeSupabase({
    clubs: many("club"), players: many("player"),
    competitions: [{ id: "c1", slug: "pro-league", public_visible: true }, { id: "c2", slug: "masquee", public_visible: false }],
    seasons: [{ id: "s1", competition_id: "c1", public_active: true }, { id: "s2", competition_id: "c1", public_active: false }, { id: "s3", competition_id: "c2", public_active: true }],
    matches: [
      ...many("match").map(({ id }) => ({ id, ...match })),
      { id: "archive", ...match, season_id: "s2" },
      { id: "masque", ...match, competition_id: "c2", season_id: "s3" },
      { id: "annule", ...match, status: "cancelled" },
      { id: "sans-date", ...match, kickoff: null },
      { id: "equipe-inconnue", ...match, away_club_id: null },
    ],
    forum_topics: [{ id: "topic1", last_activity: "2026-12-12T10:00:00Z" }],
    entries: [
      { id: "news-1", collection: "news", slug: "victoire", published: true, deleted_at: null, published_at: "2026-12-11T09:00:00Z", updated_at: "2026-12-10T09:00:00Z" },
      { id: "news-2", collection: "news", slug: "brouillon", published: false, deleted_at: null },
      { id: "news-3", collection: "news", slug: "efface", published: true, deleted_at: "2026-12-12T10:00:00Z" },
      { id: "news-4", collection: "correction", slug: "interne", published: true, deleted_at: null },
    ],
  }) };
});

import sitemap, { revalidate } from "@/app/sitemap";

describe("sitemap Belfoot", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "fixture"));
  afterEach(() => vi.unstubAllEnvs());

  it("permet la compilation de CI avec les seules pages statiques", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "placeholder");
    const paths = (await sitemap()).map(({ url }) => new URL(url).pathname);
    expect(paths).toContain("/actus");
    expect(paths.some((path) => path.startsWith("/matchs/"))).toBe(false);
  });

  it("inclut toutes les pages au-delà de la limite Supabase et seulement les articles publiés", async () => {
    const urls = (await sitemap()).map((entry) => new URL(entry.url).pathname);
    expect(urls.filter((url) => url.startsWith("/clubs/"))).toHaveLength(1002);
    expect(urls.filter((url) => url.startsWith("/players/"))).toHaveLength(1002);
    expect(urls).toContain("/actus/victoire");
    expect(urls).not.toContain("/actus/brouillon");
    expect(urls).not.toContain("/actus/efface");
    expect(urls).not.toContain("/correction/interne");
    expect(urls).toEqual(expect.arrayContaining(["/actus", "/mercato", "/scouting"]));
    expect(revalidate).toBe(3600);
  });

  it("annonce les fiches de match des saisons publiques uniquement, y compris au-delà de 1 000 lignes", async () => {
    const urls = (await sitemap()).map((entry) => new URL(entry.url).pathname);
    expect(urls.filter((url) => url.startsWith("/matchs/"))).toHaveLength(1002);
    expect(urls).toContain("/matchs/match-1001");
    for (const id of ["archive", "masque", "annule", "sans-date", "equipe-inconnue"]) {
      expect(urls).not.toContain(`/matchs/${id}`);
    }
    expect(urls).not.toContain("/competitions/masquee");
  });

  it("garde la vraie date de publication ou modification et écarte les formulaires", async () => {
    const entries = new Map((await sitemap()).map((entry) => [new URL(entry.url).pathname, entry]));
    expect(entries.get("/actus/victoire").lastModified).toBe("2026-12-11T09:00:00.000Z");
    expect(entries.get("/forum/topic1").lastModified).toBe("2026-12-12T10:00:00.000Z");
    for (const path of ["/", "/espoirs-belges", "/matchs", "/matchs/match-0000", "/clubs/club-0000"]) {
      expect(entries.get(path)).toBeDefined();
      expect(entries.get(path).lastModified).toBeUndefined();
    }
    expect(entries.has("/recherche")).toBe(false);
    expect(entries.has("/proposer")).toBe(false);
  });
});
