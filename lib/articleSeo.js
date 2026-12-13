import siteConfig from "@/config/site";
import { newsPublication } from "@/lib/newsEditorial";
import { buildMetadata, entryPath, noIndex, seoTimestamp } from "@/lib/seo";
import { absoluteUrl } from "@/lib/siteUrl";

function imageUrl(value) {
  if (!value) return undefined;
  try {
    const url = new URL(absoluteUrl(value));
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function articleDates(entry) {
  const published = newsPublication(entry.published_at);
  const modified = seoTimestamp(entry.updated_at);
  const dateModified = published && modified && Date.parse(modified) > Date.parse(published.dateTime) ? modified : undefined;
  return { published, dateModified };
}

export function articleMetadata(collection, entry) {
  if (!entry?.published) return { ...buildMetadata({ title: collection.label, description: collection.description }), ...noIndex };
  const path = entryPath(collection.route, entry.slug);
  const image = imageUrl(entry.cover_url);
  const { published, dateModified } = articleDates(entry);
  const metadata = buildMetadata({
    title: entry.seo?.title || entry.title || collection.label,
    description: entry.seo?.description || entry.excerpt || collection.description,
    image,
    path,
  });
  return {
    ...metadata,
    openGraph: {
      ...metadata.openGraph,
      type: "article",
      publishedTime: published?.dateTime,
      modifiedTime: dateModified,
      section: entry.category || undefined,
    },
  };
}

export function articleStructuredData(collection, entry) {
  if (!entry?.published || !entry.title?.trim()) return null;
  const url = absoluteUrl(entryPath(collection.route, entry.slug));
  const { published, dateModified } = articleDates(entry);
  return {
    "@context": "https://schema.org",
    "@type": collection.key === "news" ? "NewsArticle" : "Article",
    mainEntityOfPage: url,
    url,
    headline: entry.title,
    description: entry.excerpt || undefined,
    image: imageUrl(entry.cover_url),
    datePublished: published?.dateTime,
    dateModified,
    articleSection: entry.category || undefined,
    inLanguage: siteConfig.locale,
    publisher: { "@type": "Organization", name: siteConfig.name, url: absoluteUrl("/") },
  };
}
