import { supabase } from "@/lib/supabaseClient";
import { competitionPath } from "@/lib/competitionRoutes";
import { UEFA_COEFFICIENTS_PATH } from "@/lib/uefaCoefficients";
import { absoluteUrl } from "@/lib/siteUrl";
import { readAll } from "@/lib/readAll";

// Renouvellement à la demande : un article publié apparaît sans redéploiement.
export const revalidate = 3600;

// Adresses absolues depuis la source unique (lib/siteUrl.js).
const abs = (p) => absoluteUrl(p);

// Sitemap dynamique : se remplit tout seul avec le contenu publié + les entités.
// Tolérant : si une table manque ou est vide, on garde au moins les routes statiques.
export default async function sitemap() {
  const now = new Date();
  const staticRoutes = ["/", "/actus", "/mercato", "/scouting", "/competitions", "/diables-rouges", "/belges-a-l-etranger", "/onze", "/forum", "/proposer", "/direct", "/recherche", "/cgu", "/confidentialite", "/mentions-legales"]
    .map((p) => ({ url: abs(p), lastModified: now }));
  const dynamic = [];

  const routeByCollection = { news: "/actus", mercato: "/mercato", scouting: "/scouting" };
  try {
    const { data } = await readAll(() => supabase.from("entries").select("collection,slug,updated_at").in("collection", ["news", "mercato", "scouting"]).eq("published", true).is("deleted_at", null));
    for (const e of data || []) { const r = routeByCollection[e.collection]; if (r && e.slug) dynamic.push({ url: abs(`${r}/${e.slug}`), lastModified: e.updated_at ? new Date(e.updated_at) : now }); }
  } catch { /* ignore */ }
  try {
    const { data } = await readAll(() => supabase.from("competitions").select("*").eq("public_visible", true));
    for (const c of data || []) { const p = competitionPath(c); if (p) dynamic.push({ url: abs(p), lastModified: now }); }
  } catch { /* ignore */ }
  try {
    const { data } = await readAll(() => supabase.from("clubs").select("id"));
    for (const c of data || []) dynamic.push({ url: abs(`/clubs/${c.id}`), lastModified: now });
  } catch { /* ignore */ }
  try {
    const { data } = await readAll(() => supabase.from("players").select("id").eq("active", true));
    for (const p of data || []) dynamic.push({ url: abs(`/players/${p.id}`), lastModified: now });
  } catch { /* ignore */ }
  try {
    const { data } = await readAll(() => supabase.from("forum_topics").select("id,last_activity"));
    for (const t of data || []) dynamic.push({ url: abs(`/forum/${t.id}`), lastModified: t.last_activity ? new Date(t.last_activity) : now });
  } catch { /* ignore */ }

  const urls = [...new Map([
    ...staticRoutes, { url: abs(UEFA_COEFFICIENTS_PATH) }, ...dynamic,
  ].map((entry) => [entry.url, entry])).values()];
  if (urls.length > 50000) throw new Error("Sitemap trop volumineux : répartir les URL sur plusieurs sitemaps.");
  return urls;
}
