import fs from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ result: null }));
vi.mock("@/lib/supabaseClient", () => {
  const query = { select: () => query, eq: () => query, is: () => query, like: () => query, limit: async () => state.result, maybeSingle: async () => state.result };
  return { supabase: { from: () => query } };
});
const { findLegacyNewsSlug, getEntry, readEntry } = await import("@/lib/entries");

describe("article gardé en mémoire", () => {
  beforeEach(() => { state.result = { data: null, error: null }; });
  it("distingue un article absent d'une lecture en échec", async () => {
    expect(await readEntry("news", "absent")).toBeNull();
    state.result = { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } };
    await expect(readEntry("news", "present")).rejects.toThrow(/statement timeout/);
    await expect(findLegacyNewsSlug("Le Café Belfoot ")).rejects.toThrow(/statement timeout/);
    // Lectures non gardées en mémoire : comportement inchangé.
    expect(await getEntry("news", "present")).toBeNull();
  });
  it("la page est renouvelée toutes les 5 minutes et ne masque jamais une erreur de lecture", () => {
    const page = fs.readFileSync("app/[collection]/[slug]/page.js", "utf8");
    expect(page).toContain("export const revalidate = 300;");
    expect(page).toContain("export function generateStaticParams() { return []; }");
    expect(page).not.toContain("force-dynamic");
    expect(page).toContain("readEntry(collection, slug)");
    expect(page).not.toMatch(/readEntry\([^)]*\)\.catch/);
  });
  it("un enregistrement renouvelle la page de l'article", () => {
    expect(fs.readFileSync("app/admin/revalidateHomeNews.js", "utf8")).toContain("revalidatePath(path)");
    expect(fs.readFileSync("app/api/admin/contributions/review/route.js", "utf8")).toContain("revalidatePath(articlePath(row.slug))");
  });
});
