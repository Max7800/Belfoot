import siteConfig from "@/config/site";
import { absoluteUrl } from "@/lib/siteUrl";
// Construit un objet metadata Next complet (title/desc/canonical/OG/Twitter).
export function buildMetadata({ title, description, image, path, article } = {}) {
  const t = title || siteConfig.name;
  const desc = description || siteConfig.description;
  const url = path ? absoluteUrl(path) : undefined;
  // Sans image propre : l'aperçu commun (app/opengraph-image.js).
  const shared = image || absoluteUrl("/opengraph-image");
  return {
    title: t, description: desc,
    alternates: url ? { canonical: url } : undefined,
    openGraph: { title: t, description: desc, url, siteName: siteConfig.name, images: [{ url: shared }], locale: "fr_BE", ...(article && { type: "article", ...article }) },
    twitter: { card: "summary_large_image", title: t, description: desc, images: [shared] },
  };
}

// Donner un chemin si le layout représente une page, ou si ses sous-pages
// définissent elles-mêmes leur canonique.
export function sectionMetadata({ title, description, path } = {}) {
  return { ...buildMetadata({ title, description, path }), title: { default: title, template: `%s · ${siteConfig.name}` } };
}
