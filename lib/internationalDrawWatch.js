// Cibles explicitement vérifiées : les identifiants UEFA et API-Football
// appartiennent à des fournisseurs différents. Les éditions ne sont pas devinées.
export const INTERNATIONAL_DRAW_EVENTS = [
  // API-Football range cette édition sous 2027 : Belfoot la libelle 2027-2028.
  // Vérifié par les 24 matchs de juin 2027 de la saison publique active.
  { id: "euro-u21-2027-finals", title: "Euro U21 2027", at: "2026-11-26T17:30:00Z", watchUntil: "2027-07-04T00:00:00Z", source: "https://www.uefa.com/under21/fixtures-results/", uefaCompetition: "13", uefaSeason: "2027", round: "2002069", phase: "TOURNAMENT", knockout: true, groups: 4, teams: 16, minTeams: 4, maxTeams: 4, category: "u21", apiCompetition: "38", siteSeason: "2027-2028" },
  { id: "euro-2028-qualifying", title: "Qualifications Euro 2028", at: "2026-12-06T17:00:00Z", watchUntil: "2028-04-01T00:00:00Z", source: "https://www.uefa.com/european-qualifiers/standings/", uefaCompetition: "3", uefaSeason: "2028", round: "2002171", groups: 12, teams: 54, minTeams: 4, maxTeams: 5, category: "senior", apiCompetition: "960", siteSeason: "2027-2028" },
  { id: "u19-2027-round3", title: "Euro U19 2027 · qualifications tour 3", at: "2026-12-10T10:30:00Z", watchUntil: "2027-04-01T00:00:00Z", source: "https://www.uefa.com/under19/news/02ab-22181b41a961-5dfbab472e17-1000--uefa-under-19-championship-round-3-draw/", uefaCompetition: "24", uefaSeason: "2027", round: "2002224", groups: 7, teams: 28, category: "u19", apiCompetition: "893", siteSeason: "2027-2028" },
  { id: "u17-2027-round2", title: "Euro U17 2027 · qualifications tour 2", at: "2026-12-10T11:15:00Z", watchUntil: "2027-07-01T00:00:00Z", source: "https://www.uefa.com/under17/news/02ab-2219692229fc-aa9d0c422656-1000--uefa-european-under-17-championship-qualifying-round-2-draw/", uefaCompetition: "23", uefaSeason: "2027", round: "2002215", groups: 14, teams: 54, category: "u17", apiCompetition: "886", siteSeason: "2027-2028" },
];
export const UEFA_DRAW_SNAPSHOTS_KEY = "football_uefa_draw_snapshots";
// Ne proposer que les tours de groupes observés et associés à une saison
// publique par au moins deux matchs. Le tirage lui-même reste validé séparément.
export function discoveredUefaDrawEvents(settings = {}) {
  const targets = { "3": ["senior", "Euro", "https://www.uefa.com/european-qualifiers/standings/", { QUALIFYING: "960", TOURNAMENT: "4" }], "13": ["u21", "Euro U21", "https://www.uefa.com/under21/standings/", { QUALIFYING: "850", TOURNAMENT: "38" }], "24": ["u19", "Euro U19", "https://www.uefa.com/under19/standings/", { QUALIFYING: "893", TOURNAMENT: "493" }], "23": ["u17", "Euro U17", "https://www.uefa.com/under17/standings/", { QUALIFYING: "886", TOURNAMENT: "921" }] };
  return Object.entries(settings?.football_uefa_edition_discovery || {}).flatMap(([key, snapshot]) => {
    const match = /^(3|13|23|24):(\d{4})$/.exec(key), target = match && targets[match[1]];
    if (!target || !Number.isFinite(Date.parse(snapshot?.observedAt || "")) || !Array.isArray(snapshot.rounds)) return [];
    return snapshot.rounds.flatMap((round) => {
      const mapping = snapshot.mappings?.[round.phase], start = Date.parse(round.start), end = Date.parse(round.end);
      if (round.mode !== "GROUP" || !/^\d+$/.test(String(round.id || "")) || !["QUALIFYING", "TOURNAMENT"].includes(round.phase) || !Number.isInteger(round.groups) || round.groups < 1 || round.groups > 20 || !Number.isInteger(round.teams) || round.teams < round.groups * 3 || round.teams > round.groups * 6 || !Number.isFinite(start) || !Number.isFinite(end) || end < start || mapping?.status !== "verified" || mapping.public !== true || String(mapping.externalId) !== target[3][round.phase] || !/^\d{4}-\d{4}$/.test(mapping.season || "")) return [];
      if (INTERNATIONAL_DRAW_EVENTS.some((event) => event.uefaCompetition === match[1] && event.uefaSeason === match[2] && event.round === String(round.id))) return [];
      return [{ id: `discovered-${match[1]}-${match[2]}-${round.id}`, title: `${target[1]} ${match[2]} · ${round.name || "Groupes"}`, at: new Date(start - 90 * 86400000).toISOString(), watchUntil: new Date(end + 30 * 86400000).toISOString(), source: target[2], uefaCompetition: match[1], uefaSeason: match[2], round: String(round.id), phase: round.phase, groups: round.groups, teams: round.teams, minTeams: 3, maxTeams: 6, category: target[0], apiCompetition: String(mapping.externalId), siteSeason: mapping.season }];
    });
  });
}
export const allUefaDrawEvents = (settings) => [...INTERNATIONAL_DRAW_EVENTS, ...discoveredUefaDrawEvents(settings)];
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
