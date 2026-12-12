export function newsTags(value) {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return [...new Set(raw.map((tag) => String(tag).trim()).filter(Boolean))].slice(0, 20);
}

export function newsArticleUpdate(form, updatedAt) {
  return { title: form.title, excerpt: form.excerpt, cover_url: form.cover_url, body: form.body, category: form.category || null, data: form.data || {}, seo: form.seo || {}, updated_at: updatedAt };
}

// Les anciens articles, sans choix explicite, conservent la répartition 3 + 6.
export function splitHomeNews(items = []) {
  const news = [];
  const brief = [];
  let autoSlots = Math.max(0, 3 - items.filter((item) => item.data?.placement === "news").length);
  for (const item of items) {
    const placement = item.data?.placement;
    if (placement === "brief") brief.push(item);
    else if (placement === "news") news.push(item);
    else if (autoSlots > 0) { news.push(item); autoSlots--; }
    else brief.push(item);
  }
  return { news: news.slice(0, 3), brief: brief.slice(0, 6) };
}
