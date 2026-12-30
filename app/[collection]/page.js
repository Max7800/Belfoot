import Link from "next/link";
import { cache } from "react";
import { notFound } from "next/navigation";
import { collectionByRoute } from "@/config/collections";
import { listEntries } from "@/lib/entries";
import { categoryColorMap } from "@/lib/categories";
import { buildMetadata } from "@/lib/seo";
import CategoryBadge from "@/components/CategoryBadge";
import NewsArchive from "@/components/NewsArchive";
import { editorialSettings, newsArchivePath } from "@/lib/editorialTaxonomy";
import { readEditorialSettings } from "@/lib/editorialSettings";
import { supabase } from "@/lib/supabaseClient";
import { readAll } from "@/lib/readAll";
import { slugify } from "@/lib/slugify";
import { rescueNews } from "@/lib/rescueArticles";

export const dynamic = "force-dynamic";
const loadEditorialSettings = cache(() => readEditorialSettings().catch(() => editorialSettings()));

function newsFilters(params) {
  const rubricId = typeof params?.rubrique === "string" ? slugify(params.rubrique) : "";
  const tag = !rubricId && typeof params?.tag === "string" ? slugify(params.tag) : "";
  const page = typeof params?.page === "string" && /^\d{1,5}$/.test(params.page) ? Math.max(1, Number(params.page)) : 1;
  return { rubricId, tag, page };
}

export async function generateMetadata({ params, searchParams }) {
  const { collection } = await params;
  const c = collectionByRoute("/" + collection);
  if (c?.key === "news") {
    const { rubricId, tag, page } = newsFilters(await searchParams);
    const settings = rubricId ? await loadEditorialSettings() : null;
    const rubric = settings?.rubrics.find(({ id }) => id === rubricId);
    const label = rubric?.label;
    const path = label ? newsArchivePath("rubrique", rubricId) : tag ? newsArchivePath("tag", tag) : c.route;
    const metadata = buildMetadata({ title: label || (tag ? `Actualités · ${tag.replaceAll("-", " ")}` : c.label),
      description: rubric?.description, image: rubric?.coverUrl,
      path: page > 1 ? `${path}${path.includes("?") ? "&" : "?"}page=${page}` : path });
    return tag ? { ...metadata, robots: { index: false, follow: true } } : metadata;
  }
  return buildMetadata({ title: c?.label || "Contenu", path: c?.route });
}

export default async function CollectionList({ params, searchParams }) {
  const { collection } = await params;
  const c = collectionByRoute("/" + collection);
  if (!c) notFound();
  if (c.key === "news") {
    const filters = newsFilters(await searchParams);
    const [result, settings] = await Promise.all([
      readAll(() => supabase.from("entries").select("id,slug,title,excerpt,category,cover_url,published_at,created_at,data")
        .eq("collection", "news").eq("published", true).is("deleted_at", null)
        .order("published_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).order("id"))
        .catch(() => ({ error: true })),
      loadEditorialSettings(),
    ]);
    if (result.error) { result.data = await rescueNews(); result.error = null; }
    if (filters.rubricId && !settings.rubrics.some(({ id }) => id === filters.rubricId)) notFound();
    return <NewsArchive entries={result.error ? [] : result.data || []} settings={settings} unavailable={Boolean(result.error)} {...filters} />;
  }
  let items = [], colors = {};
  try { items = await listEntries(c.key, { publishedOnly: true }); } catch {}
  try { colors = await categoryColorMap(c.key); } catch {}
  return (
    <div>
      <h1 className="mb-6 text-3xl font-black">{c.label}</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((e) => (
          <Link prefetch={false} key={e.id} href={`${c.route}/${e.slug}`} className="overflow-hidden rounded-xl border border-line/10 bg-surface transition hover:border-accent/40">
            {e.cover_url && <img src={e.cover_url} alt="" className="aspect-[16/10] w-full object-cover" />}
            <div className="p-4">
              <CategoryBadge name={e.category} color={colors[e.category]} />
              <div className="mt-1 font-bold">{e.title}</div>
              {e.excerpt && <p className="mt-1 line-clamp-2 text-sm text-muted">{e.excerpt}</p>}
            </div>
          </Link>
        ))}
        {items.length === 0 && <p className="text-muted">Aucun contenu publié pour l'instant.</p>}
      </div>
    </div>
  );
}
