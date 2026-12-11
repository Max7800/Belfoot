// Vérifier les lignes effectivement modifiées : une politique RLS peut refuser
// une écriture sans renvoyer d'erreur. Ne jamais fermer un signalement après
// une suppression de message qui n'a pas été confirmée par la base.
async function updateOne(db, table, id, patch, configure = (query) => query) {
  const { data, error } = await configure(db.from(table).update(patch).eq("id", id)).select("id");
  if (error) throw new Error(error.message || "Écriture impossible.");
  if (!data?.length) throw new Error("Aucune ligne modifiée : droits insuffisants ou élément déjà modifié.");
}

export async function resolveReport(db, report, status) {
  if (!report?.id || !["resolved", "dismissed"].includes(status)) throw new Error("Signalement ou action invalide.");
  await updateOne(db, "reports", report.id, { status }, (query) => query.eq("status", "open"));
}

export async function removeReportedPost(db, report, now = new Date()) {
  if (!report?.id || report.target_type !== "forum_post" || !report.target_id) throw new Error("Message signalé invalide.");
  await updateOne(db, "forum_posts", report.target_id, { deleted_at: now.toISOString() }, (query) => query.is("deleted_at", null));
  try { await resolveReport(db, report, "resolved"); }
  catch (error) { throw new Error(`Le message a été supprimé, mais le signalement n'a pas été clôturé : ${error.message}`); }
}
