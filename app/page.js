import HomeClient from "./HomeClient";
import { supabase } from "@/lib/supabaseClient";
import { compareNewsPublication, editorialSettings, HOME_FEED_LENGTH, homeEditorialSelection, homeDossierSelection, homePortraitSelection } from "@/lib/editorialTaxonomy";
import { readEditorialSettings } from "@/lib/editorialSettings";
import StructuredData from "@/components/StructuredData";
import siteConfig from "@/config/site";
import { absoluteUrl } from "@/lib/siteUrl";
import { rescueNews } from "@/lib/rescueArticles";

export const revalidate = 300;
export const metadata = {
  title: { absolute: `${siteConfig.name} : foot belge, Diables Rouges et Belges à l’étranger` },
  alternates: { canonical: "/" },
};

const NEWS_COLUMNS = "id,slug,title,excerpt,category,cover_url,published_at,created_at,rubric:data->>rubric,contentType:data->>contentType";
const publicNews = () => supabase.from("entries").select(NEWS_COLUMNS)
  .eq("collection", "news").eq("published", true).is("deleted_at", null);

async function readHomeNews(settingsPromise) {
  const recent = publicNews().order("published_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false }).order("id").limit(80).abortSignal(AbortSignal.timeout(6000));
  const [{ data, error }, settings] = await Promise.all([recent, settingsPromise]);

  // Lecture impossible : les articles de la copie valent mieux qu'un encart vide.
  const rows = error ? (await rescueNews()).map(({ body, seo, images, data: extra, ...entry }) => ({ ...entry, rubric: extra?.rubric, contentType: extra?.contentType })) : data || [];
  const recentIds = new Set(rows.map(({ id }) => id));
  const missingIds = [...new Set([settings.featuredId, settings.dossierId, settings.portraitId])].filter((id) => id && !recentIds.has(id));
  let selectedRows = [];
  if (missingIds.length && !error) {
    const { data: selected } = await publicNews().in("id", missingIds).abortSignal(AbortSignal.timeout(6000));
    selectedRows = selected || [];
  }
  const entries = [...rows, ...selectedRows].sort(compareNewsPublication)
    .map(({ rubric, contentType, ...entry }) => ({ ...entry, data: { rubric, contentType } }));
  const sorted = entries.filter(({ id }) => recentIds.has(id) || id === settings.featuredId);
  // Ne sérialise que les articles affichables sur l’accueil.
  const filters = [null, ...settings.tabs.map(({ filter }) => filter)];
  const chosen = new Set([...sorted.slice(0, HOME_FEED_LENGTH + 1), ...filters.flatMap((filter) => homeEditorialSelection(sorted, settings, filter))]);
  const portraits = homePortraitSelection(entries, settings, homeEditorialSelection(sorted, settings, null)[0]);
  return { news: sorted.filter((entry) => chosen.has(entry)), dossier: homeDossierSelection(entries, settings), portraits, error: false, settings };
}

export default async function HomePage() {
  const defaults = { news: [], dossier: null, portraits: [], error: false, settings: editorialSettings() };
  const result = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY === "placeholder" ? defaults
    : await readHomeNews(readEditorialSettings().catch(() => defaults.settings)).catch(() => ({ ...defaults, error: true }));
  return <>
    <StructuredData value={{ "@context": "https://schema.org", "@type": "WebSite", name: siteConfig.name, url: absoluteUrl("/"), inLanguage: siteConfig.locale, description: siteConfig.description,
      publisher: { "@type": "Organization", name: siteConfig.name, url: absoluteUrl("/"), logo: absoluteUrl("/apple-icon"), areaServed: "BE", sameAs: Object.values(siteConfig.socials || {}).filter(Boolean) } }} />
    <HomeClient news={result.news} dossier={result.dossier} portraits={result.portraits} newsError={result.error} editorialSettings={result.settings} />
  </>;
}
