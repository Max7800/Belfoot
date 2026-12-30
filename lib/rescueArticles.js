// Mode secours : Supabase ne répond plus (quota dépassé : 402 ; projet arrêté : 540 ; panne
// réseau). Les articles publiés sortent alors d'une copie livrée avec le site
// (data/secours/articles.json), sans base et sans calcul en plus. La page se renouvelle
// toutes les cinq minutes : le retour à la normale est automatique.
//
// Une base LENTE n'est pas une base fermée : l'erreur remonte, et la dernière bonne version
// de la page reste en place. La copie date ; elle ne doit jamais remplacer un article corrigé.
const CLOSED = new Set([402, 521, 522, 523, 540]);
export function isDatabaseClosed({ error, status } = {}) {
  if (!error) return false;
  if (CLOSED.has(status)) return true;
  return !status && /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET/i.test(`${error.message || ""} ${error.details || ""}`);
}

const load = async () => (await import("../data/secours/articles.json")).default;

// Les images sont copiées dans public/secours à la mise en ligne (scripts/rescue-images.mjs).
const STORED_IMAGE = /https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/media\/[A-Za-z0-9/_-]+\/([A-Za-z0-9_-]+\.(?:webp|jpe?g|png|gif|avif))/g;
const local = (text) => typeof text === "string" ? text.replace(STORED_IMAGE, "/secours/$1") : text;

export async function rescueNews() {
  return (await load()).news.map((entry) => ({ ...entry, body: local(entry.body), cover_url: local(entry.cover_url) }));
}

export async function rescueEntry(collection, slug) {
  return collection === "news" ? (await rescueNews()).find((entry) => entry.slug === slug) || null : null;
}

export async function rescueEditorial() {
  return (await load()).editorial;
}
