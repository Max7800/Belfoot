import { randomUUID } from "node:crypto";
import { EXTRA_HISTORY_TARGETS, JPL_HISTORY_TARGET } from "./divisionHistoryTargets";
import { updateSiteSettings } from "./siteSettings";
import { rosterRefreshDue } from "./jplHistory";
import { refreshSeasonFor } from "./competitionRefresh";
import { historyMustWaitForLive } from "./historyLiveWindow";

const CATCHUP_INTERVAL = 2 * 60 * 1000;
const RETRY_INTERVAL = 20 * 60 * 1000;
const MAINTENANCE_INTERVAL = 60 * 60 * 1000;
const LEASE = 2 * 60 * 1000;

function safeError(error) {
  let message = String(error?.message || error || "Erreur inconnue");
  for (const secret of [process.env.APIFOOTBALL_KEY, process.env.CRON_SECRET, process.env.JOBS_SECRET]) if (secret) message = message.replaceAll(secret, "[masqué]");
  return message.replace(/https?:\/\/\S+/gi, "[adresse masquée]").slice(0, 250);
}

function due(state, now) {
  const started = Date.parse(state?.running?.at || "");
  if (Number.isFinite(started) && now - started < LEASE) return false;
  const last = Date.parse(state?.at || "");
  // caughtUpAt est un souvenir d'un cycle antérieur, pas la fin du cycle
  // courant : une nouvelle pagination doit pouvoir avancer à chaque passage.
  const interval = state?.ok === false || state?.deferred || state?.waitForLease ? RETRY_INTERVAL : state?.complete ? MAINTENANCE_INTERVAL : CATCHUP_INTERVAL;
  return !Number.isFinite(last) || now - last >= interval;
}

const enabled = (settings, target) => target.explicitEnable ? settings[target.enabledKey] === true : settings[target.enabledKey] !== false;

// Appelé uniquement lorsque le cron de reprise n'a pas de pipeline prioritaire.
// Le bail dans site_settings évite deux passages simultanés sur une même cible.
export async function runExtraDivisionHistory(db, runJob, now = Date.now(), onlyTarget = null) {
  const { data: row, error } = await db.from("site_settings").select("data").eq("id", 1).maybeSingle();
  if (error) throw error;
  const settings = row?.data || {};
  const targets = [JPL_HISTORY_TARGET, ...EXTRA_HISTORY_TARGETS];
  const target = targets.filter((item) => (!onlyTarget || item.externalId === onlyTarget) && enabled(settings, item) && due(settings[item.stateKey], now))
    .sort((a, b) => (Date.parse(settings[a.stateKey]?.at || "") || 0) - (Date.parse(settings[b.stateKey]?.at || "") || 0))[0];
  if (!target) return null;
  const token = randomUUID();
  const claimed = await updateSiteSettings(db, (current) => {
    const globalStarted = Date.parse(current.football_history_scheduler_lock?.at || "");
    if ((Number.isFinite(globalStarted) && now - globalStarted < LEASE) || !enabled(current, target) || !due(current[target.stateKey], now)) return null;
    return { football_history_scheduler_lock: { token, at: new Date(now).toISOString() }, [target.stateKey]: { ...(current[target.stateKey] || {}), running: { token, at: new Date(now).toISOString() } } };
  });
  if (!claimed) return null;
  const { running: _claimedLease, ...previous } = claimed[target.stateKey] || {};
  let next;
  try {
    if (await historyMustWaitForLive(db, claimed, now)) {
      next = { ...previous, at: new Date().toISOString(), ok: true, deferred: true, detail: "Historiques reportés : priorité aux matchs dans la fenêtre du direct." };
    } else {
      const competitions = await db.from("competitions").select("id,name,provider,external_id,public_visible").eq("provider", "apifootball").eq("external_id", target.externalId);
      if (competitions.error) throw competitions.error;
      const visible = (competitions.data || []).filter((item) => item.public_visible !== false);
      if (visible.length !== 1) throw new Error(`${target.label} introuvable ou ambiguë (${visible.length} compétition(s) visibles).`);
      const seasons = await db.from("seasons").select("*").eq("competition_id", visible[0].id);
      if (seasons.error) throw seasons.error;
      const season = refreshSeasonFor(seasons.data || []);
      if (!season) throw new Error("Aucune saison publique trouvée.");
      const old = !previous.season || previous.season === season.label ? { ...previous, ...(previous.complete && !previous.caughtUpAt ? { caughtUpAt: previous.at } : {}) } : {};
      const legacyRoster = target.explicitEnable && claimed.football_jpl_roster_state?.season === season.label ? claimed.football_jpl_roster_state : {};
      const quotaResult = await db.from("job_runs").select("quota_remaining,finished_at").not("quota_remaining", "is", null).not("finished_at", "is", null).order("finished_at", { ascending: false }).limit(1).maybeSingle();
      if (quotaResult.error) throw quotaResult.error;
      const quota = quotaResult.data?.quota_remaining;
      const quotaAge = Date.now() - Date.parse(quotaResult.data?.finished_at || "");
      const fresh = Number.isFinite(quota) && Number.isFinite(quotaAge) && quotaAge >= 0 && quotaAge <= 30 * 60000;
      if (fresh && quota < 1520) {
        next = { ...old, at: new Date().toISOString(), ok: true, complete: false, deferred: true, detail: "Historiques reportés : quota quotidien proche du seuil de sécurité." };
      } else {
        const roster = old.roster || legacyRoster;
        // Pour la C1, terminer d'abord les historiques du cycle en cours avant
        // de relancer un effectif déjà relevé. Une découverte initiale reste possible.
        const c1HistoryFirst = target.externalId === "2" && Boolean(roster.completedAt) && !old.historyDone && !old.complete;
        const refreshRoster = fresh && !c1HistoryFirst && rosterRefreshDue(roster, now) && (old.historyDone || old.lastAction !== "squads");
        if (refreshRoster) {
          const index = Number(roster.clubIndex) || 0;
          const result = await runJob("football.squads", { db, competitionId: visible[0].id, season: season.label, clubBatchSize: 1, requestLimit: 4, providerTimeoutMs: 8000, resumeState: { competitionIndex: 0, clubIndex: index }, apifootballKey: process.env.APIFOOTBALL_KEY });
          if (!result.complete && !(Number(result.progress?.current) > index)) throw new Error("Le lot d'effectif n'a pas avancé.");
          const updated = result.complete ? { clubIndex: 0, completedAt: new Date().toISOString() } : { clubIndex: Number(result.progress.current) };
          next = { ...old, at: new Date().toISOString(), season: season.label, ok: true, complete: false, deferred: false, waitForLease: false, lastAction: "squads", ...(result.complete ? { historyDone: false, historyPage: {} } : {}), roster: updated, detail: `Vérification des effectifs : ${result.detail || "lot traité"}` };
        } else {
          // La préparation (verrous, matchs, quota, pages) consomme une partie
          // du budget. Garder une marge avant la limite Vercel de 60 s tout en
          // évitant qu'un lot expire avant son premier appel.
          const result = await runJob("football.division-history", { db, competitionId: visible[0].id, season: season.label, requestLimit: fresh ? 20 : 1, deadline: now + 40000, providerTimeoutMs: 6000, historyPage: old.historyPage || {}, apifootballKey: process.env.APIFOOTBALL_KEY });
          const rosterReady = Boolean(roster.completedAt) && !Number(roster.clubIndex);
          const complete = result.complete && rosterReady;
          next = { ...old, at: new Date().toISOString(), season: season.label, ok: true, complete, ...(complete && !old.caughtUpAt ? { caughtUpAt: new Date().toISOString() } : {}), deferred: false, waitForLease: Boolean(result.meta?.waitForLease), lastAction: "history", historyDone: result.complete, historyPage: result.complete ? {} : (result.meta?.historyPage || old.historyPage || {}), progress: result.progress, requests: result.requests, roster, detail: `${result.detail || ""}${rosterReady ? "" : " · vérification des effectifs en cours"}` };
        }
      }
    }
  } catch (error) {
    next = { ...previous, at: new Date().toISOString(), ok: false, complete: false, detail: safeError(error) };
  }
  delete next.running;
  await updateSiteSettings(db, (current) => current[target.stateKey]?.running?.token === token && current.football_history_scheduler_lock?.token === token ? { [target.stateKey]: next, football_history_scheduler_lock: null } : null);
  return { competition: target.label, ...next };
}
