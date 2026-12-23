import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { articlePath, newsArchivePath, newsBriefLabel, newsRubric, newsType } from "@/lib/editorialTaxonomy";
import Breadcrumbs from "./Breadcrumbs";
import { newsPublication, newsTags } from "@/lib/newsEditorial";
import { slugify } from "@/lib/slugify";
import { safeImageUrl } from "@/lib/articleMedia";

const PAGE_SIZE = 24;

export default function NewsArchive({ entries, settings, rubricId, tag, page, unavailable }) {
  const rubric = settings.rubrics.find(({ id }) => id === rubricId);
  const rubricCover = safeImageUrl(rubric?.coverUrl);
  const titleTag = tag && entries.flatMap((entry) => newsTags(entry.data?.tags)).find((label) => slugify(label) === tag);
  const filtered = entries.filter((entry) => (!rubricId || newsRubric(entry, settings.rubrics)?.id === rubricId)
    && (!tag || newsTags(entry.data?.tags).some((label) => slugify(label) === tag)));
  const last = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (!unavailable && page > last) notFound();
  const current = Math.min(page, last);
  const subset = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const pageLink = (number) => {
    const params = new URLSearchParams(rubricId ? { rubrique: rubricId } : tag ? { tag } : {});
    if (number > 1) params.set("page", String(number));
    return params.size ? `/actus?${params}` : "/actus";
  };

  return <section aria-labelledby="archive-title">
    <Breadcrumbs trail={[{ name: "Actualités", href: "/actus" }, ...(rubricId || tag ? [{ name: rubric?.label || titleTag || tag, href: pageLink(1) }] : [])]} />
    <h1 id="archive-title" className="mb-4 text-3xl font-black">{rubric?.label || (tag ? titleTag || tag : "Actualités")}</h1>
    {rubric?.description && <p className="mb-5 max-w-3xl text-muted">{rubric.description}</p>}
    {rubricCover && <img src={rubricCover} alt="" decoding="async" className="editorial-natural-cover mb-6 w-full max-w-3xl rounded-xl" />}
    {!rubricId && !tag && <nav aria-label="Rubriques rédactionnelles" className="mb-5 flex flex-wrap gap-2">
      {settings.rubrics.map(({ id, label }) => <Link key={id} href={newsArchivePath("rubrique", id)} prefetch={false} className="rounded-full border border-line/15 px-3 py-1 text-sm font-bold text-muted hover:border-accent/40 hover:text-content">{label}</Link>)}
    </nav>}
    {unavailable && <p className="text-muted">Les actualités sont momentanément indisponibles.</p>}
    {!unavailable && !subset.length && <p className="text-muted">Aucun article publié dans cette sélection.</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {subset.map((entry) => {
        const series = newsRubric(entry, settings.rubrics);
        const type = newsType(entry, series);
        const brief = newsBriefLabel(entry, type);
        const published = newsPublication(entry.published_at);
        const cover = safeImageUrl(entry.cover_url) || safeImageUrl(series?.coverUrl);
        return <article key={entry.id} className="min-w-0 overflow-hidden rounded-xl border border-line/10 bg-surface transition hover:border-accent/40 focus-within:border-accent/60">
          <Link href={articlePath(entry.slug)} prefetch={false} className="flex h-full flex-col focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-accent">
            {cover && <img src={cover} alt="" loading="lazy" decoding="async" className="editorial-natural-cover w-full shrink-0 border-b border-line/10 bg-bg" />}
            <div className={cover ? "p-4" : "flex flex-1 flex-col justify-center border-l-2 border-accent/35 p-4 sm:p-5"}>
              <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-muted">
                <span className="font-bold text-accent">{series?.label || entry.category || type.label}</span>
                {brief && <span className={`rounded-full border px-2 py-0.5 font-bold text-content ${brief.className}`}>{brief.label}</span>}
                {published && <time dateTime={published.dateTime}>{published.label}</time>}
              </p>
              <h2 className={`mt-1 break-words font-bold leading-snug ${cover ? "" : "text-lg"}`}>{entry.title}</h2>
              {entry.excerpt && <p className={`mt-1 text-sm text-muted ${cover ? "line-clamp-2" : "line-clamp-3"}`}>{entry.excerpt}</p>}
            </div>
          </Link>
        </article>;
      })}
    </div>
    {last > 1 && <nav aria-label="Pages d’actualités" className="mt-6 flex items-center justify-between gap-3 text-sm font-bold">
      {current > 1 ? <Link prefetch={false} href={pageLink(current - 1)} className="inline-flex items-center gap-1"><ArrowLeft aria-hidden size={15} /> Précédente</Link> : <span />}
      <span className="text-muted">{current} / {last}</span>
      {current < last ? <Link prefetch={false} href={pageLink(current + 1)} className="inline-flex items-center gap-1">Suivante <ArrowRight aria-hidden size={15} /></Link> : <span />}
    </nav>}
  </section>;
}
