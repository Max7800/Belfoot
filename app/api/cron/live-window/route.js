import { runJob } from "@/lib/jobs";
import { getAdmin } from "@/lib/supabaseAdmin";
import { readSettingsKeys } from "@/lib/settingsKeys";

export const dynamic = "force-dynamic";
// Vercel Hobby autorise au maximum 60 secondes par Function. Le plafond de
// matchs simultanés et le verrou de job empêchent les cycles de s'empiler.
export const maxDuration = 60;

// Compositions : 60 min avant le coup d'envoi, au plus 2 appels par tick.
const LINEUP_BEFORE_MINUTES = 60;
const LINEUP_RETRY_MINUTES = 12;
const LINEUP_CAP = 2;

const DEFAULT_STRATEGY = {
  window_before_minutes: 15,
  window_after_minutes: 180,
  max_concurrent_matches: 8,
  reserved_daily_calls: 300,
};

function authorized(request) {
  const direct = request.headers.get("x-jobs-secret");
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const allowed = [process.env.JOBS_SECRET, process.env.CRON_SECRET].filter(Boolean);
  return allowed.length > 0 && (allowed.includes(direct) || allowed.includes(bearer));
}

function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

export async function GET(request) {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  const db = getAdmin();
  const now = new Date();
  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";

  try {
    const [settings, { data: competitions, error: competitionError }] = await Promise.all([
      // Réglage illisible : le direct continue avec ses valeurs par défaut.
      readSettingsKeys(db, ["football_live_strategy"]).catch(() => null),
      db.from("competitions").select("id,name,provider,ext").eq("live_enabled", true).not("provider", "is", null),
    ]);
    if (competitionError) throw competitionError;
    const strategy = { ...DEFAULT_STRATEGY, ...(settings?.football_live_strategy || {}) };
    const beforeMinutes = clamp(strategy.window_before_minutes, 5, 120, DEFAULT_STRATEGY.window_before_minutes);
    const afterMinutes = clamp(strategy.window_after_minutes, 90, 300, DEFAULT_STRATEGY.window_after_minutes);
    const maxMatches = clamp(strategy.max_concurrent_matches, 1, 20, DEFAULT_STRATEGY.max_concurrent_matches);
    const competitionIds = (competitions || []).map((competition) => competition.id);
    if (!competitionIds.length) return Response.json({ ok: true, skipped: true, reason: "Aucune compétition activée pour le direct", estimatedCalls: 0 });

    const from = new Date(now.getTime() - afterMinutes * 60000).toISOString();
    const to = new Date(now.getTime() + beforeMinutes * 60000).toISOString();
    const { data: candidates, error: matchError } = await db.from("matches")
      .select("id,competition_id,season_id,kickoff,status")
      .in("competition_id", competitionIds)
      .in("status", ["scheduled", "live"])
      .gte("kickoff", from)
      .lte("kickoff", to)
      .order("kickoff", { ascending: true })
      .limit(maxMatches);
    if (matchError) throw matchError;
    // Une fenêtre de compositions distincte ne déclenche pas les scores 1 h à l'avance.
    const lineupCompetitionIds = (competitions || []).filter((c) => c.provider === "apifootball" && c.ext?.coverage?.fixtures?.lineups !== false).map((c) => c.id);
    let lineupCandidates = [];
    if (lineupCompetitionIds.length) {
      const { data: missing, error: lineupError } = await db.from("matches")
        .select("id,competition_id,season_id,kickoff,status,external_id")
        .in("competition_id", lineupCompetitionIds).in("status", ["scheduled", "live"])
        .not("external_id", "is", null).is("lineups_synced_at", null)
        .gte("kickoff", from).lte("kickoff", new Date(now.getTime() + LINEUP_BEFORE_MINUTES * 60000).toISOString())
        .order("kickoff", { ascending: true }).limit(40);
      if (lineupError) throw lineupError;
      if (missing?.length) {
        const { data: recent, error: historyError } = await db.from("job_runs")
          .select("params").eq("job_key", "football.live-sync")
          .gte("started_at", new Date(now.getTime() - LINEUP_RETRY_MINUTES * 60000).toISOString())
          .order("started_at", { ascending: false }).limit(100);
        if (historyError) throw historyError;
        const attempted = new Set((recent || []).flatMap((run) => run.params?.lineupMatchIds || []));
        lineupCandidates = missing.filter((match) => !attempted.has(match.id))
          .sort((a, b) => Number(b.status === "live") - Number(a.status === "live") || Date.parse(a.kickoff) - Date.parse(b.kickoff))
          .slice(0, LINEUP_CAP);
      }
    }
    if (!candidates?.length && !lineupCandidates.length) return Response.json({ ok: true, skipped: true, reason: "Aucun match dans la fenêtre du direct", window: { from, to }, estimatedCalls: 0 });

    const seasonIds = [...new Set([...(candidates || []), ...lineupCandidates].map((match) => match.season_id).filter(Boolean))];
    const { data: seasons, error: seasonError } = seasonIds.length
      ? await db.from("seasons").select("id,label").in("id", seasonIds)
      : { data: [], error: null };
    if (seasonError) throw seasonError;
    const seasonMap = Object.fromEntries((seasons || []).map((season) => [season.id, season.label]));
    const competitionMap = Object.fromEntries((competitions || []).map((competition) => [competition.id, competition]));
    const groups = new Map();
    const addToGroup = (match, field) => {
      const season = seasonMap[match.season_id];
      if (!season) return;
      const key = `${match.competition_id}:${season}`;
      const group = groups.get(key) || { competitionId: match.competition_id, competition: competitionMap[match.competition_id]?.name, season, matches: [], lineupMatchIds: [] };
      group[field].push(match.id);
      groups.set(key, group);
    };
    for (const match of candidates || []) addToGroup(match, "matches");
    for (const match of lineupCandidates) addToGroup(match, "lineupMatchIds");
    const plan = [...groups.values()].map((group) => ({
      ...group, matchCap: Math.max(1, group.matches.length), lineupsOnlyTick: !group.matches.length,
      estimatedCalls: (group.matches.length ? group.matches.length + 1 : 0) + group.lineupMatchIds.length,
    }));
    const estimatedCalls = plan.reduce((total, group) => total + group.estimatedCalls, 0);
    if (dryRun) return Response.json({ ok: true, dryRun: true, window: { from, to }, estimatedCalls, plan });

    const results = [];
    for (const group of plan) {
      if (group.lineupsOnlyTick && Date.now() >= now.getTime() + 40000) continue;
      try {
        const result = await runJob("football.live-sync", {
          db,
          competitionId: group.competitionId,
          season: group.season,
          matchCap: group.matchCap,
          requestLimit: group.estimatedCalls,
          lineupMatchIds: group.lineupMatchIds,
          lineupsOnlyTick: group.lineupsOnlyTick,
          deadline: now.getTime() + 40000,
          // Contrôles trop lents : rendu au passage suivant, 3 minutes plus tard.
          startBefore: now.getTime() + 45000,
          apifootballKey: process.env.APIFOOTBALL_KEY,
          thesportsdbKey: process.env.THESPORTSDB_KEY,
        });
        results.push({ ...group, ok: true, result });
      } catch (error) {
        results.push({ ...group, ok: false, error: String(error?.message || error).slice(0, 500) });
      }
    }
    return Response.json({ ok: results.every((result) => result.ok), window: { from, to }, estimatedCalls, results }, { status: results.some((result) => result.ok) ? 200 : 500 });
  } catch (error) {
    return Response.json({ ok: false, error: String(error?.message || error).slice(0, 500) }, { status: 500 });
  }
}

export const POST = GET;
