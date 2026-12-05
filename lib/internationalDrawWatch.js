// Cibles explicitement vérifiées : les identifiants UEFA et API-Football
// appartiennent à des fournisseurs différents. Les éditions ne sont pas devinées.
export const INTERNATIONAL_DRAW_EVENTS = [
  { id: "euro-u21-2027-finals", title: "Euro U21 2027", at: "2026-11-26T17:30:00Z", watchUntil: "2027-07-04T00:00:00Z", source: "https://www.uefa.com/under21/fixtures-results/", uefaCompetition: "13", uefaSeason: "2027", round: "2002069", phase: "TOURNAMENT", knockout: true, groups: 4, teams: 16, minTeams: 4, maxTeams: 4, category: "u21", apiCompetition: "38", siteSeason: "2026-2027" },
  { id: "euro-2028-qualifying", title: "Qualifications Euro 2028", at: "2026-12-06T17:00:00Z", watchUntil: "2028-04-01T00:00:00Z", source: "https://www.uefa.com/european-qualifiers/standings/", uefaCompetition: "3", uefaSeason: "2028", round: "2002171", groups: 12, teams: 54, minTeams: 4, maxTeams: 5, category: "senior", apiCompetition: "960", siteSeason: "2027-2028" },
  { id: "u19-2027-round3", title: "Euro U19 2027 · qualifications tour 3", at: "2026-12-10T10:30:00Z", watchUntil: "2027-04-01T00:00:00Z", source: "https://www.uefa.com/under19/news/02ab-22181b41a961-5dfbab472e17-1000--uefa-under-19-championship-round-3-draw/", uefaCompetition: "24", uefaSeason: "2027", round: "2002224", groups: 7, teams: 28, category: "u19", apiCompetition: "893", siteSeason: "2027-2028" },
  { id: "u17-2027-round2", title: "Euro U17 2027 · qualifications tour 2", at: "2026-12-10T11:15:00Z", watchUntil: "2027-07-01T00:00:00Z", source: "https://www.uefa.com/under17/news/02ab-2219692229fc-aa9d0c422656-1000--uefa-european-under-17-championship-qualifying-round-2-draw/", uefaCompetition: "23", uefaSeason: "2027", round: "2002215", groups: 14, teams: 54, category: "u17", apiCompetition: "886", siteSeason: "2027-2028" },
];
export const UEFA_DRAW_SNAPSHOTS_KEY = "football_uefa_draw_snapshots";
export function drawWatchEnd(event) {
  if (event?.category === "senior" && !event.watchUntil) return Date.parse(event.at) + 30 * 86400000;
  return Date.parse(event?.watchUntil || "");
}
export function selectYouthDrawEvent({ category = null, competition = null, season = null, now = Date.now(), events = INTERNATIONAL_DRAW_EVENTS } = {}) {
  const youth = events.filter((event) => ["senior", "u17", "u19", "u21"].includes(event.category));
  if (competition) return youth.find((event) => competition.provider === "apifootball" && String(competition.external_id) === event.apiCompetition && season === event.siteSeason) || null;
  return youth.filter((event) => event.category === category && Number.isFinite(drawWatchEnd(event)) && now < drawWatchEnd(event))
    .sort((a, b) => {
      const aAt = Date.parse(a.at), bAt = Date.parse(b.at);
      const aStarted = aAt <= now, bStarted = bAt <= now;
      return aStarted !== bStarted ? (aStarted ? -1 : 1) : aStarted ? bAt - aAt : aAt - bAt;
    })[0] || null;
}
export function validStoredUefaDraw(event, groups) {
  if (!event || !Array.isArray(groups) || groups.length !== event.groups) return false;
  const ids = [], codes = [], groupIds = [];
  for (const group of groups) {
    if (!group?.id || !group.label || !Array.isArray(group.teams) || group.teams.length < (event.minTeams ?? 3) || group.teams.length > (event.maxTeams ?? 4)) return false;
    groupIds.push(group.id);
    for (const team of group.teams) {
      if (!team?.id || !/^[A-Z]{3}$/.test(team.code || "") || !team.name) return false;
      ids.push(team.id); codes.push(team.code);
    }
  }
  return new Set(groupIds).size === event.groups && ids.length === event.teams && new Set(ids).size === event.teams && new Set(codes).size === event.teams && codes.filter((code) => code === "BEL").length === 1;
}

export function upcomingInternationalDraws(now = Date.now(), settings = {}) {
  return INTERNATIONAL_DRAW_EVENTS.filter((event) => event.category !== "u21" && Number.isFinite(drawWatchEnd(event)) && now < drawWatchEnd(event))
    .map((event) => {
      const state = settings?.[UEFA_DRAW_SNAPSHOTS_KEY]?.[event.id] || {};
      return { ...event, status: state.error ? "error" : state.pending && validStoredUefaDraw(event, state.groups) ? "partial" : validStoredUefaDraw(event, state.groups) ? "available" : now < Date.parse(event.at) ? "upcoming" : "check", automatic: true, attemptedAt: state.attemptedAt || null, error: state.error || null };
    });
}
