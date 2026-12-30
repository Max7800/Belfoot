// Lecture fraîche de quelques réglages seulement, pour les crons et les tâches.
//
// site_settings.data pèse 400 Ko, dont la moitié pour le plan d'import. Le 30/12/2026,
// chaque tâche automatique le téléchargeait en entier plusieurs fois par passage : la
// plus grosse part du trafic sortant de Supabase. On ne demande plus que l'utile.
const PLAN_KEY = "football_import_plan";
const PLAN_MAX_AGE_MS = 60_000;

export async function readSettingsKeys(db, keys) {
  const wanted = [...new Set(keys)].sort();
  const { data, error } = await db.from("site_settings").select(wanted.map((key) => `${key}:data->${key}`).join(",")).eq("id", 1).maybeSingle();
  if (error) throw error;
  // Ligne absente : à distinguer d'un réglage absent, qui garde sa valeur par défaut.
  if (!data) throw new Error("Ligne site_settings introuvable.");
  return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== null));
}

// Le plan d'import est contrôlé plusieurs fois par tâche : une lecture sert pendant une
// minute au plus, et une modification faite par ce serveur est vue aussitôt.
let plans = new WeakMap();
export const forgetImportPlan = () => { plans = new WeakMap(); };

export function readImportPlan(db) {
  const known = plans.get(db);
  if (known && Date.now() - known.at < PLAN_MAX_AGE_MS) return known.promise;
  const entry = { at: Date.now() };
  entry.promise = readSettingsKeys(db, [PLAN_KEY]).then((settings) => settings[PLAN_KEY]);
  entry.promise.catch(() => { if (plans.get(db) === entry) plans.delete(db); });
  plans.set(db, entry);
  return entry.promise;
}
