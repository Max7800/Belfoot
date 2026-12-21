// Passage dédié existant, jamais d'appel au fournisseur. Une réservation SQL
// atomique consomme un crédit AVANT l'éventuel recalcul : 4 essais au plus,
// même en cas de timeout. Aucun nouveau cron.
const RESERVE_TIMEOUT_MS = 1500;
const RPC_TIMEOUT_MS = 6000;
const MIN_REMAINING_MS = RESERVE_TIMEOUT_MS + RPC_TIMEOUT_MS + 2000;
const STATUSES = new Set(["empty", "busy", "processed", "retry", "paused"]);
const STOP_STATUSES = new Set(["retry", "error", "paused"]);
const IDLE_WAIT_MS = 60 * 60000;

export function finalMatchPilotEnabled(settings, now = Date.now()) {
  const until = settings?.football_final_match_queue_pilot_until;
  if (settings?.football_final_match_queue_enabled !== true || !until || !(Date.parse(until) > now)) return false;
  const previous = settings?.football_match_details_last?.projectionPilot;
  if (previous?.until !== until) return true;
  if (STOP_STATUSES.has(previous.status) || previous.remaining === 0) return false;
  if (["empty", "busy"].includes(previous.status) && now - Date.parse(previous.checkedAt) < IDLE_WAIT_MS) return false;
  return true;
}

export async function drainFinalMatchQueue(db, { enabled = false, deadline = 0 } = {}) {
  if (!enabled) return null;
  if (deadline - Date.now() < MIN_REMAINING_MS) return { status: "deferred" };
  try {
    const { data: reservation, error: reserveError } = await db.rpc("reserve_final_match_season_pilot").abortSignal(AbortSignal.timeout(RESERVE_TIMEOUT_MS));
    if (reserveError) return { status: "error" };
    if (["empty", "busy", "paused"].includes(reservation?.status)) return { status: reservation.status };
    if (reservation?.status !== "reserved" || typeof reservation.ticket !== "string" ||
      !Number.isInteger(reservation.remaining) || reservation.remaining < 0 || reservation.remaining > 3) return { status: "error" };
    // Ne jamais recommencer un ticket : même un timeout consomme la réservation.
    const { remaining } = reservation;
    if (deadline - Date.now() < RPC_TIMEOUT_MS + 2000) return { status: "deferred", remaining };
    const { data, error } = await db.rpc("drain_final_match_season_pilot", { ticket: reservation.ticket }).abortSignal(AbortSignal.timeout(RPC_TIMEOUT_MS));
    if (error || !STATUSES.has(data?.status)) return { status: "error" };
    return data.status === "processed" ? { status: "processed", changed: Number(data.changed) || 0, remaining } : { status: data.status, remaining };
  } catch {
    // Le signal reste dans la file et le pipeline de détail reste autonome.
    return { status: "error" };
  }
}
