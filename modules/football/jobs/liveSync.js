import "@/modules/football/thesportsdb";
import "@/modules/football/apifootball";
import { syncCompetition } from "../syncCompetition";
import { syncEvents } from "../syncEvents";
import { syncLineups } from "../syncLineups";
import { isLeaseLost } from "@/lib/runLease";
import { ensureSeason } from "../season";

// Live : même mécanique (ré-upsert scores/statuts). À planifier plus fréquemment.
export default {
  key: "football.live-sync",
  async run({ db, competitionId, ...ctx }) {
    let query = db.from("competitions").select("*").not("provider", "is", null);
    if (competitionId) query = query.eq("id", competitionId);
    else query = query.eq("live_enabled", true);
    const { data: comps, error } = await query;
    if (error) throw error;
    if (!comps?.length) return competitionId ? "compétition introuvable ou sans provider" : "aucune compétition activée pour le direct";
    const out = [];
    const lineupsOnlyTick = ctx.lineupsOnlyTick === true && !!competitionId;
    const lineupMatchIds = competitionId && Array.isArray(ctx.lineupMatchIds) ? [...new Set(ctx.lineupMatchIds)].slice(0, 2) : [];
    let remainingMatchBudget = Math.max(1, Math.min(Number(ctx.matchCap) || 3, 20));
    for (const competition of comps) {
      const season = await ensureSeason(db, competition.id, ctx.season || competition.ext?.season);
      const scores = lineupsOnlyTick ? null : await syncCompetition(db, competition, { ...ctx, mode: "live" });
      const { data: currentLive, error: liveError } = !lineupsOnlyTick && remainingMatchBudget > 0
        ? await db.from("matches").select("id").eq("competition_id", competition.id).eq("season_id", season.id).eq("status", "live").order("kickoff", { ascending: true }).limit(remainingMatchBudget)
        : { data: [], error: null };
      if (liveError) throw liveError;
      const events = currentLive?.length
        ? await syncEvents(db, competition, { ...ctx, matchCap: remainingMatchBudget, mode: "live", liveMatchIds: currentLive.map((match) => match.id) })
        : `${competition.name}: aucun événement live dans le plafond global`;
      remainingMatchBudget -= currentLive?.length || 0;
      if (!lineupsOnlyTick) out.push(`${scores} · ${events}`);
      for (const matchId of lineupMatchIds) {
        if (ctx.deadline && Date.now() >= ctx.deadline) break;
        if (ctx.requestTracker && ctx.requestTracker.count >= Number(ctx.requestLimit)) break;
        try {
          const result = await syncLineups(db, competition, {
            ...ctx, season: ctx.season || competition.ext?.season, onlyMatchId: matchId,
            lineupsOnly: true, drain: false, providerTimeoutMs: 6000, providerAttempts: 1,
          });
          out.push(typeof result === "string" ? result : result.detail);
        } catch (error) {
          if (isLeaseLost(error)) throw error;
          // Une composition momentanément indisponible ne doit pas annuler les scores.
          out.push(`${competition.name}: composition à reprendre (${String(error?.message || error).slice(0, 100)})`);
        }
      }
    }
    return out.join(" | ");
  },
};
