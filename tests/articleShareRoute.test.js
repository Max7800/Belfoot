import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { shareImagePath } from "@/lib/articleShareImage";
const { getEntry } = vi.hoisted(() => ({ getEntry: vi.fn() }));
vi.mock("@/lib/entries", () => ({ getEntry }));
import { GET } from "@/app/api/article-share/[slug]/[version]/route";
const entry = { slug: "article", title: "Le Fil Belfoot", cover_url: "/editorial/le-fil-belfoot.webp", published: true, updated_at: "2026-12-20T15:00:00Z" };
const run = (version = shareImagePath(entry).split("/").at(-1)) => GET(null, { params: Promise.resolve({ slug: entry.slug, version }) });

describe("image publique de partage", () => {
  beforeEach(() => getEntry.mockResolvedValue(entry));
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
  it("ne génère pas d'image pour un brouillon", async () => {
    getEntry.mockResolvedValue({ ...entry, published: false });
    expect((await run()).status).toBe(404);
  });
  it("redirige une ancienne version vers l'URL actuelle sans cache", async () => {
    const response = await run("0");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(shareImagePath(entry));
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
