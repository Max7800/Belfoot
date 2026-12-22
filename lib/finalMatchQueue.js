// Passage dédié existant, jamais d'appel au fournisseur. Une réservation SQL
// atomique consomme un crédit AVANT l'éventuel recalcul, même en cas de
// timeout. Plafond aligné sur la contrainte SQL du pilote. Aucun nouveau cron.
const MAX_ATTEMPTS = 400;
const RESERVE_TIMEOUT_MS = 1500;
const RPC_TIMEOUT_MS = 6000;
const MIN_REMAINING_MS = RESERVE_TIMEOUT_MS + RPC_TIMEOUT_MS + 2000;
const STATUSES = new Set(["empty", "busy", "processed", "retry", "paused"]);
const STOP_STATUSES = new Set(["retry", "error", "paused"]);
const IDLE_WAIT_MS = 60 * 60000;
const MAX_PILOT_OUTCOMES = 12;
const stopped = outcome => STOP_STATUSES.has(outcome?.status) || outcome?.remaining === 0;

export function finalMatchPilotEnabled(settings, now = Date.now()) {
  const until = settings?.football_final_match_queue_pilot_until;
  if (settings?.football_final_match_queue_enabled !== true || !until || !(Date.parse(until) > now)) return false;
  const previous = settings?.football_match_details_last?.projectionPilot;
  if (previous?.until !== until) return true;
  if (stopped(previous) || (Array.isArray(previous.outcomes) && previous.outcomes.some(stopped))) return false;
  if (["empty", "busy"].includes(previous.status) && now - Date.parse(previous.checkedAt) < IDLE_WAIT_MS) return false;
  return true;
}

// Historique borné de la fenêtre autorisée : durée murale (pas du Fluid CPU),
// statut, lignes modifiées et crédit connu. Aucun appel ni écriture additionnels.
// La fonction est appelée sur les réglages relus lors du CAS, pas le snapshot
// du début du cron. Une ancienne fenêtre ne peut pas écraser la nouvelle.
export function recordFinalMatchPilot(settings, { until, projection, checkedAt, elapsedMs }) {
  const previous = settings?.football_match_details_last?.projectionPilot;
  if (!projection || !until || settings?.football_final_match_queue_pilot_until !== until) return previous;
  const sameWindow = previous?.until === until;
  const outcome = {
    checkedAt, status: projection.status,
    elapsedMs: Math.max(0, Math.round(elapsedMs)),
    ...(Number.isInteger(projection.remaining) ? { remaining: projection.remaining } : {}),
    ...(Number.isInteger(projection.changed) ? { changed: projection.changed } : {}),
  };
  const history = sameWindow && Array.isArray(previous.outcomes) ? previous.outcomes : [];
  // Les passages sans travail restent visibles dans le dernier statut, mais
  // ne chassent jamais les résultats des réservations de l’historique.
  const record = Number.isInteger(projection.remaining) || stopped(projection);
  const outcomes = (record ? [...history, outcome] : [...history])
    .sort((a, b) => Date.parse(a.checkedAt) - Date.parse(b.checkedAt))
    .slice(-MAX_PILOT_OUTCOMES);
  const latest = sameWindow && Date.parse(previous.checkedAt) > Date.parse(checkedAt) ? previous : outcome;
  return { ...latest, until, outcomes };
}

export async function drainFinalMatchQueue(db, { enabled = false, deadline = 0 } = {}) {
  if (!enabled) return null;
  if (deadline - Date.now() < MIN_REMAINING_MS) return { status: "deferred" };
  let remaining;
  const failure = () => ({ status: "error", ...(Number.isInteger(remaining) ? { remaining } : {}) });
  try {
    const { data: reservation, error: reserveError } = await db.rpc("reserve_final_match_season_pilot").abortSignal(AbortSignal.timeout(RESERVE_TIMEOUT_MS));
    if (reserveError) return { status: "error" };
    if (["empty", "busy", "paused"].includes(reservation?.status)) return { status: reservation.status };
    if (reservation?.status !== "reserved" || typeof reservation.ticket !== "string" ||
      !Number.isInteger(reservation.remaining) || reservation.remaining < 0 || reservation.remaining >= MAX_ATTEMPTS) return { status: "error" };
    // Ne jamais recommencer un ticket : même un timeout consomme la réservation.
    remaining = reservation.remaining;
    if (deadline - Date.now() < RPC_TIMEOUT_MS + 2000) return { status: "deferred", remaining };
    const { data, error } = await db.rpc("drain_final_match_season_pilot", { ticket: reservation.ticket }).abortSignal(AbortSignal.timeout(RPC_TIMEOUT_MS));
    if (error || !STATUSES.has(data?.status)) return failure();
    return data.status === "processed" ? { status: "processed", changed: Number(data.changed) || 0, remaining } : { status: data.status, remaining };
  } catch {
    // Le signal reste dans la file et le pipeline de détail reste autonome.
    return failure();
  }
}
