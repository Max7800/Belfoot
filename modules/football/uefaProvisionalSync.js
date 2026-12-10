import { updateSiteSettings } from "@/lib/siteSettings";
import { parseEuro2028Groups, UEFA_EURO_2028_DRAW_URL, UEFA_EURO_2028_PROVISIONAL_KEY, validateProvisionalGroups } from "@/lib/uefaProvisionalDraw";
const MAX_BYTES = 2_000_000, DAY = 86400000;
export function parseEuro2028Article(html) {
  if (!/UEFA EURO 2028 qualifying draw made/i.test(html)) throw new Error("Article UEFA inattendu");
  const paragraphs = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => m[1].replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&").replace(/&#39;|&apos;/gi, "'").replace(/&#(x[0-9a-f]+|[0-9]+);/gi, (_all, code) => {
    const n = code[0].toLowerCase() === "x" ? Number.parseInt(code.slice(1), 16) : Number.parseInt(code, 10);
    return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  }).trim());
  const groups = parseEuro2028Groups(paragraphs.join("\n"));
  if (!validateProvisionalGroups(groups)) throw new Error("Tirage conditionnel UEFA invalide");
  return groups;
}
async function readPage(fetcher) {
  const response = await fetcher(UEFA_EURO_2028_DRAW_URL, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000) });
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > MAX_BYTES) throw new Error(`Source UEFA indisponible (${response.status})`);
  const reader = response.body.getReader(), chunks = []; let size = 0;
  try { for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_BYTES) { await reader.cancel(); throw new Error("Réponse UEFA trop volumineuse"); } chunks.push(value); } } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}
// Dormant jusqu'à validation de la source, du budget et de l'activation.
export async function syncEuro2028Provisional(db, settings, { now = new Date(), fetcher = fetch } = {}) {
  if (now.getTime() < Date.parse("2026-12-06T17:00:00Z") || now.getTime() >= Date.parse("2028-04-01T00:00:00Z")) return { skipped: true, reason: "hors période" };
  const previous = settings?.[UEFA_EURO_2028_PROVISIONAL_KEY] || {};
  if (now.getTime() - (Date.parse(previous.attemptedAt) || 0) < DAY) return { skipped: true, reason: "intervalle" };
  const attemptedAt = now.toISOString(); let groups, error;
  try { groups = parseEuro2028Article(await readPage(fetcher)); } catch (e) { error = String(e?.message || "Lecture UEFA impossible").slice(0, 200); }
  const saved = await updateSiteSettings(db, (current) => {
    const state = current[UEFA_EURO_2028_PROVISIONAL_KEY] || {};
    if (state.attemptedAt && state.attemptedAt >= attemptedAt) return null;
    return { [UEFA_EURO_2028_PROVISIONAL_KEY]: error ? { ...state, attemptedAt, error } : { attemptedAt, observedAt: attemptedAt, source: UEFA_EURO_2028_DRAW_URL, groups, error: null } };
  });
  return { ok: !error, superseded: !saved, ...(error ? { error } : { groups: groups.length }) };
}
