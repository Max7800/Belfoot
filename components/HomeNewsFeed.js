import Link from "next/link";
import { ChevronRight } from "lucide-react";

export default function HomeNewsFeed({ children, error }) {
  return (
    <section aria-labelledby="home-feed">
      <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
        <h2 id="home-feed" className="text-xl font-black tracking-tight">Le fil d&apos;actualité</h2>
        <Link href="/actus" prefetch={false}
          className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-bold text-muted transition hover:bg-surface hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          Tout voir <ChevronRight aria-hidden size={14} />
        </Link>
      </div>
      {error ? <p className="py-2 text-sm text-muted">Les actualités sont momentanément indisponibles.</p> : (
        <ol className="divide-y divide-line/10 rounded-2xl border border-line/15 bg-surface/60">
          {children}
        </ol>
      )}
    </section>
  );
}
