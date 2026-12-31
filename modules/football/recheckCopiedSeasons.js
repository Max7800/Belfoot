// Saisons passées que le fournisseur a envoyées deux fois (copied_season_rows ; règle décrite
// dans lib/playerSeasons.js). Chacune est redemandée UNE fois : si les chiffres ont changé,
// la saison est réécrite ; sinon elle reste « à vérifier » sur la fiche. Rien n'est deviné.
import { syncCareerSeasonStats } from "./syncPlayerCareers";
import { isLeaseLost } from "@/lib/runLease";

const KEYS = ["appearances", "lineups", "minutes", "goals", "assists"];
const differs = (fresh, stored) => KEYS.some((key) => (Number(fresh?.[key]) || 0) !== (Number(stored?.[key]) || 0));

// Une ligne réellement nouvelle pour la compétition en cause, avec du temps de jeu.
export function correctedSeason(fetched, copies) {
  return copies.every((copy) => {
    const rows = fetched.filter((row) => String(row.competition?.external_id) === String(copy.competition_external_id) && Number(row.stats?.appearances) > 0);
    return rows.length > 0 && rows.every((row) => differs(row.stats, copy));
  });
}

// Renvoie { done: true } quand il ne reste rien à redemander, sinon une note.
export async function recheckCopiedSeason(db, provider, ctx = {}, now = new Date()) {
  const { data: listed, error } = await db.rpc("copied_season_rows", { p_limit: 20, p_unchecked: true });
  if (error) throw error;
  if (!listed?.length) return { done: true };
  const { player_id: playerId, season } = listed[0];
  const ids = listed.filter((row) => row.player_id === playerId && row.season === season).map((row) => row.stat_id);
  const [{ data: player, error: playerError }, { data: stats, error: statsError }] = await Promise.all([
    db.from("players").select("id,name,external_id,source,nationality,ext").eq("id", playerId).maybeSingle(),
    db.from("player_season_stats").select("id,competition_id,appearances,lineups,minutes,goals,assists").in("id", ids),
  ]);
  if (playerError || statsError) throw playerError || statsError;
  const { data: competitions, error: competitionsError } = await db.from("competitions").select("id,external_id").in("id", [...new Set((stats || []).map((row) => row.competition_id))]);
  if (competitionsError) throw competitionsError;
  const externalOf = Object.fromEntries((competitions || []).map((row) => [row.id, row.external_id]));
  const copies = (stats || []).map((row) => ({ ...row, competition_external_id: externalOf[row.competition_id] }));
  if (!player?.external_id || !copies.length) return { note: null };

  const label = `${player.name} ${season}-${season + 1}`;
  const fetched = await provider.fetchPlayerCareerSeason(player, { ...ctx, season: String(season) });
  const corrected = correctedSeason(fetched, copies);
  if (corrected) {
    // Réponse déjà reçue : l'écriture habituelle s'en sert sans second appel.
    const received = { ...provider, fetchPlayerCareerSeason: async () => fetched };
    await syncCareerSeasonStats(db, received, { provider: player.source, name: "Saison redemandée" }, player, { ...ctx, historyWork: false, season: String(season) });
  }
  const { error: savedError } = await db.from("season_rechecks").upsert({ player_id: playerId, season, corrected, checked_at: now.toISOString() }, { onConflict: "player_id,season" });
  if (savedError) throw savedError;
  return { note: corrected ? `saison corrigée : ${label}` : `saison toujours copiée : ${label}`, corrected };
}

// Un échec n'arrête jamais le suivi ; la saison sera redemandée à un prochain passage.
export async function recheckCopiedSeasons(db, provider, ctx = {}, { limit = 1, now = new Date() } = {}) {
  const notes = [];
  for (let step = 0; step < limit; step++) {
    try {
      const { done, note } = await recheckCopiedSeason(db, provider, ctx, now);
      if (done) return { done: true, notes };
      if (note) notes.push(note);
    } catch (error) {
      if (isLeaseLost(error)) throw error;
      notes.push(`saison copiée non relue (${String(error?.message || error).slice(0, 80)})`);
      break;
    }
  }
  return { done: false, notes };
}
