// Partie du forum sans client Supabase : utilisable par les métadonnées des
// pages, y compris quand le site n'est pas configuré.
export function visibleTopicsQuery(db, columns, postColumns = "id") {
  return db.from("forum_topics").select(`${columns},forum_posts!inner(${postColumns})`)
    .is("forum_posts.deleted_at", null).limit(1, { referencedTable: "forum_posts" });
}

export function forumDescriptionParagraphs(value) {
  return (value || "").trim().split(/\n\s*\n/).filter(Boolean);
}
