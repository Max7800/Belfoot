import siteConfig from "@/config/site";
import { safeImageUrl } from "./articleMedia";
import { articlePath } from "./editorialTaxonomy";
import { newsPublication } from "./newsEditorial";
import { buildMetadata } from "./seo";
import { absoluteUrl } from "./siteUrl";
import { shareImagePath, SHARE_WIDTH, SHARE_HEIGHT } from "./articleShareImage";

export function newsSeo(entry) {
  const path = articlePath(entry.slug);
  const url = absoluteUrl(path);
  const cover = safeImageUrl(entry.cover_url);
  const image = cover ? absoluteUrl(cover) : undefined;
  const seoTitle = typeof entry.seo?.title === "string" ? entry.seo.title.trim() : "";
  const title = seoTitle || entry.title?.trim() || siteConfig.name;
  const description = entry.seo?.description || entry.excerpt || undefined;
  const publication = newsPublication(entry.published_at)?.dateTime;
  const updatedAt = Date.parse(entry.updated_at);
  const modified = Number.isFinite(updatedAt) && (!publication || updatedAt >= Date.parse(publication))
    ? new Date(updatedAt).toISOString() : undefined;

  const shareImage = absoluteUrl(shareImagePath(entry));
  const metadata = buildMetadata({ title, description, image: shareImage, path, article: { publishedTime: publication, modifiedTime: modified } });
  const shareDescriptor = { url: shareImage, width: SHARE_WIDTH, height: SHARE_HEIGHT, alt: entry.title, type: "image/jpeg" };
  metadata.openGraph.images = [shareDescriptor];
  metadata.twitter.images = [shareDescriptor];
  const titleParts = title.split(/\s+[|·–—-]\s*/);
  if (titleParts.length > 1 && titleParts.at(-1).toLowerCase() === siteConfig.name.toLowerCase()) {
    metadata.title = { absolute: title };
  }

  return {
    url,
    metadata,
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
      author: { "@type": "Organization", name: siteConfig.name, url: absoluteUrl("/") },
      publisher: { "@type": "Organization", name: siteConfig.name, url: absoluteUrl("/"), logo: { "@type": "ImageObject", url: absoluteUrl("/apple-icon") } },
    },
  };
}
