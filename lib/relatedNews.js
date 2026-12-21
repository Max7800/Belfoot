import { unstable_cache } from "next/cache";
import { newsRubric } from "./editorialTaxonomy";
import { NEWS_RELATED_CACHE_TAG, newsTags } from "./newsEditorial";
import { publicServerClient } from "./publicServerClient";
import { slugify } from "./slugify";

const recentNews = unstable_cache(async () => {
  const db = publicServerClient();
  if (!db) return [];
  const { data, error } = await db.from("entries").select("id,slug,title,category,data,published_at")
    .eq("collection", "news").eq("published", true).is("deleted_at", null)
    .order("published_at", { ascending: false, nullsFirst: false }).order("id").limit(48)
    .abortSignal(AbortSignal.timeout(3500));
  if (error) throw error;
  return data || [];
}, ["news-related-candidates-v2"], { revalidate: 900, tags: [NEWS_RELATED_CACHE_TAG] });

export function selectRelatedNews(entry, candidates, rubrics, now = Date.now()) {
  const rubric = newsRubric(entry, rubrics)?.id;
  const tagIds = new Set(newsTags(entry.data?.tags).map(slugify).filter(Boolean));
  return candidates.flatMap((candidate) => {
    if (!candidate.slug || !candidate.title || candidate.slug === entry.slug || Date.parse(candidate.published_at) > now) return [];
    const sameRubric = rubric && newsRubric(candidate, rubrics)?.id === rubric;
    const tagsInCommon = newsTags(candidate.data?.tags).filter((tag) => tagIds.has(slugify(tag))).length;
    return sameRubric || tagsInCommon ? [{ candidate, sameRubric: Boolean(sameRubric), tagsInCommon }] : [];
  }).sort((a, b) => Number(b.sameRubric) - Number(a.sameRubric) || b.tagsInCommon - a.tagsInCommon)
    .slice(0, 3).map(({ candidate }) => candidate);
}

export async function loadRelatedNews(entry, rubrics) {
  const candidates = await recentNews().catch(() => []);
  return selectRelatedNews(entry, candidates, rubrics);
}
