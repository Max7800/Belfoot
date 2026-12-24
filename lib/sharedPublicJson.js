// Résultats publics calculés une fois pour tous (lib/sharedBelgians.js) : la base
// n'est relue qu'une fois par demi-heure au plus, quel que soit le nombre de
// visiteurs. Passé ce délai, le visiteur reçoit la dernière version tout de suite
// et la suivante se prépare derrière. Les données viennent des crons, toutes les
// demi-heures : ne jamais y mettre un score en direct.
export const SHARED_SECONDS = 1800;
const FRESH = "public, max-age=0, s-maxage=300, stale-while-revalidate=86400";
// Calcul refait une fois par nuit : le résultat annonce lui-même sa durée (`freshSeconds`).
const FRESH_FOR_DAY = "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400";
// Résultat dépassé : le suivant se prépare, ne pas garder celui-ci devant lui.
const OUTDATED = "public, max-age=0, s-maxage=5";

const isOutdated = (payload, now) => now - Date.parse(payload.generatedAt) >= (payload.freshSeconds || SHARED_SECONDS) * 1000;

export async function sharedJsonResponse(load) {
  try {
    const payload = await load();
    return Response.json(payload, { headers: { "Cache-Control": isOutdated(payload, Date.now()) ? OUTDATED : payload.freshSeconds ? FRESH_FOR_DAY : FRESH } });
  } catch (error) {
    console.error("Calcul public partagé impossible", error?.message || error);
    return Response.json({ error: "Données momentanément indisponibles" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

async function read(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error("Données momentanément indisponibles");
  return response.json();
}

// Côté navigateur : affiche la version reçue, puis la remplace si elle datait et
// qu'une plus récente est prête. Une lecture en échec est retentée. Renvoie une
// fonction d'arrêt.
export function followSharedJson(path, { onData, onError, initial = null, retryDelayMs = 10000, retries = 3 }) {
  // Version déjà livrée avec la page et encore fraîche : rien à relire.
  if (initial?.generatedAt && !isOutdated(initial, Date.now())) return () => {};
  let active = true; let timer = null; let shown = initial?.generatedAt || null;
  const load = async (left) => {
    let done = false;
    try {
      const payload = await read(path);
      if (!active) return;
      if (payload.generatedAt !== shown) { shown = payload.generatedAt; onData(payload); }
      done = !isOutdated(payload, Date.now());
    } catch (error) {
      if (active && !shown && !left) onError(error);
    }
    if (active && !done && left) timer = setTimeout(() => load(left - 1), retryDelayMs);
  };
  load(retries);
  return () => { active = false; clearTimeout(timer); };
}
