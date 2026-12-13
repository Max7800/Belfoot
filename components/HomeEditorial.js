import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { newsFeedTitle, newsPublication, splitHomeNews } from "@/lib/newsEditorial";
import HomeNewsFeed from "@/components/HomeNewsFeed";

function PublicationTime({ item, className }) {
  const date = newsPublication(item.published_at);
  return date ? <time dateTime={date.dateTime} className={className}>{date.label}</time> : null;
}

function coverSource(value) {
  if (typeof value !== "string") return null;
  if (value.startsWith("/") && !value.startsWith("//")) return { src: value, optimized: true };
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    const project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
    return { src: url.href, optimized: url.origin === project.origin && url.pathname.startsWith("/storage/v1/object/public/") && !url.search };
  } catch {
    return null;
  }
}

function Cover({ src }) {
  const image = coverSource(src);
  return (
    <div className="relative aspect-[2.4] overflow-hidden bg-[#1a372b] sm:aspect-[2.75] lg:aspect-[3.4]">
      {image ? <Image src={image.src} alt="" fill sizes="(max-width: 1023px) calc(100vw - 32px), 780px"
        className="object-cover transition duration-300 group-hover:scale-[1.025] lg:object-[center_33%]" unoptimized={!image.optimized} fetchPriority="high" />
        : <div aria-hidden className="absolute inset-0 bg-[repeating-linear-gradient(90deg,transparent_0%,transparent_10%,rgba(255,255,255,.035)_10%,rgba(255,255,255,.035)_20%)]">
          <div className="absolute inset-[12%] border border-white/35" />
          <div className="absolute inset-y-[12%] left-1/2 border-l border-white/35" />
          <div className="absolute left-1/2 top-1/2 aspect-square h-[37%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/35" />
          <div className="absolute inset-y-[28%] left-[12%] w-[13%] border border-l-0 border-white/35" />
          <div className="absolute inset-y-[28%] right-[12%] w-[13%] border border-r-0 border-white/35" />
        </div>}
    </div>
  );
}

export default function HomeEditorial({ entries, showNews, showBrief, error, fallback }) {
  const { news } = splitHomeNews(entries);
  const [lead, ...secondary] = news;
  const promotedIds = new Set(showNews ? news.map((item) => item.id) : []);
  const feed = showBrief ? entries.filter((item) => !promotedIds.has(item.id)).slice(0, 6) : [];
  return (
    <div className="space-y-5">
      {showNews && lead ? (
        <section aria-labelledby="home-lead">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <h2 id="home-lead" className="text-xl font-black tracking-tight sm:text-2xl">À la une</h2>
            <Link href="/actus" prefetch={false} className="flex items-center gap-1 text-xs font-bold text-muted hover:text-content">Toutes les actus <ArrowRight size={14} /></Link>
          </div>
          <article>
            <Link href={`/actus/${lead.slug}`} prefetch={false} className="group block overflow-hidden rounded-2xl border border-white/10 bg-[#132820] text-white transition hover:border-amber-300/50">
              <Cover src={lead.cover_url} />
              <div className="p-4 sm:px-6 sm:py-5 lg:py-4">
                {lead.category && <p className="text-[11px] font-black uppercase tracking-wider text-amber-300">{lead.category}</p>}
                <h3 className="mt-1 text-2xl font-black leading-[1.13] tracking-tight sm:text-4xl lg:text-3xl lg:leading-tight">{lead.title}</h3>
                {lead.excerpt && <p className="mt-2 line-clamp-2 text-sm leading-5 text-white/75">{lead.excerpt}</p>}
                <PublicationTime item={lead} className="mt-3 block text-xs text-white/65" />
              </div>
            </Link>
          </article>
          {secondary.length > 0 && <div className="mt-2 grid grid-cols-2 gap-2">
            {secondary.map((item) => <Link key={item.id} href={`/actus/${item.slug}`} prefetch={false}
              className="flex min-w-0 flex-col justify-between gap-1 rounded-lg border border-line/15 bg-surface px-2.5 py-2 transition hover:border-amber-400/50 sm:px-3">
              <h3 className="line-clamp-2 break-words text-[13px] font-bold leading-[1.25] sm:text-sm">{item.title}</h3>
              <PublicationTime item={item} className="text-[11px] text-muted" />
            </Link>)}
          </div>}
        </section>
      ) : showNews || !feed.length ? fallback : null}
      {(feed.length > 0 || (showBrief && error)) && <HomeNewsFeed error={error}>
        {feed.map((item) => <li key={item.id}>
          <Link href={`/actus/${item.slug}`} prefetch={false}
            className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-baseline gap-1.5 rounded-sm py-1.5 text-sm leading-snug transition hover:text-accent focus-visible:outline focus-visible:-outline-offset-2 sm:gap-2">
            <PublicationTime item={item} className="col-start-1 row-start-1 text-[11px] tabular-nums text-muted" />
            <span className="col-start-2 row-start-1 line-clamp-2 break-words font-semibold sm:line-clamp-none">{newsFeedTitle(item.title, item.category)}</span>
          </Link>
        </li>)}
      </HomeNewsFeed>}
    </div>
  );
}
