import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { shareImagePath } from "@/lib/articleShareImage";
const { getEntry } = vi.hoisted(() => ({ getEntry: vi.fn() }));
vi.mock("@/lib/entries", () => ({ getEntry }));
import { GET } from "@/app/api/article-share/[slug]/[version]/route";
const entry = { slug: "article", title: "Le Fil Belfoot", cover_url: "/editorial/le-fil-belfoot.webp", published: true, updated_at: "2026-12-20T15:00:00Z" };
const run = (version = shareImagePath(entry).split("/").at(-1)) => GET(null, { params: Promise.resolve({ slug: entry.slug, version }) });

describe("image publique de partage", () => {
  beforeEach(() => getEntry.mockResolvedValue(entry));
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it("renvoie une image JPEG de 1200 × 630 avec cache et bandes autour du panorama", async () => {
    const response = await run();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toContain("s-maxage=86400");
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(await sharp(bytes).metadata()).toMatchObject({ width: 1200, height: 630, format: "jpeg" });
    const { data } = await sharp(bytes).extract({ top: 0, left: 0, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    expect(Math.abs(data[0] - 16)).toBeLessThan(5);
    expect(Math.abs(data[1] - 21)).toBeLessThan(5);
  });
  it("renvoie un aperçu partagé avec une ancienne adresse vers l'image actuelle", async () => {
    const moved = { ...entry, slug: "saint-trond-fait-tomber-l-ajax-gand-renverse-thoune" };
    getEntry.mockImplementation(async (_collection, slug) => slug === moved.slug ? moved : null);
    const version = shareImagePath(moved).split("/").at(-1);
    const response = await GET(null, { params: Promise.resolve({ slug: "test", version }) });
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(shareImagePath(moved));
  });
  it.each([[1500, 600], [1600, 533], [800, 600]])("garde les quatre bords de la couverture %i × %i", async (width, height) => {
    const source = "https://example.supabase.co/storage/v1/object/public/media/admin/test/panorama.webp";
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    getEntry.mockResolvedValue({ ...entry, cover_url: source });
    const stripe = (stripeWidth, stripeHeight, background) => sharp({ create: { width: stripeWidth, height: stripeHeight, channels: 3, background } }).png().toBuffer();
    const [red, green, yellow, cyan] = await Promise.all([
      stripe(30, height, "#ef1717"), stripe(30, height, "#18eb30"),
      stripe(width, 30, "#f5d01a"), stripe(width, 30, "#14daf1"),
    ]);
    const input = await sharp({ create: { width, height, channels: 3, background: "#606060" } })
      .composite([{ input: red, left: 0, top: 0 }, { input: green, left: width - 30, top: 0 },
        { input: yellow, left: 0, top: 0 }, { input: cyan, left: 0, top: height - 30 }]).webp().toBuffer();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(input, { headers: { "content-type": "image/webp" } })));
    const response = await run();
    expect(response.status).toBe(200);
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(await sharp(bytes).metadata()).toMatchObject({ width: 1200, height: 630, format: "jpeg" });
    const scale = Math.min(1200 / width, 600 / height);
    const left = Math.floor((1200 - width * scale) / 2);
    const top = Math.floor((630 - height * scale) / 2);
    const pixel = async (x, y) => sharp(bytes).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer();
    const l = await pixel(left + 5, 315), r = await pixel(1194 - left, 315);
    const t = await pixel(600, top + 5), b = await pixel(600, 624 - top);
    expect(l[0]).toBeGreaterThan(200); expect(l[1]).toBeLessThan(80);
    expect(r[1]).toBeGreaterThan(200); expect(r[0]).toBeLessThan(80);
    expect(t[0]).toBeGreaterThan(200); expect(t[1]).toBeGreaterThan(175);
    expect(b[1]).toBeGreaterThan(175); expect(b[2]).toBeGreaterThan(200);
    const edge = await sharp(bytes).extract({ left: 600, top: 0, width: 1, height: 1 }).raw().toBuffer();
    expect(edge[0]).toBeLessThan(30);
  });
  it("conserve un visuel de partage dédié 1200 × 630 bord à bord", async () => {
    const source = "https://example.supabase.co/storage/v1/object/public/media/admin/test/share.webp";
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    getEntry.mockResolvedValue({ ...entry, data: { shareImageUrl: source } });
    const input = await sharp({ create: { width: 1200, height: 630, channels: 3, background: "#fab619" } }).webp().toBuffer();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(input, { headers: { "content-type": "image/webp" } })));
    const response = await run();
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(await sharp(bytes).metadata()).toMatchObject({ width: 1200, height: 630, format: "jpeg" });
    const px = await sharp(bytes).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
    expect(px[0]).toBeGreaterThan(230);
  });
  it("renvoie aussi un JPEG pour une ancienne publication sans couverture", async () => {
    getEntry.mockResolvedValue({ ...entry, cover_url: null });
    const response = await run();
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(await sharp(Buffer.from(await response.arrayBuffer())).metadata()).toMatchObject({ width: 1200, height: 630, format: "jpeg" });
  });
  it("ne génère pas d'image pour un brouillon", async () => {
    getEntry.mockResolvedValue({ ...entry, published: false });
    expect((await run()).status).toBe(404);
  });
  it("redirige une ancienne version vers l'URL actuelle sans cache", async () => {
    const response = await run(String(Date.parse(entry.updated_at)));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(shareImagePath(entry));
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
