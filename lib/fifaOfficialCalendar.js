import { FIFA_EDITION_DISCOVERY_KEY, FIFA_EDITION_TARGETS } from "./fifaEditionDiscovery";
import { frenchNationName } from "./frenchNations";
import { phaseLabel } from "./phaseLabels";
export const FIFA_CALENDARS_KEY = "football_fifa_official_calendars";
export const fifaCalendarKey = (competitionId, seasonId) => `${competitionId}:${seasonId}`;
export const fifaCalendarSource = (competitionId, seasonId) => `fifa-calendar-${competitionId}-${seasonId}`;
const normalized = (name) => String(frenchNationName(name) || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+u\s*-?\s*(17|20|21)$/i, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const QUALIFYING_ZONES = { UEFA: "32", CAF: "29", AFC: "30", CONCACAF: "31", OFC: "33", CONMEBOL: "34" };
// Les éditions FIFA portent une zone, pas un identifiant API-Football commun.
export function fifaQualificationCompetition(name) {
  const clean = String(name || "").replace(/™/g, "").replace(/\s+/g, " ").trim();
  const match = /^FIFA World Cup (\d{4}) (UEFA|CAF|AFC|CONCACAF|OFC|CONMEBOL) Qualifiers$/i.exec(clean);
  if (match) return { apiCompetition: QUALIFYING_ZONES[match[2].toUpperCase()], year: match[1] };
  const playoff = /^FIFA World Cup (\d{4}) Play-Off Tournament$/i.exec(clean);
  return playoff ? { apiCompetition: "37", year: playoff[1] } : null;
}
export const isPublicOfficialSeason = (season) => Boolean(season && (season.public_active || ["ready", "active"].includes(season.import_status)));
export function fifaStageLabel(stage, group) {
  if (group && /^group\s+[a-z0-9]+$/i.test(group)) return phaseLabel(group);
  // Les barrages UEFA FIFA portent le tour réel dans le nom du parcours.
  const playoff = /^path\s+[a-z0-9]+\s*[–—-]\s*(semi[- ]final|final)$/i.exec(group || "");
  if (playoff) return phaseLabel(playoff[1]);
  if (/^third[- ]place/i.test(stage)) return "Match pour la 3e place";
  return phaseLabel(stage || "");
}
export function validFifaCalendarFixture(f) {
  return Boolean(f?.id && f.stageId && f.stageLabel && Number.isFinite(Date.parse(f.kickoff)) && f.home?.id && f.away?.id && f.home.id !== f.away.id && f.home.name && f.away.name && !/^(winner|loser|tbd|to be determined)\b/i.test(f.home.name) && !/^(winner|loser|tbd|to be determined)\b/i.test(f.away.name));
}
export function findFifaCalendarFixture(source, id, settings) {
  const match = /^fifa-calendar-(\d+)-(\d+)$/.exec(String(source || ""));
  if (!match) return null;
  const target = FIFA_EDITION_TARGETS.find((item) => item.id === match[1]);
  const snapshot = settings?.[FIFA_CALENDARS_KEY]?.[fifaCalendarKey(match[1], match[2])];
  // La découverte ne garde que les éditions récentes ; le calendrier validé
  // conserve son identité pour que ses liens survivent à cette fenêtre.
  const edition = settings?.[FIFA_EDITION_DISCOVERY_KEY]?.[match[1]]?.editions?.find((item) => item.id === match[2]) || (snapshot?.edition?.id === match[2] ? snapshot.edition : null);
  if (!target || !edition || !snapshot?.observedAt || !Array.isArray(snapshot.fixtures)) return null;
  const hits = snapshot.fixtures.filter((f) => String(f.id) === String(id) && validFifaCalendarFixture(f));
  if (hits.length !== 1) return null;
  const fixture = hits[0], startYear = new Date(edition.start).getUTCFullYear();
  const qualification = target.id === "520" ? fifaQualificationCompetition(edition.name) : null;
  const kickoff = Date.parse(fixture.kickoff), start = Date.parse(edition.start), end = Date.parse(edition.end);
  const withinEdition = Number.isFinite(start) && Number.isFinite(end) && kickoff >= start - 48 * 3600000 && kickoff <= end + 48 * 3600000;
  return { fixture, stageLabel: fixture.stageLabel, apiCompetition: target.id === "520" ? (withinEdition ? qualification?.apiCompetition : null) : target.apiFootballId, season: target.id === "520" ? null : `${startYear}-${startYear + 1}`, qualification: Boolean(qualification && withinEdition),
    competitionName: target.label, competitionPath: "/competitions", sourceName: "FIFA", sourceUrl: "https://www.fifa.com/en/tournaments",
    matchesFixture: (official, matches, clubs) => matches.some((row) => {
      const home = normalized(clubs[row.home_club_id]?.name), away = normalized(clubs[row.away_club_id]?.name);
      const delta = Math.abs(Date.parse(row.kickoff) - Date.parse(official.kickoff));
      return home && away && home === normalized(official.home.name) && away === normalized(official.away.name) && Number.isFinite(delta) && delta <= 48 * 3600000;
    }) };
}
