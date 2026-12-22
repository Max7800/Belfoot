// Résultats publics calculés une fois et gardés par le réseau de Vercel : la base
// n'est relue qu'une fois par quart d'heure au plus, quel que soit le nombre de
// visiteurs. Passé ce délai, le visiteur reçoit la dernière version tout de suite
// et la suivante se prépare derrière. Les données viennent des crons, toutes les
// demi-heures : ne jamais y mettre un score en direct.
export const SHARED_SECONDS = 900;
const COMPLETE = `public, max-age=0, s-maxage=${SHARED_SECONDS}, stale-while-revalidate=86400`;
const INCOMPLETE = "public, max-age=0, s-maxage=60";

export async function sharedJsonResponse(db, load) {
  try {
    if (!db) throw new Error("Base non configurée");
    const payload = await load(db);
    // Lecture partielle : gardée une minute seulement, jamais une journée.
    const complete = !payload.limited && !payload.unavailable;
    return Response.json({ ...payload, generatedAt: new Date().toISOString() }, { headers: { "Cache-Control": complete ? COMPLETE : INCOMPLETE } });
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
// qu'une plus récente est prête. Renvoie une fonction d'arrêt.
export function followSharedJson(path, { onData, onError, refreshDelayMs = 10000, now = Date.now }) {
  let active = true; let timer = null;
  read(path).then((payload) => {
    if (!active) return;
    onData(payload);
    if (now() - Date.parse(payload.generatedAt) < SHARED_SECONDS * 1000) return;
    timer = setTimeout(() => {
      read(path).then((next) => { if (active && next.generatedAt !== payload.generatedAt) onData(next); }).catch(() => {});
    }, refreshDelayMs);
  }).catch((error) => { if (active) onError(error); });
  return () => { active = false; clearTimeout(timer); };
}
