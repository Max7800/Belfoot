import Image from "next/image";
import Link from "next/link";
import { ArrowDownRight, ArrowRight, ChevronRight } from "lucide-react";
import { homeEditorialSelection } from "@/lib/homeEditorial";

const dateFormat = new Intl.DateTimeFormat("fr-BE", {
  timeZone: "Europe/Brussels", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});

function publicationDate(item) {
  const value = new Date(item.published_at || "");
  return Number.isNaN(value.getTime()) ? null : dateFormat.format(value);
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
    <div className="relative aspect-[2.4] overflow-hidden bg-[#1a372b] sm:aspect-[2.75]">
      {image ? <Image src={image.src} alt="" fill sizes="(max-width: 1023px) calc(100vw - 32px), 780px"
        className="object-cover transition duration-300 group-hover:scale-[1.025]" unoptimized={!image.optimized} fetchPriority="high" />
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

export default function HomeEditorial({ entries, context, showNews, showBrief, error, fallback }) {
  const { news } = homeEditorialSelection(entries, context);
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
              <div className="p-4 sm:px-6 sm:py-5">
                {lead.category && <p className="text-[11px] font-black uppercase tracking-wider text-amber-300">{lead.category}</p>}
                <h3 className="mt-1 text-2xl font-black leading-[1.13] tracking-tight sm:text-4xl">{lead.title}</h3>
                {lead.excerpt && <p className="mt-2 line-clamp-2 text-sm leading-5 text-white/75">{lead.excerpt}</p>}
                {publicationDate(lead) && <time dateTime={lead.published_at} className="mt-3 block text-xs text-white/65">{publicationDate(lead)}</time>}
              </div>
            </Link>
          </article>
          {secondary.length > 0 && <div className="mt-3 grid grid-cols-2 gap-3">
            {secondary.map((item) => <Link key={item.id} href={`/actus/${item.slug}`} prefetch={false}
              className="min-w-0 rounded-xl border border-line/15 bg-surface p-3 transition hover:border-amber-400/50 sm:p-4">
              <div className="flex items-start justify-between gap-1.5">
                {item.category && <span className="text-[10px] font-bold uppercase tracking-wide text-muted">{item.category}</span>}
                <ArrowDownRight aria-hidden size={15} className="ml-auto shrink-0 text-muted" />
              </div>
              <h3 className="mt-1 text-sm font-black leading-snug sm:text-base">{item.title}</h3>
              {publicationDate(item) && <time dateTime={item.published_at} className="mt-2 block text-[11px] text-muted">{publicationDate(item)}</time>}
            </Link>)}
          </div>}
        </section>
      ) : showNews || !feed.length ? fallback : null}
      {(feed.length > 0 || (showBrief && error)) && <section aria-labelledby="home-feed">
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <h2 id="home-feed" className="text-xl font-black tracking-tight">Le fil d&apos;actualité</h2>
          <Link href="/actus" prefetch={false} className="flex items-center gap-1 text-xs font-bold text-muted hover:text-content">Tout voir <ChevronRight size={14} /></Link>
        </div>
        {error ? <p className="py-2 text-sm text-muted">Les actualités sont momentanément indisponibles.</p> : (
          <ul className="divide-y divide-line/15">
            {feed.map((item) => <li key={item.id}>
              <Link href={`/actus/${item.slug}`} prefetch={false} className="flex items-baseline gap-3 py-3.5 text-sm transition hover:text-accent">
                <time dateTime={item.published_at || undefined} className="w-[6.5rem] shrink-0 text-xs tabular-nums text-muted">{publicationDate(item) || "—"}</time>
                <span className="min-w-0 font-semibold">{item.title}</span>
              </Link>
            </li>)}
          </ul>
        )}
      </section>}
    </div>
  );
}
