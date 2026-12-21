import { gettyDimensions, gettyEmbedInput, gettyViewer } from "./gettyEmbed";

const VIDEO_ID = /^[\w-]{11}$/;
const INSTAGRAM_ID = /^[\w-]{3,30}$/;
const STATUS_ID = /^\d{1,24}$/;
const MEDIA_FIELDS = ["url", "kind", "caption", "credit", "source", "alt", "size", "align", "width", "height"];
const FORMATS = ["original", "banner", "standard", "large"];

export function safeImageUrl(value) {
  if (typeof value !== "string" || value.length > 2000 || /[\s\\]/.test(value.trim())) return null;
  if (/^\/(?![/\\])/.test(value) && !/[\u0000-\u0020\u007f]/.test(value)) return value;
  return secureUrl(value)?.href || null;
}

function secureUrl(value) {
  if (typeof value !== "string" || value.length > 2000 || /[\s\\]/.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.port && !url.username && !url.password ? url : null;
  } catch { return null; }
}

export function articleMediaLink(value, kind) {
  const url = secureUrl(value);
  if (!url && kind !== "image") return null;
  const host = url?.hostname.replace(/^www\./, "");
  const path = url?.pathname.split("/").filter(Boolean) || [];
  if (kind !== "image") {
    if (host === "embed.gettyimages.com") return gettyViewer(url);
    if (["youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host)) {
      const id = host === "youtu.be" ? path[0] : ["shorts", "embed", "live"].includes(path[0]) ? path[1] : url.searchParams.get("v");
      if (VIDEO_ID.test(id || "")) return { kind: "youtube", original: `https://www.youtube.com/watch?v=${id}`, embed: `https://www.youtube-nocookie.com/embed/${id}`, label: "YouTube" };
    }
    if (["x.com", "twitter.com", "mobile.twitter.com", "mobile.x.com"].includes(host)) {
      const id = path.includes("status") ? path[path.indexOf("status") + 1] : null;
      if (STATUS_ID.test(id || "")) return { kind: "x", original: `https://x.com/i/status/${id}`, embed: `https://platform.twitter.com/embed/Tweet.html?id=${id}&dnt=true`, label: "X" };
    }
    if (host === "instagram.com" && ["p", "reel", "tv"].includes(path[0]) && INSTAGRAM_ID.test(path[1] || "")) {
      const original = `https://www.instagram.com/${path[0]}/${path[1]}/`;
      return { kind: "instagram", original, embed: `${original}embed/`, label: "Instagram" };
    }
  }
  if (kind === "image" || /\.(?:png|jpe?g|webp|gif|avif)$/i.test(url?.pathname || "")) {
    const image = safeImageUrl(value);
    if (image) return { kind: "image", original: image, label: "Image" };
  }
  return null;
}

export function normalizeArticleMedia(attributes) {
  const link = articleMediaLink(attributes?.url, attributes?.kind);
  if (!link) return null;
  const field = (name, max) => typeof attributes[name] === "string" ? attributes[name].trim().slice(0, max) : "";
  const getty = link.kind === "getty";
  return { ...link, ...(getty ? gettyDimensions(attributes) : {}), url: getty ? link.embed : link.original, caption: field("caption", 500), credit: field("credit", 200), source: field("source", 2000), alt: field("alt", 300),
    size: ["small", "medium", "full"].includes(attributes.size) ? attributes.size : "full",
    align: ["left", "center", "right"].includes(attributes.align) ? attributes.align : "center" };
}

export function articleMediaFromInput(input, kind) {
  const embed = kind === "image" ? null : gettyEmbedInput(input);
  return normalizeArticleMedia(embed || { url: input, kind });
}

export const ARTICLE_MEDIA_ATTRIBUTES = ["data-belfoot-media", ...MEDIA_FIELDS.map((field) => `data-media-${field}`)];
export function readArticleMediaAttributes(attributes) {
  if (attributes?.["data-belfoot-media"] !== "1") return null;
  return normalizeArticleMedia(Object.fromEntries(MEDIA_FIELDS.map((field) => [field, attributes[`data-media-${field}`]])));
}

export function articleMediaAttributes(value) {
  const media = normalizeArticleMedia(value);
  return media ? { "data-belfoot-media": "1", ...Object.fromEntries(MEDIA_FIELDS
    .filter((name) => media[name] !== undefined)
    .map((name) => [`data-media-${name}`, media[name]])) } : {};
}

export function mediaFocal(value, fallback = "50% 50%") {
  if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)) return fallback;
  const clamp = (point) => Math.min(100, Math.max(0, point));
  return `${clamp(value.x)}% ${clamp(value.y)}%`;
}

// The frame follows the real image, never the other way round. Use 5/2 while
// loading, and account for one-pixel rounding by Next's image optimizer.
export const EDITORIAL_BANNER_RATIO = 5 / 2;

export function editorialCoverRatio(width, height) {
  const ratio = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? width / height : EDITORIAL_BANNER_RATIO;
  return Math.abs(ratio - EDITORIAL_BANNER_RATIO) <= 0.02 ? EDITORIAL_BANNER_RATIO : ratio;
}

export function articleCoverFormat(value, fallback = "original") {
  return FORMATS.includes(value) ? value : fallback;
}

export function isTrustedArticleImage(url) {
  if (url.startsWith("/")) return true;
  try {
    return new URL(url).origin === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin;
  } catch { return false; }
}

export const mediaSourceLink = (value) => secureUrl(value)?.href || null;
