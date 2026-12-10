// Journaliser le plan avant toute écriture, puis les liens effectivement posés.
// Un échec du second journal ne peut pas annuler les écritures déjà effectuées.
export async function applyRelinkJournaled(db, { actor, target, competitionId, afterId, planned, operationId }, apply) {
  if (!planned.length) return { applied: [], auditWarning: null };
  const performances = target === "performances";
  const action = performances ? "football.relink.match_player_stats" : "football.relink.match_clubs";
  const table = performances ? "match_player_stats" : "matches";
  const common = { actor, target_table: table };
  const { error: planError } = await db.from("audit_log").insert({ ...common, action, meta: { operation_id: operationId, competition_id: competitionId || null, after_id: afterId || null, planned_links: planned } });
  if (planError) throw new Error(`Journal non écrit, aucun lien posé : ${planError.message}`);
  const applied = await apply(db, planned);
  try {
    const { error } = await db.from("audit_log").insert({ ...common, action: `${action}.result`, meta: { operation_id: operationId, applied_links: applied } });
    if (error) throw error;
    return { applied, auditWarning: null };
  } catch (error) {
    return { applied, auditWarning: `Liens appliqués, mais journal du résultat indisponible : ${error?.message || "erreur inconnue"}. Le plan initial reste journalisé.` };
  }
}
