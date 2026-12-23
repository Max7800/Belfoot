// Mercato suivi tout seul. La lecture des transferts n'était que manuelle : la dernière
// datait du 30/09/2026, et un joueur vendu en janvier serait resté affiché à son ancien
// club jusqu'à son premier match ailleurs.
//
// Par passage : un club belge (arrivées et départs) et deux Belges de l'étranger. Un
// tour complet prend un à deux jours. Un mouvement ne change l'effectif que s'il est
// effectif, le plus récent du joueur, et qu'aucune feuille de match ne le contredit.
import { getProvider } from "./providers";
import { upsertPlayerMembership } from "./playerMemberships";
import { loadByExternalIds, upsertExternal } from "./sync";
import { currentSeasonStartYear } from "@/lib/playerSnapshot";
import { isReserveClub } from "@/lib/playerCareer";
import { transferKind } from "@/lib/transfersView";
import { isLeaseLost } from "@/lib/runLease";
import { readAll } from "@/lib/readAll";

const SOURCE = "apifootball";
const CLUB_COLUMNS = "id,external_id,name,team_type,parent_club_id,ext";
const PLAYER_COLUMNS = "id,name,external_id,club_id,nationality,locked,ext";
export const WATCH_PLAYERS_PER_RUN = 2;
const CLUB_CYCLE_HOURS = 20;
// Un club à dix arrivées est repris au passage suivant plutôt que coupé en route.
const MOVES_PER_RUN = 8;
const dayOf = (now) => now.toISOString().slice(0, 10);
const isBelgian = (player) => /belg/i.test(player?.nationality || "");

// Fenêtre large : le fournisseur publie un transfert plusieurs jours après sa signature.
// `from` : premier mouvement examiné ; l'hiver rattrape l'automne, jamais relu.
export function transferPeriod(now = new Date()) {
  const year = now.getUTCFullYear();
  const day = dayOf(now).slice(5);
  if (day >= "12-20") return { id: `${year + 1}-hiver`, season: year, from: `${year}-09-20` };
  if (day <= "02-20") return { id: `${year}-hiver`, season: year - 1, from: `${year - 1}-09-20` };
  if (day >= "07-01" && day <= "09-19") return { id: `${year}-ete`, season: year, from: `${year}-06-01` };
  return null;
}

const externalId = (move) => [move.player_external_id, move.transfer_date, move.from_club_external_id || "none", move.to_club_external_id || "none"].join(":");
export const validMoves = (moves, period, today) => moves
  .filter((move) => /^\d{4}-\d{2}-\d{2}$/.test(move.transfer_date || "") && move.transfer_date >= period.from && move.transfer_date <= today)
  .filter((move) => !(move.from_club_external_id && move.from_club_external_id === move.to_club_external_id))
  .sort((a, b) => a.transfer_date.localeCompare(b.transfer_date));

// Dernier mouvement d'un joueur. Le même jour, un retour de prêt précède souvent un
// nouveau départ : on suit la chaîne ; si elle ne mène pas à un seul club, rien n'est conclu.
export function latestMove(moves) {
  const last = moves.at(-1);
  if (!last) return null;
  const sameDay = moves.filter((move) => move.transfer_date === last.transfer_date);
  const left = new Set(sameDay.map((move) => move.from_club_external_id).filter(Boolean));
  const ends = sameDay.filter((move) => !move.to_club_external_id || !left.has(move.to_club_external_id));
  return new Set(ends.map((move) => move.to_club_external_id || "")).size === 1 ? ends[0] : null;
}

async function must(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function storeMove(db, move, { player, from, to, season, now }) {
  const known = await must(db.from("player_transfers").select("id,locked,to_club_id").eq("source", SOURCE).eq("external_id", externalId(move)).maybeSingle());
  if (known && (known.locked || known.to_club_id || !to)) return;
  const at = now.toISOString();
  const row = {
    player_id: player?.id || null, player_external_id: move.player_external_id, player_name: move.player_name,
    from_club_id: from?.id || null, to_club_id: to?.id || null, from_club_external_id: move.from_club_external_id, to_club_external_id: move.to_club_external_id,
    from_club_name: move.from_club_name, to_club_name: move.to_club_name, transfer_date: move.transfer_date, transfer_type: move.transfer_type,
    season_start_year: season, source: SOURCE, external_id: externalId(move), ext: move.ext || {}, synced_at: at, updated_at: at,
  };
  await must(known ? db.from("player_transfers").update(row).eq("id", known.id) : db.from("player_transfers").insert(row));
}

// Club absent de la base, ou sans pays : complété pour un Belge seulement.
async function ensureClub(db, provider, move, ctx) {
  const id = move.to_club_external_id;
  const details = await provider.fetchClubById(id, ctx);
  if (!details || details.national) return null;
  await upsertExternal(db, "clubs", SOURCE, [{ external_id: id, name: details.name || move.to_club_name, logo_url: details.logo_url || undefined, ext: details.country ? { country: details.country } : {} }], ["name", "logo_url"], { extMode: "merge" });
  return (await loadByExternalIds(db, "clubs", SOURCE, [id], CLUB_COLUMNS)).get(String(id)) || null;
}

// Une feuille de match postérieure dans un autre club l'emporte sur la date du fournisseur.
async function playedElsewhere(db, player, move, clubId, now) {
  const rows = await must(db.from("match_player_stats").select("id,club_id,minutes,matches!inner(kickoff)").eq("player_id", player.id).gt("minutes", 0)
    .gt("matches.kickoff", `${move.transfer_date}T23:59:59Z`).lte("matches.kickoff", now.toISOString()).limit(50));
  const ids = [...new Set((rows || []).map((row) => row.club_id).filter((id) => id && id !== clubId))];
  if (!ids.length) return false;
  const clubs = await must(db.from("clubs").select("id,name,team_type,parent_club_id").in("id", ids));
  return (clubs || []).some((club) => club.team_type !== "national" && club.parent_club_id !== clubId);
}

const sameFamily = (a, b) => Boolean(a && b) && (a.parent_club_id === b.id || b.parent_club_id === a.id || (a.parent_club_id && a.parent_club_id === b.parent_club_id));

// Renvoie une phrase si l'effectif a changé, null sinon.
async function applyMove(db, provider, { player, move, clubs, season, now }, ctx) {
  if (!player || player.locked || !move || transferKind(move.transfer_type) === "end") return null;
  let to = clubs.get(String(move.to_club_external_id || "")) || null;
  if (move.to_club_external_id && (!to || (!to.ext?.country && to.team_type !== "national")) && isBelgian(player)) {
    to = await ensureClub(db, provider, move, ctx) || to;
    if (to) clubs.set(String(move.to_club_external_id), to);
  }
  const from = clubs.get(String(move.from_club_external_id || "")) || null;
  if (to?.team_type === "national") return null;
  const current = player.club_id ? (await must(db.from("clubs").select(CLUB_COLUMNS).eq("id", player.club_id).maybeSingle())) : null;
  // Entre une équipe première et sa réserve : ce n'est pas un départ.
  if (to && (to.id === player.club_id || sameFamily(current, to))) return null;
  // Départ sans destination connue : détaché de l'équipe quittée. Un Belge garde son dernier
  // club, que sa fiche présente comme tel : « sans club » serait une affirmation de trop.
  if (!to && (!from || from.id !== player.club_id || isBelgian(player))) return null;
  if (await playedElsewhere(db, player, move, to?.id || null, now)) return null;

  const at = now.toISOString();
  for (const clubId of new Set([from?.id, player.club_id].filter((id) => id && id !== to?.id))) {
    await must(db.from("player_team_seasons").update({ active: false, left_at: move.transfer_date, synced_at: at, updated_at: at })
      .eq("player_id", player.id).eq("club_id", clubId).eq("season_start_year", season).eq("locked", false));
  }
  if (to) await upsertPlayerMembership(db, {
    playerId: player.id, club: to, season: `${season}-${season + 1}`, source: SOURCE, externalId: player.external_id, isPrimary: !isReserveClub(to),
    membershipType: transferKind(move.transfer_type) === "loan" ? "loan" : "permanent", joinedAt: move.transfer_date, leftAt: null, active: true,
    ext: { transfer_type: move.transfer_type }, syncedAt: at,
  });
  // Championnat de l'ancien club retiré : le nouveau suivra avec sa première feuille.
  await must(db.from("players").update({ club_id: to?.id || null, competition: null, ...(to ? { country: to.ext?.country || null, active: true } : {}), synced_at: at }).eq("id", player.id).eq("locked", false));
  return `${player.name} : ${from?.name || move.from_club_name || current?.name || "?"} → ${to?.name || "sans club"}`;
}

async function belgianClubs(db, season) {
  const competitions = await must(db.from("competitions").select("id").eq("provider", SOURCE).in("external_id", ["144", "145"]));
  const seasons = await must(db.from("seasons").select("id").in("competition_id", (competitions || []).map((row) => row.id)).ilike("label", `${season}%`));
  if (!seasons?.length) return [];
  const { data, error } = await readAll(() => db.from("matches").select("id,home_club_id").in("season_id", seasons.map((row) => row.id)));
  if (error) throw error;
  return [...new Set((data || []).map((row) => row.home_club_id).filter(Boolean))].sort();
}

// Arrivées et départs d'un club belge, tous joueurs confondus.
async function watchClub(db, provider, clubId, period, now, ctx) {
  const club = await must(db.from("clubs").select(CLUB_COLUMNS).eq("id", clubId).maybeSingle());
  if (!club?.external_id) return { done: true, moved: [] };
  const moves = validMoves(await provider.fetchTeamTransfers(club, ctx), period, dayOf(now));
  const ids = moves.map(externalId);
  const known = new Set(ids.length ? (await must(db.from("player_transfers").select("external_id").eq("source", SOURCE).in("external_id", ids)) || []).map((row) => row.external_id) : []);
  const fresh = [...new Map(moves.filter((move) => !known.has(externalId(move))).map((move) => [externalId(move), move])).values()];
  const players = [...new Set(fresh.map((move) => move.player_external_id))];
  const batch = []; let count = 0;
  for (const id of players) { const own = fresh.filter((move) => move.player_external_id === id); if (count && count + own.length > MOVES_PER_RUN) break; batch.push([id, own]); count += own.length; }
  const clubs = await loadByExternalIds(db, "clubs", SOURCE, batch.flatMap(([, own]) => own.flatMap((move) => [move.from_club_external_id, move.to_club_external_id])).filter(Boolean), CLUB_COLUMNS);
  const rows = await loadByExternalIds(db, "players", SOURCE, batch.map(([id]) => id), PLAYER_COLUMNS);
  const moved = [];
  for (const [id, own] of batch) {
    let player = rows.get(id) || null;
    const last = latestMove(own);
    const arriving = clubs.get(String(last?.to_club_external_id || ""));
    if (!player && arriving?.ext?.country && /^belg/i.test(arriving.ext.country)) {
      player = await must(db.from("players").insert({ source: SOURCE, external_id: id, name: own.at(-1).player_name, club_id: null, active: true, tracked: false, ext: { transfer_only: true }, synced_at: now.toISOString() }).select(PLAYER_COLUMNS).single());
    }
    // Un mouvement plus récent déjà connu (autre club lu avant) garde la main.
    const later = last ? await must(db.from("player_transfers").select("id").eq("source", SOURCE).eq("player_external_id", id).gt("transfer_date", last.transfer_date).lte("transfer_date", dayOf(now)).limit(1)) : null;
    const change = later?.length ? null : await applyMove(db, provider, { player, move: last, clubs, season: period.season, now }, ctx);
    if (change) moved.push(change);
    // Enregistré en dernier : une coupure laisse le mouvement « nouveau » pour la suite.
    for (const move of own) await storeMove(db, move, { player, from: clubs.get(String(move.from_club_external_id || "")), to: clubs.get(String(move.to_club_external_id || "")), season: period.season, now });
  }
  return { done: batch.length === players.length, moved, name: club.name };
}

// Tous les transferts d'un Belge de l'étranger : la source la plus sûre pour son club.
async function watchPlayer(db, provider, player, period, now, ctx) {
  const moves = validMoves(await provider.fetchPlayerTransfers(player, ctx), period, dayOf(now));
  let change = null;
  if (moves.length) {
    const clubs = await loadByExternalIds(db, "clubs", SOURCE, moves.flatMap((move) => [move.from_club_external_id, move.to_club_external_id]).filter(Boolean), CLUB_COLUMNS);
    const last = latestMove(moves);
    const seen = last && (await must(db.from("player_transfers").select("id").eq("source", SOURCE).eq("external_id", externalId(last)).maybeSingle()));
    // Déjà traité : appliqué de nouveau seulement si une synchronisation l'a remis au club quitté.
    const reverted = seen && player.club_id === clubs.get(String(last.from_club_external_id || ""))?.id;
    if (last && (!seen || reverted)) change = await applyMove(db, provider, { player, move: last, clubs, season: period.season, now }, ctx);
    for (const move of moves) await storeMove(db, move, { player, from: clubs.get(String(move.from_club_external_id || "")), to: clubs.get(String(move.to_club_external_id || "")), season: period.season, now });
  }
  const { ext } = await must(db.from("players").select("ext").eq("id", player.id).maybeSingle()) || {};
  await must(db.from("players").update({ ext: { ...(ext || {}), transfers_checked_at: now.toISOString() } }).eq("id", player.id).eq("locked", false));
  return change;
}

// Clubs sans pays : un par passage, toute l'année.
export async function fillClubCountry(db, provider, ctx = {}, now = new Date()) {
  const [club] = await must(db.rpc("clubs_without_country", { p_limit: 1 })) || [];
  if (!club) return null;
  const details = await provider.fetchClubById(club.external_id, ctx);
  await upsertExternal(db, "clubs", SOURCE, [{ external_id: club.external_id, name: club.name, logo_url: club.logo_url, ext: { country_checked_at: now.toISOString(), ...(details?.country ? { country: details.country } : {}) } }], ["name", "logo_url"], { extMode: "merge" });
  return `pays de ${club.name} : ${details?.country || "inconnu"}`;
}

export async function watchTransfers(db, previous = null, ctx = {}, { now = new Date(), provider = getProvider(SOURCE), callsLeft = () => 10, timeLeft = () => true } = {}) {
  const period = transferPeriod(now);
  // Saison pas encore basculée dans Belfoot, ou hors mercato : rien.
  if (!period || period.season !== currentSeasonStartYear(now) || !provider?.fetchPlayerTransfers) return { state: previous, note: null };
  const state = previous?.period === period.id ? { ...previous } : { period: period.id, clubs: [], index: 0, cycleAt: null };
  const moved = []; const notes = []; let read = 0;
  const due = now.getTime() - (Date.parse(state.cycleAt || "") || 0) >= CLUB_CYCLE_HOURS * 3600000;
  try {
    if (state.index >= state.clubs.length && due) { state.clubs = await belgianClubs(db, period.season); state.index = 0; state.cycleAt = now.toISOString(); }
    if (state.index < state.clubs.length && callsLeft() >= 3 && timeLeft()) {
      const result = await watchClub(db, provider, state.clubs[state.index], period, now, ctx);
      moved.push(...result.moved); read++;
      if (result.done) state.index++;
    }
    const players = callsLeft() >= 2 && timeLeft() ? await must(db.rpc("players_to_check_transfers", { p_limit: WATCH_PLAYERS_PER_RUN })) : [];
    for (const player of players || []) {
      if (callsLeft() < 2 || !timeLeft()) break;
      const change = await watchPlayer(db, provider, player, period, now, ctx);
      read++;
      if (change) moved.push(change);
    }
  } catch (error) {
    if (isLeaseLost(error)) throw error;
    notes.push(`mercato interrompu (${String(error?.message || error).slice(0, 80)})`);
  }
  state.last = { at: now.toISOString(), read, moved: [...moved, ...(state.last?.moved || [])].slice(0, 30) };
  if (moved.length) notes.unshift(`mercato : ${moved.join(", ")}`);
  return { state, note: notes.join(" · ") || null };
}
