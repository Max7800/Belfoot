// Consommateur du passage dédié existant. Une seule RPC Supabase, aucun appel
// au fournisseur. Désactivé tant que la migration et l'observation ne sont pas
// validées. Le calcul secondaire ne peut pas faire échouer le cron de détails.
const RPC_TIMEOUT_MS = 6000;
const MIN_REMAINING_MS = RPC_TIMEOUT_MS + 2000;
const STATUSES = new Set(["empty", "busy", "processed", "retry"]);

export async function drainFinalMatchQueue(db, { enabled = false, deadline = 0 } = {}) {
  if (!enabled) return null;
  if (deadline - Date.now() < MIN_REMAINING_MS) return { status: "deferred" };
  try {
    const { data, error } = await db.rpc("drain_final_match_season_queue").abortSignal(AbortSignal.timeout(RPC_TIMEOUT_MS));
    if (error || !STATUSES.has(data?.status)) return { status: "error" };
    return data.status === "processed" ? { status: "processed", changed: Number(data.changed) || 0 } : { status: data.status };
  } catch {
    // Le signal reste dans la file et le pipeline de détail reste autonome.
    return { status: "error" };
  }
}
