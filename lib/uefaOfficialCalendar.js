import { allUefaDrawEvents, UEFA_DRAW_SNAPSHOTS_KEY, validStoredUefaDraw } from "./internationalDrawWatch";
import { frenchNationName } from "./frenchNations";

export const UEFA_CALENDARS_KEY = "football_uefa_official_calendars";
export const UEFA_KNOCKOUT_STAGES = { QUARTER_FINALS: "Quarts de finale", SEMIFINAL: "Demi-finales", FINAL: "Finale" };
export const uefaOfficialSource = (event) => `uefa-${event.id}`;
const normalized = (name) => String(frenchNationName(name) || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+u\s*-?\s*(17|19|21)$/i, "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Ne jamais présenter comme récent un calendrier conservé après une erreur ou
// une réponse vide. Cette indication est calculée côté affichage, sans requête.
export function uefaCalendarStatus(calendar, now = Date.now()) {
  const observed = Date.parse(calendar?.observedAt || "");
  if (!Number.isFinite(observed) || observed > now) return { observedAt: null, warning: "Date du relevé indisponible : vérifie les horaires auprès de l’UEFA." };
  const warning = calendar?.error ? "Dernière vérification en erreur : dernier calendrier valide conservé."
    : calendar?.pending ? "Dernière réponse sans match confirmé : dernier calendrier valide conservé."
      : now - observed > 48 * 3600000 ? "Ce calendrier n’a pas été vérifié depuis plus de 48 heures."
        : null;
  return { observedAt: calendar.observedAt, warning };
}

// Les identités et le groupe doivent appartenir au tirage vérifié de l'édition.
export function validUefaCalendarFixture(event, fixture, groups) {
  if (!event || !validStoredUefaDraw(event, groups) || !fixture?.id || !Number.isFinite(Date.parse(fixture.kickoff))) return false;
  const group = groups.find((item) => item.id === fixture.groupId);
  const teams = group ? group.teams : event.knockout && !fixture.groupId && UEFA_KNOCKOUT_STAGES[fixture.stage] ? groups.flatMap((item) => item.teams) : [];
  return Boolean(fixture.home?.id && fixture.away?.id && fixture.home.id !== fixture.away.id
    && teams.some((item) => item.id === fixture.home.id && item.code === fixture.home.code && item.name === fixture.home.name)
    && teams.some((item) => item.id === fixture.away.id && item.code === fixture.away.code && item.name === fixture.away.name));
}

export function findUefaOfficialFixture(source, id, settings) {
  const event = allUefaDrawEvents(settings).find((item) => uefaOfficialSource(item) === source);
  const draw = settings?.[UEFA_DRAW_SNAPSHOTS_KEY]?.[event?.id];
  const calendar = settings?.[UEFA_CALENDARS_KEY]?.[event?.id];
  if (!event || !calendar?.observedAt || !Array.isArray(calendar.fixtures)) return null;
  const hits = calendar.fixtures.filter((fixture) => String(fixture.id) === String(id) && validUefaCalendarFixture(event, fixture, draw?.groups));
  if (hits.length !== 1) return null;
  const fixture = hits[0], group = draw.groups.find((item) => item.id === fixture.groupId);
  return { fixture, stageLabel: group?.label || UEFA_KNOCKOUT_STAGES[fixture.stage], groupStage: Boolean(group), apiCompetition: event.apiCompetition, season: event.siteSeason,
    competitionName: event.title, competitionPath: "/diables-rouges", sourceName: "UEFA", sourceUrl: event.source,
    matchesFixture: (official, matches, clubs) => matches.some((match) => {
      const a = normalized(clubs[match.home_club_id]?.name), b = normalized(clubs[match.away_club_id]?.name);
      const offset = Math.abs(Date.parse(match.kickoff) - Date.parse(official.kickoff));
      return a && b && a === normalized(official.home.name) && b === normalized(official.away.name) && Number.isFinite(offset) && offset <= 48 * 3600000;
    }) };
}
