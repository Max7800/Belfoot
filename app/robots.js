import siteConfig from "@/config/site";
import { absoluteUrl, siteOrigin } from "@/lib/siteUrl";

// Indexation fermée (siteConfig.seo.indexable) : l'exploration reste permise
// pour que les robots lisent la consigne « noindex » des pages ; aucun sitemap
// n'est annoncé. Ouverte : sitemap et hôte annoncés.
export default function robots() {
  // Les cartes sociales sont des JPEG publics ; seule cette sous-route API
  // doit pouvoir être explorée, notamment par Twitterbot.
  const rules = { userAgent: "*", allow: ["/", "/api/article-share/"], disallow: ["/admin", "/api", "/compte", "/reset", "/login", "/auth"] };
  if (!siteConfig.seo?.indexable) return { rules };
  return { rules, sitemap: absoluteUrl("/sitemap.xml"), host: siteOrigin() };
}
