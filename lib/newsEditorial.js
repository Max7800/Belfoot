import { slugify } from "./slugify";

export const NEWS_RELATED_CACHE_TAG = "news-related-candidates";

const feedRubrics = new Set([
  "pro-league", "challenger-pro-league", "croky-cup", "europe", "diables-rouges",
  "nos-belges-en-europe", "belges-a-l-etranger", "cafe-belfoot", "la-releve", "le-fil-belfoot",
]);

export function newsFeedTitle(title, category) {
  if (typeof title !== "string") return title;
  const colon = title.indexOf(":");
  if (colon < 0) return title;

  const prefix = slugify(title.slice(0, colon));
  const headline = title.slice(colon + 1).trim();
  const isRubric = feedRubrics.has(prefix) || prefix === slugify(category || "") ||
    /^nos-clubs?-belges?-en-c[1-4]-(?:et-)?c[1-4]$/.test(prefix);
  return prefix && isRubric && headline ? headline : title;
}

export function newsTags(value) {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return [...new Set(raw.map((tag) => String(tag).trim()).filter(Boolean))].slice(0, 20);
}

export function newsArticleUpdate(form, updatedAt) {
  return { title: form.title, excerpt: form.excerpt, cover_url: form.cover_url, body: form.body, category: form.category || null, data: form.data || {}, seo: form.seo || {}, updated_at: updatedAt };
}

const BRUSSELS = "Europe/Brussels";
const publicationDay = new Intl.DateTimeFormat("en-CA", { timeZone: BRUSSELS, dateStyle: "short" });
const displayDay = new Intl.DateTimeFormat("fr-BE", { timeZone: BRUSSELS, day: "numeric", month: "short" });
const displayTime = new Intl.DateTimeFormat("fr-BE", { timeZone: BRUSSELS, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function newsPublication(value) {
  const date = new Date(value || "");
  if (!Number.isFinite(date.getTime())) return null;
  const iso = date.toISOString();
  const day = publicationDay.format(date);
  // L'ancien champ date enregistrait minuit UTC même quand l'heure était inconnue.
  const dateOnly = iso.endsWith("T00:00:00.000Z");
  return { day, dateTime: dateOnly ? iso.slice(0, 10) : iso, label: dateOnly ? displayDay.format(date) : `${displayDay.format(date)} · ${displayTime.format(date)}` };
}

export function newsPublishedAt(value, now = new Date()) {
  const current = newsPublication(value);
  if (!current || (current.dateTime.length === 10 && current.day === publicationDay.format(now))) return now.toISOString();
  return value;
}

export function newsPublicationFields(value) {
  const publication = newsPublication(value);
  return publication
    ? { day: publication.day, time: publication.dateTime.length === 10 ? "" : displayTime.format(new Date(value)) }
    : { day: "", time: "" };
}

export function newsTimeInBrussels(day, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  if (!time) return day;
  if (!/^\d{2}:\d{2}$/.test(time)) return null;
  const wallTime = Date.parse(`${day}T${time}:00Z`);
  if (!Number.isFinite(wallTime)) return null;
  // Pendant l'heure répétée d'automne, on choisit le premier passage.
  for (const offset of [2, 1]) {
    const date = new Date(wallTime - offset * 60 * 60 * 1000);
    if (publicationDay.format(date) === day && displayTime.format(date) === time) return date.toISOString();
  }
  return null;
}
