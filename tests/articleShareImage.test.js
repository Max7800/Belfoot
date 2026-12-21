import { describe, expect, it } from "vitest";
import { articleShareSource, shareImagePath, shareImageSource } from "@/lib/articleShareImage";
const base = "https://example.supabase.co";
const url = `${base}/storage/v1/object/public/media/admin/user-id/image.webp`;

describe("format de partage des articles", () => {
  it("préfère l'image dédiée, puis la couverture locale ou hébergée", () => {
    expect(articleShareSource({ data: { shareImageUrl: url }, cover_url: "/editorial/le-fil-belfoot.webp" }, base)).toEqual({ remote: url });
    expect(articleShareSource({ cover_url: "/editorial/le-fil-belfoot.webp" }, base)).toEqual({ local: "/editorial/le-fil-belfoot.webp" });
    expect(articleShareSource({ data: { shareImageUrl: "https://autre.example/x.jpg" }, cover_url: url }, base)).toEqual({ remote: url });
  });
  it("refuse les hôtes, chemins, redirections indirectes et paramètres non autorisés", () => {
    for (const value of ["/api/secret.png", "/editorial/../secret.png", "/editorial/%2e%2e.png", "//autre.example/demo.jpg", "https://example.supabase.co/rest/v1/secret.jpg", `${url}?token=secret`, url.replace("example.supabase.co", "unrelated.example")]) expect(shareImageSource(value, base)).toBeNull();
  });
  it("donne une URL versionnée selon la modification de l'article", () => {
    const entry = { slug: "édition #1", updated_at: "2026-12-20T15:00:00Z" };
    expect(shareImagePath(entry)).toBe(`/api/article-share/%C3%A9dition%20%231/v2-${Date.parse(entry.updated_at)}.jpg`);
    expect(shareImagePath({ ...entry, updated_at: "2026-12-20T16:00:00Z" })).not.toBe(shareImagePath(entry));
  });
});
