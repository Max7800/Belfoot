import { runJob } from "@/lib/jobs";
import { revalidatePath, revalidateTag } from "next/cache";
import { isNightlyHour, NIGHTLY_TAG } from "@/lib/nightlyRefresh";
import { assertImportTargetAllowed } from "@/lib/importPlan";
import { JOB_CATALOG } from "@/lib/jobCatalog";
import { getAdmin } from "@/lib/supabaseAdmin";
import { COMPETITION_COLLISION } from "@/modules/football/sync";
import { monitorRbfaSelections } from "@/modules/football/rbfaMonitor";
import { syncFifaRanking } from "@/modules/football/fifaRankingSync";
import { syncUefaCountryRanking } from "@/modules/football/uefaCountryRankingSync";
import { UEFA_RANKING_PATH } from "@/lib/uefaCountryRanking";
import { syncFifaTournamentSquad } from "@/modules/football/fifaTournamentSquads";
import { syncU21Draw } from "@/modules/football/uefaDrawSync";
import { syncFifaU17Fixtures } from "@/modules/football/fifaU17FixturesSync";
import { syncUefaYouthDraws } from "@/modules/football/uefaYouthDrawSync";
import { syncEuro2028Provisional } from "@/modules/football/uefaProvisionalSync";
import { syncFifaOfficialCalendar } from "@/modules/football/fifaOfficialCalendarSync";
import { syncFifaEditionDiscovery } from "@/modules/football/fifaEditionDiscovery";
import { syncUefaOfficialCalendar } from "@/modules/football/uefaOfficialCalendarSync";
import { syncUefaEditionDiscovery } from "@/modules/football/uefaEditionDiscovery";
import { pinnedSelectionCompetitions } from "@/lib/selectionLiveOverrides";

export const dynamic = "force-dynamic";
// Vercel Hobby : 60 s max par Function. Le travail réel est borné (lots + budget).
export const maxDuration = 60;

// Rafraîchit les sélections nationales SUIVIES avec une « fenêtre de match intelligente » :
// ~1×/jour au repos, et bien plus souvent pendant un rassemblement (match proche). Chaque
// rafraîchissement = football.national-team (3 appels : fiche + matchs + effectif), ce qui
// fait aussi apparaître les nouvelles compétitions quand le calendrier s'enchaîne et nettoie
// les convocations obsolètes. Les scores en direct restent gérés par le cron live-window,
// que ce cron alimente en activant le direct sur les compétitions à match imminent.
const DEFAULTS = {
  window_before_hours: 48, // match à venir dans les 48 h ⇒ en rassemblement
  window_after_hours: 4, // match terminé il y a < 4 h ⇒ encore chaud
  refresh_window_hours: 4, // en fenêtre : re-sync si dernier sync > 4 h
  refresh_idle_hours: 20, // hors fenêtre : ~1×/jour
  live_lead_hours: 6, // passe la compétition en direct dès 6 h après…
  live_trail_hours: 72, // …et jusqu'à 72 h avant un match de sélection suivie
  max_selections_per_tick: 6,
  reserved_calls: 60,
};

function authorized(request) {
  const direct = request.headers.get("x-jobs-secret");
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const allowed = [process.env.JOBS_SECRET, process.env.CRON_SECRET].filter(Boolean);
  return allowed.length > 0 && (allowed.includes(direct) || allowed.includes(bearer));
}

function currentSeasonLabel(now) {
  const year = now.getUTCFullYear();
  const start = now.getUTCMonth() >= 6 ? year : year - 1; // saison démarre en juillet
  return `${start}-${start + 1}`;
}

function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

async function refreshUefaRanking(db, settings, now) {
  try {
    const result = await syncUefaCountryRanking(db, settings, { now });
    if (result.changed) revalidatePath(UEFA_RANKING_PATH);
    return result;
  } catch {
    return { ok: false, error: "Synchronisation du coefficient UEFA indisponible" };
  }
}

export async function GET(request) {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  const db = getAdmin();
  const now = new Date();
  const params = new URL(request.url).searchParams;
  const dryRun = params.get("dryRun") === "1";
  // Une fois par nuit : Espoirs et profils de championnat se refont à la visite suivante,
  // qui reçoit encore l'ancienne version. Ce passage horaire existe déjà, aucun de plus.
  if (!dryRun && !params.get("pass") && isNightlyHour(now)) revalidateTag(NIGHTLY_TAG, "max");

  try {
    const { data: settings, error: settingsError } = await db.from("site_settings").select("data").eq("id", 1).maybeSingle();
    // Sans réglages fiables, le maintien explicite d'une compétition serait
    // considéré comme absent et son direct pourrait être désactivé à tort.
    if (settingsError) throw settingsError;
    if (!settings?.data || typeof settings.data !== "object" || Array.isArray(settings.data)) throw new Error("Réglages du site indisponibles");
    // Permet de vérifier le coefficient seul sans lancer les imports des sélections.
    if (params.get("pass") === "uefa-coefficient") {
      const result = dryRun ? { ok: true, dryRun: true } : await refreshUefaRanking(db, settings.data, now);
      return Response.json(result, { status: result.ok === false ? 503 : 200 });
    }
    const strategy = { ...DEFAULTS, ...(settings?.data?.football_national_refresh || {}) };
    const windowBefore = clamp(strategy.window_before_hours, 6, 168, DEFAULTS.window_before_hours);
    const windowAfter = clamp(strategy.window_after_hours, 1, 24, DEFAULTS.window_after_hours);
    const refreshWindow = clamp(strategy.refresh_window_hours, 1, 24, DEFAULTS.refresh_window_hours);
    const refreshIdle = clamp(strategy.refresh_idle_hours, 6, 72, DEFAULTS.refresh_idle_hours);
    const maxSelections = clamp(strategy.max_selections_per_tick, 1, 20, DEFAULTS.max_selections_per_tick);
    const reservedCalls = clamp(strategy.reserved_calls, 3, 1000, DEFAULTS.reserved_calls);
    const season = currentSeasonLabel(now);

    const { data: teams, error: teamsError } = await db.from("clubs")
      .select("id,external_id,name,national_category,national_gender,synced_at")
      .eq("team_type", "national").eq("national_followed", true).not("external_id", "is", null);
    if (teamsError) throw teamsError;
    if (!teams?.length) return Response.json({ ok: true, skipped: true, reason: "Aucune sélection suivie", estimatedCalls: 0 });

    const teamIds = teams.map((team) => team.id);
    const teamIn = teamIds.join(",");

    // Fenêtre « rassemblement » : une sélection est chaude si elle a un match dans
    // [now-afterH, now+beforeH], ou un match en direct.
    const from = new Date(now.getTime() - windowAfter * 3600000).toISOString();
    const to = new Date(now.getTime() + windowBefore * 3600000).toISOString();
    const teamFilter = `home_club_id.in.(${teamIn}),away_club_id.in.(${teamIn})`;
    const [upcomingResult, liveResult] = await Promise.all([
      db.from("matches").select("home_club_id,away_club_id").or(teamFilter).gte("kickoff", from).lte("kickoff", to),
      db.from("matches").select("home_club_id,away_club_id").or(teamFilter).eq("status", "live"),
    ]);
    if (upcomingResult.error) throw upcomingResult.error;
    if (liveResult.error) throw liveResult.error;
    const inWindow = new Set();
    for (const match of [...(upcomingResult.data || []), ...(liveResult.data || [])]) {
      if (teamIds.includes(match.home_club_id)) inWindow.add(match.home_club_id);
      if (teamIds.includes(match.away_club_id)) inWindow.add(match.away_club_id);
    }

    // Collision de compétitions : l'échec survient AVANT toute écriture, donc
    // `synced_at` ne bouge pas. Sans mémoire de cet échec, la sélection redeviendrait
    // « due » à chaque passage (toutes les 15 min) et consommerait ses appels API pour
    // la même erreur. La dernière tentative en collision compte donc comme une
    // tentative : la relance attend l'intervalle normal (fenêtre ou repos).
    const lastCollisionAt = await lastCollisionAttempts(db, teams, now, Math.max(refreshWindow, refreshIdle));

    // Qui est « dû » : seuil de fraîcheur différent selon la fenêtre.
    const due = [];
    let heldAfterCollision = 0;
    for (const team of teams) {
      const windowActive = inWindow.has(team.id);
      const synced = team.synced_at ? new Date(team.synced_at).getTime() : 0;
      const collision = lastCollisionAt.get(String(team.external_id)) || 0;
      const threshold = windowActive ? refreshWindow : refreshIdle;
      const ageHours = (now.getTime() - Math.max(synced, collision)) / 3600000;
      if (ageHours >= threshold) due.push({ team, windowActive, ageHours });
      else if ((now.getTime() - synced) / 3600000 >= threshold) heldAfterCollision++;
    }
    // Priorité : en fenêtre d'abord, puis les plus anciennement synchronisées.
    due.sort((a, b) => Number(b.windowActive) - Number(a.windowActive) || b.ageHours - a.ageHours);
    // Exclure les sélections désactivées AVANT le plafond : elles ne doivent
    // pas occuper une place destinée à une sélection autorisée. La vérification
    // est répétée juste avant chaque job pour respecter un changement du plan.
    const permitted = [];
    const excluded = [];
    for (const candidate of due) {
      try {
        await assertImportTargetAllowed(db, "football.national-team", { teamExternalId: candidate.team.external_id, season }, JOB_CATALOG["football.national-team"], { planSnapshot: settings.data.football_import_plan });
        permitted.push(candidate);
      } catch (error) {
        excluded.push({ team: candidate.team.name, windowActive: candidate.windowActive, skipped: true, reason: String(error?.message || error).slice(0, 200) });
      }
    }
    const picked = permitted.slice(0, maxSelections);

    if (dryRun) {
      return Response.json({
        ok: true, dryRun: true, season, window: { from, to },
        followed: teams.length, inWindow: [...inWindow].length, due: due.length, heldAfterCollision, excluded,
        picked: picked.map((item) => ({ team: item.team.name, windowActive: item.windowActive, ageHours: Math.round(item.ageHours) })),
      });
    }

    // Surveillance indépendante, sans appel API-Football ni modification des
    // convocations. Trois documents au maximum par passage et délais réseau bornés.
    const rbfaMonitorPromise = monitorRbfaSelections(db, settings?.data || {}, { now })
      .catch((error) => ({ ok: false, error: String(error?.message || error).slice(0, 200) }));
    const fifaRankingPromise = syncFifaRanking(db, settings?.data || {}, { now })
      .catch(() => ({ ok: false, error: "Synchronisation du classement indisponible" }));

    const fifaSquadPromise = syncFifaTournamentSquad(db, settings?.data || {}, { now })
      .catch(() => ({ ok: false, error: "Liste FIFA indisponible" }));

    const u21DrawPromise = syncU21Draw(db, settings?.data || {}, { now })
      .catch((error) => ({ ok: false, error: String(error?.message || error).slice(0, 200) }));
    const fifaU17FixturesPromise = syncFifaU17Fixtures(db, settings?.data || {}, { now })
      .catch((error) => ({ ok: false, error: String(error?.message || error).slice(0, 200) }));
    const uefaYouthDrawsPromise = syncUefaYouthDraws(db, settings?.data || {}, { now })
      .catch((error) => ({ ok: false, error: String(error?.message || error).slice(0, 200) }));
    // Désactivé par défaut : aucune lecture supplémentaire sans validation du budget.
    const provisionalPromise = settings?.data?.football_uefa_provisional_enabled === true
      ? syncEuro2028Provisional(db, settings?.data || {}, { now }).catch((error) => ({ ok: false, error: String(error?.message || error).slice(0, 200) }))
      : Promise.resolve({ skipped: true, reason: "désactivé" });
    const uefaCalendarPromise = syncUefaOfficialCalendar(db, settings?.data || {}, { now })
      .catch((error) => ({ ok: false, error: String(error?.message || error).slice(0, 200) }));
    const uefaEditionsPromise = syncUefaEditionDiscovery(db, settings?.data || {}, { now })
      .catch((error) => ({ ok: false, error: String(error?.message || error).slice(0, 200) }));

    const fifaEditionsPromise = syncFifaEditionDiscovery(db, settings?.data || {}, { now })
      .catch((error) => ({ ok: false, error: String(error?.message || error).slice(0, 200) }));

    const fifaCalendarPromise = syncFifaOfficialCalendar(db, settings?.data || {}, { now })
      .catch((error) => ({ ok: false, error: String(error?.message || error).slice(0, 200) }));

    let used = 0;
    const results = [...excluded];
    const callsPerSelection = 5; // fiche + matchs (2 saisons) + effectif, avec marge
    for (const { team, windowActive } of picked) {
      if (used + callsPerSelection > reservedCalls) break;
      // Sélection suivie mais non autorisée par le plan pour la saison (ex. Red
      // Flames) : écartée sans job ni appel, et ce n'est pas un échec du cron.
      try { await assertImportTargetAllowed(db, "football.national-team", { teamExternalId: team.external_id, season }, JOB_CATALOG["football.national-team"]); }
      catch (error) { results.push({ team: team.name, windowActive, skipped: true, reason: String(error?.message || error).slice(0, 200) }); continue; }
      // Un job peut échouer après des appels fournisseur : réserver son budget
      // avant de le lancer évite de dépasser le plafond sur les échecs partiels.
      // L'estimation reste volontairement prudente s'il échoue avant tout appel.
      used += callsPerSelection;
      try {
        const result = await runJob("football.national-team", {
          db,
          teamExternalId: team.external_id,
          nationalCategory: team.national_category || "senior",
          nationalGender: team.national_gender || null,
          season,
          requestLimit: callsPerSelection,
          apifootballKey: process.env.APIFOOTBALL_KEY,
        });
        results.push({ team: team.name, windowActive, ok: true, result });
      } catch (error) {
        // Une sélection bloquée par le plan ou en erreur ne doit pas casser le cron.
        results.push({ team: team.name, windowActive, ok: false, error: String(error?.message || error).slice(0, 300) });
      }
    }

    // Direct : active le live_enabled des compétitions INTERNATIONALES avec un match de
    // sélection suivie proche, et le désactive sur celles sans match proche (ménage après
    // rassemblement). On ne touche qu'aux compétitions de sélections, jamais aux clubs.
    const [liveToggle, rbfaMonitor, fifaRanking, fifaSquad, u21Draw, fifaU17Fixtures, uefaYouthDraws, uefaCalendar, uefaEditions, fifaEditions, fifaCalendar, uefaProvisional] = await Promise.all([
      syncSelectionLiveFlags(db, teamIds, teamIn, now, strategy, settings?.data || {}), rbfaMonitorPromise, fifaRankingPromise, fifaSquadPromise, u21DrawPromise, fifaU17FixturesPromise, uefaYouthDrawsPromise, uefaCalendarPromise, uefaEditionsPromise, fifaEditionsPromise, fifaCalendarPromise, provisionalPromise,
    ]);

    const attempted = results.filter((result) => !result.skipped);
    return Response.json({
      ok: attempted.every((result) => result.ok) && [rbfaMonitor, fifaRanking, fifaSquad, u21Draw, fifaU17Fixtures, uefaYouthDraws, uefaCalendar, uefaEditions, fifaEditions, fifaCalendar, uefaProvisional].every((result) => result?.ok !== false),
      season, window: { from, to },
      followed: teams.length, due: due.length, heldAfterCollision, refreshed: attempted.filter((result) => result.ok).length,
      skipped: results.filter((result) => result.skipped).length,
      estimatedCalls: used, liveToggle, rbfaMonitor, fifaRanking, fifaSquad, u21Draw, fifaU17Fixtures, uefaYouthDraws, uefaCalendar, uefaEditions, fifaEditions, fifaCalendar, uefaProvisional, results,
    }, { status: attempted.length === 0 || attempted.some((result) => result.ok) ? 200 : 500 });
  } catch (error) {
    return Response.json({ ok: false, error: String(error?.message || error).slice(0, 500) }, { status: 500 });
  }
}

// Dernière tentative en collision de compétitions de chaque sélection (job_runs,
// erreur marquée par runJob), sur la période où elle peut encore retarder une relance.
async function lastCollisionAttempts(db, teams, now, lookbackHours) {
  const targets = teams.map((team) => `team:${team.external_id}`);
  const since = new Date(now.getTime() - lookbackHours * 3600000).toISOString();
  const { data, error } = await db.from("job_runs").select("target_key,started_at,params")
    .eq("job_key", "football.national-team").eq("status", "error")
    .in("target_key", targets).gte("started_at", since)
    .order("started_at", { ascending: false }).limit(1000);
  if (error) throw error;
  const latest = new Map();
  for (const run of data || []) {
    if (run.params?.error_code !== COMPETITION_COLLISION) continue;
    const externalId = String(run.target_key).slice("team:".length);
    const time = new Date(run.started_at).getTime();
    if (!latest.has(externalId) || time > latest.get(externalId)) latest.set(externalId, time);
  }
  return latest;
}

async function syncSelectionLiveFlags(db, teamIds, teamIn, now, strategy, settings) {
  const lead = clamp(strategy.live_lead_hours, 1, 48, DEFAULTS.live_lead_hours);
  const trail = clamp(strategy.live_trail_hours, 6, 240, DEFAULTS.live_trail_hours);
  const { data: intlComps, error } = await db.from("competitions")
    .select("id,live_enabled").eq("competition_scope", "international");
  if (error) throw error;
  if (!intlComps?.length) return { enabled: 0, disabled: 0 };
  const intlIds = intlComps.map((competition) => competition.id);
  const from = new Date(now.getTime() - lead * 3600000).toISOString();
  const to = new Date(now.getTime() + trail * 3600000).toISOString();
  const teamFilter = `home_club_id.in.(${teamIn}),away_club_id.in.(${teamIn})`;
  const [upcomingResult, liveResult] = await Promise.all([
    db.from("matches").select("competition_id").in("competition_id", intlIds).or(teamFilter).gte("kickoff", from).lte("kickoff", to),
    db.from("matches").select("competition_id").in("competition_id", intlIds).or(teamFilter).eq("status", "live"),
  ]);
  if (upcomingResult.error) throw upcomingResult.error;
  if (liveResult.error) throw liveResult.error;
  const shouldBeLive = new Set([...(upcomingResult.data || []), ...(liveResult.data || [])].map((match) => match.competition_id));
  for (const id of pinnedSelectionCompetitions(settings, now.getTime())) shouldBeLive.add(id);
  const toEnable = intlComps.filter((competition) => shouldBeLive.has(competition.id) && !competition.live_enabled).map((competition) => competition.id);
  const toDisable = intlComps.filter((competition) => !shouldBeLive.has(competition.id) && competition.live_enabled).map((competition) => competition.id);
  if (toEnable.length) { const { error: enableError } = await db.from("competitions").update({ live_enabled: true }).in("id", toEnable); if (enableError) throw enableError; }
  if (toDisable.length) { const { error: disableError } = await db.from("competitions").update({ live_enabled: false }).in("id", toDisable); if (disableError) throw disableError; }
  return { enabled: toEnable.length, disabled: toDisable.length };
}

export const POST = GET;
