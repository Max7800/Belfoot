import { unstable_cache } from "next/cache";
import { loadBelgianProspects } from "./belgianProspects";
import { publicServerClient } from "./publicServerClient";
import { SHARED_SECONDS } from "./sharedPublicJson";

// Page Espoirs : un calcul pour tous les visiteurs, comme lib/sharedBelgians.js.
// Uniquement les champs affichés ; aucun score, donc rien à suivre en direct.
export function prospectsPayload({ prospects, clubs, matches }, now = new Date()) {
  const slimClub = (club) => club ? { id: club.id, name: club.name } : null;
  const clubIds = [...new Set(matches.flatMap((match) => [match.home_club_id, match.away_club_id]))];
  return {
    generatedAt: now.toISOString(),
    prospects: prospects.map(({ player, age, club, clubNeedsConfirmation, competition, totals, official }) => ({
      player: { id: player.id, name: player.name, photo_url: player.photo_url, position: player.position },
      age, club: slimClub(club), clubNeedsConfirmation, competition, totals: { minutes: totals.minutes }, official })),
    matches: matches.map(({ id, home_club_id, away_club_id, kickoff }) => ({ id, home_club_id, away_club_id, kickoff })),
    clubs: Object.fromEntries(clubIds.filter((id) => clubs[id]).map((id) => [id, slimClub(clubs[id])])),
  };
}

export async function computeSharedProspects(db) {
  if (!db) throw new Error("Base non configurée");
  const result = await loadBelgianProspects(db);
  // Un calendrier illisible ne remplace jamais un résultat complet.
  if (result.matchesUnavailable) throw new Error("Prochains matchs illisibles");
  return prospectsPayload(result);
}

const cachedProspects = unstable_cache(() => computeSharedProspects(publicServerClient()), ["espoirs-partages-v1"], { revalidate: SHARED_SECONDS });

let pending = null;
export function readSharedProspects() {
  pending ||= cachedProspects().finally(() => { pending = null; });
  return pending;
}
