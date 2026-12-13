import siteConfig from "@/config/site";
import { absoluteUrl } from "@/lib/siteUrl";
// Construit un objet metadata Next complet (title/desc/canonical/OG/Twitter).
export function buildMetadata({ title, description, image, path, type = "website" } = {}) {
  const t = title || siteConfig.name;
  const desc = description || siteConfig.description;
  const url = path ? absoluteUrl(path) : undefined;
  return {
    title: t, description: desc,
    alternates: url ? { canonical: url } : undefined,
    openGraph: { type, title: t, description: desc, url, siteName: siteConfig.name, images: image ? [{ url: image }] : undefined, locale: "fr_BE" },
    twitter: { card: image ? "summary_large_image" : "summary", title: t, description: desc, images: image ? [image] : undefined },
  };
}

// Métadonnées d'une SECTION (layout.js couvrant des sous-pages) : titre par
// défaut de la section, sans adresse canonique, et modèle « … · Belfoot »
// transmis aux sous-pages (un titre simple dans un layout l'interromprait).
export function sectionMetadata({ title, description } = {}) {
  return { ...buildMetadata({ title, description }), title: { default: title, template: `%s · ${siteConfig.name}` } };
}

export function seoDate(value) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function newsArticleData(entry, path) {
  const url = absoluteUrl(path);
  const datePublished = seoDate(entry.published_at);
  const updated = seoDate(entry.updated_at);
  const dateModified = datePublished && updated > datePublished ? updated : undefined;
  const cover = entry.cover_url;
  const image = cover && URL.canParse(cover, url) ? new URL(cover, url).href : undefined;

  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    headline: entry.title,
    description: entry.excerpt || undefined,
    image: image && /^https?:\/\//i.test(image) ? [image] : undefined,
    datePublished,
    dateModified,
    inLanguage: "fr-BE",
    articleSection: entry.category || undefined,
    publisher: { "@type": "Organization", name: siteConfig.name, url: absoluteUrl("/") },
  };
}

export function serializeJsonLd(data) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
