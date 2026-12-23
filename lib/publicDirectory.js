import { unstable_cache } from "next/cache";
import { publicServerClient } from "./publicServerClient";
import { readAll } from "./readAll";
import { fullPlayerName } from "./officialNames";

export async function readPublicDirectory(db, signal = AbortSignal.timeout(8000)) {
  if (!db) return { players: [], clubs: [] };
  const { data, error } = await readAll(() => db.from("players")
    .select("id,name,first_name,club:clubs!players_club_id_fkey!inner(id,name,team_type)")
    // Tous les Belges, et les étrangers suivis de nos championnats. 367 Belges de Belgique,
    // dont la moitié avaient joué cette saison, manquaient ici le 23/12/2026.
    .or("tracked.is.true,nationality.ilike.%belg%").eq("active", true).is("duplicate_of", null).abortSignal(signal));
  if (error) throw error;

  const players = data.filter(({ name, club }) => name?.trim() && club?.name?.trim() && club.team_type !== "national");
  // « Joaquin Seys », rangé à Seys.
  const family = (name) => name.replace(/^\S+\s+/, "");
  const byFamily = (a, b) => family(a.name).localeCompare(family(b.name), "fr-BE") || a.name.localeCompare(b.name, "fr-BE") || a.id.localeCompare(b.id);
  const byName = (a, b) => a.name.localeCompare(b.name, "fr-BE") || a.id.localeCompare(b.id);
  const clubs = [...new Map(players.map(({ club }) => [club.id, club])).values()];
  return { players: players.map(({ id, name, first_name, club }) => ({ id, name: fullPlayerName({ name, first_name }), club })).sort(byFamily), clubs: clubs.sort(byName) };
}

export const loadPublicDirectory = unstable_cache(
  () => readPublicDirectory(publicServerClient()), ["public-football-directory-v3"], { revalidate: 3600 },
);
