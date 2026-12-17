import { JPL_HISTORY_TARGET } from "@/lib/divisionHistoryTargets";

export async function auditProLeagueMatchIdentity(db, competition, matchId) {
  if (competition.provider !== "apifootball" || String(competition.external_id) !== JPL_HISTORY_TARGET.externalId) return 0;
  const { data, error } = await db.rpc("audit_pro_league_match_identity", { target_match_id: matchId });
  if (error) throw error;
  return data?.[0]?.conflicts || 0;
}
