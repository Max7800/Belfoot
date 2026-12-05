import { updateSiteSettings } from "@/lib/siteSettings";
import { FIFA_EDITION_DISCOVERY_KEY, FIFA_EDITION_TARGETS } from "@/lib/fifaEditionDiscovery";
import { FIFA_CALENDARS_KEY, fifaCalendarKey, fifaStageLabel, validFifaCalendarFixture } from "@/lib/fifaOfficialCalendar";
const MAX_BYTES = 4000000, HALF_HOUR = 1800000;
const english = (items) => items?.find((item) => item?.Locale?.toLowerCase() === "en-gb")?.Description || "";
export function parseFifaOfficialCalendar(payload, target, edition, now = Date.now()) {
  if (!Array.isArray(payload?.Results) || payload.ContinuationToken || payload.ContinuationHash) throw new Error("Calendrier FIFA incomplet");
  const fixtures = [], ids = new Set();
  for (const row of payload.Results) {
    if (String(row?.IdCompetition) !== target.id || String(row?.IdSeason) !== edition.id || !row.IdMatch || ids.has(String(row.IdMatch))) throw new Error("Édition FIFA incorrecte ou match dupliqué");
    ids.add(String(row.IdMatch));
    // Garder aussi les affiches déjà jouées : leurs liens restent consultables
    // après le coup d'envoi et servent à identifier la bonne saison.
    if (!row.TimeDefined || !Number.isFinite(Date.parse(row.Date)) || !row.Home?.IdTeam || !row.Away?.IdTeam) continue;
    const fixture = { id: String(row.IdMatch), stageId: String(row.IdStage || ""), stageLabel: fifaStageLabel(english(row.StageName), english(row.GroupName)), kickoff: row.Date,
      home: { id: String(row.Home.IdTeam), name: english(row.Home.TeamName) }, away: { id: String(row.Away.IdTeam), name: english(row.Away.TeamName) } };
    if (validFifaCalendarFixture(fixture)) fixtures.push(fixture);
  }
  return fixtures.sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
}
async function readCalendar(target, edition, fetcher) {
  const url = new URL("https://api.fifa.com/api/v3/calendar/matches");
  url.search = new URLSearchParams({ idCompetition: target.id, idSeason: edition.id, language: "en", count: "500" }).toString();
  const response = await fetcher(url.toString(), { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > MAX_BYTES) throw new Error(`Calendrier FIFA indisponible (${response.status})`);
  const reader = response.body.getReader(), chunks = []; let size = 0;
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_BYTES) { await reader.cancel(); throw new Error("Calendrier FIFA trop volumineux"); } chunks.push(value); } } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function syncFifaOfficialCalendar(db, settings, { now = new Date(), fetcher = fetch, targets = FIFA_EDITION_TARGETS } = {}) {
  const states = settings?.[FIFA_CALENDARS_KEY] || {}, discovery = settings?.[FIFA_EDITION_DISCOVERY_KEY] || {};
  const choices = targets.flatMap((target) => (discovery[target.id]?.editions || []).map((edition) => ({ target, edition, key: fifaCalendarKey(target.id, edition.id) })));
  const chosen = choices.filter(({ key }) => now.getTime() - (Date.parse(states[key]?.attemptedAt) || 0) >= (states[key]?.fixtures?.length ? 6 * 3600000 : HALF_HOUR))
    .sort((a, b) => (Date.parse(states[a.key]?.attemptedAt) || 0) - (Date.parse(states[b.key]?.attemptedAt) || 0))[0];
  if (!chosen) return { skipped: true };
  const { target, edition, key } = chosen, attemptedAt = now.toISOString(); let fixtures, error;
  try { fixtures = parseFifaOfficialCalendar(await readCalendar(target, edition, fetcher), target, edition, now.getTime()); }
  catch (e) { error = String(e?.message || "Calendrier FIFA indisponible").slice(0, 200); }
  const saved = await updateSiteSettings(db, (current) => {
    if (!(current[FIFA_EDITION_DISCOVERY_KEY]?.[target.id]?.editions || []).some((item) => item.id === edition.id && item.start === edition.start && item.end === edition.end)) return null;
    const currentStates = current[FIFA_CALENDARS_KEY] || {}, state = currentStates[key] || {};
    if (state.attemptedAt && state.attemptedAt >= attemptedAt) return null;
    const next = error ? { ...state, attemptedAt, error } : fixtures.length ? { attemptedAt, observedAt: attemptedAt, edition, fixtures, pending: !fixtures.some((fixture) => Date.parse(fixture.kickoff) >= now.getTime()), error: null } : { ...state, attemptedAt, pending: true, error: null };
    return { [FIFA_CALENDARS_KEY]: { ...currentStates, [key]: next } };
  });
  return { ok: !error, superseded: !saved, competition: target.label, edition: edition.id, ...(error ? { error } : fixtures.length ? { fixtures: fixtures.length } : { pending: true }) };
}
