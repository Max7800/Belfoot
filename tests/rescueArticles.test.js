import { afterEach, describe, expect, it, vi } from "vitest";
import saved from "@/data/secours/articles.json";
import { copyRescueImages, rescueImages } from "../scripts/rescue-images.mjs";

const reply = vi.hoisted(() => ({ value: null }));
vi.mock("@/lib/supabaseClient", () => {
  const query = new Proxy({}, { get: (_, key) => key === "then" ? undefined : key === "maybeSingle" ? async () => reply.value : () => query });
  return { supabase: { from: () => query } };
});
const { isDatabaseClosed, rescueEntry } = await import("@/lib/rescueArticles");
const { readEntry } = await import("@/lib/entries");
const { watchedFetch, databaseClosed, CLOSED_EVENT } = await import("@/lib/databaseClosed");
const slug = saved.news[0].slug;
afterEach(() => vi.unstubAllGlobals());

describe("base fermée ou seulement lente", () => {
  it("quota dépassé, projet arrêté, réseau coupé : fermée ; délai dépassé, droits, succès : non", () => {
    expect(isDatabaseClosed({ error: { message: "" }, status: 402 })).toBe(true);
    expect(isDatabaseClosed({ error: { message: "" }, status: 540 })).toBe(true);
    expect(isDatabaseClosed({ error: { message: "TypeError: fetch failed" }, status: 0 })).toBe(true);
    expect(isDatabaseClosed({ error: { code: "57014", message: "statement timeout" }, status: 500 })).toBe(false);
    expect(isDatabaseClosed({ error: { message: "TimeoutError: The operation was aborted" }, status: 0 })).toBe(false);
    expect(isDatabaseClosed({ error: { code: "42501" }, status: 403 })).toBe(false);
    expect(isDatabaseClosed({ error: null, status: 200 })).toBe(false);
  });
  it("article : copie si la base est fermée ; base lente : erreur, l'ancienne page reste ; base normale : jamais la copie", async () => {
    reply.value = { data: null, error: { message: "exceeded quota" }, status: 402 };
    expect(await readEntry("news", slug)).toMatchObject({ slug, published: true });
    await expect(readEntry("news", "article-inconnu")).rejects.toThrow("Lecture de l'article impossible");
    reply.value = { data: null, error: { code: "57014", message: "statement timeout" }, status: 500 };
    await expect(readEntry("news", slug)).rejects.toThrow();
    reply.value = { data: null, error: null, status: 200 };
    expect(await readEntry("news", slug)).toBeNull();
  });
});

it("copie : uniquement des articles publiés, aucun compte ni auteur (dépôt public)", async () => {
  expect(saved.news.length).toBeGreaterThan(20);
  for (const entry of saved.news) {
    expect(entry).toMatchObject({ collection: "news", published: true });
    expect(entry.body.length).toBeGreaterThan(500);
    expect(Object.keys(entry)).not.toContain("created_by");
  }
  expect(await rescueEntry("pages", slug)).toBeNull();
});

it("images : copie locale dans l'article, reprise de la version en ligne si Supabase est fermé, jamais bloquante", async () => {
  const text = JSON.stringify(saved.news.map(({ body, cover_url: cover }) => [body, cover]));
  const names = [...rescueImages(text).keys()]; expect(names.length).toBeGreaterThan(20);
  const entry = await rescueEntry("news", slug);
  expect(entry.cover_url).toMatch(/^\/secours\/[\w-]+\.\w+$/); expect(entry.body).not.toContain("supabase.co/storage");
  const image = { ok: true, headers: new Headers({ "content-type": "image/webp" }), arrayBuffer: async () => new ArrayBuffer(8) };
  const asked = []; const files = new Set(); const save = async (name) => { files.add(name); };
  const closedStorage = async (url) => { asked.push(url); return url.startsWith("https://belfoot.com/secours/") ? image : { ok: false, headers: new Headers() }; };
  expect(await copyRescueImages(text, { fetchImpl: closedStorage, save })).toEqual({ copied: names.length, missing: [] });
  expect([...files].sort()).toEqual([...names].sort()); expect(asked).toHaveLength(names.length * 2);
  expect((await copyRescueImages(text, { fetchImpl: async () => { throw new Error("réseau"); }, save })).missing).toHaveLength(names.length);
});

it("navigateur : le bandeau est prévenu une seule fois, sans requête en plus", async () => {
  const dispatchEvent = vi.fn(); vi.stubGlobal("window", { dispatchEvent });
  const fetch = vi.fn(async () => ({ status: 200 })); vi.stubGlobal("fetch", fetch);
  await watchedFetch("/a"); expect(databaseClosed()).toBe(false);
  fetch.mockImplementation(async () => ({ status: 402 }));
  await watchedFetch("/b"); await watchedFetch("/c");
  expect(databaseClosed()).toBe(true); expect(dispatchEvent).toHaveBeenCalledTimes(1); expect(dispatchEvent.mock.calls[0][0].type).toBe(CLOSED_EVENT); expect(fetch).toHaveBeenCalledTimes(3);
});
