import HomeClient from "./HomeClient";
import { supabase } from "@/lib/supabaseClient";
import { compareNewsPublication, editorialSettings, HOME_FEED_LENGTH, homeEditorialSelection } from "@/lib/editorialTaxonomy";
import { readEditorialSettings } from "@/lib/editorialSettings";
import StructuredData from "@/components/StructuredData";
import siteConfig from "@/config/site";
import { absoluteUrl } from "@/lib/siteUrl";

export const revalidate = 300;
export const metadata = { alternates: { canonical: "/" } };

const NEWS_COLUMNS = "id,slug,title,excerpt,category,cover_url,published_at,created_at,rubric:data->>rubric,homeFocal:data->homeFocal,homeCoverFit:data->>homeCoverFit";
const publicNews = () => supabase.from("entries").select(NEWS_COLUMNS)
  .eq("collection", "news").eq("published", true).is("deleted_at", null);

async function readHomeNews(settingsPromise) {
  const recent = publicNews().order("published_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false }).order("id").limit(80).abortSignal(AbortSignal.timeout(6000));
  const [{ data, error }, settings] = await Promise.all([recent, settingsPromise]);
  if (error) return { news: [], error: true, settings };

  const rows = [...(data || [])];
  if (settings.featuredId && !rows.some(({ id }) => id === settings.featuredId)) {
    const { data: pinned } = await publicNews().eq("id", settings.featuredId).maybeSingle().abortSignal(AbortSignal.timeout(6000));
    if (pinned) rows.push(pinned);
  }
  const sorted = rows.sort(compareNewsPublication)
    .map(({ rubric, homeFocal, homeCoverFit, ...entry }) => ({ ...entry, data: { ...(rubric != null ? { rubric } : {}), homeFocal, homeCoverFit } }));
  // Ne sérialise au navigateur que les candidats au carrousel et les dernières actus du fil.
  const filters = [null, ...settings.tabs.map(({ filter }) => filter)];
  const chosen = new Set([...sorted.slice(0, HOME_FEED_LENGTH), ...filters.flatMap((filter) => homeEditorialSelection(sorted, settings, filter))]);
  return { news: sorted.filter((entry) => chosen.has(entry)), error: false, settings };
}

export default async function HomePage() {
  const defaults = { news: [], error: false, settings: editorialSettings() };
  const result = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY === "placeholder" ? defaults
    : await readHomeNews(readEditorialSettings().catch(() => defaults.settings)).catch(() => ({ ...defaults, error: true }));
  return <>
    <StructuredData value={{ "@context": "https://schema.org", "@type": "WebSite", name: siteConfig.name, url: absoluteUrl("/"), inLanguage: siteConfig.locale }} />
    <HomeClient news={result.news} newsError={result.error} editorialSettings={result.settings} />
  </>;
}
