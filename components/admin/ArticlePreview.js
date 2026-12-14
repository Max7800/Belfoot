"use client";
import { useState } from "react";
import { adminRequest } from "@/lib/adminJobs";
import NewsArticle from "@/components/NewsArticle";

export default function ArticlePreview({ entry, rubrics }) {
  const [preview, setPreview] = useState(null);
  const [size, setSize] = useState("desktop");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function show() {
    setBusy(true); setError("");
    try {
      const { html } = await adminRequest("/api/admin/article-preview", { html: entry.body || "" });
      setPreview({ entry, html });
    } catch (e) { setError(e.message || "Aperçu indisponible."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-xl border border-line/10 p-4">
    <div className="flex flex-wrap items-center gap-2"><button type="button" disabled={busy} onClick={show} className="rounded-lg border border-accent/50 px-3 py-2 text-sm font-bold text-content disabled:opacity-50">{busy ? "Préparation…" : preview ? "Actualiser l’aperçu" : "Voir l’aperçu"}</button>{preview && <><button type="button" aria-pressed={size === "desktop"} onClick={() => setSize("desktop")} className="rounded-lg border border-line/20 px-3 py-2 text-xs">Ordinateur</button><button type="button" aria-pressed={size === "mobile"} onClick={() => setSize("mobile")} className="rounded-lg border border-line/20 px-3 py-2 text-xs">Mobile</button><button type="button" onClick={() => setPreview(null)} className="text-xs text-muted">Fermer</button></>}</div>
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    {preview && <div className={`mx-auto overflow-hidden rounded-xl border border-line/20 bg-bg p-4 ${size === "mobile" ? "max-w-[390px]" : "max-w-3xl"}`}>
      <NewsArticle entry={preview.entry} html={preview.html} rubrics={rubrics} preview />
    </div>}
  </section>;
}
