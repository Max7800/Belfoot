// Lectures publiques des métadonnées de page (layout.js serveur). Toujours tolérantes.
// null : la fiche n'existe pas (page 404, jamais indexée). undefined : la base n'a pas
// répondu. Les confondre retirerait de Google une vraie fiche à chaque lenteur.
import { clubMetadata, competitionMetadata, competitionTransfersMetadata, forumCategoryMetadata, matchMetadata, playerMetadata, topicMetadata } from "./pageMetadata";
import { visibleTopicsQuery } from "./forumQueries";
import { resolveCompetitionRoute } from "./competitionRoutes";
import { safeRead } from "./publicServerClient";
import { fullPlayerName } from "./officialNames";
import { cache } from "react";

const one = async (query) => { const { data, error } = await query; if (error) throw error; return data; };
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// La page est ensuite gardée plusieurs heures (next.config.js) : deux nouveaux essais avant
// de la rendre sans son nom ni son titre.
const identity = async (query) => {
  for (let attempt = 0; ; attempt++) {
    try {
      const { data, error } = await query();
      if (!error) return data ?? null;
      // 22P02 : l'adresse ne contient pas un identifiant valable, la fiche ne peut pas exister.
      if (error.code === "22P02") return null;
    } catch { /* base muette : nouvel essai */ }
    if (attempt >= 2) return undefined;
    await pause(300 * (attempt + 1));
  }
};

export const loadPlayerIdentity = cache(async (db, id) => {
  if (!db || !id) return undefined;
  const player = await identity(() => db.from("players").select("id,name,first_name,position,nationality,photo_url,club_id,duplicate_of").eq("id", id).maybeSingle());
  if (!player) return player;
  const named = { ...player, name: fullPlayerName(player) };
  if (!player.club_id) return named;
  return { ...named, club: await safeRead(() => one(db.from("clubs").select("id,name,logo_url").eq("id", player.club_id).maybeSingle())) };
});
export const loadClubIdentity = cache(async (db, id) => db && id
  ? identity(() => db.from("clubs").select("id,name,logo_url,ext").eq("id", id).maybeSingle()) : undefined);

export async function loadPlayerMetadata(db, id) {
  const player = await loadPlayerIdentity(db, id);
  return playerMetadata(player, player?.club);
}

export async function loadClubMetadata(db, id) {
  const club = await loadClubIdentity(db, id);
  return clubMetadata(club ? { ...club, country: club.ext?.country || null } : club);
}

// Métadonnées et préchargement partagent la même lecture pendant un rendu.
// Le cache React est limité à la requête serveur : les changements admin restent visibles.
const readCompetitions = cache(async (db) => identity(() => db.from("competitions").select("id,name,slug,header_title,logo_url,banner_url,public_visible,competition_scope,ext")));

export async function loadCompetitionIdentity(db, slug) {
  if (!db || !slug) return undefined;
  const competitions = await readCompetitions(db);
  if (!competitions) return undefined;
  return resolveCompetitionRoute(competitions, slug) || null;
}

export const loadCompetitionSeason = cache(async (db, id) => (await safeRead(() => one(db.from("seasons").select("label").eq("competition_id", id).eq("public_active", true).maybeSingle())))?.label || null);

export async function loadCompetitionMetadata(db, slug) {
  const competition = await loadCompetitionIdentity(db, slug);
  if (!competition) return competitionMetadata(competition);
  return competitionMetadata(competition, await loadCompetitionSeason(db, competition.id));
}

export async function loadCompetitionTransfersMetadata(db, slug) {
  return competitionTransfersMetadata(await loadCompetitionIdentity(db, slug));
}

// Même règle que le sitemap : un sujet sans message visible n'est pas indexé.
export const loadTopicIdentity = cache(async (db, id) => db && id ? safeRead(() => one(visibleTopicsQuery(db, "id,title").eq("id", id).maybeSingle())) : null);
export async function loadTopicMetadata(db, id) {
  return topicMetadata(await loadTopicIdentity(db, id));
}

export const loadForumCategory = cache(async (db, slug) => db && slug ? safeRead(() => one(db.from("forum_categories").select("name,slug,description").eq("slug", slug).maybeSingle())) : null);
export async function loadForumCategoryMetadata(db, slug) {
  return forumCategoryMetadata(await loadForumCategory(db, slug));
}

export const loadMatchIdentity = cache(async (db, id) => {
  if (!db || !id) return undefined;
  const match = await identity(() => db.from("matches").select("id,kickoff,status,home_score,away_score,home_club_id,away_club_id,competition_id").eq("id", id).maybeSingle());
  if (!match) return match;
  const clubIds = [match.home_club_id, match.away_club_id].filter(Boolean);
  const [clubs, competition] = await Promise.all([
    clubIds.length ? safeRead(() => one(db.from("clubs").select("id,name,logo_url").in("id", clubIds)), []) : [],
    match.competition_id ? safeRead(() => one(db.from("competitions").select("id,name,slug,public_visible").eq("id", match.competition_id).maybeSingle())) : null,
  ]);
  const byId = Object.fromEntries((clubs || []).map((club) => [club.id, club]));
  return { match, home: byId[match.home_club_id], away: byId[match.away_club_id], competition };
});

export async function loadMatchMetadata(db, id) {
  const found = await loadMatchIdentity(db, id);
  return found ? matchMetadata(found.match, found.home, found.away, found.competition) : matchMetadata(found);
}
