import { unstable_cache } from "next/cache";
import { loadBelgianProspects } from "./belgianProspects";
import { publicServerClient } from "./publicServerClient";
import { NIGHTLY_SECONDS, NIGHTLY_TAG } from "./nightlyRefresh";

// Page Espoirs : un calcul pour tous les visiteurs, refait chaque nuit (lib/nightlyRefresh.js).
// Uniquement les champs affichés ; aucun score, donc rien à suivre en direct.
export function prospectsPayload({ prospects, clubs, matches, teams = [], unlisted = [], latest = [] }, now = new Date()) {
  const slimClub = (club) => club ? { id: club.id, name: club.name, logo_url: club.logo_url || null } : null;
  const clubIds = [...new Set(matches.flatMap((match) => [match.home_club_id, match.away_club_id]))];
  return {
    generatedAt: now.toISOString(), freshSeconds: NIGHTLY_SECONDS,
    prospects: prospects.map(({ player, age, club, clubNeedsConfirmation, competition, totals, benched = 0, otherTeam, lastMatch, form = null, place = null, maxAge = null, abroad = null, otherCountry = null, otherYouth = null, youth = null, selection }) => ({
      player: { id: player.id, name: player.name, photo_url: player.photo_url, position: player.position },
      age, maxAge, abroad, otherCountry, otherYouth, form, place, club: slimClub(club), clubNeedsConfirmation, competition,
      totals: { appearances: totals.appearances, minutes: totals.minutes, goals: totals.goals, assists: totals.assists },
      benched, youth,
      otherTeam: otherTeam ? { name: otherTeam.name, minutes: otherTeam.minutes } : null,
      lastMatch: lastMatch ? { kickoff: lastMatch.kickoff, minutes: lastMatch.minutes } : null,
      selection: selection ? { level: selection.level, current: selection.current, worldCup: selection.worldCup } : null,
    })),
    latest,
    unlisted: unlisted.map(({ name, club, level }) => ({ name, club, level })),
    teams: teams.map(({ id, level }) => ({ id, level })),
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

const cachedProspects = unstable_cache(() => computeSharedProspects(publicServerClient()), ["espoirs-partages-v12"], { revalidate: NIGHTLY_SECONDS, tags: [NIGHTLY_TAG] });

let pending = null;
export function readSharedProspects() {
  pending ||= cachedProspects().finally(() => { pending = null; });
  return pending;
}
