import { publicCollections } from "@/config/collections";
import { competitionPath } from "./competitionRoutes";
import { absoluteUrl } from "./siteUrl";
import { readAll } from "./readAll";
import { articlePath, editorialSettings, newsArchivePath, newsRubric } from "./editorialTaxonomy";
import { visibleForumTopics } from "./forum";
import { UEFA_RANKING_PATH } from "./uefaCountryRanking";
import { closedPaths, openSections, seoStage } from "./seoStages";

export const SITEMAP_SECTIONS = ["pages", "actualites", "competitions", "clubs", "joueurs", "forum"];
const namespace = "http://www.sitemaps.org/schemas/sitemap/0.9";
const escapeXml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]);
const entry = (path, updatedAt) => {
  const timestamp = Date.parse(updatedAt);
  return { path, ...(Number.isFinite(timestamp) && { lastModified: new Date(timestamp).toISOString() }) };
};
const staticPages = ["/competitions", UEFA_RANKING_PATH, "/classement", "/matchs", "/diables-rouges", "/diables-rouges/matchs",
  "/diables-rouges/selection", "/belges-a-l-etranger", "/espoirs-belges", "/joueurs", "/clubs", "/direct"];

export function sitemapSectionPath(section) {
  return `/sitemap-${section}.xml`;
}

// Étape 0 : tous les plans, pour pouvoir les contrôler ; rien ne les annonce.
export function sitemapIndexXml(env, stage = seoStage()) {
  const maps = (stage ? openSections(SITEMAP_SECTIONS, stage) : SITEMAP_SECTIONS).map((section) => `<sitemap><loc>${escapeXml(absoluteUrl(sitemapSectionPath(section), env))}</loc></sitemap>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="${namespace}">\n${maps.join("\n")}\n</sitemapindex>\n`;
}

export function sitemapUrlsetXml(rows, env) {
  const urls = [...new Map(rows.map((item) => [item.path, item])).values()];
  if (urls.length > 50000) throw new Error("Cette section du sitemap dépasse 50 000 URL.");
  const lines = urls.map(({ path, lastModified }) => `<url><loc>${escapeXml(absoluteUrl(path, env))}</loc>${lastModified ? `<lastmod>${escapeXml(lastModified)}</lastmod>` : ""}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="${namespace}">\n${lines.join("\n")}\n</urlset>\n`;
}

export function xmlResponse(xml) {
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}

async function readSitemapRows(query, signal) {
  const { data, error } = await readAll(() => query().abortSignal(signal));
  if (error) throw error;
  return data;
}

export async function readSitemapSection(section, { db, loadDirectory, now = Date.now(), stage = seoStage() }) {
  // Une page pas encore ouverte aux robots n'est jamais annoncée.
  if (section === "pages") return staticPages.filter((path) => !closedPaths(stage).some((closed) => path.startsWith(closed))).map((path) => entry(path));
  if (section === "clubs" || section === "joueurs") {
    const { players, clubs } = await loadDirectory();
    return section === "clubs" ? clubs.map(({ id }) => entry(`/clubs/${id}`)) : players.map(({ id }) => entry(`/players/${id}`));
  }
  if (!db) return section === "actualites" ? [entry("/"), entry("/actus")] : section === "forum" ? [entry("/forum")] : [];

  const signal = AbortSignal.timeout(8000);
  if (section === "competitions") {
    const competitions = await readSitemapRows(() => db.from("competitions").select("id,slug,name").eq("public_visible", true), signal);
    return competitions.map((competition) => entry(competitionPath(competition)));
  }
  if (section === "forum") {
    const topics = await readSitemapRows(() => visibleForumTopics("id,last_activity", db), signal);
    return [entry("/forum"), ...topics.map((topic) => entry(`/forum/${topic.id}`, topic.last_activity))];
  }
  if (section !== "actualites") return [];

  const routes = new Map(publicCollections().map(({ key, route }) => [key, route]));
  const [articles, settings] = await Promise.all([
    readSitemapRows(() => db.from("entries").select("collection,slug,title,category,rubric:data->>rubric,updated_at,published_at")
      .in("collection", [...routes.keys()]).eq("published", true).is("deleted_at", null), signal),
    db.from("site_settings").select("editorial:data->editorial").eq("id", 1).maybeSingle().abortSignal(signal),
  ]);
  if (settings.error) throw settings.error;
  const { rubrics } = editorialSettings(settings.data?.editorial);
  const urls = new Map([["/", entry("/")], ["/actus", entry("/actus")]]);
  for (const article of articles) {
    if (!article.slug || Date.parse(article.published_at) > now) continue;
    const news = article.collection === "news";
    const collectionPath = routes.get(article.collection);
    const path = news ? articlePath(article.slug) : `${collectionPath}/${encodeURIComponent(article.slug)}`;
    urls.set(collectionPath, entry(collectionPath));
    urls.set(path, entry(path, article.updated_at || article.published_at));
    const rubric = news && newsRubric({ ...article, data: { rubric: article.rubric } }, rubrics);
    if (rubric) {
      const archive = newsArchivePath("rubrique", rubric.id);
      urls.set(archive, entry(archive));
    }
  }
  return [...urls.values()];
}
