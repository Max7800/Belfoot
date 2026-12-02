// Les historiques sont une tâche de fond : ils attendent la fin de la fenêtre
// utilisée par le cron du direct pour les compétitions où celui-ci est activé.
function minutes(value, min, max, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
}

export async function historyMustWaitForLive(db, settings = {}, now = Date.now()) {
  const strategy = settings.football_live_strategy || {};
  const before = minutes(strategy.window_before_minutes, 5, 120, 15);
  const after = minutes(strategy.window_after_minutes, 90, 300, 180);
  const competitions = await db.from("competitions").select("id").eq("live_enabled", true).not("provider", "is", null);
  if (competitions.error) throw competitions.error;
  const ids = (competitions.data || []).map((item) => item.id);
  if (!ids.length) return false;
  const matches = await db.from("matches").select("id").in("competition_id", ids)
    .in("status", ["scheduled", "live"])
    .gte("kickoff", new Date(now - after * 60000).toISOString())
    .lte("kickoff", new Date(now + before * 60000).toISOString()).limit(1);
  if (matches.error) throw matches.error;
  return Boolean(matches.data?.length);
}
