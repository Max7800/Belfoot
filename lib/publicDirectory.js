import { unstable_cache } from "next/cache";
import { publicServerClient } from "./publicServerClient";
import { readAll } from "./readAll";

export async function readPublicDirectory(db, signal = AbortSignal.timeout(8000)) {
  if (!db) return { players: [], clubs: [] };
  const { data, error } = await readAll(() => db.from("players")
    .select("id,name,club:clubs!players_club_id_fkey!inner(id,name,team_type)")
    .eq("tracked", true).eq("active", true).abortSignal(signal));
  if (error) throw error;

  const players = data.filter(({ name, club }) => name?.trim() && club?.name?.trim() && club.team_type !== "national");
  const byName = (a, b) => a.name.localeCompare(b.name, "fr-BE") || a.id.localeCompare(b.id);
  const clubs = [...new Map(players.map(({ club }) => [club.id, club])).values()];
  return { players: players.sort(byName), clubs: clubs.sort(byName) };
}

export const loadPublicDirectory = unstable_cache(
  () => readPublicDirectory(publicServerClient()), ["public-football-directory-v1"], { revalidate: 3600 },
);
