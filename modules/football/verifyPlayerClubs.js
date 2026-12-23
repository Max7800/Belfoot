// Club d'un Belge sans feuille de match, sans bilan et sans effectif cette saison
// (players_to_verify). Le fournisseur dit où il est inscrit, en un appel. Rien n'est deviné :
// une réponse vide garde le dernier club connu, que la fiche présente comme tel.
import { upsertPlayerMembership } from "./playerMemberships";
import { loadByExternalIds, upsertExternal } from "./sync";
import { currentSeasonStartYear } from "@/lib/playerSnapshot";
import { isReserveClub } from "@/lib/playerCareer";
import { isLeaseLost } from "@/lib/runLease";

export const VERIFY_PER_RUN = 3;

// Dans l'ordre : le club déjà connu s'il est toujours cité, une équipe première, une réserve.
export function rankTeams(teams, clubs, currentClubId) {
  const score = ({ team, club }) => (isReserveClub(club || team) ? 0 : 2) + (club?.id && club.id === currentClubId ? 1 : 0);
  return teams.map((team) => ({ team, club: clubs.get(team.external_id) || null })).filter(({ club }) => club?.team_type !== "national").sort((a, b) => score(b) - score(a));
}

async function saveCheck(db, player, result, now) {
  const { error } = await db.from("players").update({ ext: { ...(player.ext || {}), club_check: { at: now.toISOString(), result } } }).eq("id", player.id).eq("locked", false);
  if (error) throw error;
}

async function verifyPlayer(db, provider, player, ctx, now) {
  const teams = await provider.fetchPlayerTeams({ external_id: player.external_id }, ctx);
  const columns = "id,external_id,name,team_type,parent_club_id,ext";
  const clubs = await loadByExternalIds(db, "clubs", "apifootball", teams.map((team) => team.external_id), columns);
  let club = null;
  for (const choice of rankTeams(teams, clubs, player.club_id)) {
    club = choice.club;
    if (club?.ext?.country) break;
    // Club absent de la base ou sans pays : impossible de savoir s'il est à l'étranger, ni
    // si c'est une sélection nationale.
    const details = await provider.fetchClubById(choice.team.external_id, ctx);
    if (!details || details.national) { club = null; continue; }
    await upsertExternal(db, "clubs", "apifootball", [{ external_id: choice.team.external_id, name: choice.team.name, logo_url: choice.team.logo_url, ext: details.country ? { country: details.country } : {} }], ["name", "logo_url"], { extMode: "merge" });
    club = (await loadByExternalIds(db, "clubs", "apifootball", [choice.team.external_id], columns)).get(choice.team.external_id) || null;
    if (club) break;
  }
  if (!club) { await saveCheck(db, player, "none", now); return "none"; }
  const year = currentSeasonStartYear(now);
  await upsertPlayerMembership(db, { playerId: player.id, club, season: `${year}-${year + 1}`, source: "apifootball", externalId: player.external_id, isPrimary: !isReserveClub(club), active: true, preserveExisting: true, ext: { club_check: now.toISOString() }, syncedAt: now.toISOString() });
  const moved = club.id !== player.club_id;
  if (moved) {
    // Pays et championnat suivront avec sa première feuille ; ceux de l'ancien club seraient faux.
    const { error } = await db.from("players").update({ club_id: club.id, country: club.ext?.country || null, competition: null }).eq("id", player.id).eq("locked", false);
    if (error) throw error;
  }
  await saveCheck(db, player, moved ? "moved" : "confirmed", now);
  return moved ? `${player.name} : ${club.name}` : "confirmed";
}

export async function verifyPlayerClubs(db, provider, ctx = {}, { limit = VERIFY_PER_RUN, now = new Date() } = {}) {
  if (!provider?.fetchPlayerTeams || limit < 1) return null;
  const { data: players, error } = await db.rpc("players_to_verify", { p_limit: limit });
  if (error) throw error;
  const moved = []; let checked = 0;
  for (const player of players || []) {
    try {
      const result = await verifyPlayer(db, provider, player, ctx, now);
      checked++;
      if (!["none", "confirmed"].includes(result)) moved.push(result);
    } catch (failure) {
      if (isLeaseLost(failure)) throw failure;
      // Réponse en échec : le joueur reste en tête de liste pour le passage suivant.
      return `clubs vérifiés : ${checked}, arrêt sur ${player.name} (${String(failure?.message || failure).slice(0, 80)})`;
    }
  }
  return checked ? `clubs vérifiés : ${checked}${moved.length ? ` (${moved.join(", ")})` : ""}` : null;
}
