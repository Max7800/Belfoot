"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Newspaper, Pause, Play, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { newsFeedTitle, newsPublication } from "@/lib/newsEditorial";
import { articlePath, editorialSettings, homeEditorialSelection, homeFeedSelection, newsRubric } from "@/lib/editorialTaxonomy";
import { safeImageUrl } from "@/lib/articleMedia";
import HomeCarouselCover from "@/components/HomeCarouselCover";
import HomeNewsFeed from "@/components/HomeNewsFeed";
import HomePanelHeading from "@/components/HomePanelHeading";

function PublicationTime({ item, className }) {
  const date = newsPublication(item.published_at);
  return date ? <time dateTime={date.dateTime} className={className}>{date.label}</time> : null;
}

const CONTROL = "grid size-10 shrink-0 place-items-center rounded-full text-white/75 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-amber-300";

export function HomeLead({ entries, settings, fallback }) {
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
    <HomePanelHeading id="home-lead" icon={Newspaper} color="text-accent" title="À la une" href="/actus" action="Toutes les actus" />
    <div className="min-w-0 overflow-hidden rounded-2xl border border-line/10 bg-surface/60">
      <div role="group" aria-label="Filtrer la une" className="flex min-w-0 gap-1 overflow-x-auto px-2 py-2 [scrollbar-width:thin] sm:px-3">
        {tabs.map((item) => <button key={item.id} type="button" aria-pressed={tab.id === item.id}
          onClick={() => { setSelected(item.id); setIndex(0); setPaused(true); }}
          className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-bold xl:px-2 focus-visible:outline focus-visible:outline-accent ${tab.id === item.id ? "border-accent/50 bg-accent/10 text-content" : "border-line/10 text-muted hover:border-accent/40 hover:text-content"}`}>{item.label}</button>)}
      </div>
    {lead ? <div aria-roledescription="carrousel" role="group" aria-label="Articles à la une"
      data-force-dark="" className="overflow-hidden border-t border-line/10 bg-surface text-white"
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
            <HomeCarouselCover src={slide.cover_url} priority={tab.id === "all" && position === 0} />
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
    </div> : entries.length ? <p className="border-t border-line/15 p-4 text-sm text-muted">Aucune publication pour cet onglet.</p> : fallback}
    </div>
  </section>;
}

export function HomeDossier({ entry, settings }) {
  const rubric = newsRubric(entry, settings.rubrics);
  const cover = safeImageUrl(entry.cover_url) || rubric?.coverUrl;
  return <section aria-labelledby="home-dossier">
    <h2 id="home-dossier" className="mb-3 flex min-h-10 items-center gap-2.5 text-xl font-black sm:text-2xl"><BookOpen aria-hidden className="h-5 w-5 text-amber-400" />Dossier</h2>
    <Link href={articlePath(entry.slug)} prefetch={false}
      className="group block overflow-hidden rounded-2xl border border-amber-500/25 bg-surface transition hover:border-amber-500/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
      {cover && <img src={cover} loading="lazy" decoding="async" alt="" className="editorial-natural-cover w-full bg-black/10" />}
      <div className="p-3 sm:p-4">
        {rubric && <p className="text-[11px] font-bold text-muted">{rubric.label}</p>}
        <h3 className="mt-0.5 text-base font-black leading-snug">{entry.title}</h3>
        {entry.excerpt && <p className="mt-1.5 line-clamp-2 text-sm leading-5 text-muted">{entry.excerpt}</p>}
        <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-content group-hover:underline">Lire le dossier <ArrowRight aria-hidden size={14} /></span>
      </div>
    </Link>
  </section>;
}

// Une ligne par portrait sur téléphone, deux tuiles côte à côte dès que la largeur le permet.
export function HomePortraits({ entries, settings }) {
  return <section aria-labelledby="home-portraits">
    <h2 id="home-portraits" className="mb-3 flex min-h-8 items-center gap-2.5 text-xl font-black sm:text-2xl"><UserRound aria-hidden className="h-5 w-5 text-amber-400" />{entries.length > 1 ? "Portraits" : "Portrait"}</h2>
    <ul className={`grid gap-3 ${entries.length > 1 ? "sm:grid-cols-2" : ""}`}>
      {entries.map((entry) => {
        const cover = safeImageUrl(entry.cover_url) || newsRubric(entry, settings.rubrics)?.coverUrl;
        return <li key={entry.id} className="min-w-0">
          <Link href={articlePath(entry.slug)} prefetch={false}
            className={`group grid h-full items-center overflow-hidden rounded-2xl border border-amber-500/25 bg-surface transition hover:border-amber-500/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${cover ? "grid-cols-[42%_minmax(0,1fr)]" : ""}`}>
            {cover && <img src={cover} loading="lazy" decoding="async" alt="" className="h-full min-h-24 w-full bg-black/10 object-cover" />}
            <div className="min-w-0 p-3 sm:p-4">
              <h3 className="line-clamp-3 break-words text-sm font-black leading-snug group-hover:underline sm:text-base">{entry.title}</h3>
              {entry.excerpt && <p className="mt-1.5 hidden text-sm leading-5 text-muted sm:line-clamp-2">{entry.excerpt}</p>}
              <PublicationTime item={entry} className="mt-1.5 block text-[11px] text-muted" />
            </div>
          </Link>
        </li>;
      })}
    </ul>
  </section>;
}

export function HomeFeed({ entries, settings = editorialSettings(), showNews, error, wide = false }) {
  const feed = homeFeedSelection(entries, settings, showNews);
  if (!feed.length && (showNews || !error)) return null;
  return <HomeNewsFeed error={error} wide={wide}>
    {feed.map((item) => <li key={item.id} className={`border-t border-line/10 first:border-t-0 max-sm:[&:nth-child(n+5)]:hidden ${wide ? "lg:[&:nth-child(2)]:border-t-0" : ""}`}>
      <Link href={articlePath(item.slug)} prefetch={false}
        className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-baseline gap-2 px-3 sm:px-4 py-2.5 text-sm leading-snug transition hover:bg-surface2 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
        <PublicationTime item={item} className="col-start-1 row-start-1 whitespace-nowrap text-[11px] tabular-nums text-muted" />
        <span className="col-start-2 row-start-1 break-words font-semibold">{newsFeedTitle(item.title, item.category)}</span>
      </Link>
    </li>)}
  </HomeNewsFeed>;
}
