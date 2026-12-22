import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ row: null, options: [] }));
vi.mock("next/cache", () => ({ unstable_cache: (read, _key, options) => { mocks.options.push(options); return read; } }));
vi.mock("@/lib/supabaseClient", () => {
  const query = { select: () => query, eq: () => query, maybeSingle: () => query, abortSignal: async () => mocks.row };
  return { supabase: { from: () => query } };
});
const { readCachedEditorialSettings, readEditorialSettings } = await import("@/lib/editorialSettings");
const { NEWS_RELATED_CACHE_TAG } = await import("@/lib/newsEditorial");

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const resolve = (from, spec) => {
  if (!spec.startsWith("@/") && !spec.startsWith(".")) return null;
  const base = spec.startsWith("@/") ? spec.slice(2) : new URL(spec, "file:///" + from).pathname.slice(1);
  return [base, `${base}.js`, `${base}.jsx`, `${base}/index.js`].find((file) => /\.jsx?$/.test(file) && existsSync(new URL("../" + file, import.meta.url)));
};
// Suit les imports statiques. Les import() à la demande sont exclus.
function staticPackages(entry) {
  const seen = new Set(), packages = new Set(), queue = [entry];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, spec] of read(file).matchAll(/^\s*(?:import|export)\s[^;]*?from\s+["']([^"']+)["']/gm)) {
      const local = resolve(file, spec);
      if (local) queue.push(local); else packages.add(spec);
    }
  }
  return { seen, packages };
}

describe("ouverture d'un article", () => {
  beforeEach(() => { mocks.row = { data: { editorial: null }, error: null }; });

  it("ne fait pas télécharger l'éditeur riche aux lecteurs", () => {
    const reader = staticPackages("components/admin/ArticleEditBoundary.js");
    expect([...reader.packages].filter((name) => name.startsWith("@tiptap/"))).toEqual([]);
    expect(reader.seen).not.toContain("components/admin/ArticleEditForm.js");
    // Contrôle du parcours lui-même : le formulaire dépend bien de Tiptap.
    expect([...staticPackages("components/admin/ArticleEditForm.js").packages].some((name) => name.startsWith("@tiptap/"))).toBe(true);
  });

  it("réutilise les réglages éditoriaux avec l'étiquette invalidée à l'enregistrement", async () => {
    expect(mocks.options).toEqual([{ revalidate: 300, tags: [NEWS_RELATED_CACHE_TAG] }]);
    expect(await readCachedEditorialSettings()).toEqual(await readEditorialSettings());
  });

  it("ne met jamais en cache des réglages par défaut après une erreur", async () => {
    mocks.row = { data: null, error: new Error("Délai dépassé") };
    await expect(readCachedEditorialSettings()).rejects.toThrow("Délai dépassé");
  });
});
