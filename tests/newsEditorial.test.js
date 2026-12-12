import { describe, expect, it } from "vitest";
import { newsArticleUpdate, newsTags, splitHomeNews } from "@/lib/newsEditorial";

describe("articles sur l’accueil", () => {
  const entry = (id, placement) => ({ id, data: placement ? { placement } : {} });
  it("conserve le classement historique des articles sans choix", () => {
    const items = Array.from({ length: 5 }, (_, i) => entry(i));
    expect(splitHomeNews(items)).toEqual({ news: items.slice(0, 3), brief: items.slice(3) });
  });
  it("honore le choix brève ou actualité, sans doublon", () => {
    const items = [entry(1, "brief"), entry(2), entry(3), entry(4), entry(5, "news")];
    const result = splitHomeNews(items);
    expect(result.news.map((x) => x.id)).toEqual([2, 3, 5]);
    expect(result.brief.map((x) => x.id)).toEqual([1, 4]);
  });
  it("normalise les tags tout en gardant les données non valides sans effet", () => {
    expect(newsTags(" STVV, Europe, STVV, ")).toEqual(["STVV", "Europe"]);
    expect(newsTags(["Europe", " "])).toEqual(["Europe"]);
    expect(newsTags(null)).toEqual([]);
  });
  it("conserve les autres données et métadonnées lors de la modification", () => {
    const form = { title: "Titre", category: "Europe", data: { tags: "STVV", placement: "brief", other: 42 }, seo: { title: "Titre SEO", extra: "gardé" } };
    expect(newsArticleUpdate(form, "date")).toMatchObject({ category: "Europe", data: form.data, seo: form.seo, updated_at: "date" });
  });
});
