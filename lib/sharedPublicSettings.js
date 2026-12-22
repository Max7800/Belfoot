// Réglages lus par les pages publiques, clé par clé.
//
// site_settings.data mélange les textes du site et les états des synchros : le
// 22/12/2026, chaque page téléchargeait les 400 Ko, dont 200 Ko de plan d'import
// réservé à l'admin. On ne demande plus que les clés utiles. Les lectures
// simultanées ou proches dans le temps partagent la même requête.
// Les écritures admin utilisent toujours leur propre lecture fraîche.
const MAX_AGE_MS = 15_000;

// Textes et présentation : petits, lus ensemble par la plupart des pages.
export const SITE_TEXT_KEYS = ["home", "tiles", "labels", "competition_stats", "club_sections", "national_teams", "competition_hub", "belgians_abroad", "propose"];

let entries = new WeakMap();

export function invalidatePublicSettings() {
  entries = new WeakMap();
}

export function readPublicSettings(db, keys = SITE_TEXT_KEYS) {
  const wanted = [...new Set(keys)].sort();
  const id = wanted.join(",");
  if (!entries.has(db)) entries.set(db, new Map());
  const group = entries.get(db);
  const cached = group.get(id);
  if (cached && (cached.pending || Date.now() - cached.receivedAt < MAX_AGE_MS)) return cached.promise;
  const entry = { pending: true, receivedAt: 0, promise: null };
  entry.promise = Promise.resolve().then(async () => {
    const { data, error } = await db.from("site_settings").select(wanted.map((key) => `${key}:data->${key}`).join(",")).eq("id", 1).maybeSingle();
    if (error) throw error;
    entry.receivedAt = Date.now();
    entry.pending = false;
    // Une clé absente revient à null : la retirer garde les valeurs par défaut.
    return Object.fromEntries(Object.entries(data || {}).filter(([, value]) => value !== null));
  }).catch((error) => {
    if (group.get(id) === entry) group.delete(id);
    throw error;
  });
  group.set(id, entry);
  return entry.promise;
}
