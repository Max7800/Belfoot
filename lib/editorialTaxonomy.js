import { slugify } from "./slugify";
import { safeImageUrl } from "./articleMedia";

export const HOME_FEED_LENGTH = 6;
export const HOME_PORTRAITS_LENGTH = 2;

export const NEWS_TYPES = [
  { value: "brief", label: "Brève" },
  { value: "news", label: "Actualité" },
  { value: "recap", label: "Récapitulatif" },
  { value: "chronicle", label: "Chronique" },
  { value: "feature", label: "Dossier" },
  { value: "portrait", label: "Portrait" },
];

export const DEFAULT_RUBRICS = [
  { id: "cafe-belfoot", label: "Le Café Belfoot" },
  { id: "la-releve", label: "La relève" },
  {
    id: "le-fil-belfoot",
    label: "Le Fil Belfoot",
    description: "Un tour de l'actualité du football belge, entre mercato, performances de nos compatriotes, vie des clubs et rendez-vous à ne pas manquer.",
    defaultType: "news",
    coverUrl: "/editorial/le-fil-belfoot.webp",
    cadence: "Selon l’actualité, sans jour de publication imposé.",
  },
  { id: "belges-a-l-etranger", label: "Nos Belges à l’étranger" },
  { id: "belges-en-europe", label: "Nos Belges en Europe" },
  { id: "clubs-en-europe", label: "Nos clubs en Europe" },
];

export const EDITORIAL_TOPICS = [
  { id: "pro-league", label: "Pro League" },
  { id: "belges-a-l-etranger", label: "Belges à l’étranger" },
  { id: "europe", label: "Europe" },
  { id: "diables", label: "Diables" },
];

export const DEFAULT_EDITORIAL_TABS = [
  ...EDITORIAL_TOPICS.map(({ id, label }) => ({ id, label, filter: `topic:${id}` })),
  { id: "cafe-belfoot", label: "Café Belfoot", filter: "rubric:cafe-belfoot" },
];

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const validId = (id) => typeof id === "string" && id.length <= 70 && SLUG.test(id);
const entryId = (id) => typeof id === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) ? id.toLowerCase() : null;
const labelText = (label) => typeof label === "string" ? label.trim().slice(0, 60) : "";

function cleanList(items, clean) {
  const cleanItems = (Array.isArray(items) ? items : []).slice(0, 40).map(clean).filter(Boolean);
  return [...new Map(cleanItems.map((item) => [item.id, item])).values()];
}

export function editorialSettings(value) {
  const rubrics = new Map(DEFAULT_RUBRICS.map((rubric) => [rubric.id, rubric]));
  for (const rubric of cleanList(value?.rubrics, (item) => {
    const label = labelText(item?.label);
    if (!validId(item?.id) || !label) return null;
    const description = typeof item.description === "string" ? item.description.trim().slice(0, 320) : "";
    const cadence = typeof item.cadence === "string" ? item.cadence.trim().slice(0, 160) : "";
    const coverUrl = safeImageUrl(item.coverUrl);
    const defaultType = NEWS_TYPES.find(({ value }) => value === item.defaultType)?.value;
    return { id: item.id, label, ...(description && { description }), ...(cadence && { cadence }),
      ...(coverUrl && { coverUrl }), ...(defaultType && { defaultType }) };
  })) rubrics.set(rubric.id, { ...rubrics.get(rubric.id), ...rubric });
  const filters = new Set([
    ...EDITORIAL_TOPICS.map(({ id }) => `topic:${id}`),
    ...[...rubrics.keys()].map((id) => `rubric:${id}`),
  ]);
  const tabs = cleanList(value?.tabs ?? DEFAULT_EDITORIAL_TABS, (item) => {
    const label = labelText(item?.label);
    return validId(item?.id) && item.id !== "all" && label && filters.has(item.filter) ? { id: item.id, label, filter: item.filter } : null;
  });
  return { rubrics: [...rubrics.values()], tabs, featuredId: entryId(value?.featuredId), dossierId: entryId(value?.dossierId), portraitId: entryId(value?.portraitId) };
}

export function articlePath(slug) {
  return `/actus/${encodeURIComponent(slug)}`;
}

// Les anciens liens sans encodage perdaient tout ce qui suivait « # ».
export function legacyNewsSlugPrefix(value) {
  return typeof value === "string" && /^[\p{L}\p{N}][\p{L}\p{N} .’'-]{7,120} $/u.test(value) ? value : null;
}

export function newsArchivePath(key, value) {
  return `/actus?${new URLSearchParams({ [key]: value })}`;
}

export function newsRubric(entry, rubrics = DEFAULT_RUBRICS) {
  const explicit = entry.data?.rubric;
  if (typeof explicit === "string") return rubrics.find(({ id }) => id === explicit) || null;
  const category = slugify(entry.category || "");
  const title = slugify(entry.title || "");
  const alias = [
    ["cafe-belfoot", /^(?:le-)?cafe-(?:belfoot|du-(?:dimanche|lundi|mardi))(?:-|$)/],
    ["le-fil-belfoot", /^(?:le-)?fil-belfoot(?:-|$)/],
    ["la-releve", /^(?:la-)?releve(?:-|$)/],
    ["belges-a-l-etranger", /^(?:nos-)?belges-a-l-etranger(?:-|$)/],
    ["belges-en-europe", /^(?:nos-)?belges-en-europe(?:-|$)/],
    ["clubs-en-europe", /^(?:nos-)?clubs?(?:-belges?)?-en-(?:europe|c[1-4])(?:-|$)/],
  ].find(([, pattern]) => pattern.test(category) || pattern.test(title));
  return rubrics.find(({ id, label }) => id === alias?.[0] || slugify(label) === category) || null;
}

export function newsType(entry, rubric = newsRubric(entry)) {
  const defaultType = rubric?.defaultType
    || (rubric?.id === "cafe-belfoot" ? "chronicle" : entry.data?.placement === "brief" ? "brief" : "news");
  return NEWS_TYPES.find(({ value }) => value === entry.data?.contentType)
    || NEWS_TYPES.find(({ value }) => value === defaultType);
}

export const BRIEF_LABELS = [
  { value: "flash", label: "Flash", className: "border-sky-500/40 bg-sky-500/10" },
  { value: "officiel", label: "Officiel", className: "border-emerald-500/40 bg-emerald-500/10" },
  { value: "rumeur", label: "Rumeur", className: "border-amber-500/40 bg-amber-500/10" },
];

export function newsBriefLabel(entry, type = newsType(entry)) {
  return type.value === "brief" ? BRIEF_LABELS.find(({ value }) => value === entry.data?.briefLabel) : undefined;
}

export function matchesEditorialTab(entry, filter, rubrics) {
  if (!filter) return true;
  const [kind, id] = filter.split(":");
  const rubric = newsRubric(entry, rubrics)?.id;
  if (kind === "rubric") return rubric === id;
  const category = slugify(entry.category || "");
  if (id === "belges-a-l-etranger") return rubric === id || /belges-a-l-etranger/.test(category);
  if (id === "europe") return ["belges-en-europe", "clubs-en-europe"].includes(rubric) || /(^|-)(europe|champions-league|europa-league|conference-league)($|-)/.test(category);
  if (id === "diables") return /diables|red-flames|selections/.test(category);
  return category === id || new RegExp(`^${id}(?:-|$)`).test(category);
}

export function homeEditorialSelection(items, settings, filter) {
  const itemsInTab = items.filter((entry) => matchesEditorialTab(entry, filter, settings.rubrics));
  const pinned = itemsInTab.find((entry) => entry.id === settings.featuredId);
  return pinned ? [pinned, ...itemsInTab.filter((entry) => entry !== pinned)].slice(0, 4) : itemsInTab.slice(0, 4);
}

// Fil de l'accueil, sans l'article déjà en grand dans la une.
export function homeFeedSelection(items, settings, showNews = true) {
  const lead = showNews ? homeEditorialSelection(items, settings, null)[0] : null;
  return items.filter((entry) => entry !== lead).slice(0, HOME_FEED_LENGTH);
}

export function isEditorialDossier(entry, rubrics) {
  return newsType(entry, newsRubric(entry, rubrics))?.value === "feature";
}

export function homeDossierSelection(items, settings) {
  const entry = settings.dossierId && items.find(({ id }) => id === settings.dossierId);
  return entry && isEditorialDossier(entry, settings.rubrics) ? entry : null;
}

export function isEditorialPortrait(entry, rubrics) {
  return newsType(entry, newsRubric(entry, rubrics))?.value === "portrait";
}

// Les portraits vieillissent moins vite que l'actualité : les derniers restent sur l'accueil
// quand ils ont quitté la une. Un portrait choisi dans l'admin passe devant ; celui qui est
// déjà en grand dans la une n'est pas répété.
export function homePortraitSelection(items, settings, lead = homeEditorialSelection(items, settings, null)[0]) {
  const portraits = items.filter((entry) => entry !== lead && isEditorialPortrait(entry, settings.rubrics));
  const pinned = portraits.find(({ id }) => id === settings.portraitId);
  return [...(pinned ? [pinned] : []), ...portraits.filter((entry) => entry !== pinned)].slice(0, HOME_PORTRAITS_LENGTH);
}

export function compareNewsPublication(a, b) {
  const date = (value) => Date.parse(value) || 0;
  return date(b.published_at) - date(a.published_at)
    || date(b.created_at) - date(a.created_at)
    || String(a.id).localeCompare(String(b.id));
}
