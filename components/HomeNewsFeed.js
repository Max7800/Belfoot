"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight, Pause, Play } from "lucide-react";

export default function HomeNewsFeed({ children, error }) {
  const viewport = useRef(null);
  const list = useRef(null);
  const [canAutoScroll, setCanAutoScroll] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (error) return;
    const panel = viewport.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function measure() {
      setCanAutoScroll(!motion.matches && panel.scrollHeight > panel.clientHeight + 1);
    }
    const resize = new ResizeObserver(measure);
    resize.observe(panel);
    resize.observe(list.current);
    motion.addEventListener("change", measure);
    measure();
    return () => {
      resize.disconnect();
      motion.removeEventListener("change", measure);
    };
  }, [error]);

  useEffect(() => {
    if (!canAutoScroll || paused || error) return;
    const panel = viewport.current;
    const timer = window.setInterval(() => {
      if (document.hidden || panel.matches(":hover, :focus-within")) return;
      const { top, bottom } = panel.getBoundingClientRect();
      if (bottom <= 0 || top >= window.innerHeight) return;

      const current = panel.scrollTop;
      const atEnd = current >= panel.scrollHeight - panel.clientHeight - 1;
      const next = Array.from(list.current.children).find((row) => row.offsetTop > current + 1);
      panel.scrollTo({
        top: atEnd ? 0 : next?.offsetTop ?? panel.scrollHeight,
        behavior: atEnd ? "instant" : "smooth",
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [canAutoScroll, paused, error]);

  return (
    <section aria-labelledby="home-feed">
      <div className="mb-1.5 flex min-h-8 items-center justify-between gap-2">
        <h2 id="home-feed" className="text-xl font-black tracking-tight">Le fil d&apos;actualité</h2>
        <div className="flex shrink-0 items-center gap-2">
          {canAutoScroll && <button type="button" onClick={() => setPaused(!paused)}
            aria-controls="home-feed-list"
            aria-label={paused ? "Reprendre le défilement du fil" : "Mettre le fil en pause"}
            className="grid size-8 place-items-center rounded-md text-muted hover:bg-surface hover:text-content">
            {paused ? <Play aria-hidden size={14} /> : <Pause aria-hidden size={14} />}
          </button>}
          <Link href="/actus" prefetch={false} className="flex items-center gap-0.5 text-xs font-bold text-muted hover:text-content">Tout voir <ChevronRight aria-hidden size={14} /></Link>
        </div>
      </div>
      {error ? <p className="py-2 text-sm text-muted">Les actualités sont momentanément indisponibles.</p> : (
        <div ref={viewport} id="home-feed-list" className="relative max-h-40 overflow-y-auto overscroll-contain border-y border-line/15 pr-1"
          onWheel={() => setPaused(true)} onTouchMove={() => setPaused(true)}>
          <ul ref={list} className="divide-y divide-line/15">{children}</ul>
        </div>
      )}
    </section>
  );
}
