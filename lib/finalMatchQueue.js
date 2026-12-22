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
// Mode permanent : jusqu'à trois matchs par passage. Un échec n'arrête plus rien
// ici ; Postgres écarte le match fautif et se met seul en pause si besoin.
export const PERMANENT_PILOT = "permanent";
const PERMANENT_BATCH = 3;
const PERMANENT_WAIT = new Set(["paused", "error"]);
const MAX_PILOT_OUTCOMES = 12;
const stopped = outcome => STOP_STATUSES.has(outcome?.status) || outcome?.remaining === 0;

export function finalMatchPilotEnabled(settings, now = Date.now()) {
  const until = settings?.football_final_match_queue_pilot_until;
  const previous = settings?.football_match_details_last?.projectionPilot;
  if (settings?.football_final_match_queue_enabled === true && until === PERMANENT_PILOT) {
    return !(previous?.until === until && PERMANENT_WAIT.has(previous.status) && now - Date.parse(previous.checkedAt) < IDLE_WAIT_MS);
  }
  if (settings?.football_final_match_queue_enabled !== true || !until || !(Date.parse(until) > now)) return false;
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
    ...(Number.isInteger(projection.matches) ? { matches: projection.matches } : {}),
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

export const finalMatchBatch = (settings) => (settings?.football_final_match_queue_pilot_until === PERMANENT_PILOT ? PERMANENT_BATCH : 1);

// File vide : Postgres cherche une fois par jour un match récent oublié, puis
// contrôle un lot de cumuls publiés. Facultatif : un échec est ignoré et retenté
// au prochain passage vide.
async function checkProjections(db, deadline = 0) {
  for (const name of ["queue_missed_final_match_floors", "verify_final_projections"]) {
    if (deadline - Date.now() < RPC_TIMEOUT_MS + 2000) return;
    try { await db.rpc(name).abortSignal(AbortSignal.timeout(RPC_TIMEOUT_MS)); } catch { /* filet de sécurité */ }
  }
}

// Plusieurs matchs par passage tant que tout réussit et que le temps suffit. Le
// bilan garde le dernier état utile : une file vidée après un calcul reste « processed ».
export async function drainFinalMatchBatch(db, { batch = 1, ...options } = {}) {
  if (!(batch > 1)) return drainFinalMatchQueue(db, options);
  let total = null;
  for (let step = 0; step < batch; step++) {
    const outcome = await drainFinalMatchQueue(db, options);
    if (outcome?.status !== "processed") {
      if (outcome?.status === "empty") await checkProjections(db, options.deadline);
      if (!total) return outcome;
      return ["retry", "error"].includes(outcome?.status) ? { ...total, ...outcome } : total;
    }
    total = { ...outcome, changed: (total?.changed || 0) + outcome.changed, matches: (total?.matches || 0) + 1 };
  }
  return total;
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
