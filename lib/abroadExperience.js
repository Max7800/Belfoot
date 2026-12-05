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
export async function loadOptionalAbroadPerformances(db, playerIds, fields) {
  try {
    return await loadAbroadPerformances(db, playerIds, fields);
  } catch (error) {
    if (error?.code !== "57014") throw error;
    return { data: [], limited: false, unavailable: true };
  }
}

// Le repli conserve le comportement existant tant que la migration n'est pas
// installée. Les autres erreurs doivent rester visibles au lieu d'être masquées.
export async function loadAbroadPerformances(db, playerIds, fields) {
  const ids = [...new Set(playerIds.filter(Boolean))];
  if (!ids.length) return { data: [], limited: false };
  const all = []; let timedOut = false; let completed = 0;
  // Deux requêtes au plus à la fois : limiter la latence sans lancer une
  // rafale de lectures simultanées sur la base.
  for (let offset = 0; offset < ids.length; offset += 20) {
    const chunks = [ids.slice(offset, offset + 10), ids.slice(offset + 10, offset + 20)].filter((chunk) => chunk.length);
    const results = await Promise.all(chunks.map((chunk) => db.rpc("abroad_recent_performances", { p_player_ids: chunk })));
    const failure = results.find((result) => result.error && !["PGRST202", "57014"].includes(result.error.code));
    if (failure) throw failure.error;
    if (results.some((result) => result.error?.code === "PGRST202")) {
      const fallback = await db.from("match_player_stats").select(fields).in("player_id", ids).order("synced_at", { ascending: false }).limit(500);
      if (fallback.error) throw fallback.error;
      return { data: fallback.data || [], limited: true };
    }
    for (const result of results) {
      if (result.error?.code === "57014") timedOut = true;
      else { completed++; all.push(...(result.data || [])); }
    }
  }
  if (!completed && timedOut) return { data: [], limited: false, unavailable: true };
  return { data: all, limited: timedOut };
}
