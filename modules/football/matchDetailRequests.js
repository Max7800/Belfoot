const DAY = 24 * 60 * 60 * 1000;

export function canHavePlayerStats(match) {
  return !["WO", "AWD"].includes(match.provider_status ?? match.ext?.status_short);
}

export function playerStatsRetryAt(match, now) {
  const interval = now - Date.parse(match.kickoff) > 7 * DAY ? 7 * DAY : DAY;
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
    lineups: coverage.lineups && (live || !match.lineups_synced_at),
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
