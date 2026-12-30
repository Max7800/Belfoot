import { closedPaths, isIndexable } from "@/lib/seoStages";
import { absoluteUrl, siteOrigin } from "@/lib/siteUrl";

// Étape 0 (lib/seoStages.js) : l'exploration reste permise pour que les robots lisent la
// consigne « noindex » ; aucun sitemap n'est annoncé. Ensuite : sitemap et hôte annoncés,
// et les parties pas encore ouvertes sont interdites d'exploration.
export default function robots() {
  // Deux sous-routes de l’API restent ouvertes : les cartes de partage (JPEG), et les
  // données de l’accueil, des Belges à l’étranger, des espoirs et des fiches. Sans elles,
  // un moteur affiche ces pages vides.
  const rules = { userAgent: "*", allow: ["/", "/api/article-share/", "/api/public/"], disallow: ["/admin", "/api", "/compte", "/reset", "/login", "/auth", ...closedPaths()] };
  if (!isIndexable()) return { rules };
  return { rules, sitemap: absoluteUrl("/sitemap.xml"), host: siteOrigin() };
}
