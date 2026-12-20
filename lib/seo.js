import siteConfig from "@/config/site";
import { absoluteUrl } from "@/lib/siteUrl";
// Construit un objet metadata Next complet (title/desc/canonical/OG/Twitter).
export function buildMetadata({ title, description, image, path, article } = {}) {
  const t = title || siteConfig.name;
  const desc = description || siteConfig.description;
  const url = path ? absoluteUrl(path) : undefined;
  return {
    title: t, description: desc,
    alternates: url ? { canonical: url } : undefined,
    openGraph: { title: t, description: desc, url, siteName: siteConfig.name, images: image ? [{ url: image }] : undefined, locale: "fr_BE", ...(article && { type: "article", ...article }) },
    twitter: { card: image ? "summary_large_image" : "summary", title: t, description: desc, images: image ? [image] : undefined },
  };
}

// Donner un chemin si le layout représente une page, ou si ses sous-pages
// définissent elles-mêmes leur canonique.
export function sectionMetadata({ title, description, path } = {}) {
  return { ...buildMetadata({ title, description, path }), title: { default: title, template: `%s · ${siteConfig.name}` } };
}
