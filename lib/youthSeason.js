import { currentSeasonStartYear } from "./playerSnapshot";

// Saison en cours chez les jeunes et les réserves (players.ext.youth_stats, relevé des
// championnats) : une ligne par championnat, le plus joué d'abord. Jamais ajoutée aux
// minutes en équipe première.
export function youthSeason(youthStats, now = new Date()) {
  if (Number.parseInt(youthStats?.season, 10) !== currentSeasonStartYear(now)) return [];
  const number = (value) => Number(value) || 0;
  return Object.values(youthStats.leagues || {}).filter((row) => number(row.appearances) > 0)
    .map(({ league, team, appearances, minutes, goals, assists }) => ({ league, team, appearances: number(appearances), minutes: number(minutes), goals: number(goals), assists: number(assists) }))
    .sort((a, b) => b.minutes - a.minutes || b.appearances - a.appearances);
}
