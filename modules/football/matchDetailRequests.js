const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export function canHavePlayerStats(match) {
  return !["WO", "AWD"].includes(match.provider_status ?? match.ext?.status_short);
}

export function playerStatsRetryAt(match, now) {
  const age = now - Date.parse(match.kickoff);
  // Un rattrapage anticipé après la première feuille vide, puis le rythme
  // quotidien/historique déjà plafonné. Pas de nouveau cron ni de boucle live.
  const interval = Number.isFinite(age) && age >= 0 && age < 3 * HOUR && !match.player_stats_retry_at ? HOUR : age > 7 * DAY ? 7 * DAY : DAY;
  return new Date(now + interval).toISOString();
}

export function delayedPlayerStats(match, coverage, now) {
  return coverage.playerStats && match.status === "finished" && canHavePlayerStats(match)
    && !match.player_stats_synced_at && Date.parse(match.player_stats_retry_at) > now
    ? match.player_stats_retry_at : null;
}

export function matchDetailRequests(match, coverage, now, { forcePlayerStats = false } = {}) {
  const live = match.status === "live";
  return {
    // Une composition récupérée avant le coup d'envoi est confirmée après le match.
    lineups: coverage.lineups && (live || !match.lineups_synced_at || (match.status === "finished" && Date.parse(match.lineups_synced_at) < Date.parse(match.kickoff))),
    playerStats: coverage.playerStats && canHavePlayerStats(match) && (live || (!match.player_stats_synced_at
      && (forcePlayerStats || !delayedPlayerStats(match, coverage, now)))),
    teamStats: coverage.teamStats && (live || !match.team_stats_synced_at),
  };
}

export function completePlayerStats(stats, clubMap, match, minimumPerClub) {
  const { home_club_id: home, away_club_id: away } = match;
  if (!home || !away || home === away) return false;
  const homePlayers = new Set();
  const awayPlayers = new Set();
  for (const row of stats) {
    if (!row.player_ext || !Number.isInteger(Number(row.minutes)) || Number(row.minutes) <= 0) continue;
    const club = clubMap[row.team_ext];
    if (club === home) homePlayers.add(row.player_ext);
    if (club === away) awayPlayers.add(row.player_ext);
  }
  return homePlayers.size >= minimumPerClub && awayPlayers.size >= minimumPerClub
    && ![...homePlayers].some((id) => awayPlayers.has(id));
}

/** Une composition confirmée contient les onze titulaires distincts des deux équipes.
 * Un titulaire sans identifiant fournisseur compte par son maillot et son nom : il
 * retenait sinon toute la composition d'avant-match. */
export function completeMatchLineups(lineups, clubMap, match) {
  const { home_club_id: home, away_club_id: away } = match;
  if (!home || !away || home === away) return false;
  const starters = new Map([[home, new Set()], [away, new Set()]]);
  for (const team of lineups) {
    const club = clubMap[team.team_ext];
    if (!starters.has(club)) continue;
    for (const row of team.players || []) {
      const person = row.player_ext || (row.player_name && row.number != null ? `${row.team_ext}:${row.number}:${row.player_name}` : null);
      if (row.starter && person && clubMap[row.team_ext] === club) starters.get(club).add(person);
    }
  }
  return starters.get(home).size === 11 && starters.get(away).size === 11
    && ![...starters.get(home)].some((id) => starters.get(away).has(id));
}
