import { supabase } from "@/lib/supabaseClient";
import { competitionPath } from "@/lib/competitionRoutes";
import { absoluteUrl } from "@/lib/siteUrl";
import { readAll } from "@/lib/readAll";
import { seoDate } from "@/lib/seo";
import { publicCollections } from "@/config/collections";

// Renouvellement à la demande : un article publié apparaît sans redéploiement.
export const revalidate = 3600;

// Sitemap dynamique : se remplit tout seul avec le contenu publié + les entités.
// Tolérant : si une table manque ou est vide, on garde au moins les routes statiques.
export default async function sitemap() {
  const routeByCollection = Object.fromEntries(publicCollections().map(({ key, route }) => [key, route]));
  const staticRoutes = [
    "/", ...Object.values(routeByCollection), "/competitions", "/classement", "/matchs", "/direct",
    "/diables-rouges", "/diables-rouges/matchs", "/diables-rouges/selection",
    "/belges-a-l-etranger", "/espoirs-belges", "/onze", "/forum", "/proposer",
    "/cgu", "/confidentialite", "/mentions-legales",
  ].map((path) => ({ url: absoluteUrl(path) }));
  const dynamic = [];

  try {
    const { data } = await readAll(() => supabase.from("entries").select("collection,slug,published_at,updated_at")
      .in("collection", Object.keys(routeByCollection)).eq("published", true).is("deleted_at", null));
    for (const entry of data || []) {
      const route = routeByCollection[entry.collection];
      if (route && entry.slug) {
        const dates = [seoDate(entry.published_at), seoDate(entry.updated_at)].filter(Boolean);
        const lastModified = dates.sort().at(-1);
        dynamic.push({ url: absoluteUrl(`${route}/${encodeURIComponent(entry.slug)}`), lastModified });
      }
    }
  } catch { /* ignore */ }
  try {
    const { data } = await readAll(() => supabase.from("competitions").select("id,slug,name").eq("public_visible", true));
    for (const c of data || []) dynamic.push({ url: absoluteUrl(competitionPath(c)) });
  } catch { /* ignore */ }
  try {
    const { data } = await readAll(() => supabase.from("clubs").select("id"));
    for (const c of data || []) dynamic.push({ url: absoluteUrl(`/clubs/${c.id}`) });
  } catch { /* ignore */ }
  try {
    const { data } = await readAll(() => supabase.from("players").select("id").eq("active", true));
    for (const p of data || []) dynamic.push({ url: absoluteUrl(`/players/${p.id}`) });
  } catch { /* ignore */ }
  try {
    const { data } = await readAll(() => supabase.from("forum_topics").select("id,last_activity"));
    for (const t of data || []) dynamic.push({ url: absoluteUrl(`/forum/${t.id}`), lastModified: seoDate(t.last_activity) });
  } catch { /* ignore */ }

  const urls = [...new Map([...staticRoutes, ...dynamic].map((entry) => [entry.url, entry])).values()];
  if (urls.length > 50000) throw new Error("Sitemap trop volumineux : répartir les URL sur plusieurs sitemaps.");
  return urls;
}
