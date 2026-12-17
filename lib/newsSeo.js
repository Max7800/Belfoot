import siteConfig from "@/config/site";
import { safeImageUrl } from "./articleMedia";
import { articlePath } from "./editorialTaxonomy";
import { newsPublication } from "./newsEditorial";
import { buildMetadata } from "./seo";
import { absoluteUrl } from "./siteUrl";

export function newsSeo(entry) {
  const path = articlePath(entry.slug);
  const url = absoluteUrl(path);
  const cover = safeImageUrl(entry.cover_url);
  const image = cover ? absoluteUrl(cover) : undefined;
  const description = entry.seo?.description || entry.excerpt || undefined;
  const publication = newsPublication(entry.published_at)?.dateTime;
  const updatedAt = Date.parse(entry.updated_at);
  const modified = Number.isFinite(updatedAt) && (!publication || updatedAt >= Date.parse(publication))
    ? new Date(updatedAt).toISOString() : undefined;

  return {
    url,
    metadata: buildMetadata({ title: entry.seo?.title || entry.title, description, image, path,
      article: { publishedTime: publication, modifiedTime: modified } }),
    structured: {
      "@context": "https://schema.org",
      "@type": "NewsArticle",
      mainEntityOfPage: url,
      headline: entry.title,
      description,
      image: image ? [image] : undefined,
      datePublished: publication,
      dateModified: modified,
      inLanguage: siteConfig.locale,
      publisher: { "@type": "Organization", name: siteConfig.name, url: absoluteUrl("/") },
    },
  };
}
