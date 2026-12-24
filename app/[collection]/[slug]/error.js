"use client";
import Link from "next/link";

export default function EntryError({ retry }) {
  return <div role="alert" className="mx-auto max-w-3xl rounded-2xl border border-line/15 bg-surface p-5 text-sm">
    <h1 className="text-lg font-black">Cette page n’a pas pu être chargée</h1>
    <p className="mt-1 text-muted">Le contenu existe peut-être toujours : la lecture a échoué. Réessaie dans un instant.</p>
    <div className="mt-4 flex flex-wrap gap-3">
      <button type="button" onClick={() => retry()} className="rounded-lg bg-accent px-4 py-2 font-bold text-white">Réessayer</button>
      <Link prefetch={false} href="/actus" className="rounded-lg border border-line/20 px-4 py-2 font-bold">Toutes les actualités</Link>
    </div>
  </div>;
}
