"use client";
import { useState } from "react";
import Link from "next/link";
import { adminRequest } from "@/lib/adminJobs";

const field = "w-full rounded-xl border border-line/15 bg-bg/50 px-3 py-2 text-sm text-content";
export default function NewsroomLabPanel() {
  const [topic, setTopic] = useState(""), [facts, setFacts] = useState(""), [sources, setSources] = useState("");
  const [first, setFirst] = useState(""), [second, setSecond] = useState(""), [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function compare(event) {
    event.preventDefault(); setBusy(true); setError(""); setResults([]);
    try { const data = await adminRequest("/api/admin/newsroom-lab", { topic, facts, sources, models: [first.trim(), second.trim()] }); setResults(data.results || []); }
    catch (e) { setError(e.message || "Essai indisponible."); }
    finally { setBusy(false); }
  }
  return <section className="mx-auto max-w-6xl space-y-5">
    <div><h1 className="text-2xl font-black">Labo rédaction Belfoot</h1><p className="mt-2 text-sm text-muted">Deux modèles gratuits reçoivent le même sujet, les mêmes faits et la charte Belfoot. Compare leur plume, puis vérifie chaque affirmation avant toute publication.</p></div>
    <div className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm text-muted">Les résultats restent dans cette page : rien n'est enregistré ni publié automatiquement. Vérifie les sources et copie uniquement un texte validé dans <Link href="/admin/news" className="font-bold text-accent underline">Actualités</Link>. Un essai lance deux requêtes et nécessite la clé serveur OpenRouter.</div>
    <form onSubmit={compare} className="grid gap-3 rounded-2xl border border-line/10 bg-surface p-4">
      <label className="text-sm font-bold">Sujet<input className={`${field} mt-1`} maxLength={300} value={topic} onChange={(e) => setTopic(e.target.value)} required /></label>
      <label className="text-sm font-bold">Faits vérifiés et contexte<textarea className={`${field} mt-1 min-h-40`} minLength={50} maxLength={12000} value={facts} onChange={(e) => setFacts(e.target.value)} required /><span className="mt-1 block text-xs font-normal text-muted">Le labo ne lit pas les liens : colle les faits utiles, en indiquant leurs limites.</span></label>
      <label className="text-sm font-bold">Sources HTTPS<textarea className={`${field} mt-1 min-h-20`} value={sources} onChange={(e) => setSources(e.target.value)} placeholder="Une adresse par ligne" required /></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-bold">Modèle 1<input className={`${field} mt-1`} value={first} onChange={(e) => setFirst(e.target.value)} placeholder="fournisseur/modèle:free" required /></label><label className="text-sm font-bold">Modèle 2<input className={`${field} mt-1`} value={second} onChange={(e) => setSecond(e.target.value)} placeholder="fournisseur/autre-modèle:free" required /></label></div>
      <p className="text-xs text-muted">Choisis deux identifiants distincts dans le <a className="underline" href="https://openrouter.ai/collections/free-models" target="_blank" rel="noreferrer">catalogue gratuit OpenRouter</a>. Le serveur vérifie leur prix avant chaque essai.</p>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <button disabled={busy} className="w-fit rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? "Rédaction en cours…" : "Comparer les deux"}</button>
    </form>
    {results.length > 0 && <div className="grid gap-4 lg:grid-cols-2">{results.map((result) => <article key={result.model} className="rounded-2xl border border-line/10 bg-surface p-4"><h2 className="break-all font-black">{result.model}</h2>{result.ok ? <><p className="mt-1 text-xs text-muted">{result.durationMs} ms · {result.usage?.total_tokens != null ? `${result.usage.total_tokens} jetons` : "consommation non fournie"}</p><p className="mt-4 whitespace-pre-wrap text-sm leading-6">{result.article}</p></> : <p className="mt-3 text-sm text-red-400">{result.error}</p>}</article>)}</div>}
  </section>;
}
