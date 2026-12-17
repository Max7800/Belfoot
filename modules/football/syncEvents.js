import { getProvider } from "./providers";
import { seasonLabel } from "./season";
import { idMapByExternalIds } from "./sync";

export async function syncEvents(db, competition, ctx = {}) {
  const provider = getProvider(competition.provider);
  if (!provider?.fetchEvents) return `${competition.name}: events non supportés`;
  if (competition.ext?.coverage && competition.ext.coverage.fixtures?.events === false) return `${competition.name}: events non couverts`;
  const selectedSeason = seasonLabel(ctx.season);
  const { data: season, error: seasonError } = await db.from("seasons").select("id").eq("competition_id", competition.id).eq("label", selectedSeason).maybeSingle();
  if (seasonError) throw seasonError;
  if (!season) return `${competition.name}: saison ${selectedSeason} introuvable`;

  const cap = Math.max(1, Math.min(Number(ctx.eventsCap || ctx.matchCap) || 3, 40));
  let todo = [];
  let pendingBefore = 0;
  if (ctx.mode === "live") {
    const { data: live, error: liveError } = await db.from("matches").select("id,external_id,status").eq("competition_id", competition.id).eq("season_id", season.id).eq("status", "live").not("external_id", "is", null).limit(cap);
    if (liveError) throw liveError;
    const previousIds = (ctx.liveMatchIds || []).filter(Boolean);
    let previous = [];
    if (previousIds.length) {
      const { data, error } = await db.from("matches").select("id,external_id,status").eq("competition_id", competition.id).eq("season_id", season.id).in("id", previousIds).not("external_id", "is", null);
      if (error) throw error;
      previous = data || [];
    }
    todo = [...new Map([...(live || []), ...previous].map((match) => [match.id, match])).values()].slice(0, cap);
    if (!todo.length) return `${competition.name}: aucun événement live à demander`;
  } else {
    // Le marqueur couvre aussi une réponse provider vide : elle ne sera pas
    // refacturée au prochain passage.
    let finishedQuery = db.from("matches").select("id,external_id,status,events_synced_at,home_score,away_score,ext")
      .eq("competition_id", competition.id).eq("season_id", season.id).eq("status", "finished")
      .not("external_id", "is", null).order("kickoff", { ascending: false });
    if (ctx.onlyMatchId) finishedQuery = finishedQuery.eq("id", ctx.onlyMatchId);
    const { data: finished, error: finishedError } = await finishedQuery.limit(ctx.onlyMatchId ? 1 : 500);
    if (finishedError) throw finishedError;
    const eligible = (finished || []).filter((match) => !match.events_synced_at);
    pendingBefore = eligible.length;
    todo = eligible.slice(0, cap);
    if (!todo.length) return ctx.drain
      ? { detail: `${competition.name}: événements déjà à jour`, complete: true, progress: { current: 0, total: 0, unit: "matchs événements" } }
      : `${competition.name}: événements déjà à jour`;
  }

  let n = 0;
  for (const m of todo) {
    const evs = await provider.fetchEvents({ external_id: m.external_id }, ctx);
    if (ctx.onlyMatchId && m.status === "finished" && m.home_score != null && m.away_score != null
      && m.ext?.status_short !== "PEN") {
      const expectedGoals = Number(m.home_score) + Number(m.away_score);
      const eventGoals = evs.filter((event) => event.type === "goal" && /^(normal goal|penalty|own goal)$/i.test(event.detail || "")).length;
      if (eventGoals !== expectedGoals) throw new Error("Les buts des événements ne concordent pas avec le score.");
    }
    // Correspondances limitées aux équipes et joueurs de CE match (jamais la table
    // entière, tronquée au-delà du plafond Supabase). Les erreurs de lecture remontent.
    const [clubMap, playerMap] = await Promise.all([
      idMapByExternalIds(db, "clubs", competition.provider, evs.map((e) => e.team_ext)),
      idMapByExternalIds(db, "players", competition.provider, evs.map((e) => e.player_ext)),
    ]);
    const rows = evs.map((e) => ({
      minute: e.minute, type: e.type,
      player_id: playerMap[e.player_ext] || null, club_id: clubMap[e.team_ext] || null,
      provider_player_id: e.player_ext || null, provider_assist_id: e.assist_ext || null,
      player_name: e.player_name || null, assist_name: e.assist_name || null, detail: e.detail || null,
    }));
    const { error: replaceError } = await db.rpc("replace_provider_match_events", {
      target_match_id: m.id,
      target_source: competition.provider,
      event_rows: rows,
      target_synced_at: new Date().toISOString(),
      mark_complete: m.status === "finished",
    });
    if (replaceError) throw replaceError;
    n += evs.length;
  }
  const detail = `${competition.name}: ${todo.length} match${todo.length > 1 ? "s" : ""}, ${n} événements${ctx.mode === "live" ? " live" : ""}`;
  if (!ctx.drain || ctx.mode === "live") return detail;
  const total = Number(ctx.resumeState?.total) || pendingBefore;
  const remaining = Math.max(0, pendingBefore - todo.length);
  await ctx.saveCheckpoint?.({ total });
  return {
    detail: `${detail} · ${remaining} match(s) restant(s)`,
    complete: remaining === 0,
    progress: { current: Math.max(0, total - remaining), total, unit: "matchs événements" },
  };
}
