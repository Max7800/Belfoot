// Rafraîchissement automatique des compétitions (cron competition-refresh) :
// règles partagées, sans dépendance au client Supabase (testables).
//
// - Toute compétition VISIBLE du site avec un fournisseur est concernée,
//   compétitions internationales comprises (qualifications U21, Ligue des nations…).
// - Chaque compétition est rafraîchie sur SA saison publique (active, sinon la
//   plus récente des saisons publiées : même règle que l'affichage public),
//   jamais sur l'année du calendrier : une campagne U21 « 2027-2028 » se joue en 2025-2026.
// - Une compétition sans saison publiée n'est pas rafraîchie (rien d'affiché).
// - Les compétitions internationales ne sont éligibles aux statistiques que
//   si le fournisseur indique explicitement une couverture des joueurs.
import { sortPublicSeasons } from "./publicSeasons";

// Budget de temps d'un passage du cron : la fonction est coupée à maxDuration
// (60 s) et une synchro complète prend 10 à 20 s. Aucune nouvelle synchro n'est
// lancée au-delà, et l'état est enregistré après CHAQUE réussite : une coupure
// ne fait plus refaire (ni repayer) les mêmes compétitions au passage suivant.
export const REFRESH_TIME_BUDGET_MS = 35000;

export function statsDeferralStreak(snapshot) {
  if (!(snapshot?.due > 0) || snapshot.attempted !== 0) return 0;
  return snapshot.deferredStreak >= 2 ? 2 : 1;
}

// Les résultats en direct restent prioritaires. Si les statistiques sont
// reportées deux fois, on avance un lot avant les autres tâches de fond.
export function refreshPriority({ detailsOnly, abroadTimeSkipped, hasLive, statsDue, previousStats }) {
  const abroad = !detailsOnly && abroadTimeSkipped;
  const streak = statsDeferralStreak(previousStats);
  const stats = !detailsOnly && statsDue && (streak >= 2 || (streak === 1 && !abroad && !hasLive));
  return { abroad, stats: Boolean(stats) };
}

export function liveResultsFirst(results, liveCompetitionIds) {
  return [...results].sort((a, b) => Number(liveCompetitionIds.has(b.competition.id)) - Number(liveCompetitionIds.has(a.competition.id)));
}

const HOUR = 3600000;
export const DRAW_WATCH_HOURS = 48;
export const DRAW_REFRESH_HOURS = 4;

// Ne déduit aucun vainqueur ni tirage : accélère uniquement la vérification du
// fournisseur après un tour à élimination directe, pour toutes les compétitions.
function knockoutOrder(value) {
  const phase = String(value || "").toLowerCase();
  if (/round of 64|32(?:e|es|ème|èmes) de finale/.test(phase)) return 0;
  if (/round of 32|16(?:e|es|ème|èmes) de finale|seizi[eè]me/.test(phase)) return 1;
  if (/round of 16|8(?:e|es|ème|èmes) de finale|huiti[eè]me/.test(phase)) return 2;
  if (/quarter[ -]?final|quart/.test(phase)) return 3;
  if (/semi[ -]?final|demi[ -]?final/.test(phase)) return 4;
  if (/\bfinal(?:e|s)?\b/.test(phase)) return 5;
  return null;
}

function tieCount(matches) {
  if (!matches.length || matches.some((m) => !m.home_club_id || !m.away_club_id || m.home_club_id === m.away_club_id)) return null;
  return new Set(matches.map((m) => [m.home_club_id, m.away_club_id].sort().join(":"))).size;
}

export function awaitingNextKnockoutRound(competitionId, finished = [], upcoming = [], now = Date.now()) {
  const recentlyFinished = finished.filter((match) => match.competition_id === competitionId
    && knockoutOrder(match.phase) != null && Number.isFinite(Date.parse(match.kickoff))
    && Date.parse(match.kickoff) <= now && now - Date.parse(match.kickoff) <= DRAW_WATCH_HOURS * HOUR)
    .sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff));
  if (!recentlyFinished.length) return false;
  const stage = knockoutOrder(recentlyFinished[0].phase);
  if (stage === 5) return false;
  const pending = upcoming.filter((match) => match.competition_id === competitionId
    && (match.status === "live" || (match.status === "scheduled" && Date.parse(match.kickoff) >= now))
    && knockoutOrder(match.phase) != null && knockoutOrder(match.phase) >= stage);
  if (pending.some((match) => knockoutOrder(match.phase) === stage)) return false;
  const later = pending.filter((match) => knockoutOrder(match.phase) > stage);
  if (!later.length) return true;
  const next = Math.min(...later.map((match) => knockoutOrder(match.phase)));
  const previousCount = tieCount(finished.filter((match) => match.competition_id === competitionId && knockoutOrder(match.phase) === stage));
  const nextCount = tieCount(later.filter((match) => knockoutOrder(match.phase) === next));
  // Les confrontations incomplètes peuvent être publiées progressivement. La
  // comparaison n'invente aucune affiche : elle décide seulement de revérifier.
  return previousCount != null && previousCount >= 2 && previousCount % 2 === 0
    && nextCount != null && nextCount < previousCount / 2;
}

export function refreshSeasonFor(seasons = []) {
  return sortPublicSeasons(seasons)[0] || null;
}

export function competitionStatsCovered(competition) {
  return competition.competition_scope !== "international" || (competition.provider === "apifootball" && competition.ext?.coverage?.players === true);
}

export function refreshTargets(competitions = [], seasons = []) {
  const byCompetition = new Map();
  for (const season of seasons) {
    if (!byCompetition.has(season.competition_id)) byCompetition.set(season.competition_id, []);
    byCompetition.get(season.competition_id).push(season);
  }
  const targets = [];
  const skipped = [];
  for (const competition of competitions) {
    if (competition.public_visible === false || !competition.provider) continue;
    const season = refreshSeasonFor(byCompetition.get(competition.id) || []);
    if (!season) { skipped.push({ competition: competition.name, reason: "aucune saison publiée" }); continue; }
    const statsEligible = competitionStatsCovered(competition);
    targets.push({ competition, season, statsEligible });
  }
  return { targets, skipped };
}
