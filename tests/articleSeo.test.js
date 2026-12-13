import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import JsonLd from "@/components/JsonLd";
import { articleMetadata, articleStructuredData } from "@/lib/articleSeo";
import { getCollection } from "@/config/collections";

vi.mock("@/lib/statuses", () => ({ BELFOOT_STATUS_OPTIONS: [] }));

const collection = getCollection("news");
const article = {
  slug: "soiree-belge",
  title: "Saint-Trond bat l’Ajax",
  excerpt: "Le résumé de la soirée européenne.",
  cover_url: "/couv.webp",
  category: "Europe",
  seo: { title: "Saint-Trond–Ajax, le résumé" },
  published: true,
  published_at: "2026-12-10T22:43:00Z",
  updated_at: "2026-12-11T08:13:00Z",
};

describe("référencement des articles", () => {
  it("utilise le titre SEO pour le partage et le titre visible dans les données structurées", () => {
    const metadata = articleMetadata(collection, article);
    const schema = articleStructuredData(collection, article);
    expect(metadata.title).toBe(article.seo.title);
    expect(metadata.openGraph).toMatchObject({ type: "article", section: "Europe", publishedTime: "2026-12-10T22:43:00.000Z" });
    expect(metadata.alternates.canonical).toMatch(/\/actus\/soiree-belge$/);
    expect(schema).toMatchObject({
      "@type": "NewsArticle", headline: article.title, publisher: { name: "Belfoot" },
      datePublished: "2026-12-10T22:43:00.000Z", dateModified: "2026-12-11T08:13:00.000Z",
    });
    expect(schema.url).toBe(metadata.alternates.canonical);
    expect(schema.image).toMatch(/^https?:\/\/.*\/couv\.webp$/);
    expect(schema).not.toHaveProperty("author");
  });

  it("écarte les brouillons, les heures inconnues et les dates de modification incohérentes", () => {
    const draft = { ...article, published: false };
    expect(articleStructuredData(collection, draft)).toBeNull();
    expect(articleMetadata(collection, draft).robots.index).toBe(false);
    const legacy = { ...article, published_at: "2026-12-10T00:00:00Z", updated_at: "2026-12-09T08:00:00Z", cover_url: "data:image/png;base64,abc" };
    const schema = articleStructuredData(collection, legacy);
    expect(schema.datePublished).toBe("2026-12-10");
    expect(schema.dateModified).toBeUndefined();
    expect(schema.image).toBeUndefined();
  });

  it("préserve le texte du titre sans permettre de fermer la balise script", () => {
    const headline = "Test </script><script>window.injected = true</script>";
    const html = renderToStaticMarkup(createElement(JsonLd, { value: { headline } }));
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(JSON.parse(html.match(/>(.*)<\/script>/)[1]).headline).toBe(headline);
  });
});
