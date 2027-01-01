import { currentLeagueStats, freshenLeagueStats, preferAssignedPlayerStats, providerRating } from "./playerStats";

const year = (value) => Number((String(value || "").match(/\d{4}/) || [0])[0]);

// Saison en cours = année de début : 2026 de juillet 2026 à juin 2027. Un
// championnat en année civile (MLS, Japon…) a « 2026 » : même saison.
export const currentSeasonStart = (now = new Date()) => (now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1);

// Le balayage porte sur un championnat. On complète le cumul du club
// seulement quand les lignes existantes sont attribuées à des coupes distinctes.
export function seasonTotals(rows = [], scan = null, now = new Date(), { clubId, competitions } = {}) {
  const leagueStats = currentLeagueStats(scan);
  const provider = preferAssignedPlayerStats(rows);
  const usable = !clubId || !leagueStats?.club_id || leagueStats.club_id === clubId;
  const assigned = usable && leagueStats?.league_id
    ? freshenLeagueStats(provider, leagueStats, (row) => String(competitions?.[row.competition_id]?.external_id) === String(leagueStats.league_id))
    : provider;
  const totals = latestTotals(assigned, now);
  if (!(Number(leagueStats?.appearances) > 0) || year(leagueStats.season) !== currentSeasonStart(now)
    || (clubId && leagueStats.club_id && leagueStats.club_id !== clubId)) return totals;
  const league = latestTotals([{ ...leagueStats, rating: providerRating(leagueStats.rating) }], now);
  if (!totals.appearances) return league;
  if (!clubId || leagueStats.club_id !== clubId || !leagueStats.league_id || league.season !== totals.season) return totals;

  const sameClubSeason = assigned.filter((row) => year(row.season) === league.season && (!row.club_id || row.club_id === clubId));
  const separateCompetitions = sameClubSeason.every((row) => {
    const competition = competitions?.[row.competition_id];
    if (!competition || String(competition.external_id) === String(leagueStats.league_id)) return false;
    return competition.competition_scope === "europe" || competition.competition_type === "cup"
      || competition.ext?.providerType?.toLowerCase() === "cup";
  });
  if (!separateCompetitions) return totals;
  return {
    ...totals,
    appearances: totals.appearances + league.appearances,
    minutes: totals.minutes + league.minutes,
    goals: totals.goals + league.goals,
    assists: totals.assists + league.assists,
    ratingAppearances: totals.appearances,
  };
}

export function latestTotals(rows = [], now = new Date()) {
  const current = rows.filter((row) => year(row.season) >= currentSeasonStart(now));
  const latest = Math.max(0, ...current.map((row) => year(row.season)));
  const selected = latest ? current.filter((row) => year(row.season) === latest) : [];
  const sum = (key) => selected.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  // Pondérée par les matchs : une soirée de coupe ne pèse pas autant que vingt journées.
  const rated = selected.filter((row) => Number(row.rating) > 0).map((row) => ({ rating: Number(row.rating), weight: Number(row.appearances) || 1 }));
  const weight = rated.reduce((total, row) => total + row.weight, 0);
  return { season: latest || "—", appearances: sum("appearances"), minutes: sum("minutes"), goals: sum("goals"), assists: sum("assists"), rating: weight ? Math.round(rated.reduce((total, row) => total + row.rating * row.weight, 0) / weight * 1e4) / 1e4 : null };
}

// Classements des Belges à l'étranger (saison en cours) : buteurs, passeurs,
// notes (au moins 3 matchs joués).
export function rankBelgians(items) {
  const top = (key, value, filter = () => true) => items.filter((item) => filter(item) && value(item) > 0).sort((a, b) => value(b) - value(a) || a.player.name.localeCompare(b.player.name, "fr")).slice(0, 5).map((item) => ({ item, value: value(item) }));
  return [
    { key: "goals", title: "Buteurs", rows: top("goals", (item) => item.totals.goals), format: (value) => `${value} but${value > 1 ? "s" : ""}` },
    { key: "assists", title: "Passeurs", rows: top("assists", (item) => item.totals.assists), format: (value) => `${value} passe${value > 1 ? "s" : ""}` },
    { key: "rating", title: "Meilleures notes", rows: top("rating", (item) => Number(item.totals.rating) || 0, (item) => (item.totals.ratingAppearances ?? item.totals.appearances) >= 3), format: (value) => value.toFixed(2) },
  ];
}
