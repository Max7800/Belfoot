import { runJob } from "@/lib/jobs";
import { getAdmin } from "@/lib/supabaseAdmin";
import { assertImportTargetAllowed } from "@/lib/importPlan";
import { JOB_CATALOG } from "@/lib/jobCatalog";
import { DRAW_REFRESH_HOURS, REFRESH_TIME_BUDGET_MS, awaitingNextKnockoutRound, refreshTargets, refreshPriority, liveResultsFirst, statsDeferralStreak } from "@/lib/competitionRefresh";
import { coachRefreshCandidate, rolloverEligibleCompetitions, rolloverCandidate, watchedCompetitionIds } from "@/lib/campaignRollover";
import { updateSiteSettings } from "@/lib/siteSettings";
import { readImportPlan, readSettingsKeys } from "@/lib/settingsKeys";
import { drainFinalMatchBatch, finalMatchBatch, finalMatchPilotEnabled, recordFinalMatchPilot } from "@/lib/finalMatchQueue";
import { readAll } from "@/lib/readAll";
import { confirmedCompletedSquadCycle, EUROPEAN_MAIN_SWEEP_INTERVAL_MS, europeanCorrectedClubs, europeanResultSnapshot, optimizeEuropeanDetails } from "@/modules/football/europeDetailScope";

// Renouvellement des campagnes (après les résultats, avant les statistiques) :
// une compétition au plus par passage,
// une vérification par jour et par compétition, et seulement s'il reste de quoi
// finir une synchro avant la coupure à 60 s.
const ROLLOVER_START_BEFORE_MS = 25000;
const ROLLOVER_CALLS = 6;
// Entraîneurs (après les statistiques) : un lot de clubs par passage, une
// vérification par semaine et par compétition de clubs.
const COACH_CLUB_BATCH = 4;
// Détails d'après-match (compositions, statistiques joueurs et collectives,
// faits) : jusqu'ici importés seulement à la main — plus rien depuis début
// octobre 2026 sur toutes les compétitions. Un lot = un match détaillé
// (~3 appels) + ses faits ; pas de nouveau lot au-delà de 25 s.
const DETAIL_STEPS = 6;
const DETAIL_START_BEFORE_MS = 20000;
// Placé après les statistiques : au moins un lot par passage s’il reste du temps.
const DETAIL_FIRST_START_BEFORE_MS = 24000;
const DETAIL_CALLS = 4;
const EVENTS_PER_STEP = 2;
// Une passe de réparation des liens existants, même si les détails étaient
// déjà marqués complets par une version antérieure.
const DETAIL_RELINK_VERSION = 2;
// Passage dédié (?pass=details, programmé à part 10 min après le passage
// principal) : un match par lot et un seul lot par passage principal ne
// suffisaient pas (≈ 3 matchs par heure, retard jamais résorbé, 28/10/2026).
// Le passage dédié a la fonction entière pour lui ; tant qu'il tourne, le
// passage principal lui laisse les détails et rend ce temps aux Belges à l'étranger.
const DEDICATED_DETAIL_STEPS = 12;
// Lot ≈ 10 s depuis les écritures groupées (5,7 à 7,6 s de compositions, 28/10/2026,
// contre 11 à 23 s avant) : un lot lancé à 40 s finit vers 50 s, sous la coupure à 60 s.
const DEDICATED_DETAIL_START_BEFORE_MS = 40000;
const DEDICATED_DETAIL_FRESH_MS = 45 * 60000;
// Belges à l'étranger (programme, feuilles de match, balayage) : après les
// détails, un passage borné à 12 appels, démarré au plus tard à 32 s, arrêté à 48 s.
const ABROAD_START_BEFORE_MS = 32000;
const ABROAD_DEADLINE_MS = 48000;
// Programme 1, quatre feuilles 16, balayage 3. Atteint seulement si des feuilles attendent.
const ABROAD_CALLS = 20;
// Démarrage réel au plus tard, contrôles compris : au-delà, la tâche est rendue
// au passage suivant plutôt que coupée à 60 s (résultats et statistiques : 14 s
// dans 95 % des cas ; entraîneurs : 7 s).
const JOB_START_LIMIT_MS = 40000;
const ABROAD_START_LIMIT_MS = 36000;
const COACH_START_LIMIT_MS = 46000;
const tooLate = (error) => error?.code === "JOB_TOO_LATE";

function safeDetailError(error) {
  let text = String(error?.message || error || "Erreur inconnue");
  for (const name of ["APIFOOTBALL_KEY", "SUPABASE_SERVICE_ROLE_KEY", "JOBS_SECRET", "CRON_SECRET"]) {
    const secret = process.env[name];
    if (secret) text = text.split(secret).join("[masqué]");
  }
  return text.replace(/(bearer\s+)[^\s,;]+/gi, "$1[masqué]")
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, "$1[masqué]@")
    .replace(/((?:api[_-]?key|token|authorization|x-apisports-key|service[_-]?role)["']?\s*[=:]\s*["']?)[^\s,"'}&;]+/gi, "$1[masqué]")
    .slice(0, 300);
}

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Rafraîchit automatiquement TOUTES les compétitions visibles (clubs et
// sélections), chacune sur sa saison publique (lib/competitionRefresh.js). Deux passages :
//  1) RÉSULTATS/CLASSEMENTS (football.sync) — fenêtre de match intelligente : ~1×/jour au
//     repos, plus souvent les jours de match. Le classement se recalcule depuis les matchs.
//  2) STATS JOUEURS / buteurs-passeurs (football.squads) — « après chaque jour de match » :
//     une compétition n'est rafraîchie que si elle a eu un match terminé depuis son dernier
//     refresh stats. Lourd (par club) → lot borné + reprise sur plusieurs ticks.
//     Réservé aux compétitions de clubs, et seulement si le plan d'import l'autorise.
// Les scores minute par minute restent gérés par live-window. Tout respecte le plan d'import
// (une compétition/saison non autorisée est écartée AVANT tout lancement, sans appel API).
const DEFAULTS = {
  window_before_hours: 36,
  window_after_hours: 6,
  refresh_window_hours: 6,
  refresh_idle_hours: 20,
  max_competitions_per_tick: 8,
  per_sync_calls: 6,
  reserved_calls: 120,
  // Passage stats
  stats_lookback_days: 30, // fenêtre pour détecter « un match a eu lieu depuis le dernier refresh »
  stats_club_batch: 3, // clubs par tick (endpoint squad lent)
  stats_per_call: 12, // budget d'un lot squads
  max_stats_per_tick: 2, // compétitions dont on avance les stats par tick
  reserved_stats_calls: 120,
};

// Réglages lus par ce passage ; le plan d'import a sa propre lecture partagée. Une clé
// oubliée ici serait vue comme absente : tests/settingsKeys.test.js compare avec le code.
const REFRESH_SETTINGS_KEYS = [
  "football_competition_refresh", "football_competition_refresh_state", "football_competition_stats_state", "football_competition_stats_last",
  "football_campaign_rollover_state", "football_coach_refresh_state", "football_match_details_state", "football_match_details_last",
  "football_abroad_follow_last", "football_final_match_queue_enabled", "football_final_match_queue_pilot_until",
];

function authorized(request) {
  const direct = request.headers.get("x-jobs-secret");
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const allowed = [process.env.JOBS_SECRET, process.env.CRON_SECRET].filter(Boolean);
  return allowed.length > 0 && (allowed.includes(direct) || allowed.includes(bearer));
}

function currentSeasonLabel(now) {
  const year = now.getUTCFullYear();
  const start = now.getUTCMonth() >= 6 ? year : year - 1;
  return `${start}-${start + 1}`;
}

function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

export async function GET(request) {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  const db = getAdmin();
  const now = new Date();
  const startedAt = Date.now();
  const outOfTime = () => Date.now() - startedAt > REFRESH_TIME_BUDGET_MS;
  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  const detailsOnly = new URL(request.url).searchParams.get("pass") === "details";

  try {
    const [refreshSettings, importPlan] = await Promise.all([readSettingsKeys(db, REFRESH_SETTINGS_KEYS), readImportPlan(db)]);
    const strategy = { ...DEFAULTS, ...(refreshSettings.football_competition_refresh || {}) };
    const windowBefore = clamp(strategy.window_before_hours, 6, 168, DEFAULTS.window_before_hours);
    const windowAfter = clamp(strategy.window_after_hours, 1, 24, DEFAULTS.window_after_hours);
    const refreshWindow = clamp(strategy.refresh_window_hours, 1, 24, DEFAULTS.refresh_window_hours);
    const refreshIdle = clamp(strategy.refresh_idle_hours, 6, 72, DEFAULTS.refresh_idle_hours);
    const maxCompetitions = clamp(strategy.max_competitions_per_tick, 1, 30, DEFAULTS.max_competitions_per_tick);
    const perSyncCalls = clamp(strategy.per_sync_calls, 3, 20, DEFAULTS.per_sync_calls);
    const reservedCalls = clamp(strategy.reserved_calls, perSyncCalls, 2000, DEFAULTS.reserved_calls);
    const statsLookbackDays = clamp(strategy.stats_lookback_days, 1, 120, DEFAULTS.stats_lookback_days);
    const statsClubBatch = clamp(strategy.stats_club_batch, 1, 10, DEFAULTS.stats_club_batch);
    // Budget d'un lot ≥ coût maximal du lot (4 appels par club) : sinon le
    // préflight de football.squads refuse chaque lot et les stats ne bougent plus.
    const statsPerCall = clamp(strategy.stats_per_call, statsClubBatch * 4, 60, Math.max(DEFAULTS.stats_per_call, statsClubBatch * 4));
    const maxStatsPerTick = clamp(strategy.max_stats_per_tick, 1, 10, DEFAULTS.max_stats_per_tick);
    const reservedStatsCalls = clamp(strategy.reserved_stats_calls, statsPerCall, 2000, DEFAULTS.reserved_stats_calls);
    const calendarSeason = currentSeasonLabel(now);

    const { data: visible, error: compError } = await db.from("competitions")
      .select("id,name,provider,external_id,public_visible,competition_scope,ext")
      .not("provider", "is", null)
      .neq("public_visible", false);
    if (compError) throw compError;
    const { data: seasonRows, error: seasonsError } = (visible || []).length
      ? await db.from("seasons").select("*").in("competition_id", visible.map((competition) => competition.id))
      : { data: [], error: null };
    if (seasonsError) throw seasonsError;
    const { targets, skipped } = refreshTargets(visible || [], seasonRows || []);
    const targetLoadMs = Date.now() - startedAt;
    // Plan d'import vérifié AVANT tout lancement : une cible non autorisée est
    // écartée sans créer de job ni consommer d'appel.
    const allowed = [];
    for (const target of targets) {
      const ctx = { competitionId: target.competition.id, season: target.season.label };
      try { await assertImportTargetAllowed(db, "football.sync", ctx, JOB_CATALOG["football.sync"], { planSnapshot: importPlan }); }
      catch (error) { skipped.push({ competition: target.competition.name, reason: String(error?.message || error).slice(0, 200) }); continue; }
      let statsAllowed = target.statsEligible;
      if (statsAllowed) {
        try { await assertImportTargetAllowed(db, "football.squads", ctx, JOB_CATALOG["football.squads"], { planSnapshot: importPlan }); }
        catch { statsAllowed = false; }
      }
      allowed.push({ ...target, statsAllowed });
    }
    const comps = allowed.map((target) => target.competition);
    // La surveillance des nouvelles campagnes est indépendante du droit de
    // rafraîchir la saison affichée, qui peut être désactivée dans le plan.
    const rolloverPlan = importPlan || {};
    const visibleRollover = rolloverEligibleCompetitions(visible || [], rolloverPlan);
    if (!comps.length && !visibleRollover.length && !watchedCompetitionIds(rolloverPlan).length) return Response.json({ ok: true, skipped: true, reason: "Aucune compétition éligible", estimatedCalls: 0, excluded: skipped });
    const seasonOf = Object.fromEntries(allowed.map((target) => [target.competition.id, target.season]));
    const statsAllowedFor = new Set(allowed.filter((target) => target.statsAllowed).map((target) => target.competition.id));

    const compIds = comps.map((competition) => competition.id);
    const compName = Object.fromEntries(comps.map((competition) => [competition.id, competition.name]));
    const refreshState = { ...(refreshSettings.football_competition_refresh_state || {}) };
    const statsState = { ...(refreshSettings.football_competition_stats_state || {}) };
    const rolloverState = { ...(refreshSettings.football_campaign_rollover_state || {}) };
    const coachState = { ...(refreshSettings.football_coach_refresh_state || {}) };
    const detailState = { ...(refreshSettings.football_match_details_state || {}) };

    // ── Fenêtre « jour de match » (passage 1) ────────────────────────────────
    const from = new Date(now.getTime() - windowAfter * 3600000).toISOString();
    const to = new Date(now.getTime() + windowBefore * 3600000).toISOString();
    const drawWatchTo = new Date(now.getTime() + Math.max(windowBefore, 30 * 24) * 3600000).toISOString();
    const statsFrom = new Date(now.getTime() - statsLookbackDays * 86400000).toISOString();
    const seasonIds = allowed.map((target) => target.season.id);
    const [upcomingResult, liveResult, finishedResult] = await Promise.all([
      readAll(() => db.from("matches").select("id,competition_id,season_id,kickoff,phase,status,home_club_id,away_club_id").in("season_id", seasonIds).gte("kickoff", from).lte("kickoff", drawWatchTo)),
      db.from("matches").select("competition_id,season_id").in("season_id", seasonIds).eq("status", "live"),
      readAll(() => db.from("matches").select("id,competition_id,season_id,kickoff,phase,home_club_id,away_club_id,home_score,away_score").in("season_id", seasonIds).eq("status", "finished").gte("kickoff", statsFrom)),
    ]);
    if (upcomingResult.error) throw upcomingResult.error;
    if (liveResult.error) throw liveResult.error;
    if (finishedResult.error) throw finishedResult.error;
    const preparationMs = Date.now() - startedAt;
    const liveIds = new Set((liveResult.data || []).map((match) => match.competition_id));
    const inWindow = new Set([...(upcomingResult.data || []).filter((match) => Date.parse(match.kickoff) <= Date.parse(to)), ...(liveResult.data || [])].map((match) => match.competition_id));
    const finishedIds = {};
    const finishedByCompetition = {};
    for (const match of finishedResult.data || []) {
      (finishedIds[match.competition_id] ||= []).push(match.id);
      (finishedByCompetition[match.competition_id] ||= []).push(match);
    }

    // ── Passage 1 : résultats / classements ──────────────────────────────────
    const dueResults = [];
    for (const competition of comps) {
      const windowActive = inWindow.has(competition.id);
      const awaitingDraw = awaitingNextKnockoutRound(competition.id, finishedResult.data || [], upcomingResult.data || [], now.getTime());
      const last = refreshState[competition.id] ? new Date(refreshState[competition.id]).getTime() : 0;
      const ageHours = (now.getTime() - last) / 3600000;
      const interval = awaitingDraw ? Math.min(DRAW_REFRESH_HOURS, windowActive ? refreshWindow : refreshIdle) : (windowActive ? refreshWindow : refreshIdle);
      if (ageHours >= interval) dueResults.push({ competition, windowActive, awaitingDraw, ageHours });
    }
    dueResults.sort((a, b) => Number(b.windowActive) - Number(a.windowActive) || b.ageHours - a.ageHours);

    // ── Passage 2 : stats joueurs « après jour de match » ────────────────────
    const dueStats = [];
    for (const competition of comps) {
      if (!statsAllowedFor.has(competition.id)) continue;
      const stored = statsState[competition.id] || {};
      // Un curseur n'est valable que pour la saison où il a été créé.
      // Les anciens checkpoints sans saison sont réinitialisés prudemment.
      const state = stored.seasonId === seasonOf[competition.id].id ? stored : {};
      const resuming = Number(state.clubIndex) > 0;
      const seen = new Set(state.seenFinishedIds || []);
      const hasNewMatch = (finishedIds[competition.id] || []).some((id) => !seen.has(id));
      const european = optimizeEuropeanDetails(competition);
      const resultSnapshot = european ? europeanResultSnapshot(finishedByCompetition[competition.id] || []) : null;
      const correctedClubs = european ? europeanCorrectedClubs(state.seenResultSnapshot, resultSnapshot, statsFrom) : [];
      if (resuming || hasNewMatch || correctedClubs.length) dueStats.push({ competition, resuming, resultSnapshot, correctedClubs });
    }
    // Finir d'abord les reprises en cours, puis les nouvelles.
    dueStats.sort((a, b) => Number(b.resuming) - Number(a.resuming));

    const pickedResults = detailsOnly ? [] : liveResultsFirst(dueResults, liveIds).slice(0, maxCompetitions);
    const pickedStats = detailsOnly ? [] : dueStats.slice(0, maxStatsPerTick);

    if (dryRun) {
      return Response.json({
        ok: true, dryRun: true, calendarSeason, window: { from, to },
        eligible: comps.length, inWindow: [...inWindow].length, excluded: skipped,
        seasons: Object.fromEntries(allowed.map((target) => [target.competition.name, target.season.label])),
        results: { due: dueResults.length, picked: pickedResults.map((item) => ({ competition: item.competition.name, season: seasonOf[item.competition.id].label, windowActive: item.windowActive, awaitingDraw: item.awaitingDraw, ageHours: Math.round(item.ageHours) })) },
        stats: { due: dueStats.length, picked: pickedStats.map((item) => ({ competition: item.competition.name, resuming: item.resuming, clubIndex: Number(statsState[item.competition.id]?.clubIndex) || 0 })) },
      });
    }

    // État enregistré après chaque réussite, écriture conditionnée par la
    // révision (lib/siteSettings.js) : rien d'autre dans site_settings n'est
    // écrasé, même si l'admin ou le job de renouvellement écrit en même temps.
    const persistState = () => updateSiteSettings(db, { football_competition_refresh_state: refreshState, football_competition_stats_state: statsState, football_campaign_rollover_state: rolloverState, football_coach_refresh_state: coachState, football_match_details_state: detailState });

    // Une compétition en direct reste prioritaire sur la découverte.
    let rollover = null;
    const runRollover = async () => {
      if (detailsOnly || Date.now() - startedAt > ROLLOVER_START_BEFORE_MS) return;
      // Compétitions visibles suivies + compétitions SURVEILLÉES (même masquées,
      // même sans saison publiée) : nouvelles campagnes importées et contrôlées.
      const followedIds = new Set((visible || []).map((competition) => competition.id));
      const watchedIds = watchedCompetitionIds(rolloverPlan).filter((id) => !followedIds.has(id));
      let watched = [];
      if (watchedIds.length) {
        const { data: watchedRows, error: watchedError } = await db.from("competitions").select("id,name,provider,external_id,public_visible,ext").in("id", watchedIds);
        if (watchedError) throw watchedError;
        watched = (watchedRows || []).filter((competition) => competition.provider);
      }
      const candidate = rolloverCandidate([...visibleRollover, ...watched], rolloverPlan, rolloverState, now.getTime());
      if (candidate) {
        let outcome;
        try {
          const result = await runJob("football.campaign-rollover", { db, competitionId: candidate.id, requestLimit: ROLLOVER_CALLS, startBefore: startedAt + JOB_START_LIMIT_MS, apifootballKey: process.env.APIFOOTBALL_KEY });
          outcome = { ok: true, status: result?.meta?.status || null, label: result?.meta?.label || null, detail: String(result?.detail || "").slice(0, 300) };
        } catch (error) {
          if (tooLate(error)) return; // pas une tentative : aucun délai de 24 h
          outcome = { ok: false, error: String(error?.message || error).slice(0, 300) };
        }
        // Tentative mémorisée même en échec : pas de nouvel essai avant 24 h
        // (6 h si le calendrier de la campagne était attendu).
        rolloverState[candidate.id] = { checkedAt: now.toISOString(), ...outcome };
        rollover = { competition: candidate.name, competitionId: candidate.id, ...outcome };
        await persistState();
      }
    };

    let statsUsed = 0;
    let used = 0;
    let timeLimited = 0;
    const results = [];
    const runStats = async (candidates = pickedStats) => {
    for (const { competition, resultSnapshot, correctedClubs } of candidates) {
      if (rollover?.status === "published" && rollover.competitionId === competition.id) continue;
      if (statsUsed + statsPerCall > reservedStatsCalls) break;
      if (outOfTime()) break;
      const stored = statsState[competition.id] || {};
      const state = stored.seasonId === seasonOf[competition.id].id ? stored : {};
      const startClubIndex = Number(state.clubIndex) || 0;
      const cycleStartedAt = state.cycleStartedAt || now.toISOString();
      // Snapshot immuable du début du cycle : un match terminé entre deux lots
      // reste absent de ce snapshot et déclenchera un nouveau cycle.
      const cycleFinishedIds = state.cycleFinishedIds || (startClubIndex ? [] : (finishedIds[competition.id] || []));
      // Une première passe complète crée la référence ; les reprises antérieures
      // conservent leurs indices et ne changent jamais de périmètre en cours.
      let legacyBaseline = false;
      if (optimizeEuropeanDetails(competition) && !state.baselineVersion && !state.scopeVersion && Number.isFinite(Date.parse(state.lastStatsAt || "")) && Number.isFinite(Date.parse(cycleStartedAt)) && Array.isArray(state.seenFinishedIds) && state.seenFinishedIds.length) {
        // Compatibilité avec les cycles complets enregistrés avant l'ajout du
        // marqueur : preuve par le dernier lot terminé de cette saison et cible.
        try {
          const { data: priorRuns, error: priorError } = await db.from("job_runs").select("detail,finished_at").eq("job_key", "football.squads").eq("status", "ok").eq("target_key", competition.id).contains("params", { season: seasonOf[competition.id].label, clubId: null, pipelineRunId: null }).gte("finished_at", state.lastStatsAt).lt("finished_at", cycleStartedAt).order("finished_at", { ascending: false }).limit(1);
          if (!priorError) legacyBaseline = confirmedCompletedSquadCycle(priorRuns?.[0]);
        } catch {
          // Sans preuve accessible, garder le traitement complet.
        }
      }
      const optimizeSquads = optimizeEuropeanDetails(competition) && (state.scopeVersion === 1 || (!startClubIndex && state.baselineVersion === 1) || legacyBaseline);
      // Garder la date de la passe exhaustive : une passe optimisée ne
      // rafraîchit pas les clubs écartés et ne peut pas devenir leur référence.
      const europeBaselineAt = state.europeBaselineAt || state.lastStatsAt || null;
      const cycleResultSnapshot = state.cycleResultSnapshot ?? (startClubIndex ? null : resultSnapshot);
      const europeMainSweepAt = state.europeMainSweepAt || europeBaselineAt;
      // On ne cible les clubs de la phase principale qu'après avoir conservé
      // le relevé d'un cycle antérieur. À échéance, le prochain cycle prévu
      // vérifie aussi les corrections de stats qui ne changent pas le score.
      const incrementalMain = optimizeSquads && (state.incrementalMain
        ?? Boolean(state.seenResultSnapshot && Date.parse(cycleStartedAt) - Date.parse(europeMainSweepAt) < EUROPEAN_MAIN_SWEEP_INTERVAL_MS));
      const seen = new Set(state.seenFinishedIds || []);
      const cycleMatchIds = new Set(cycleFinishedIds);
      const changedClubIds = state.changedClubIds || (optimizeSquads ? [...new Set([
        ...correctedClubs,
        ...(finishedByCompetition[competition.id] || [])
          .filter((match) => cycleMatchIds.has(match.id) && !seen.has(match.id))
          .flatMap((match) => [match.home_club_id, match.away_club_id]).filter(Boolean),
      ])] : []);
      try {
        const result = await runJob("football.squads", {
          db, competitionId: competition.id, season: seasonOf[competition.id].label,
          // Sélections : un seul participant par lot, pour limiter la durée
          // d'un appel et reprendre au participant suivant en cas de coupure.
          clubBatchSize: competition.competition_scope === "international" ? 1 : statsClubBatch, requestLimit: statsPerCall,
          optimizeEuropeanSquads: optimizeSquads, incrementalEuropeanMain: incrementalMain, europeChangedClubIds: changedClubIds, europeBaselineAt,
          resumeState: { competitionIndex: 0, clubIndex: startClubIndex },
          startBefore: startedAt + JOB_START_LIMIT_MS,
          apifootballKey: process.env.APIFOOTBALL_KEY,
        });
        statsUsed += statsPerCall;
        const complete = typeof result !== "object" || result.complete !== false;
        const seasonId = seasonOf[competition.id].id;
        if (complete) {
          const europeanProgress = optimizeEuropeanDetails(competition) && Number(result?.progress?.total) > 0;
          const seenResultSnapshot = cycleResultSnapshot || state.seenResultSnapshot;
          statsState[competition.id] = {
            seasonId, lastStatsAt: cycleStartedAt, clubIndex: 0, seenFinishedIds: cycleFinishedIds,
            ...(europeanProgress ? {
              baselineVersion: 1,
              europeBaselineAt: (optimizeSquads && europeBaselineAt) || cycleStartedAt,
              europeMainSweepAt: incrementalMain ? europeMainSweepAt : cycleStartedAt,
              ...(seenResultSnapshot ? { seenResultSnapshot } : {}),
            } : {}),
          };
        } else {
          statsState[competition.id] = {
            seasonId, lastStatsAt: state.lastStatsAt || null, cycleStartedAt, cycleFinishedIds,
            seenFinishedIds: state.seenFinishedIds || [], clubIndex: Number(result.progress?.current) || startClubIndex,
            ...(state.baselineVersion ? { baselineVersion: state.baselineVersion } : {}),
            ...(state.seenResultSnapshot ? { seenResultSnapshot: state.seenResultSnapshot } : {}),
            ...(cycleResultSnapshot ? { cycleResultSnapshot } : {}),
            ...(optimizeSquads ? { scopeVersion: 1, changedClubIds, europeBaselineAt, europeMainSweepAt, incrementalMain } : {}),
          };
        }
        results.push({ pass: "stats", competition: competition.name, ok: true, complete, progress: result?.progress || null });
        await persistState();
      } catch (error) {
        if (tooLate(error)) break; // comptées comme repoussées, prioritaires ensuite
        results.push({ pass: "stats", competition: competition.name, ok: false, error: String(error?.message || error).slice(0, 300) });
      }
    }

    };

    let abroad = null;
    const runAbroad = async () => {
      if (Date.now() - startedAt <= ABROAD_START_BEFORE_MS) {
        try {
          const result = await runJob("football.abroad-follow", { db, globalScope: true, requestLimit: ABROAD_CALLS, deadline: startedAt + ABROAD_DEADLINE_MS, startBefore: startedAt + ABROAD_START_LIMIT_MS, apifootballKey: process.env.APIFOOTBALL_KEY });
          abroad = { ok: true, detail: String(result?.detail || "").slice(0, 300) };
        } catch (error) {
          abroad = tooLate(error) ? { ok: false, skipped: "temps du passage épuisé" } : { ok: false, error: String(error?.message || error).slice(0, 300) };
        }
      } else abroad = { ok: false, skipped: "temps du passage épuisé" };
      await updateSiteSettings(db, { football_abroad_follow_last: { at: new Date().toISOString(), elapsedMs: Date.now() - startedAt, ...abroad } });
    };
    // Un report donne priorité au suivi au passage suivant, y compris pendant
    // un direct, après les résultats des compétitions effectivement en direct.
    const wasTimeSkipped = refreshSettings.football_abroad_follow_last?.skipped === "temps du passage épuisé";
    const previousStats = refreshSettings.football_competition_stats_last;
    const priority = refreshPriority({ detailsOnly, abroadTimeSkipped: wasTimeSkipped, hasLive: liveIds.size > 0, statsDue: pickedStats.length > 0, previousStats });
    let priorityWorkStarted = false;
    const runPriorityWork = async () => {
      if (priorityWorkStarted) return;
      priorityWorkStarted = true;
      if (priority.stats) await runStats(pickedStats.slice(0, 1));
      if (priority.abroad) await runAbroad();
    };
    if (!liveIds.size && priority.stats) await runPriorityWork();
    if (!liveIds.size && !priority.abroad) await runRollover();
    for (const { competition, windowActive, awaitingDraw } of pickedResults) {
      if (!liveIds.has(competition.id)) await runPriorityWork();
      // La liste a été calculée avant une éventuelle bascule de saison.
      if (rollover?.status === "published" && rollover.competitionId === competition.id) continue;
      if (used + perSyncCalls > reservedCalls) break;
      if (outOfTime()) { timeLimited = pickedResults.length - results.filter((r) => r.pass === "results").length; break; }
      try {
        const result = await runJob("football.sync", { db, competitionId: competition.id, season: seasonOf[competition.id].label, requestLimit: perSyncCalls, startBefore: startedAt + JOB_START_LIMIT_MS, apifootballKey: process.env.APIFOOTBALL_KEY, thesportsdbKey: process.env.THESPORTSDB_KEY });
        used += perSyncCalls;
        refreshState[competition.id] = now.toISOString();
        results.push({ pass: "results", competition: competition.name, season: seasonOf[competition.id].label, windowActive, awaitingDraw, ok: true, result });
        await persistState();
      } catch (error) {
        if (tooLate(error)) { timeLimited = pickedResults.length - results.filter((r) => r.pass === "results").length; break; }
        results.push({ pass: "results", competition: competition.name, windowActive, awaitingDraw, ok: false, error: String(error?.message || error).slice(0, 300) });
      }
    }

    await runPriorityWork();
    if (!liveIds.size && priority.abroad) await runRollover();

    if (liveIds.size) await runRollover();

    if (!priority.stats) await runStats();
    if (!detailsOnly) {
      const attempts = results.filter((result) => result.pass === "stats");
      const deferredStreak = dueStats.length && !attempts.length
        ? Math.min(2, statsDeferralStreak(previousStats) + 1)
        : 0;
      await updateSiteSettings(db, { football_competition_stats_last: {
        at: new Date().toISOString(), due: dueStats.length, attempted: attempts.length,
        advanced: attempts.filter((result) => result.ok).length, deferredStreak,
      } });
    }

    // ── Détails après match (après les statistiques, qui gardent leur priorité) ──
    const details = [];
    // Le passage dédié a sa propre enveloppe : une seule projection en attente,
    // avant les lots qui pourraient la priver durablement de temps. Aucun appel
    // en mode normal/dry-run, pas de nouveau cron, et activation explicite.
    const projectionStartedAt = Date.now();
    const projection = detailsOnly ? await drainFinalMatchBatch(db, {
      batch: finalMatchBatch(refreshSettings),
      enabled: finalMatchPilotEnabled(refreshSettings),
      deadline: startedAt + DEDICATED_DETAIL_START_BEFORE_MS,
    }) : null;
    const projectionElapsedMs = Date.now() - projectionStartedAt;
    const projectionCheckedAt = new Date().toISOString();
    // Durées par lot (ms) : 2 lots en 52 s au premier passage dédié (28/10/2026),
    // trace pour savoir où part le temps (compositions, faits, préparation).
    const detailTimings = [];
    const detailsStartMs = Date.now() - startedAt;
    const detailCandidates = [];
    const dedicatedRecent = Date.now() - (Date.parse(refreshSettings.football_match_details_last?.at || "") || 0) < DEDICATED_DETAIL_FRESH_MS;
    const detailSteps = detailsOnly ? DEDICATED_DETAIL_STEPS : dedicatedRecent ? 0 : DETAIL_STEPS;
    const detailStartBefore = (step) => (detailsOnly ? DEDICATED_DETAIL_START_BEFORE_MS : step === 0 ? DETAIL_FIRST_START_BEFORE_MS : DETAIL_START_BEFORE_MS);
    for (const competition of comps) {
      const state = detailState[competition.id] || {};
      const doneAt = Date.parse(state.doneAt || "") || 0;
      // À jour : on ne repasse qu'après un nouveau match terminé.
      const known = new Set(state.cycleFinishedIds || state.seenFinishedIds || []);
      const hasUnseenMatch = (finishedIds[competition.id] || []).some((id) => !known.has(id));
      if (state.seasonId === seasonOf[competition.id].id && Date.parse(state.retryAfter) > now.getTime() && !hasUnseenMatch) continue;
      if (state.seasonId === seasonOf[competition.id].id && state.relinkVersion === DETAIL_RELINK_VERSION && doneAt && !state.cycleFinishedIds && !hasUnseenMatch) continue;
      try { await assertImportTargetAllowed(db, "football.lineups", { competitionId: competition.id, season: seasonOf[competition.id].label }, JOB_CATALOG["football.lineups"]); }
      catch { continue; }
      detailCandidates.push(competition);
    }
    detailCandidates.sort((a, b) => (Date.parse(detailState[a.id]?.attemptAt || "") || 0) - (Date.parse(detailState[b.id]?.attemptAt || "") || 0));
    for (let step = 0; step < detailSteps && detailCandidates.length && Date.now() - startedAt <= detailStartBefore(step); step++) {
      const competition = detailCandidates.shift();
      const ctx = { db, competitionId: competition.id, season: seasonOf[competition.id].label, drain: true, apifootballKey: process.env.APIFOOTBALL_KEY };
      let complete = false;
      let retryAfter = null;
      let detailStage = "compositions";
      try {
        // matchCap : le préflight estime le coût sur ce plafond (3 matchs par défaut,
        // soit 9 appels > budget du lot : chaque lot était refusé avant tout appel).
        const stepStart = Date.now();
        const lineups = await runJob("football.lineups", { ...ctx, limitEuropeanQualifyingDetails: optimizeEuropeanDetails(competition), matchCap: 1, requestLimit: DETAIL_CALLS });
        const lineupsMs = Date.now() - stepStart;
        detailStage = "événements";
        const events = await runJob("football.events", { ...ctx, matchCap: EVENTS_PER_STEP, eventsCap: EVENTS_PER_STEP, requestLimit: EVENTS_PER_STEP + 1 });
        detailTimings.push({ competition: competition.name, lineupsMs, eventsMs: Date.now() - stepStart - lineupsMs });
        complete = [lineups, events].every((result) => typeof result !== "object" || result.complete !== false);
        if (events?.complete !== false) retryAfter = lineups?.meta?.retryAfter || null;
        details.push({ competition: competition.name, ok: true, complete });
      } catch (error) {
        const message = safeDetailError(error);
        console.error("[competition-refresh] détails en échec", { competition: competition.name, stage: detailStage, error: message });
        details.push({ competition: competition.name, ok: false, error: message.slice(0, 200) });
      }
      const previous = detailState[competition.id] || {};
      const sameSeason = previous.seasonId === seasonOf[competition.id].id;
      const cycleFinishedIds = retryAfter ? (finishedIds[competition.id] || [])
        : sameSeason && previous.cycleFinishedIds ? previous.cycleFinishedIds : (finishedIds[competition.id] || []);
      detailState[competition.id] = { seasonId: seasonOf[competition.id].id, attemptAt: now.toISOString(), doneAt: complete ? now.toISOString() : sameSeason ? previous.doneAt || null : null, relinkVersion: complete ? DETAIL_RELINK_VERSION : sameSeason ? previous.relinkVersion || null : null, seenFinishedIds: complete ? cycleFinishedIds : sameSeason ? previous.seenFinishedIds || [] : [], ...(complete ? {} : { cycleFinishedIds }), ...(retryAfter ? { retryAfter } : {}) };
      // Encore des matchs à détailler : la compétition repasse en fin de file.
      if (!complete && !retryAfter && details.at(-1).ok) detailCandidates.push(competition);
      await persistState();
    }

    if (detailsOnly) {
      // Trace lisible sans l'historique des jobs ; le passage principal s'y fie
      // pour laisser les détails au passage dédié.
      // Conserver le dernier contrôle même lorsque le prochain passage saute
      // le pilote (file vide : 1 h de repos ; erreur/plafond : arrêt du pilote).
      const baseLast = { at: new Date().toISOString(), elapsedMs: Date.now() - startedAt, steps: details.length, failed: details.filter((item) => !item.ok).length, startMs: detailsStartMs, timings: detailTimings, ...(projection ? { projection } : {}) };
      const saved = await updateSiteSettings(db, current => {
        const projectionPilot = recordFinalMatchPilot(current, {
          until: refreshSettings.football_final_match_queue_pilot_until,
          checkedAt: projectionCheckedAt, projection, elapsedMs: projectionElapsedMs,
        });
        return { football_match_details_last: { ...baseLast, ...(projectionPilot ? { projectionPilot } : {}) } };
      }, { keys: ["football_match_details_last", "football_final_match_queue_pilot_until"] });
      const last = saved?.football_match_details_last || baseLast;
      return Response.json({ ok: details.length === 0 || details.some((item) => item.ok), pass: "details", ...last, details }, { status: details.length === 0 || details.some((item) => item.ok) ? 200 : 500 });
    }

    // ── Belges à l'étranger : suivi match par match (job global), avant les
    // entraîneurs (une vérification par semaine leur suffit) : sinon le
    // rattrapage des détails ne lui laissait jamais de créneau (28/10/2026).
    if (!abroad) await runAbroad();

    // ── Entraîneurs : compétitions de clubs autorisées, une par passage ─────
    let coaches = null;
    const coachCandidate = outOfTime() ? null : coachRefreshCandidate(comps.filter((competition) => competition.competition_scope !== "international" && statsAllowedFor.has(competition.id)).map((competition) => competition.id), coachState, now.getTime());
    if (coachCandidate) {
      const competition = comps.find((item) => item.id === coachCandidate);
      const state = coachState[coachCandidate] || {};
      const ctx = { competitionId: coachCandidate, season: seasonOf[coachCandidate].label };
      try {
        await assertImportTargetAllowed(db, "football.coaches", ctx, JOB_CATALOG["football.coaches"]);
        const result = await runJob("football.coaches", {
          db, ...ctx, clubBatchSize: COACH_CLUB_BATCH, requestLimit: COACH_CLUB_BATCH + 1,
          resumeState: { competitionIndex: 0, clubIndex: Number(state.clubIndex) || 0 },
          startBefore: startedAt + COACH_START_LIMIT_MS,
          apifootballKey: process.env.APIFOOTBALL_KEY,
        });
        const complete = typeof result !== "object" || result.complete !== false;
        coachState[coachCandidate] = complete
          ? { checkedAt: now.toISOString(), clubIndex: 0 }
          : { checkedAt: state.checkedAt || null, clubIndex: Number(result.progress?.current) || 0 };
        coaches = { competition: competition?.name, ok: true, complete, detail: String(result?.detail || result || "").slice(0, 300) };
      } catch (error) {
        // Préserver le dernier lot terminé ; attendre 24 h avant de réessayer,
        // sauf si la tâche n'a même pas démarré.
        if (!tooLate(error)) coachState[coachCandidate] = { checkedAt: state.checkedAt || null, clubIndex: Number(state.clubIndex) || 0, failedAt: now.toISOString(), error: String(error?.message || error).slice(0, 200) };
        coaches = { competition: competition?.name, ok: false, error: String(error?.message || error).slice(0, 300) };
      }
      await persistState();
    }

    return Response.json({
      ok: results.length === 0 || results.some((result) => result.ok),
      coaches,
      abroad,
      details,
      calendarSeason,
      rollover,
      eligible: comps.length,
      timings: { targetLoadMs, preparationMs, totalMs: Date.now() - startedAt },
      excluded: skipped,
      results: { due: dueResults.length, refreshed: results.filter((r) => r.pass === "results" && r.ok).length, calls: used, postponedForTime: timeLimited },
      stats: { due: dueStats.length, advanced: results.filter((r) => r.pass === "stats" && r.ok).length, calls: statsUsed },
      log: results,
    }, { status: results.length === 0 || results.some((result) => result.ok) ? 200 : 500 });
  } catch (error) {
    return Response.json({ ok: false, error: String(error?.message || error).slice(0, 500) }, { status: 500 });
  }
}

export const POST = GET;

