import { chunkIds } from "./publicFootballData";

// Comparaison tolérante aux accents pour la recherche, sans modifier les noms affichés.
export function searchText(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("fr");
}

export function isRecentPerformance(match, now = Date.now(), maxDays = 45) {
  const date = Date.parse(match?.kickoff || "");
  return Number.isFinite(date) && date <= now && now - date <= maxDays * 86400000;
}

export function formatProviderCountry(value) {
  return String(value || "").replaceAll("-", " ");
}

// Les performances sont secondaires : un délai dépassé ne doit pas empêcher
// l'affichage des joueurs et de leurs clubs.
export async function loadOptionalAbroadPerformances(db, playerIds, fields, options) {
  try {
    return await loadAbroadPerformances(db, playerIds, fields, options);
  } catch (error) {
    if (error?.code !== "57014") throw error;
    return { data: [], limited: false, unavailable: true };
  }
}

// La fonction SQL accepte 80 joueurs et rend cinq lignes au plus par joueur :
// 400 lignes, sous le plafond de 1 000 de l'API. Par lots de 10, une seule
// visite lançait une cinquantaine d'appels et saturait la base (22/12/2026) ;
// un lot de 80 lui coûte autant qu'un lot de 10.
const PERFORMANCE_BATCH = 80;
// Un lot qui dépasse le délai est relu une fois, en lots plus petits.
const PERFORMANCE_RETRY_BATCH = 20;
const isTimeout = (result) => result.error?.code === "57014";

// Le repli conserve le comportement existant tant que la migration n'est pas
// installée. Les autres erreurs doivent rester visibles au lieu d'être masquées.
export async function loadAbroadPerformances(db, playerIds, fields, { batch = PERFORMANCE_BATCH, parallel = 2 } = {}) {
  const ids = [...new Set(playerIds.filter(Boolean))];
  if (!ids.length) return { data: [], limited: false };
  const read = (chunk) => db.rpc("abroad_recent_performances", { p_player_ids: chunk });
  const all = []; const late = []; let timedOut = false; let completed = 0;
  const batches = chunkIds(ids, batch);
  // Deux requêtes au plus à la fois : limiter la latence sans lancer une
  // rafale de lectures simultanées sur la base.
  for (let offset = 0; offset < batches.length; offset += parallel) {
    const chunks = batches.slice(offset, offset + parallel);
    const results = await Promise.all(chunks.map(read));
    const failure = results.find((result) => result.error && result.error.code !== "PGRST202" && !isTimeout(result));
    if (failure) throw failure.error;
    if (results.some((result) => result.error?.code === "PGRST202")) {
      const fallback = await db.from("match_player_stats").select(fields).in("player_id", ids).order("synced_at", { ascending: false }).limit(500);
      if (fallback.error) throw fallback.error;
      return { data: fallback.data || [], limited: true };
    }
    results.forEach((result, index) => {
      if (isTimeout(result)) late.push(...chunks[index]);
      else { completed++; all.push(...(result.data || [])); }
    });
  }
  // Relecture une requête à la fois : la base est déjà chargée à ce moment-là.
  // Rien n'a répondu du tout : inutile d'insister.
  for (const chunk of completed ? chunkIds(late, PERFORMANCE_RETRY_BATCH) : []) {
    const result = await read(chunk);
    if (isTimeout(result)) { timedOut = true; continue; }
    if (result.error) throw result.error;
    all.push(...(result.data || []));
  }
  if (!completed) return { data: [], limited: false, unavailable: true };
  return { data: all, limited: timedOut };
}
