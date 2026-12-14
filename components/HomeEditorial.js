"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { newsFeedTitle, newsPublication } from "@/lib/newsEditorial";
import { articlePath, editorialSettings, HOME_FEED_LENGTH, homeEditorialSelection, newsRubric } from "@/lib/editorialTaxonomy";
import { mediaFocal } from "@/lib/articleMedia";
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

function Cover({ src, focal, priority }) {
  const image = coverSource(src);
  return (
    <div className="relative aspect-[2.25] overflow-hidden bg-[#1a372b] sm:aspect-[2.45] lg:aspect-[2.65]">
      {image ? <Image src={image.src} alt="" fill sizes="(max-width: 1023px) calc(100vw - 32px), 780px"
        className="object-cover transition duration-300 group-hover:scale-[1.025] lg:object-[center_33%]" unoptimized={!image.optimized} loading="eager" style={focal ? { objectPosition: mediaFocal(focal) } : undefined} fetchPriority={priority ? "high" : "low"} />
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

const CONTROL = "grid size-10 shrink-0 place-items-center rounded-full text-white/75 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-amber-300";

function NewsCarousel({ entries, settings, fallback }) {
  const tabs = [{ id: "all", label: "Tous", filter: null }, ...settings.tabs];
  const [selected, setSelected] = useState("all");
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const touch = useRef(null);
  const swipeAt = useRef(0);
  const tab = tabs.find(({ id }) => id === selected) || tabs[0];
  const slides = homeEditorialSelection(entries, settings, tab.filter);
  const lead = slides[index] || slides[0];

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (paused || hovered || focused || reducedMotion || slides.length < 2) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex((value) => (value + 1) % slides.length);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [paused, hovered, focused, reducedMotion, slides.length, selected]);

  function select(index) {
    setIndex((index + slides.length) % slides.length);
    setPaused(true);
  }

  return <section aria-labelledby="home-lead" className="min-w-0">
    <div className="mb-2.5 flex items-center justify-between gap-2">
      <h2 id="home-lead" className="shrink-0 text-xl font-black tracking-tight sm:text-2xl">À la une</h2>
      <Link href="/actus" prefetch={false} className="flex shrink-0 items-center gap-1 text-xs font-bold text-muted hover:text-content">Toutes les actus <ArrowRight aria-hidden size={14} /></Link>
    </div>
    <div role="group" aria-label="Filtrer la une" className="mb-2 flex min-w-0 gap-1 overflow-x-auto pb-1 [scrollbar-width:thin]">
        {tabs.map((item) => <button key={item.id} type="button" aria-pressed={tab.id === item.id}
          onClick={() => { setSelected(item.id); setIndex(0); setPaused(true); }}
          className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-bold xl:px-2 focus-visible:outline focus-visible:outline-accent ${tab.id === item.id ? "border-slate-100 bg-slate-100 text-slate-900" : "border-line/15 text-muted hover:text-content"}`}>{item.label}</button>)}
    </div>
    {lead ? <div aria-roledescription="carrousel" role="group" aria-label="Articles à la une"
      className="overflow-hidden rounded-2xl border border-white/10 bg-[#132820] text-white transition focus-within:border-amber-300/50 hover:border-amber-300/30"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(event) => {
        if (slides.length < 2 || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault();
        select(index + (event.key === "ArrowRight" ? 1 : -1));
      }}>
      <article className="[touch-action:pan-y]" aria-label={`Article ${index + 1} sur ${slides.length}`}
        onTouchStart={(event) => { touch.current = event.touches[0]; setPaused(true); }}
        onTouchEnd={(event) => {
          const start = touch.current;
          touch.current = null;
          if (!start || slides.length < 2) return;
          const end = event.changedTouches[0];
          const distance = end.clientX - start.clientX;
          if (Math.abs(distance) < 45 || Math.abs(distance) < Math.abs(end.clientY - start.clientY)) return;
          swipeAt.current = Date.now();
          select(index + (distance < 0 ? 1 : -1));
        }}
        onClickCapture={(event) => { if (Date.now() - swipeAt.current < 400) event.preventDefault(); }}>
        <Link href={articlePath(lead.slug)} prefetch={false} className="group block focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-amber-300">
          {slides.map((slide, position) => <div key={slide.id} hidden={position !== index}>
            <Cover src={slide.cover_url} focal={slide.data?.homeFocal} priority={tab.id === "all" && position === 0} />
          </div>)}
          <div className="flex h-[164px] flex-col px-3 pb-2 pt-3 sm:h-[140px] sm:px-4">
            <p className="h-4 shrink-0 truncate text-[11px] font-black uppercase tracking-wider text-amber-300">{newsRubric(lead, settings.rubrics)?.label || lead.category}</p>
            <h3 className="mt-1 line-clamp-3 shrink-0 break-words text-lg font-black leading-tight tracking-tight sm:line-clamp-2 sm:text-[22px]">{lead.title}</h3>
            {lead.excerpt && <p className="mt-1.5 line-clamp-2 text-sm leading-5 text-white/75">{lead.excerpt}</p>}
            <PublicationTime item={lead} className="mt-auto block pt-1 text-xs text-white/65" />
          </div>
        </Link>
      </article>
      {slides.length > 1 && <div className="relative flex min-h-11 items-center justify-center gap-1 pb-1">
        <button type="button" aria-label="Article précédent" onClick={() => select(index - 1)} className={CONTROL}><ChevronLeft aria-hidden size={17} /></button>
        <div className="flex items-center">
          {slides.map(({ id }, position) => <button type="button" key={id} aria-label={`Afficher l’article ${position + 1}`} aria-current={position === index ? "true" : undefined} onClick={() => select(position)}
            className="grid h-10 w-7 place-items-center rounded-full focus-visible:outline focus-visible:outline-amber-300">
            <span className={`h-1.5 rounded-full ${position === index ? "w-5 bg-amber-300" : "w-1.5 bg-white/35"}`} />
          </button>)}
        </div>
        <button type="button" aria-label="Article suivant" onClick={() => select(index + 1)} className={CONTROL}><ChevronRight aria-hidden size={17} /></button>
        {!reducedMotion && <button type="button" aria-label={paused ? "Reprendre la rotation" : "Mettre la rotation en pause"} onClick={() => setPaused(!paused)} className={`${CONTROL} absolute right-1.5 sm:right-3`}>
          {paused ? <Play aria-hidden size={14} /> : <Pause aria-hidden size={14} />}
        </button>}
      </div>}
    </div> : entries.length ? <p className="rounded-xl border border-line/15 p-4 text-sm text-muted">Aucune publication pour cet onglet.</p> : fallback}
  </section>;
}

export default function HomeEditorial({ entries, settings = editorialSettings(), showNews, showBrief, error, fallback }) {
  const feed = showBrief ? entries.slice(0, HOME_FEED_LENGTH) : [];
  return <div className="space-y-5">
    {showNews && <NewsCarousel entries={entries} settings={settings} fallback={fallback} />}
    {(feed.length > 0 || (!showNews && showBrief && error)) && <HomeNewsFeed error={error}>
      {feed.map((item) => <li key={item.id} className="first:[&>a]:rounded-t-2xl last:[&>a]:rounded-b-2xl">
        <Link href={articlePath(item.slug)} prefetch={false}
          className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-baseline gap-2 px-3 py-2.5 text-sm leading-snug transition hover:bg-surface2 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:grid-cols-[5.25rem_minmax(0,1fr)] sm:gap-3 sm:px-4">
          <PublicationTime item={item} className="col-start-1 row-start-1 whitespace-nowrap text-[11px] tabular-nums text-muted" />
          <span className="col-start-2 row-start-1 break-words font-semibold">{newsFeedTitle(item.title, item.category)}</span>
        </Link>
      </li>)}
    </HomeNewsFeed>}
  </div>;
}
