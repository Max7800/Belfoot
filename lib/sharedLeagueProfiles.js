import { unstable_cache } from "next/cache";
import { buildProfile } from "./playerProfile";
import { usualRole } from "./pitchRole";
import { withFirstName } from "./officialNames";
import { NIGHTLY_SECONDS, NIGHTLY_TAG } from "./nightlyRefresh";
import { publicServerClient } from "./publicServerClient";

// Pro League et Challenger Pro League : les seuls championnats dont nous avons toutes les
// feuilles, donc les seuls où un classement a un sens.
const LEAGUES = [["144", "Pro League"], ["145", "Challenger Pro League"]];

export function slimLeagueRows(rows) {
  return rows.map(({ player_id: id, name, full_name, photo_url, position, club_name, club_logo, starts, club_id, season, ...numbers }) => ({
    ...numbers, id, name: withFirstName(name, [full_name]), photo_url, club: { name: club_name, logo_url: club_logo },
    slot: usualRole((starts || []).map(([formation, grid, minutes]) => ({ formation, grid, minutes })), position)?.slot || null,
  })).filter((row) => row.slot);
}

async function computeLeagueProfiles(league) {
  const db = publicServerClient();
  if (!db) throw new Error("Base non configurée");
  const { data, error } = await db.rpc("belgian_league_profiles", { p_league: league });
  if (error) throw error;
  if (!data?.length) throw new Error("Aucun profil lu");
  return { season: data[0].season, rows: slimLeagueRows(data) };
}

const cachedLeague = unstable_cache(computeLeagueProfiles, ["profils-championnat-v1"], { revalidate: NIGHTLY_SECONDS, tags: [NIGHTLY_TAG] });

// Une saison passée d'une division à l'autre : le championnat où il a le plus joué.
export async function readPlayerProfile(playerId) {
  const found = [];
  let failure = null;
  for (const [league, name] of LEAGUES) {
    try {
      const { season, rows } = await cachedLeague(league);
      const profile = buildProfile(rows, playerId, { name, season });
      if (profile) found.push(profile);
    } catch (error) { failure = error; }
  }
  // Un championnat illisible n'est jamais présenté comme « pas de profil ».
  if (!found.length && failure) throw failure;
  return found.sort((a, b) => b.minutes - a.minutes)[0] || null;
}
