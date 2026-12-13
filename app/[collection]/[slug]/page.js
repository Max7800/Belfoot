import { notFound } from "next/navigation";
import { cache } from "react";
import { collectionByRoute } from "@/config/collections";
import { getEntry } from "@/lib/entries";
import CategoryBadge from "@/components/CategoryBadge";
import RichContent from "@/components/RichContent";
import { categoryColorMap } from "@/lib/categories";
import { buildMetadata, newsArticleData, serializeJsonLd } from "@/lib/seo";
import DiscussButton from "@/components/forum/DiscussButton";
import { StatusBadge } from "@/lib/statuses";
import ArticleEditBoundary from "@/components/admin/ArticleEditBoundary";
import { newsTags } from "@/lib/newsEditorial";

export const dynamic = "force-dynamic";
const readEntry = cache(getEntry);
const publicationDate = new Intl.DateTimeFormat("fr-BE", {
  dateStyle: "long",
  timeZone: "Europe/Brussels",
});

export async function generateMetadata({ params }) {
  const { collection, slug } = await params;
  const c = collectionByRoute("/" + collection);
  if (!c) return {};
  let e = null;
  try { e = await readEntry(c.key, slug); } catch {}
  if (!e?.published) return {};
  return buildMetadata({
    title: e.seo?.title || e.title,
    description: e.seo?.description || e.excerpt,
    image: e.cover_url,
    path: `${c.route}/${encodeURIComponent(e.slug)}`,
    type: c.key === "news" ? "article" : "website",
  });
}

export default async function EntryDetail({ params }) {
  const { collection, slug } = await params;
  const c = collectionByRoute("/" + collection);
  if (!c) notFound();
  let e = null;
  try { e = await readEntry(c.key, slug); } catch {}
  if (!e || !e.published) notFound();
  let colors = {}; try { colors = await categoryColorMap(c.key); } catch {}
  const imgs = Array.isArray(e.images) ? e.images : [];
  const structuredData = c.key === "news" ? newsArticleData(e, `${c.route}/${encodeURIComponent(e.slug)}`) : null;
  const content = (
    <article className="mx-auto max-w-3xl">
      {structuredData && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }} />}
      <div className="flex flex-wrap items-center gap-2"><CategoryBadge name={e.category} color={colors[e.category]} /><StatusBadge status={e.data?.status} /></div>
      <h1 className="mt-2 text-3xl font-black">{e.title}</h1>
      {structuredData?.datePublished && (
        <p className="mt-2 text-sm text-muted">
          Publié le <time dateTime={structuredData.datePublished}>{publicationDate.format(new Date(structuredData.datePublished))}</time>
        </p>
      )}
      {e.cover_url && <img src={e.cover_url} alt="" className="mt-4 w-full rounded-xl" />}
      {c.key === "news" && e.excerpt && <p className="mt-5 text-lg font-semibold leading-relaxed text-content">{e.excerpt}</p>}
      {e.body && <div className="mt-6"><RichContent html={e.body} /></div>}
      {c.key === "news" && newsTags(e.data?.tags).length > 0 && <div aria-label="Tags" className="mt-6 flex flex-wrap gap-2">{newsTags(e.data?.tags).map((tag) => <span key={tag} className="rounded-full border border-line/20 px-3 py-1 text-xs text-muted">{tag}</span>)}</div>}
      {imgs.length > 0 && (
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {imgs.map((u, i) => <img key={i} src={u} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />)}
        </div>
      )}
      <div className="mt-8 border-t border-line/10 pt-6"><DiscussButton refType="article" refId={e.id} title={`Discussion : ${e.title}`} label="Discuter de cet article" /></div>
    </article>
  );
  return c.key === "news" ? <ArticleEditBoundary entry={e}>{content}</ArticleEditBoundary> : content;
}
