import { updateSiteSettings } from "@/lib/siteSettings";
import { FIFA_EDITION_DISCOVERY_KEY, FIFA_EDITION_TARGETS, parseFifaEditions } from "@/lib/fifaEditionDiscovery";
const DAY = 86400000, MAX_BYTES = 4000000;

async function readEditions(target, fetcher) {
  const url = new URL("https://api.fifa.com/api/v3/seasons");
  url.search = new URLSearchParams({ idCompetition: target.id, language: "en", count: "500" }).toString();
  const response = await fetcher(url.toString(), { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > MAX_BYTES) throw new Error(`Catalogue FIFA indisponible (${response.status})`);
  const reader = response.body.getReader(), chunks = []; let size = 0;
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_BYTES) { await reader.cancel(); throw new Error("Catalogue FIFA trop volumineux"); } chunks.push(value); } } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function syncFifaEditionDiscovery(db, settings, { now = new Date(), fetcher = fetch, targets = FIFA_EDITION_TARGETS } = {}) {
  const previous = settings?.[FIFA_EDITION_DISCOVERY_KEY] || {};
  const target = targets.filter((item) => now.getTime() - (Date.parse(previous[item.id]?.attemptedAt) || 0) >= DAY)
    .sort((a, b) => (Date.parse(previous[a.id]?.attemptedAt) || 0) - (Date.parse(previous[b.id]?.attemptedAt) || 0))[0];
  if (!target) return { skipped: true, reason: "intervalle" };
  const attemptedAt = now.toISOString(); let editions, error;
  try { editions = parseFifaEditions(await readEditions(target, fetcher), target, now.getTime()); }
  catch (e) { error = String(e?.message || "Catalogue FIFA indisponible").slice(0, 200); }
  const saved = await updateSiteSettings(db, (current) => {
    const states = current[FIFA_EDITION_DISCOVERY_KEY] || {}, state = states[target.id] || {};
    if (state.attemptedAt && state.attemptedAt >= attemptedAt) return null;
    const next = error ? { ...state, attemptedAt, error } : { attemptedAt, observedAt: attemptedAt, editions, error: null };
    return { [FIFA_EDITION_DISCOVERY_KEY]: { ...states, [target.id]: next } };
  });
  return { ok: !error, superseded: !saved, competition: target.label, ...(error ? { error } : { editions: editions.length }) };
}
