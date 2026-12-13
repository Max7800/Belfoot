import { slugify } from "./slugify";

const feedRubrics = new Set([
  "pro-league", "challenger-pro-league", "croky-cup", "europe", "diables-rouges",
  "nos-belges-en-europe", "belges-a-l-etranger", "cafe-belfoot", "la-releve",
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

// Les anciens articles, sans choix explicite, conservent la répartition 3 + 6.
export function splitHomeNews(items = []) {
  const news = [];
  const brief = [];
  const lead = items.find((item) => item.data?.placement !== "brief");
  let autoSlots = Math.max(0, 3 - items.filter((item) => item === lead || item.data?.placement === "news").length);
  for (const item of items) {
    const placement = item.data?.placement;
    if (placement === "brief") brief.push(item);
    else if (item === lead || placement === "news") news.push(item);
    else if (autoSlots > 0) { news.push(item); autoSlots--; }
    else brief.push(item);
  }
  return { news: news.slice(0, 3), brief: brief.slice(0, 6) };
}
