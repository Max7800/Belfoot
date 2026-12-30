// CRUD générique sur la table polymorphe `entries` (contenus éditoriaux).
import { supabase } from "./supabaseClient";
import { legacyNewsSlugPrefix } from "./editorialTaxonomy";
import { entryWritePayload } from "./entryWritePayload";
import { isDatabaseClosed, rescueEntry } from "./rescueArticles";

export async function listEntries(collection, { publishedOnly = false, order } = {}) {
  let q = supabase.from("entries").select("*").eq("collection", collection).is("deleted_at", null);
  if (publishedOnly) q = q.eq("published", true);
  q = order?.col
    ? q.order(order.col, { ascending: order.asc !== false, nullsFirst: false })
    : q.order("position", { ascending: true }).order("created_at", { ascending: false });
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

export async function getEntry(collection, slug) {
  return readEntry(collection, slug).catch(() => null);
}

// Distingue « absent » (null) d'une lecture en échec (erreur) : à utiliser dès que
// le résultat est gardé en mémoire.
export async function readEntry(collection, slug) {
  const { data, error, status } = await supabase.from("entries").select("*").eq("collection", collection).eq("slug", slug).is("deleted_at", null).maybeSingle();
  if (isDatabaseClosed({ error, status })) {
    const saved = await rescueEntry(collection, slug);
    if (saved) return saved;
  }
  if (error) throw new Error(`Lecture de l'article impossible : ${error.message || error.code}`);
  return data || null;
}

export async function findLegacyNewsSlug(value) {
  const prefix = legacyNewsSlugPrefix(value);
  if (!prefix) return null;
  const { data, error } = await supabase.from("entries").select("slug")
    .eq("collection", "news").eq("published", true).is("deleted_at", null)
    .like("slug", `${prefix}#%`).limit(2);
  if (error) throw new Error(`Recherche de l'article impossible : ${error.message || error.code}`);
  return data?.length === 1 ? data[0].slug : null;
}

export async function saveEntry(row) {
  const payload = { ...entryWritePayload(row), updated_at: new Date().toISOString() };
  const { data, error } = await supabase.from("entries").upsert(payload).select().single();
  if (error) throw error;
  return data;
}

// Ne pas écraser la relecture ou une autre modification enregistrée entre-temps.
export async function saveNewsEntryChecked(row) {
  if (!row?.id) return saveEntry(row);
  const { id, updated_at: previousUpdate, ...payload } = entryWritePayload(row);
  let query = supabase.from("entries").update({ ...payload, updated_at: new Date().toISOString() }).eq("id", id).eq("collection", "news");
  query = previousUpdate ? query.eq("updated_at", previousUpdate) : query.is("updated_at", null);
  const { data, error } = await query.select().maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("L’article a changé ou n’est plus accessible. Copie tes modifications puis recharge la page.");
  return data;
}

// Retrait réversible : aucune écriture du contenu ni de l'adresse publique.
export async function unpublishNewsEntryChecked(row) {
  if (!row?.id || !row.published) throw new Error("Cet article n’est pas publié.");
  let query = supabase.from("entries").update({ published: false, published_at: null, updated_at: new Date().toISOString() })
    .eq("id", row.id).eq("collection", "news").eq("published", true).is("deleted_at", null);
  query = row.updated_at ? query.eq("updated_at", row.updated_at) : query.is("updated_at", null);
  const { data, error } = await query.select().maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("L’article a changé ou n’est plus accessible. Recharge la page avant de réessayer.");
  return data;
}

export async function deleteEntry(id) {              // soft delete
  const { error } = await supabase.from("entries").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}
export async function restoreEntry(id) {
  const { error } = await supabase.from("entries").update({ deleted_at: null }).eq("id", id);
  if (error) throw error;
}
export async function hardDeleteEntry(id) {
  const { error } = await supabase.from("entries").delete().eq("id", id);
  if (error) throw error;
}

// Mapping champ déclaré -> colonne de `entries` (le reste va dans data jsonb).
export const COLUMN = { title: "title", slug: "slug", excerpt: "excerpt", body: "body", cover: "cover_url", images: "images", category: "category", published: "published", published_at: "published_at", seo: "seo" };

export function payloadToEntry(payload = {}, base = {}) {
  const row = { ...base, data: { ...(base.data || {}) } };
  for (const [k, v] of Object.entries(payload)) {
    if (COLUMN[k]) row[COLUMN[k]] = v; else row.data[k] = v;
  }
  return row;
}

export async function reorderEntries(orderedIds) {
  const results = await Promise.all(orderedIds.map((id, i) => supabase.from("entries").update({ position: i }).eq("id", id)));
  const failure = results.find((result) => result.error);
  if (failure) throw failure.error;
}
