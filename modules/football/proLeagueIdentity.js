// Pro League et Challenger Pro League : un joueur peut y avoir deux identifiants.
const AUDITED_LEAGUES = new Set(["144", "145"]);

export async function auditProLeagueMatchIdentity(db, competition, matchId) {
  if (competition.provider !== "apifootball" || !AUDITED_LEAGUES.has(String(competition.external_id))) return 0;
  const { data, error } = await db.rpc("audit_pro_league_match_identity", { target_match_id: matchId });
  if (error) throw error;
  return data?.[0]?.conflicts || 0;
}
