// Un total agrégé n'est fiable que si toute la liste a été lue.
export function completeList(result) {
  return !result?.error && Array.isArray(result?.data) && Number.isInteger(result.count) && result.count === result.data.length;
}
export function summarizeStatusData(competitionsResult, seasonsResult, playersResult) {
  const competitions = competitionsResult?.data || [], seasons = seasonsResult?.data || [];
  const completeCompetitions = completeList(competitionsResult), completeSeasons = completeList(seasonsResult);
  return {
    competitions: competitionsResult?.error ? null : competitionsResult?.count ?? null,
    public_competitions: completeCompetitions ? competitions.filter((c) => c.public_visible !== false).length : null,
    live_competitions: completeCompetitions ? competitions.filter((c) => c.live_enabled).length : null,
    seasons: seasonsResult?.error ? null : seasonsResult?.count ?? null,
    seasons_2026: completeSeasons ? seasons.filter((season) => /2026/.test(season.label || "")).length : null,
    active_seasons: completeSeasons ? seasons.filter((season) => season.public_active).length : null,
    tracked_players: playersResult?.error ? null : playersResult?.count ?? null,
  };
}
export function technicalReadiness(report) {
  if (!report || !Array.isArray(report.environment) || !Array.isArray(report.checks) || !Array.isArray(report.migrations) || report.environment.length === 0 || report.checks.length === 0 || report.migrations.length === 0 || !Array.isArray(report.errors) || report.errors.length > 0) return false;
  const required = report.environment.filter((item) => item.required);
  return required.length > 0 && required.every((item) => item.ok === true) && report.checks.every((item) => item.ok === true) && report.migrations.every((item) => item.applied === true);
}
