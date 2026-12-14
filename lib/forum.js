import { supabase } from "./supabaseClient";

export function visibleForumTopics(columns, db = supabase, postColumns = "id") {
  return db.from("forum_topics").select(`${columns},forum_posts!inner(${postColumns})`)
    .is("forum_posts.deleted_at", null).limit(1, { referencedTable: "forum_posts" });
}

export function forumWelcomeTopic(db = supabase) {
  return visibleForumTopics("id,title,forum_categories!inner(slug)", db, "body")
    .eq("forum_categories.slug", "bienvenue")
    .order("pinned", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: true })
    .order("id")
    .order("created_at", { referencedTable: "forum_posts", ascending: true })
    .order("id", { referencedTable: "forum_posts" })
    .limit(1).maybeSingle();
}

export function forumWelcomeExcerpt(body = "") {
  const opening = body.split("\n").map(line => line.trim())
    .find(line => line.length > 35 && !/^(?:#|>|[-*] |\d+\. )/.test(line));
  const text = (opening || "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*_`]/g, "").trim();
  return text.length > 200 ? text.slice(0, 200).replace(/\s+\S*$/, "") + "…" : text;
}

export function forumDescriptionParagraphs(value) {
  return (value || "").trim().split(/\n\s*\n/).filter(Boolean);
}

// Sujet lié à une entité (match/article/joueur/club) via ref_type + ref_id.
export async function getRefTopic(refType, refId) {
  if (!refType || !refId) return null;
  const { data } = await supabase.from("forum_topics").select("id").eq("ref_type", refType).eq("ref_id", refId).maybeSingle();
  return data?.id || null;
}

// Crée le sujet lié (réservé membre connecté via RLS author = auth.uid()).
export async function startRefTopic({ refType, refId, title, userId, categorySlug, firstMessage }) {
  const { data: prof } = await supabase.from("profiles").select("username").eq("id", userId).maybeSingle();
  const author_name = prof?.username || "Membre";
  let categoryId = null;
  if (categorySlug) {
    const { data: cat } = await supabase.from("forum_categories").select("id").eq("slug", categorySlug).maybeSingle();
    categoryId = cat?.id || null;
  }
  const { data: topic, error } = await supabase.from("forum_topics")
    .insert({ category_id: categoryId, author: userId, title, author_name, ref_type: refType, ref_id: refId })
    .select("id").single();
  if (error) throw error;
  if (firstMessage) await supabase.from("forum_posts").insert({ topic_id: topic.id, author: userId, body: firstMessage, author_name });
  return topic.id;
}
