import { publicCollections } from "@/config/collections";
import { supabase } from "@/lib/supabaseClient";
import { competitionPath } from "@/lib/competitionRoutes";
import { entryPath, seoTimestamp } from "@/lib/seo";
import { absoluteUrl } from "@/lib/siteUrl";
import { readAll, readChunks } from "@/lib/readAll";
import { chunkIds } from "@/lib/publicFootballData";

export const revalidate = 3600;

const staticPaths = [
  "/", "/competitions", "/diables-rouges", "/diables-rouges/matchs", "/diables-rouges/selection",
  "/belges-a-l-etranger", "/espoirs-belges", "/matchs", "/classement", "/direct",
  "/onze", "/forum", "/cgu", "/confidentialite", "/mentions-legales",
];

function location(path, date) {
  const lastModified = seoTimestamp(date);
  return lastModified ? { url: absoluteUrl(path), lastModified } : { url: absoluteUrl(path) };
}

async function rows(read) {
  try {
    const { data } = await read();
    return data || [];
  } catch {
    return [];
  }
}

async function publicMatches(competitions) {
  if (!competitions.length) return [];
  const competitionIds = competitions.map((competition) => competition.id);
  const seasons = await rows(() => readAll(() => supabase.from("seasons").select("id")
    .in("competition_id", competitionIds).eq("public_active", true)));
  return rows(() => readChunks(chunkIds(seasons.map((season) => season.id)), (seasonIds) =>
    supabase.from("matches").select("id").in("season_id", seasonIds).in("competition_id", competitionIds)
      .in("status", ["scheduled", "live", "finished"])
      .not("home_club_id", "is", null).not("away_club_id", "is", null).not("kickoff", "is", null)
  ));
}

export default async function sitemap() {
  const collections = publicCollections();
  const staticUrls = [...staticPaths, ...collections.map(({ route }) => route)].map((path) => location(path));
  if (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY === "placeholder") return staticUrls;

  const routeByCollection = new Map(collections.map(({ key, route }) => [key, route]));
  const [entries, competitions, clubs, players, topics] = await Promise.all([
    rows(() => readAll(() => supabase.from("entries").select("id,collection,slug,updated_at,published_at")
      .in("collection", [...routeByCollection.keys()]).eq("published", true).is("deleted_at", null))),
    rows(() => readAll(() => supabase.from("competitions").select("id,name,slug").eq("public_visible", true))),
    rows(() => readAll(() => supabase.from("clubs").select("id"))),
    rows(() => readAll(() => supabase.from("players").select("id").eq("active", true))),
    rows(() => readAll(() => supabase.from("forum_topics").select("id,last_activity"))),
  ]);
  const matches = await publicMatches(competitions);

  const locations = [
    ...staticUrls,
    ...entries.filter((entry) => entry.slug && routeByCollection.has(entry.collection)).map((entry) =>
      location(entryPath(routeByCollection.get(entry.collection), entry.slug),
        [seoTimestamp(entry.updated_at), seoTimestamp(entry.published_at)].filter(Boolean).sort().at(-1))),
    ...competitions.map((row) => location(competitionPath(row))),
    ...clubs.map(({ id }) => location(`/clubs/${id}`)),
    ...players.map(({ id }) => location(`/players/${id}`)),
    ...topics.map(({ id, last_activity }) => location(`/forum/${id}`, last_activity)),
    ...matches.map(({ id }) => location(`/matchs/${id}`)),
  ];
  const urls = [...new Map(locations.map((entry) => [entry.url, entry])).values()];
  if (urls.length > 50000) throw new Error("Sitemap trop volumineux : répartir les URL sur plusieurs sitemaps.");
  return urls;
}
