import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn(), revalidatePath: vi.fn(), updateTag: vi.fn(), db: null }));
vi.mock("@/lib/supabaseClient", () => ({ supabase: { from: mocks.from } }));
vi.mock("@/lib/supabaseAdmin", () => ({ getAdmin: () => mocks.db }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath, updateTag: mocks.updateTag }));
const { unpublishNewsEntryChecked } = await import("@/lib/entries");
const { revalidateHomeNews } = await import("@/app/admin/revalidateHomeNews");
const { NEWS_RELATED_CACHE_TAG, newsPublishedAt } = await import("@/lib/newsEditorial");

const entry = { id: "article", collection: "news", published: true, slug: "mon-article", updated_at: "2026-12-21T18:00:00Z", published_at: "2026-12-21T17:00:00Z", body: "<p>Texte</p>", cover_url: "/image.jpg", seo: { title: "SEO" } };
function query(result) {
  const write = { update: vi.fn(), eq: vi.fn(), is: vi.fn(), select: vi.fn(), maybeSingle: vi.fn().mockResolvedValue(result) };
  for (const key of ["update", "eq", "is", "select"]) write[key].mockReturnValue(write);
  mocks.from.mockReturnValue(write);
  return write;
}
function adminRole(role, user = { id: "user" }) {
  const profile = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: { role } }) };
  profile.select.mockReturnValue(profile);
  profile.eq.mockReturnValue(profile);
  mocks.db = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }) }, from: vi.fn().mockReturnValue(profile) };
}
beforeEach(() => vi.clearAllMocks());

describe("mise hors ligne d'un article", () => {
  it("ne touche qu'au statut et à la date, sans effacer adresse, contenu, médias ou SEO", async () => {
    const saved = { ...entry, published: false, published_at: null };
    const write = query({ data: saved, error: null });
    expect(await unpublishNewsEntryChecked(entry)).toEqual(saved);
    expect(write.update).toHaveBeenCalledWith({ published: false, published_at: null, updated_at: expect.any(String) });
    expect(write.eq).toHaveBeenCalledWith("id", entry.id);
    expect(write.eq).toHaveBeenCalledWith("collection", "news");
    expect(write.eq).toHaveBeenCalledWith("published", true);
    expect(write.eq).toHaveBeenCalledWith("updated_at", entry.updated_at);
    expect(write.is).toHaveBeenCalledWith("deleted_at", null);
    expect(newsPublishedAt(saved.published_at, new Date("2026-12-22T09:00:00Z"))).toBe("2026-12-22T09:00:00.000Z");
  });
  it("refuse un article déjà en brouillon ou une version modifiée simultanément", async () => {
    await expect(unpublishNewsEntryChecked({ ...entry, published: false })).rejects.toThrow("pas publié");
    expect(mocks.from).not.toHaveBeenCalled();
    query({ data: null, error: null });
    await expect(unpublishNewsEntryChecked(entry)).rejects.toThrow("L’article a changé");
  });
  it("ne masque pas une erreur Supabase", async () => {
    query({ data: null, error: new Error("Accès refusé") });
    await expect(unpublishNewsEntryChecked(entry)).rejects.toThrow("Accès refusé");
  });
});

describe("invalidation éditoriale après publication ou retrait", () => {
  it.each(["member", "writer", "reviewer"])("refuse le grade %s", async (role) => {
    adminRole(role);
    expect(await revalidateHomeNews("token", "mon-article")).toBe(false);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.updateTag).not.toHaveBeenCalled();
  });
  it("refuse l'absence de session", async () => {
    adminRole("admin", null);
    expect(await revalidateHomeNews("token", "mon-article")).toBe(false);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
  it("rafraîchit uniquement les caches éditoriaux concernés, y compris les anciens liens", async () => {
    adminRole("admin");
    expect(await revalidateHomeNews("token", "article actuel", "ancienne-adresse")).toBe(true);
    expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toEqual(["/", "/actus", "/sitemaps/actualites.xml", "/actus/article%20actuel", "/actus/ancienne-adresse"]);
    expect(mocks.updateTag).toHaveBeenCalledExactlyOnceWith(NEWS_RELATED_CACHE_TAG);
  });
});
