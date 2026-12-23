// Clubs de la saison d'une compétition, en liens simples. Une lecture par jour.
import { unstable_cache } from "next/cache";
import { publicServerClient } from "./publicServerClient";
import { readAll } from "./readAll";

export async function loadCompetitionClubs(db, competitionId) {
  const { data: season, error } = await db.from("seasons").select("id,label").eq("competition_id", competitionId).eq("public_active", true).maybeSingle();
  if (error) throw error;
  if (!season) return null;
  const matches = await readAll(() => db.from("matches").select("id,home:clubs!matches_home_club_id_fkey(id,name,team_type)").eq("season_id", season.id));
  if (matches.error) throw matches.error;
  const clubs = new Map((matches.data || []).filter((row) => row.home?.name).map((row) => [row.home.id, row.home]));
  return { season: season.label, clubs: [...clubs.values()].sort((a, b) => a.name.localeCompare(b.name, "fr-BE")).map(({ id, name }) => ({ href: `/clubs/${id}`, label: name })) };
}

const cached = unstable_cache((id) => loadCompetitionClubs(publicServerClient(), id), ["competition-en-bref-v1"], { revalidate: 86400 });
export const readCompetitionClubs = (id) => cached(id).catch(() => null);
