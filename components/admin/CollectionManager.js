"use client";
import { useEffect, useRef, useState } from "react";
import { getCollection } from "@/config/collections";
import { listEntries, saveEntry, saveNewsEntryChecked, unpublishNewsEntryChecked, deleteEntry, reorderEntries } from "@/lib/entries";
import { slugify } from "@/lib/slugify";
import { newsPublishedAt } from "@/lib/newsEditorial";
import FieldInput from "./FieldInput";
import SaveStatus from "@/components/ui/SaveStatus";
import { exportCollectionJSON, importCollectionJSON, toCSV, download } from "@/lib/io";
import SortableList from "@/components/admin/SortableList";
import ArticlePreview from "@/components/admin/ArticlePreview";
import { useAuth } from "@/lib/auth";
import { revalidateHomeNews } from "@/app/admin/revalidateHomeNews";
import { editorialSettings } from "@/lib/editorialTaxonomy";
import { readSiteSettings } from "@/lib/siteSettings";
import { supabase } from "@/lib/supabaseClient";
import ArticleEditorialFields, { ArticleClassificationFields, ArticleHomeTopic } from "./ArticleEditorialFields";
import EditorialSettingsPanel from "./EditorialSettingsPanel";

// Mapping champ déclaré -> colonne de `entries` (le reste va dans data jsonb).
const COLUMN = { title: "title", slug: "slug", excerpt: "excerpt", body: "body", cover: "cover_url", images: "images", category: "category", published: "published", published_at: "published_at", seo: "seo" };
const getVal = (row, k) => (COLUMN[k] ? row[COLUMN[k]] : row.data?.[k]);
const setVal = (row, k, v) => (COLUMN[k] ? { ...row, [COLUMN[k]]: v } : { ...row, data: { ...(row.data || {}), [k]: v } });

export default function CollectionManager({ collectionKey }) {
  const col = getCollection(collectionKey);
  const fields = Object.entries(col.fields || {}).filter(([key]) => collectionKey !== "news" || key !== "placement");
  const { isAdmin, role, session } = useAuth();
  const editorialOnly = collectionKey === "news" && !isAdmin && ["writer", "reviewer"].includes(role);
  const [items, setItems] = useState([]);
  const [editing, setEditing] = useState(null);
  const [status, setStatus] = useState("idle");
  const [saveError, setSaveError] = useState("");
  const [draftsOnly, setDraftsOnly] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [unpublishing, setUnpublishing] = useState(null);
  const [editorial, setEditorial] = useState(undefined);
  const rubrics = editorialSettings(editorial).rubrics;
  const news = collectionKey === "news";
  const wasPublished = items.some(({ id, published }) => id === editing?.id && published);
  const visibleItems = news && draftsOnly ? items.filter(({ published }) => !published) : items;

  useEffect(() => {
    if (collectionKey !== "news") return;
    let active = true;
    readSiteSettings(supabase).then((settings) => { if (active) setEditorial(settings.editorial ?? null); }).catch(() => {});
    return () => { active = false; };
  }, [collectionKey]);

  useEffect(() => { load(); }, [collectionKey]);
  async function load() { try { setItems(await listEntries(collectionKey)); } catch { setItems([]); } }
  const fileRef = useRef(null);
  const exportJSON = async () => download(`${collectionKey}.json`, await exportCollectionJSON(collectionKey));
  const exportCSV = async () => download(`${collectionKey}.csv`, toCSV(await listEntries(collectionKey)), "text/csv");
  const doImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { await importCollectionJSON(collectionKey, await file.text()); }
    catch (err) { alert(err.message); }
    finally {
      e.target.value = "";
      load();
      if (collectionKey === "news") await refreshHome();
    }
  };

  async function refreshHome(slug, previousSlug) {
    const refreshed = await revalidateHomeNews(session?.access_token, slug, previousSlug).catch(() => false);
    if (!refreshed) alert("Modification enregistrée, mais le rafraîchissement des caches éditoriaux a échoué. Ils se mettront à jour automatiquement.");
  }

  function openEditor(entry) {
    setStatus("idle");
    setSaveError("");
    setDraftSaved(false);
    setOfflineSaved(false);
    setEditing(entry);
  }

  async function save(publish = editing.published) {
    if (news && wasPublished && !publish) {
      if (!isAdmin || !confirm("Enregistrer les modifications et mettre l’article hors ligne ? Il redeviendra un brouillon ; la date sera définie à la nouvelle publication.")) return;
    }
    setSaveError("");
    setStatus("saving");
    let row = { ...editing, ...(news ? { published: Boolean(publish) } : {}) };
    if (news && !wasPublished && !row.published) {
      // Une adresse est réservée à la publication, sauf si elle est renseignée à la main.
      row.slug = editing.slug?.trim() || null;
    } else {
      for (const [k, f] of fields) {
        if (f.type === "slug" && !getVal(row, k)) row = setVal(row, k, slugify(getVal(row, f.from || "title") || ""));
      }
    }
    try {
      if (news && wasPublished && !row.published) row.published_at = null;
      if (news && row.published) {
        if (!row.title?.trim() || !row.slug?.trim()) throw new Error("Renseigne un titre et une adresse pour publier l’article.");
        if (!wasPublished) {
          row.published_at = newsPublishedAt(row.published_at);
          // Espaces, « : » et « # » saisis à la main casseraient les liens. Une adresse déjà publiée ne bouge pas.
          row.slug = slugify(row.slug) || slugify(row.title);
        }
      }
      const saved = await (news ? saveNewsEntryChecked(row) : saveEntry(row));
      setItems((current) => current.some(({ id }) => id === saved.id)
        ? current.map((item) => item.id === saved.id ? saved : item) : [saved, ...current]);
      if (news && (saved.published || wasPublished)) await refreshHome(saved.slug, items.find(({ id }) => id === saved.id)?.slug);
      setOfflineSaved(news && wasPublished && !saved.published);
      setDraftSaved(news && !wasPublished && !saved.published);
      setStatus("saved");
      setEditing(null);
      load();
    } catch (e) {
      setStatus("error");
      setSaveError(e.message || "Enregistrement impossible.");
    }
  }
  async function unpublish(it) {
    if (!isAdmin || !news || unpublishing || !confirm("Mettre cet article hors ligne ? Son contenu, ses médias et son adresse sont conservés. Une nouvelle date sera définie à la republication.")) return;
    setUnpublishing(it.id);
    setSaveError("");
    setDraftSaved(false);
    setOfflineSaved(false);
    try {
      const saved = await unpublishNewsEntryChecked(it);
      setItems((current) => current.map((item) => item.id === saved.id ? saved : item));
      setOfflineSaved(true);
      await refreshHome(it.slug);
    } catch (e) {
      setSaveError(e.message || "La mise hors ligne a échoué.");
    } finally { setUnpublishing(null); }
  }
  async function remove(it) {
    if (!confirm("Supprimer cette entrée ?")) return;
    await deleteEntry(it.id);
    if (collectionKey === "news" && it.published) await refreshHome(it.slug);
    load();
  }

  const Row = ({ it }) => (
    <div className="flex flex-wrap items-center gap-3 p-3">
      {col.ordered && <span className="cursor-move select-none text-muted" title="Glisser pour réordonner">⠿</span>}
      {it.cover_url && <img src={it.cover_url} alt="" className="h-10 w-14 rounded object-cover" />}
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{it.title || "(sans titre)"}</div>
        <div className="text-xs text-muted">{it.published ? "Publié" : "Brouillon"}{it.category ? ` · ${it.category}` : ""}</div>
      </div>
      {(!editorialOnly || (!it.published && (role === "reviewer" || it.created_by === session?.user?.id))) && <button disabled={Boolean(unpublishing)} onClick={() => openEditor({ ...it, images: it.images || [], data: it.data || {}, seo: it.seo || {} })} className="text-sm text-muted hover:text-content">{news && !it.published ? "Reprendre" : "Éditer"}</button>}
      {news && isAdmin && it.published && <button type="button" disabled={Boolean(unpublishing)} onClick={() => unpublish(it)} className="rounded border border-amber-400/40 px-2 py-1 text-sm font-semibold text-amber-400 disabled:opacity-50">{unpublishing === it.id ? "Retrait…" : "Mettre hors ligne"}</button>}
      {isAdmin && <button disabled={Boolean(unpublishing)} onClick={() => remove(it)} className="text-sm text-red-400">Suppr.</button>}
    </div>
  );

  if (editing) {
    return (
      <div>
        <div className={`mb-4 flex flex-wrap items-center justify-between gap-2 ${news ? "sticky top-14 z-20 bg-bg py-2 lg:top-0" : ""}`}>
          <h2 className="text-lg font-bold">{editing.id ? "Modifier" : "Nouveau"} — {col.labelSingular || col.label}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <SaveStatus status={status} />
            <button onClick={() => setEditing(null)} disabled={status === "saving"} className="text-sm text-muted">Annuler</button>
            {news && !wasPublished ? <>
              <button onClick={() => save(false)} disabled={status === "saving"} className="rounded border border-accent/50 px-3 py-1 text-sm font-bold text-content">Enregistrer le brouillon</button>
              {isAdmin && <button onClick={() => save(true)} disabled={status === "saving"} className="rounded bg-accent px-3 py-1 text-sm font-bold text-white">Publier maintenant</button>}
            </> : <>
              {news && isAdmin && wasPublished && <button type="button" onClick={() => save(false)} disabled={status === "saving"} className="rounded border border-amber-400/40 px-3 py-1 text-sm font-bold text-amber-400">Mettre hors ligne</button>}
              <button onClick={() => save()} disabled={status === "saving"} className="rounded bg-accent px-3 py-1 text-sm font-bold text-white">Enregistrer</button>
            </>}
          </div>
        </div>
        {saveError && <p role="alert" className="mb-3 text-sm text-red-400">{saveError}</p>}
        <div className="space-y-4" inert={status === "saving"}>
          {fields.filter(([key]) => {
            if (news && key === "published") return false;
            return key !== "published_at" || !editorialOnly;
          }).map(([key, field]) => {
            if (collectionKey === "news" && key === "category") {
              return <ArticleHomeTopic key={key} value={editing.category} onChange={(value) => setEditing((entry) => setVal(entry, key, value))} />;
            }
            const input = <FieldInput key={key} field={field} scope={col.key} uploadScope={editorialOnly ? "contributions" : "admin"} value={getVal(editing, key)} onChange={(value) => setEditing((entry) => setVal(entry, key, value))} />;
            return collectionKey === "news" && key === "title" ? <div key={key} className="space-y-3">
              {input}
              <ArticleClassificationFields entry={editing} rubrics={rubrics}
                onChange={(name, value) => setEditing((entry) => setVal(entry, name, value))}
                onCoverChange={(value) => setEditing((entry) => setVal(entry, "cover", value))} />
            </div> : input;
          })}
          {collectionKey === "news" && <>
            <ArticleEditorialFields entry={editing} rubrics={rubrics} uploadScope={editorialOnly ? "contributions" : "admin"} onChange={(key, value) => setEditing((entry) => setVal(entry, key, value))} />
            <ArticlePreview entry={editing} rubrics={rubrics} />
          </>}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-bold">{col.label}</h2>
        <div className="flex items-center gap-2">
          {isAdmin && <><button onClick={exportJSON} className="rounded border border-line/20 px-2 py-1 text-xs text-muted hover:text-content">Export JSON</button>
          <button onClick={exportCSV} className="rounded border border-line/20 px-2 py-1 text-xs text-muted hover:text-content">CSV</button>
          <button onClick={() => fileRef.current?.click()} className="rounded border border-line/20 px-2 py-1 text-xs text-muted hover:text-content">Import</button>
          <input ref={fileRef} type="file" accept="application/json" onChange={doImport} className="hidden" />
          </>}
          {(isAdmin || role === "writer") && <button disabled={Boolean(unpublishing)} onClick={() => openEditor({ collection: col.key, images: [], data: {}, seo: {}, published: false, position: 0 })} className="rounded bg-accent px-3 py-1 text-sm font-bold text-white">+ Nouveau</button>}
        </div>
      </div>
      {collectionKey === "news" && isAdmin && editorial !== undefined && <EditorialSettingsPanel value={editorial} entries={items} token={session?.access_token} onSaved={setEditorial} />}
      {news && <div className="mb-2 flex flex-wrap items-center gap-3">
        <button type="button" aria-pressed={draftsOnly} onClick={() => setDraftsOnly(!draftsOnly)} className={`rounded border px-3 py-1 text-sm font-bold ${draftsOnly ? "border-accent/50 text-content" : "border-line/20 text-muted"}`}>Brouillons</button>
        {draftSaved && <p role="status" className="text-sm text-muted">Brouillon enregistré.</p>}
        {offlineSaved && <p role="status" className="text-sm text-muted">Article mis hors ligne. Il est disponible dans les brouillons.</p>}
      </div>}
      {saveError && <p role="alert" className="mb-3 text-sm text-red-400">{saveError}</p>}
      <div className="divide-y divide-line/10 rounded-xl border border-line/10">
        {col.ordered
          ? <SortableList items={items} getId={(it) => it.id} onReorder={(next) => { setItems(next); reorderEntries(next.map((x) => x.id)); }}>{(it) => <Row it={it} />}</SortableList>
          : visibleItems.map((it) => <Row key={it.id} it={it} />)}
        {visibleItems.length === 0 && <div className="p-4 text-sm text-muted">{news && draftsOnly ? "Aucun brouillon." : "Aucune entrée pour l’instant."}</div>}
      </div>
    </div>
  );
}
