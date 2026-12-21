import { safeImageUrl } from "./articleMedia";

export const SHARE_WIDTH = 1200;
export const SHARE_HEIGHT = 630;
// A 2:1 central safe area protects the automatic card if X trims 15 px
// above and below. Explicitly supplied 1200x630 art keeps its full canvas.
export const SHARE_SAFE_HEIGHT = 600;
export const SHARE_BACKGROUND = "#10151d";
const SHARE_RENDER_VERSION = "v2";

// Aucune URL arbitraire n'est téléchargée par le serveur. Seuls nos assets
// publics et les images du bucket Belfoot sont autorisés (pas de redirection).
export function shareImageSource(value, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  const safe = safeImageUrl(value);
  if (!safe) return null;
  if (/^\/(?:editorial\/[a-zA-Z0-9._-]+|competition-banner)\.(?:png|jpe?g|webp)$/i.test(safe)) return { local: safe };
  try {
    const url = new URL(safe);
    if (url.origin === new URL(supabaseUrl).origin && /^\/storage\/v1\/object\/public\/media\/(?:admin|contributions)\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp)$/i.test(url.pathname) && !url.search && !url.hash) return { remote: url.href };
  } catch { /* source non supportée */ }
  return null;
}

export function articleShareSource(entry, supabaseUrl) {
  return shareImageSource(entry?.data?.shareImageUrl, supabaseUrl) || shareImageSource(entry?.cover_url, supabaseUrl);
}

export function shareImagePath(entry) {
  const updated = Date.parse(entry?.updated_at || entry?.published_at || "");
  const version = Number.isFinite(updated) ? String(updated) : "0";
  return `/api/article-share/${encodeURIComponent(entry.slug)}/${SHARE_RENDER_VERSION}-${version}.jpg`;
}
