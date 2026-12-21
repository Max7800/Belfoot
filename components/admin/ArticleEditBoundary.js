"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabaseClient";
import RichText from "@/components/ui/RichText";
import ImageField from "@/components/ui/ImageField";
import ArticlePreview from "@/components/admin/ArticlePreview";
import ArticleEditorialFields, { ArticleClassificationFields, ArticleHomeTopic } from "@/components/admin/ArticleEditorialFields";
import { newsArticleUpdate } from "@/lib/newsEditorial";
import { unpublishNewsEntryChecked } from "@/lib/entries";
import { revalidateHomeNews } from "@/app/admin/revalidateHomeNews";

export default function ArticleEditBoundary({ entry, rubrics, children }) {
  const { isAdmin, session } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState(entry);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key, value) => setForm((row) => ({ ...row, [key]: value }));
  const setData = (key, value) => setForm((row) => ({ ...row, data: { ...(row.data || {}), [key]: value } }));
  const setSeo = (key, value) => setForm((row) => ({ ...row, seo: { ...(row.seo || {}), [key]: value } }));
  async function save() {
    setBusy(true); setError("");
    try {
      let query = supabase.from("entries").update(newsArticleUpdate(form, new Date().toISOString())).eq("id", entry.id).eq("collection", "news");
      query = entry.updated_at ? query.eq("updated_at", entry.updated_at) : query.is("updated_at", null);
      const { data, error: saveError } = await query.select("id").maybeSingle();
      if (saveError) throw saveError;
      if (!data) throw new Error("L’article a changé ou n’est plus accessible. Copie tes modifications puis recharge la page.");
      const refreshed = await revalidateHomeNews(session?.access_token, entry.slug).catch(() => false);
      setEditing(false);
      if (!refreshed) {
        router.refresh();
        setError("Article enregistré. Le rafraîchissement de l’accueil a échoué. Le cache se mettra à jour automatiquement.");
      }
    }
    catch (e) { setError(e.message || "Enregistrement impossible."); }
    finally { setBusy(false); }
  }
  async function unpublish() {
    if (!isAdmin || busy || !confirm("Mettre cet article hors ligne ? Il sera conservé dans les brouillons et pourra être republié.")) return;
    setBusy(true); setError("");
    try {
      await unpublishNewsEntryChecked(entry);
      const refreshed = await revalidateHomeNews(session?.access_token, entry.slug).catch(() => false);
      if (!refreshed) alert("Article mis hors ligne, mais le rafraîchissement des caches éditoriaux a échoué.");
      router.replace("/admin/news");
    } catch (e) { setError(e.message || "La mise hors ligne a échoué."); }
    finally { setBusy(false); }
  }
  if (!isAdmin) return children;
  if (!editing) return <><div className="mx-auto mb-4 max-w-3xl"><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => { setForm(entry); setEditing(true); setError(""); }} className="rounded-lg border border-accent/50 px-3 py-2 text-sm font-bold text-accent">Modifier cet article</button>
    <button type="button" disabled={busy} onClick={unpublish} className="rounded-lg border border-amber-400/40 px-3 py-2 text-sm font-bold text-amber-400 disabled:opacity-50">{busy ? "Retrait…" : "Mettre hors ligne"}</button></div>
    {error && <p role="status" className="mt-2 text-sm text-muted">{error}</p>}</div>{children}</>;
  return <section className="mx-auto max-w-3xl space-y-4 rounded-xl border border-line/10 bg-surface p-4">
    <h2 className="text-xl font-black">Modifier cet article</h2><p className="text-sm text-muted">Les changements seront visibles après enregistrement.</p>
    <label className="block text-sm font-semibold">Titre<input value={form.title || ""} onChange={(e) => set("title", e.target.value)} className="mt-1 w-full rounded border border-line/20 bg-bg p-2" /></label>
    <label className="block text-sm font-semibold">Accroche<textarea value={form.excerpt || ""} onChange={(e) => set("excerpt", e.target.value)} rows={3} className="mt-1 w-full rounded border border-line/20 bg-bg p-2" /></label>
    <ArticleClassificationFields entry={form} rubrics={rubrics} onChange={setData} onCoverChange={(value) => set("cover_url", value)} />
    <ArticleHomeTopic value={form.category} onChange={(value) => set("category", value)} />
    <label className="block text-sm font-semibold">Tags, séparés par des virgules<input value={Array.isArray(form.data?.tags) ? form.data.tags.join(", ") : (form.data?.tags || "")} onChange={(e) => setData("tags", e.target.value)} placeholder="Saint-Trond, Europa League…" className="mt-1 w-full rounded border border-line/20 bg-bg p-2" /></label>
    <label className="block text-sm font-semibold">Titre SEO<input value={form.seo?.title || ""} onChange={(e) => setSeo("title", e.target.value)} placeholder="Par défaut : titre de l’article" className="mt-1 w-full rounded border border-line/20 bg-bg p-2" /></label>
    <label className="block text-sm font-semibold">Description SEO<textarea value={form.seo?.description || ""} onChange={(e) => setSeo("description", e.target.value)} rows={2} placeholder="Par défaut : accroche de l’article" className="mt-1 w-full rounded border border-line/20 bg-bg p-2" /></label>
    <div><p className="mb-1 text-sm font-semibold">Image de couverture</p><ImageField value={form.cover_url} onChange={(v) => set("cover_url", v)} /></div>
    <div><p className="mb-1 text-sm font-semibold">Contenu</p><RichText editorial value={form.body} onChange={(v) => set("body", v)} /></div>
    <ArticleEditorialFields entry={form} rubrics={rubrics} onChange={setData} />
    <ArticlePreview entry={form} rubrics={rubrics} />
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    <div className="flex gap-3"><button type="button" disabled={busy} onClick={save} className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? "Enregistrement…" : "Enregistrer"}</button><button type="button" disabled={busy} onClick={() => { setEditing(false); setError(""); }} className="text-sm text-muted">Annuler</button></div>
  </section>;
}
