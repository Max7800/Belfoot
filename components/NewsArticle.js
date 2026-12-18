import Link from "next/link";
import ArticleBody from "./ArticleBody";
import { articleCoverFormat, mediaFocal, mediaSourceLink, safeImageUrl } from "@/lib/articleMedia";
import { newsArchivePath, newsBriefLabel, newsRubric, newsType } from "@/lib/editorialTaxonomy";
import { newsPublication, newsTags } from "@/lib/newsEditorial";
import { slugify } from "@/lib/slugify";
import { StatusBadge } from "@/lib/statuses";

export function NewsArticleCover({ entry, defaultFormat }) {
  const image = safeImageUrl(entry.cover_url);
  if (!image) return null;
  const data = entry.data || {};
  const format = articleCoverFormat(data.coverFormat, defaultFormat);
  const source = mediaSourceLink(data.coverSource);
  const crop = data.articleFocal && format === "original" ? "standard" : format;
  return <figure className="mt-4">
    <img src={image} alt={data.coverAlt || ""} decoding="async" className={`article-cover article-cover-${crop} w-full rounded-xl`}
      style={{ objectPosition: mediaFocal(data.articleFocal) }} />
    {(data.coverCaption || data.coverCredit || data.coverSource) && <figcaption className="mt-2 text-sm text-muted">
      {data.coverCaption && <span className="block">{data.coverCaption}</span>}
      {(data.coverCredit || data.coverSource) && <span className="block text-xs">
        {data.coverCredit && <>Crédit · {data.coverCredit} </>}
        {data.coverSource && (source ? <a href={source} target="_blank" rel="noopener noreferrer" className="underline">Source</a> : <span>Source · {data.coverSource}</span>)}
      </span>}
    </figcaption>}
  </figure>;
}

export default function NewsArticle({ entry, html, rubrics, children, preview = false }) {
  const rubric = newsRubric(entry, rubrics);
  const type = newsType(entry, rubric);
  const brief = newsBriefLabel(entry, type);
  const date = newsPublication(entry.published_at);
  const tags = newsTags(entry.data?.tags);
  const gallery = Array.isArray(entry.images) ? entry.images.map(safeImageUrl).filter(Boolean) : [];
  const isCafe = rubric?.id === "cafe-belfoot";
  const categoryRubric = newsRubric({ category: entry.category, data: {} }, rubrics);
  return <article className="belfoot-article mx-auto max-w-3xl">
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs font-semibold text-muted">
      {rubric && (preview ? <span className={isCafe ? "font-bold text-amber-400" : "font-bold text-accent"}>{rubric.label}</span>
        : <Link className={`font-bold hover:underline ${isCafe ? "text-amber-400" : "text-accent"}`} href={newsArchivePath("rubrique", rubric.id)}>{rubric.label}</Link>)}
      <span>{type.label}</span>
      {brief && <span className={`rounded-full border px-2 py-0.5 text-content ${brief.className}`}>{brief.label}</span>}
      <StatusBadge status={entry.data?.status} />
      {entry.category && (!categoryRubric || categoryRubric.id !== rubric?.id) && <span>{entry.category}</span>}
      {date && <time dateTime={date.dateTime}>{date.label}</time>}
    </div>
    <h1 className="article-heading mt-2 break-words font-black tracking-tight">{entry.title || "Titre de l’article"}</h1>
    <NewsArticleCover entry={entry} defaultFormat={isCafe ? "banner" : "original"} />
    {entry.excerpt && <p className="mt-5 text-lg font-semibold leading-relaxed text-content">{entry.excerpt}</p>}
    {html && <div className="mt-6"><ArticleBody html={html} dossier={type.value === "feature"} /></div>}
    {tags.length > 0 && <div aria-label="Tags" className="mt-6 flex flex-wrap gap-2">
      {tags.map((tag) => {
        const tagId = slugify(tag);
        const style = "rounded-full border border-line/20 px-3 py-1 text-xs text-muted";
        return preview || !tagId ? <span key={tag} className={style}>{tag}</span>
          : <Link key={tag} href={newsArchivePath("tag", tagId)} className={`${style} hover:border-accent/40 hover:text-content`}>{tag}</Link>;
      })}
    </div>}
    {gallery.length > 0 && <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
      {gallery.map((image, index) => <img key={`${image}-${index}`} src={image} alt="" loading="lazy" decoding="async" className="aspect-[4/3] w-full rounded-lg object-cover" />)}
    </div>}
    {!preview && <nav aria-label="Navigation rédactionnelle" className="mt-8 flex flex-wrap items-center gap-4 border-t border-line/10 pt-5 text-sm font-bold">
      {rubric && <Link href={newsArchivePath("rubrique", rubric.id)} className="text-accent hover:underline">Tous les articles · {rubric.label}</Link>}
      <Link href="/actus" className="text-muted hover:text-content">Toutes les actus</Link>
    </nav>}
    {children}
  </article>;
}
