import { publicCollections } from "@/config/collections";
import { competitionPath } from "@/lib/competitionRoutes";
import { absoluteUrl } from "@/lib/siteUrl";
import { readAll } from "@/lib/readAll";
import { articlePath, editorialSettings, newsArchivePath, newsRubric } from "@/lib/editorialTaxonomy";
import { publicServerClient, safeRead } from "@/lib/publicServerClient";
import { visibleForumTopics } from "@/lib/forum";
import { UEFA_RANKING_PATH } from "@/lib/uefaCountryRanking";

export const revalidate = 3600;

function sitemapEntry(path, updatedAt) {
  const timestamp = Date.parse(updatedAt);
  return { url: absoluteUrl(path), ...(Number.isFinite(timestamp) && { lastModified: new Date(timestamp) }) };
}

export default async function sitemap() {
  const routes = new Map(publicCollections().map(({ key, route }) => [key, route]));
  const urls = ["/", ...routes.values(), "/competitions", UEFA_RANKING_PATH, "/classement", "/matchs", "/diables-rouges", "/diables-rouges/matchs",
    "/diables-rouges/selection", "/belges-a-l-etranger", "/espoirs-belges", "/onze", "/forum", "/direct", "/cgu", "/confidentialite", "/mentions-legales"]
    .map((path) => sitemapEntry(path));
  const db = publicServerClient();
  if (!db) return urls;

  // Un même délai pour toutes les pages Supabase de la génération horaire.
  const signal = AbortSignal.timeout(8000);
  const readRows = (query) => safeRead(async () => (await readAll(() => query().abortSignal(signal))).data, []);
  const [entries, competitions, clubs, players, topics, settings] = await Promise.all([
    readRows(() => db.from("entries").select("collection,slug,title,category,rubric:data->>rubric,updated_at,published_at")
      .in("collection", [...routes.keys()]).eq("published", true).is("deleted_at", null)),
    readRows(() => db.from("competitions").select("id,slug,name").eq("public_visible", true)),
    readRows(() => db.from("clubs").select("id")),
    readRows(() => db.from("players").select("id").eq("active", true)),
    readRows(() => visibleForumTopics("id,last_activity", db)),
    safeRead(async () => (await db.from("site_settings").select("editorial:data->editorial").eq("id", 1).maybeSingle().abortSignal(signal)).data),
  ]);

  const { rubrics } = editorialSettings(settings?.editorial);
  for (const entry of entries) {
    if (!entry.slug) continue;
    const news = entry.collection === "news";
    const path = news ? articlePath(entry.slug) : `${routes.get(entry.collection)}/${encodeURIComponent(entry.slug)}`;
    urls.push(sitemapEntry(path, entry.updated_at || entry.published_at));
    const rubric = news && newsRubric({ ...entry, data: { rubric: entry.rubric } }, rubrics);
    if (rubric) urls.push(sitemapEntry(newsArchivePath("rubrique", rubric.id)));
  }
  for (const competition of competitions) urls.push(sitemapEntry(competitionPath(competition)));
  for (const club of clubs) urls.push(sitemapEntry(`/clubs/${club.id}`));
  for (const player of players) urls.push(sitemapEntry(`/players/${player.id}`));
  for (const topic of topics) urls.push(sitemapEntry(`/forum/${topic.id}`, topic.last_activity));

  const distinct = [...new Map(urls.map((entry) => [entry.url, entry])).values()];
  if (distinct.length > 50000) throw new Error("Sitemap trop volumineux : répartir les URL sur plusieurs sitemaps.");
  return distinct;
}
