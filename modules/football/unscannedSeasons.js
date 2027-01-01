// Saison en cours des Belges partis dans un championnat que le balayage ne lit pas (Kazakhstan,
// Malte, divisions inférieures…). Ils affichaient « 0 match » (01/01/2027). Plutôt que de suivre
// leur championnat, on demande la saison du joueur : un appel donne toutes ses compétitions.
// Un joueur par passage du suivi existant, une fois par semaine chacun ; aucune tâche en plus.
// Pour les petits championnats, le fournisseur n'a parfois rien : le joueur garde son tiret.
import { readAll } from "@/lib/readAll";
import { currentSeasonStart } from "@/lib/belgiansRankings";
import { isWomenTeam } from "@/lib/womenTeams";
import { hasBelgianNationality } from "@/lib/playerIdentity";
import { isLeaseLost } from "@/lib/runLease";
import { syncCareerSeasonStats } from "./syncPlayerCareers";

const DAY = 86400000;
export const UNSCANNED_EVERY_DAYS = 7;
const LIST_EVERY_MS = DAY;

// Joueurs à lire maintenant : hommes, dans un club étranger, sans relevé du balayage.
export function unscannedQueue(players, clubs, done = {}, now = Date.now()) {
  return players.filter((player) => {
    const club = clubs[player.club_id];
    return club && club.team_type !== "national" && club.ext?.country && !/^belg/i.test(club.ext.country) && !isWomenTeam(club)
      && hasBelgianNationality(player.nationality)
      && now - (Date.parse(done[player.id] || "") || 0) >= UNSCANNED_EVERY_DAYS * DAY;
  }).sort((a, b) => (Date.parse(done[a.id] || "") || 0) - (Date.parse(done[b.id] || "") || 0) || String(a.id).localeCompare(String(b.id))).map(({ id }) => id);
}

// Renvoie le nouvel état et une note éventuelle. Un appel au fournisseur au plus.
export async function readUnscannedSeason(db, provider, state = {}, ctx = {}, now = new Date()) {
  let { queue = [], done = {}, listedAt = null } = state;
  if (!queue.length) {
    if (now.getTime() - (Date.parse(listedAt || "") || 0) < LIST_EVERY_MS) return { state };
    const { data: players, error } = await readAll(() => db.from("players").select("id,club_id,nationality")
      .eq("tracked", true).eq("active", true).is("duplicate_of", null).eq("source", "apifootball").not("external_id", "is", null).is("ext->league_stats", null));
    if (error) throw error;
    const ids = [...new Set((players || []).map((player) => player.club_id).filter(Boolean))];
    const clubs = {};
    for (let from = 0; from < ids.length; from += 150) {
      const result = await db.from("clubs").select("id,name,team_type,ext").in("id", ids.slice(from, from + 150));
      if (result.error) throw result.error;
      for (const club of result.data || []) clubs[club.id] = club;
    }
    queue = unscannedQueue(players || [], clubs, done, now.getTime());
    const kept = new Set((players || []).map(({ id }) => id));
    done = Object.fromEntries(Object.entries(done).filter(([id]) => kept.has(id)));
    listedAt = now.toISOString();
  }
  const [id, ...rest] = queue;
  if (!id) return { state: { queue: [], done, listedAt } };
  const { data: player, error } = await db.from("players").select("id,name,external_id,source,nationality").eq("id", id).maybeSingle();
  if (error) throw error;
  // Marqué même en cas d'échec : il attend la semaine suivante, sans bloquer la file.
  const next = { queue: rest, done: { ...done, [id]: now.toISOString() }, listedAt };
  if (!player) return { state: next };
  try {
    // historyWork : la file des saisons passées ne lit une saison qu'une fois ; celle-ci change.
    const lines = await syncCareerSeasonStats(db, provider, { provider: "apifootball", name: "Belges à l'étranger" }, player, { ...ctx, historyWork: false, season: String(currentSeasonStart(now)) });
    return { state: next, note: `saison de ${player.name} : ${lines || "aucune"} ligne${lines > 1 ? "s" : ""}` };
  } catch (failure) {
    if (isLeaseLost(failure)) throw failure;
    return { state: next, note: `saison de ${player.name} non lue (${String(failure?.message || failure).slice(0, 80)})` };
  }
}
