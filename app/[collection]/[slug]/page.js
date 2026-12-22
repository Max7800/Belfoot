import { cache } from "react";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import Link from "next/link";
import { collectionByRoute } from "@/config/collections";
import { findLegacyNewsSlug, readEntry } from "@/lib/entries";
import CategoryBadge from "@/components/CategoryBadge";
import RichContent from "@/components/RichContent";
import { categoryColorMap } from "@/lib/categories";
import { buildMetadata } from "@/lib/seo";
import DiscussButton from "@/components/forum/DiscussButton";
import { StatusBadge } from "@/lib/statuses";
import ArticleEditBoundary from "@/components/admin/ArticleEditBoundary";
import { articlePath, newsArchivePath, newsRubric } from "@/lib/editorialTaxonomy";
import { readCachedEditorialSettings } from "@/lib/editorialSettings";
import { sanitizeRichHtml } from "@/lib/sanitizeRichHtml";
import NewsArticle from "@/components/NewsArticle";
import StructuredData from "@/components/StructuredData";
import ArticleShare from "@/components/ArticleShare";
import Breadcrumbs from "@/components/Breadcrumbs";
import { loadRelatedCandidates, selectRelatedNews } from "@/lib/relatedNews";
import { newsSeo } from "@/lib/newsSeo";
import { linkArticlePlayers, loadArticlePlayerIndex } from "@/lib/articlePlayers";
import { movedNewsSlug } from "@/lib/movedNewsSlugs";

// Page gardée en mémoire et servie sans relire la base : le 22/12/2026, un article
// attendait 12 secondes derrière les calculs de l'accueil. Un enregistrement dans
// l'admin la renouvelle aussitôt (revalidateHomeNews) ; sinon, toutes les 5 minutes.
export const revalidate = 300;
// Aucun article préparé à la compilation : une base lente ferait échouer la mise en ligne.
export function generateStaticParams() { return []; }

// Une lecture en échec lève une erreur : la version précédente reste en place, au
// lieu de garder « page introuvable » en mémoire.
const loadEntry = cache((collection, slug) => readEntry(collection, slug));

function decodeNewsSlug(slug) {
  // Next peut fournir le segment encore encodé au rendu initial.
  try { return decodeURIComponent(slug); } catch { return slug; }
}

async function loadRouteEntry(collection, slug) {
  const decoded = collection === "news" ? decodeNewsSlug(slug) : slug;
  return (await loadEntry(collection, slug)) || (decoded !== slug ? loadEntry(collection, decoded) : null);
}

export async function generateMetadata({ params }) {
  const { collection, slug } = await params;
  const c = collectionByRoute("/" + collection);
  if (!c) return {};
  const e = await loadRouteEntry(c.key, slug);
  if (!e?.published) return buildMetadata({ title: c.label });
  if (c.key === "news") return newsSeo(e).metadata;
  return buildMetadata({ title: e.seo?.title || e.title || c.label, description: e.seo?.description || e.excerpt, image: e.cover_url, path: `${c.route}/${slug}` });
}

export default async function EntryDetail({ params }) {
  const { collection, slug } = await params;
  const c = collectionByRoute("/" + collection);
  if (!c) notFound();
  // Lectures indépendantes de l'article, lancées sans attendre son contenu.
  const context = c.key === "news"
    ? Promise.all([readCachedEditorialSettings().catch(() => null), loadRelatedCandidates(), loadArticlePlayerIndex()]) : null;
  const e = await loadRouteEntry(c.key, slug);
  if (!e && c.key === "news") {
    const moved = movedNewsSlug(decodeNewsSlug(slug));
    if (moved) permanentRedirect(articlePath(moved));
    const recoveredSlug = await findLegacyNewsSlug(decodeNewsSlug(slug));
    if (recoveredSlug) redirect(articlePath(recoveredSlug));
  }
  if (!e || !e.published) notFound();
  if (c.key === "news") {
    const [settings, candidates, playerIndex] = await context;
    const { url, structured } = newsSeo(e);
    const rubric = newsRubric(e, settings?.rubrics);
    const related = selectRelatedNews(e, candidates, settings?.rubrics);
    const trail = [
      { name: "Actualités", href: "/actus" },
      ...(rubric ? [{ name: rubric.label, href: newsArchivePath("rubrique", rubric.id) }] : []),
      { name: e.title, href: articlePath(e.slug) },
    ];
    return <ArticleEditBoundary entry={e} rubrics={settings?.rubrics}>
      <Breadcrumbs trail={trail} className="mx-auto max-w-3xl" />
      <NewsArticle entry={e} html={linkArticlePlayers(sanitizeRichHtml(e.body), playerIndex)} rubrics={settings?.rubrics}>
        <StructuredData value={structured} />
        {related.length > 0 && <section aria-labelledby="related-news" className="mt-6 border-t border-line/10 pt-4">
          <h2 id="related-news" className="font-black">À lire aussi</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {related.map(({ slug, title }) => <li key={slug}><Link href={articlePath(slug)} prefetch={false} className="font-semibold hover:underline">{title}</Link></li>)}
          </ul>
        </section>}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <ArticleShare title={e.title} url={url} />
          <DiscussButton refType="article" refId={e.id} title={`Discussion : ${e.title}`} label="Discuter de cet article" />
        </div>
      </NewsArticle>
    </ArticleEditBoundary>;
  }
  let colors = {}; try { colors = await categoryColorMap(c.key); } catch {}
  const imgs = Array.isArray(e.images) ? e.images : [];
  const content = (
    <article className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center gap-2"><CategoryBadge name={e.category} color={colors[e.category]} /><StatusBadge status={e.data?.status} /></div>
      <h1 className="mt-2 text-3xl font-black">{e.title}</h1>
      {e.cover_url && <img src={e.cover_url} alt="" className="mt-4 w-full rounded-xl" />}
      {e.body && <div className="mt-6"><RichContent html={e.body} /></div>}
      {imgs.length > 0 && (
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {imgs.map((u, i) => <img key={i} src={u} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />)}
        </div>
      )}
      <div className="mt-8 border-t border-line/10 pt-6"><DiscussButton refType="article" refId={e.id} title={`Discussion : ${e.title}`} label="Discuter de cet article" /></div>
    </article>
  );
  return content;
}
