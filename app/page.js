import HomeClient from "./HomeClient";
import JsonLd from "@/components/JsonLd";
import siteConfig from "@/config/site";
import { absoluteUrl } from "@/lib/siteUrl";
import { supabase } from "@/lib/supabaseClient";

export const revalidate = 300;
export const metadata = { alternates: { canonical: "/" } };

async function readHomeNews() {
  // Le build de CI n'a pas d'identifiants Supabase de production.
  if (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY === "placeholder") return { news: [], error: false };
  try {
    const { data, error } = await supabase.from("entries")
      .select("id,slug,title,excerpt,category,cover_url,published_at,placement:data->>placement,tags:data->tags")
      .eq("collection", "news").eq("published", true).is("deleted_at", null)
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }).order("id").limit(9)
      .abortSignal(AbortSignal.timeout(6000));
    if (error) return { news: [], error: true };
    return {
      news: (data || []).map(({ placement, tags, ...entry }) => ({ ...entry, data: { placement, tags } })),
      error: false,
    };
  } catch {
    return { news: [], error: true };
  }
}

export default async function HomePage() {
  const { news, error } = await readHomeNews();
  return <>
    <JsonLd value={{ "@context": "https://schema.org", "@type": "WebSite", name: siteConfig.name, url: absoluteUrl("/") }} />
    <HomeClient news={news} newsError={error} />
  </>;
}
