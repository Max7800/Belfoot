import { updateSiteSettings } from "@/lib/siteSettings";
import { INTERNATIONAL_DRAW_EVENTS, UEFA_DRAW_SNAPSHOTS_KEY, drawWatchEnd, validStoredUefaDraw } from "@/lib/internationalDrawWatch";
import { UEFA_CALENDARS_KEY, UEFA_KNOCKOUT_STAGES, validUefaCalendarFixture } from "@/lib/uefaOfficialCalendar";

const PAGE = 100, MAX_PAGES = 5, MAX_BYTES = 4000000, HALF_HOUR = 1800000;
export function parseUefaCalendar(rows, event, groups) {
  if (!Array.isArray(rows) || !validStoredUefaDraw(event, groups)) throw new Error("Calendrier ou tirage UEFA invalide");
  const fixtures = [], ids = new Set();
  for (const row of rows) {
    if (String(row?.competition?.id) !== event.uefaCompetition || String(row?.seasonYear) !== event.uefaSeason || row?.competitionPhase !== (event.phase || "QUALIFYING")) throw new Error("Édition ou tour UEFA incorrect");
    const isGroup = String(row?.round?.id) === event.round;
    const stage = row?.round?.metaData?.type;
    if (!isGroup && !(event.knockout && UEFA_KNOCKOUT_STAGES[stage] && ["KNOCK_OUT", "FINAL"].includes(row?.round?.mode))) throw new Error("Tour UEFA inattendu");
    if (!row.id || ids.has(String(row.id))) throw new Error("Identifiant UEFA absent ou dupliqué");
    ids.add(String(row.id));
    // Garder les affiches confirmées une fois le match joué pour préserver les
    // liens officiels lorsque les tours suivants arrivent dans le calendrier.
    if (!["UPCOMING", "SCHEDULED", "LIVE", "FINISHED"].includes(row.status)) continue;
    if (!row.kickOffTime?.dateTime || /T00:00:00(?:\.000)?Z$/.test(row.kickOffTime.dateTime)) continue;
    const group = isGroup ? groups.find((item) => item.id === String(row.group?.id)) : null;
    const teams = isGroup ? group?.teams || [] : groups.flatMap((item) => item.teams);
    const home = teams.find((item) => item.id === String(row.homeTeam?.id) && item.code === row.homeTeam?.countryCode);
    const away = teams.find((item) => item.id === String(row.awayTeam?.id) && item.code === row.awayTeam?.countryCode);
    if (!home || !away || row.homeTeam?.isPlaceHolder || row.awayTeam?.isPlaceHolder) continue;
    const fixture = { id: String(row.id), kickoff: row.kickOffTime.dateTime, ...(isGroup ? { groupId: group.id } : { stage }), home, away };
    if (validUefaCalendarFixture(event, fixture, groups)) fixtures.push(fixture);
  }
  return fixtures.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
}
async function readPage(event, offset, fetcher, deadline) {
  const remaining = deadline - Date.now();
  if (remaining < 1000) throw new Error("Délai du calendrier UEFA dépassé");
  const url = new URL("https://match.uefa.com/v5/matches");
  url.search = new URLSearchParams({ competitionId: event.uefaCompetition, seasonYear: event.uefaSeason, ...(event.knockout ? { phase: event.phase } : { roundId: event.round }), limit: String(PAGE), offset: String(offset) }).toString();
  const response = await fetcher(url.toString(), { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(Math.min(8000, remaining)) });
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > MAX_BYTES) throw new Error(`Calendrier UEFA indisponible (${response.status})`);
  const reader = response.body.getReader(), chunks = []; let size = 0;
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_BYTES) { await reader.cancel(); throw new Error("Calendrier UEFA trop volumineux"); } chunks.push(value); } } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offsetBytes = 0; for (const chunk of chunks) { bytes.set(chunk, offsetBytes); offsetBytes += chunk.byteLength; }
  const rows = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(rows) || rows.length > PAGE) throw new Error("Pagination UEFA invalide");
  return rows;
}
export async function syncUefaOfficialCalendar(db, settings, { now = new Date(), fetcher = fetch, events = INTERNATIONAL_DRAW_EVENTS } = {}) {
  const calendars = settings?.[UEFA_CALENDARS_KEY] || {}, draws = settings?.[UEFA_DRAW_SNAPSHOTS_KEY] || {};
  const event = events.filter((item) => {
    const state = calendars[item.id] || {}, elapsed = now.getTime() - Date.parse(item.at);
    return elapsed >= 0 && now.getTime() < drawWatchEnd(item) && validStoredUefaDraw(item, draws[item.id]?.groups)
      && now.getTime() - (Date.parse(state.attemptedAt) || 0) >= (state.fixtures?.length ? 6 * 3600000 : HALF_HOUR);
  }).sort((a, b) => (Date.parse(calendars[a.id]?.attemptedAt) || 0) - (Date.parse(calendars[b.id]?.attemptedAt) || 0))[0];
  if (!event) return { skipped: true };
  const attemptedAt = now.toISOString(); let fixtures, error;
  try {
    const all = [], deadline = Date.now() + 18000;
    for (let page = 0; page < MAX_PAGES; page++) {
      const rows = await readPage(event, page * PAGE, fetcher, deadline); all.push(...rows);
      if (rows.length < PAGE) break;
      if (page === MAX_PAGES - 1) throw new Error("Pagination UEFA incomplète");
    }
    fixtures = parseUefaCalendar(all, event, draws[event.id].groups);
  } catch (e) { error = String(e?.message || "Calendrier UEFA indisponible").slice(0, 200); }
  const saved = await updateSiteSettings(db, (current) => {
    if (JSON.stringify(current[UEFA_DRAW_SNAPSHOTS_KEY]?.[event.id]?.groups) !== JSON.stringify(draws[event.id].groups)) return null;
    const states = current[UEFA_CALENDARS_KEY] || {}, state = states[event.id] || {};
    if (state.attemptedAt && state.attemptedAt >= attemptedAt) return null;
    const next = error ? { ...state, attemptedAt, error } : fixtures.length ? { attemptedAt, observedAt: attemptedAt, fixtures, error: null } : { ...state, attemptedAt, error: null, pending: true };
    return { [UEFA_CALENDARS_KEY]: { ...states, [event.id]: next } };
  });
  return { ok: !error, superseded: !saved, event: event.id, ...(error ? { error } : fixtures.length ? { fixtures: fixtures.length } : { pending: true }) };
}
