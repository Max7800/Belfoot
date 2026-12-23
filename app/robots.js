import siteConfig from "@/config/site";
import { absoluteUrl, siteOrigin } from "@/lib/siteUrl";

// Indexation fermée (siteConfig.seo.indexable) : l'exploration reste permise
// pour que les robots lisent la consigne « noindex » des pages ; aucun sitemap
// n'est annoncé. Ouverte : sitemap et hôte annoncés.
export default function robots() {
  // Deux sous-routes de l’API restent ouvertes : les cartes de partage (JPEG), et les
  // données de l’accueil, des Belges à l’étranger, des espoirs et des fiches. Sans elles,
  // un moteur affiche ces pages vides.
  const rules = { userAgent: "*", allow: ["/", "/api/article-share/", "/api/public/"], disallow: ["/admin", "/api", "/compte", "/reset", "/login", "/auth"] };
  if (!siteConfig.seo?.indexable) return { rules };
  return { rules, sitemap: absoluteUrl("/sitemap.xml"), host: siteOrigin() };
}
