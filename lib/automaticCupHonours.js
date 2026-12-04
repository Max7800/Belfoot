// Uniquement les compétitions à finale unique. Ne jamais utiliser un classement
// de phase régulière pour déduire le champion d'un championnat à play-offs.
const CUP_IDS = new Set([
  "dd0ab0e9-0bd4-4039-ab44-b6249650007a", // Coupe de Belgique
  "a9fdcedd-0bcd-42ed-8457-a401aa365556", // Ligue des champions
  "a8408beb-72fb-48b1-b53b-e6d923f045e1", // Ligue Europa
  "c22aa24a-5b40-4d2d-a438-77812b451871", // Ligue Conférence
]);

export function confirmedCupWinner({ competition, season, matches, clubMap, now = Date.now() }) {
  if (!CUP_IDS.has(competition?.id) || competition.public_visible === false || competition.provider !== "apifootball") return null;
  const parsed = /^(\d{4})-(\d{4})$/.exec(season?.label || "");
  if (!parsed || Number(parsed[1]) < 2026 || Number(parsed[2]) !== Number(parsed[1]) + 1 || !season.id) return null;
  const finals = (matches || []).filter((match) => /^final$/i.test(String(match.round || "").trim()));
  if (finals.length !== 1) return null;
  const final = finals[0];
  if (final.status !== "finished" || !["FT", "AET", "PEN"].includes(final.status_short) || !final.external_id || !final.kickoff || !(Date.parse(final.kickoff) <= now)) return null;
  const kickoff = Date.parse(final.kickoff);
  if (kickoff < Date.parse(`${parsed[1]}-07-01T00:00:00Z`) || kickoff >= Date.parse(`${parsed[2]}-07-01T00:00:00Z`)) return null;
  if (!Number.isInteger(final.home_score) || !Number.isInteger(final.away_score) || final.home_score < 0 || final.away_score < 0 || !final.home_ext || !final.away_ext || final.home_ext === final.away_ext) return null;
  const homeId = clubMap[final.home_ext]; const awayId = clubMap[final.away_ext];
  if (!homeId || !awayId || homeId === awayId) return null;
  let homeWins;
  if (final.home_score !== final.away_score) {
    homeWins = final.home_score > final.away_score;
    // Un score divergent en finale aux tirs au but indique une donnée incohérente.
    if (final.status_short === "PEN") return null;
  } else {
    if (final.status_short !== "PEN") return null;
    const hp = final.home_penalties; const ap = final.away_penalties;
    if (!Number.isInteger(hp) || !Number.isInteger(ap) || hp < 0 || ap < 0 || hp === ap) return null;
    homeWins = hp > ap;
  }
  if (typeof final.home_winner === "boolean" && final.home_winner !== homeWins) return null;
  if (typeof final.away_winner === "boolean" && final.away_winner === homeWins) return null;
  const winnerName = String(homeWins ? final.home_name || "" : final.away_name || "").trim();
  if (!winnerName) return null;
  return { competition_id: competition.id, season_id: season.id, season_label: season.label, club_id: homeWins ? homeId : awayId, winner_name: winnerName, final_external_id: String(final.external_id) };
}

export async function saveConfirmedCupWinner(db, args) {
  const row = confirmedCupWinner(args);
  if (!row) return false;
  // Une finale verrouillée par l'administrateur n'est pas réécrite par le
  // fournisseur : ne pas publier un vainqueur calculé sur une version divergente.
  const { data: stored, error: matchError } = await db.from("matches").select("locked").eq("competition_id", row.competition_id).eq("season_id", row.season_id).eq("external_id", row.final_external_id).maybeSingle();
  if (matchError) throw matchError;
  if (!stored || stored.locked) return false;
  // Ne jamais écraser une édition déjà enregistrée : une correction est à revoir.
  const { error } = await db.from("competition_auto_honours").upsert(row, { onConflict: "competition_id,season_label", ignoreDuplicates: true });
  if (error) throw error;
  return true;
}
