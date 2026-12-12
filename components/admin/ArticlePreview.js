"use client";
import { useState } from "react";
import { adminRequest } from "@/lib/adminJobs";
import { newsTags } from "@/lib/newsEditorial";

export default function ArticlePreview({ entry }) {
  const [preview, setPreview] = useState(null);
  const [size, setSize] = useState("desktop");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function show() {
    setBusy(true); setError("");
    try {
      const { html } = await adminRequest("/api/admin/article-preview", { html: entry.body || "" });
      setPreview({ title: entry.title, excerpt: entry.excerpt, cover: entry.cover_url, category: entry.category, tags: newsTags(entry.data?.tags), html });
    } catch (e) { setError(e.message || "Aperçu indisponible."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-xl border border-line/10 p-4">
    <div className="flex flex-wrap items-center gap-2"><button type="button" disabled={busy} onClick={show} className="rounded-lg border border-accent/50 px-3 py-2 text-sm font-bold text-content disabled:opacity-50">{busy ? "Préparation…" : preview ? "Actualiser l’aperçu" : "Voir l’aperçu"}</button>{preview && <><button type="button" aria-pressed={size === "desktop"} onClick={() => setSize("desktop")} className="rounded-lg border border-line/20 px-3 py-2 text-xs">Ordinateur</button><button type="button" aria-pressed={size === "mobile"} onClick={() => setSize("mobile")} className="rounded-lg border border-line/20 px-3 py-2 text-xs">Mobile</button><button type="button" onClick={() => setPreview(null)} className="text-xs text-muted">Fermer</button></>}</div>
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    {preview && <><p className="text-xs text-muted">Aperçu non enregistré : actualise-le après une modification.</p><div className={`mx-auto overflow-hidden rounded-xl border border-line/20 bg-bg p-5 ${size === "mobile" ? "max-w-[390px]" : "max-w-3xl"}`}><article><p className="text-xs font-bold uppercase text-accent">{preview.category || "Actualité"}</p><h1 className="mt-2 text-3xl font-black">{preview.title || "Titre de l’article"}</h1>{preview.cover && <img src={preview.cover} alt="" className="mt-4 w-full rounded-xl" />}{preview.excerpt && <p className="mt-5 text-lg font-semibold leading-relaxed text-content">{preview.excerpt}</p>}<div className="rich mt-6" dangerouslySetInnerHTML={{ __html: preview.html }} />{preview.tags.length > 0 && <div className="mt-6 flex flex-wrap gap-2">{preview.tags.map((tag) => <span key={tag} className="rounded-full border border-line/20 px-3 py-1 text-xs text-muted">{tag}</span>)}</div>}</article></div></>}
  </section>;
}
