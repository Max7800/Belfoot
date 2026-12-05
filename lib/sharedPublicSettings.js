// Partage les lectures publiques simultanées et proches dans le temps.
// Les écritures admin utilisent toujours leur propre lecture fraîche.
const MAX_AGE_MS = 15_000;
let entries = new WeakMap();

export function invalidatePublicSettings() {
  entries = new WeakMap();
}

export function readPublicSettings(db) {
  const cached = entries.get(db);
  if (cached && (cached.pending || Date.now() - cached.receivedAt < MAX_AGE_MS)) return cached.promise;
  const entry = { pending: true, receivedAt: 0, promise: null };
  entry.promise = Promise.resolve().then(async () => {
    const { data, error } = await db.from("site_settings").select("data").eq("id", 1).maybeSingle();
    if (error) throw error;
    entry.receivedAt = Date.now();
    entry.pending = false;
    return data?.data || {};
  }).catch((error) => {
    if (entries.get(db) === entry) entries.delete(db);
    throw error;
  });
  entries.set(db, entry);
  return entry.promise;
}
