"use client";
import { useEffect, useRef, useState } from "react";
import { getCollection } from "@/config/collections";
import { listEntries, saveEntry, saveNewsEntryChecked, deleteEntry, reorderEntries } from "@/lib/entries";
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
  const [editorial, setEditorial] = useState(undefined);
  const rubrics = editorialSettings(editorial).rubrics;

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

  async function refreshHome() {
    const refreshed = await revalidateHomeNews(session?.access_token).catch(() => false);
    if (!refreshed) alert("Le rafraîchissement de l’accueil a échoué. Le cache se mettra à jour automatiquement.");
  }

  async function save() {
    setStatus("saving");
    let row = { ...editing };
    for (const [k, f] of fields) {
      if (f.type === "slug" && !getVal(row, k)) row = setVal(row, k, slugify(getVal(row, f.from || "title") || ""));
    }
    const wasPublished = items.find(({ id }) => id === row.id)?.published;
    if (collectionKey === "news" && row.published && !wasPublished) {
      row.published_at = newsPublishedAt(row.published_at);
    }
    try {
      const saved = await (collectionKey === "news" ? saveNewsEntryChecked(row) : saveEntry(row));
      if (collectionKey === "news" && (saved.published || wasPublished)) await refreshHome();
      setStatus("saved"); setEditing(null); load();
    }
    catch (e) { setStatus("error"); alert(e.message); }
    setTimeout(() => setStatus("idle"), 2000);
  }
  async function remove(it) {
    if (!confirm("Supprimer cette entrée ?")) return;
    await deleteEntry(it.id);
    if (collectionKey === "news" && it.published) await refreshHome();
    load();
  }

  const Row = ({ it }) => (
    <div className="flex items-center gap-3 p-3">
      {col.ordered && <span className="cursor-move select-none text-muted" title="Glisser pour réordonner">⠿</span>}
      {it.cover_url && <img src={it.cover_url} alt="" className="h-10 w-14 rounded object-cover" />}
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{it.title || "(sans titre)"}</div>
        <div className="text-xs text-muted">{it.published ? "Publié" : "Brouillon"}{it.category ? ` · ${it.category}` : ""}</div>
      </div>
      {(!editorialOnly || (!it.published && (role === "reviewer" || it.created_by === session?.user?.id))) && <button onClick={() => setEditing({ ...it, images: it.images || [], data: it.data || {}, seo: it.seo || {} })} className="text-sm text-muted hover:text-content">Éditer</button>}
      {isAdmin && <button onClick={() => remove(it)} className="text-sm text-red-400">Suppr.</button>}
    </div>
  );

  if (editing) {
    return (
      <div>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{editing.id ? "Modifier" : "Nouveau"} — {col.labelSingular || col.label}</h2>
          <div className="flex items-center gap-3">
            <SaveStatus status={status} />
            <button onClick={() => setEditing(null)} className="text-sm text-muted">Annuler</button>
            <button onClick={save} disabled={status === "saving"} className="rounded bg-accent px-3 py-1 text-sm font-bold text-white">Enregistrer</button>
          </div>
        </div>
        <div className="space-y-4">
          {fields.filter(([key]) => !editorialOnly || !["published", "published_at"].includes(key)).map(([key, field]) => {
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
            <ArticleEditorialFields entry={editing} rubrics={rubrics} onChange={(key, value) => setEditing((entry) => setVal(entry, key, value))} />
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
          {(isAdmin || role === "writer") && <button onClick={() => setEditing({ collection: col.key, images: [], data: {}, seo: {}, published: false, position: 0 })} className="rounded bg-accent px-3 py-1 text-sm font-bold text-white">+ Nouveau</button>}
        </div>
      </div>
      {collectionKey === "news" && isAdmin && editorial !== undefined && <EditorialSettingsPanel value={editorial} entries={items} token={session?.access_token} onSaved={setEditorial} />}
      <div className="divide-y divide-line/10 rounded-xl border border-line/10">
        {col.ordered
          ? <SortableList items={items} getId={(it) => it.id} onReorder={(next) => { setItems(next); reorderEntries(next.map((x) => x.id)); }}>{(it) => <Row it={it} />}</SortableList>
          : items.map((it) => <Row key={it.id} it={it} />)}
        {items.length === 0 && <div className="p-4 text-sm text-muted">Aucune entrée pour l'instant.</div>}
      </div>
    </div>
  );
}
