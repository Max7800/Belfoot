import { describe, expect, it } from "vitest";
import { newsArticleUpdate, newsFeedTitle, newsPublication, newsPublishedAt, newsTags, splitHomeNews } from "@/lib/newsEditorial";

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
  it("donne la une à la dernière actualité même si les anciennes ont été placées manuellement", () => {
    const items = [entry(0, "brief"), entry(1, "auto"), entry(2, "news"), entry(3, "news"), entry(4, "news")];
    expect(splitHomeNews(items).news.map(({ id }) => id)).toEqual([1, 2, 3]);
  });
  it("retire du fil un préfixe de rubrique identifié et garde les deux-points dans la suite", () => {
    expect(newsFeedTitle("Nos club Belge en C3 & C4 : Saint-Trond fait tomber l’Ajax : la soirée européenne", "Europe"))
      .toBe("Saint-Trond fait tomber l’Ajax : la soirée européenne");
    expect(newsFeedTitle("Mercato : Un nouveau défi pour le capitaine", "Mercato"))
      .toBe("Un nouveau défi pour le capitaine");
  });
  it("garde les noms et les autres éléments du titre nécessaires à sa compréhension", () => {
    expect(newsFeedTitle("Philippe Clement : « On devait réagir »", "Pro League"))
      .toBe("Philippe Clement : « On devait réagir »");
    expect(newsFeedTitle("Pro League :", "Pro League")).toBe("Pro League :");
  });
  it("affiche les anciens articles à la date seule et les nouvelles publications en heure belge", () => {
    expect(newsPublication("2026-12-12T00:00:00+00:00")).toEqual({ day: "2026-12-12", dateTime: "2026-12-12", label: "12 déc." });
    expect(newsPublication("2026-12-12T23:44:00Z")).toEqual({ day: "2026-12-13", dateTime: "2026-12-12T23:44:00.000Z", label: "13 déc. · 00:44" });
    expect(newsPublication("2026-07-12T19:44:00Z")?.label).toBe("12 juil. · 21:44");
  });
  it("horodate la publication du jour en gardant les dates d’archives", () => {
    const now = new Date("2026-12-12T23:44:00Z");
    expect(newsPublishedAt(null, now)).toBe(now.toISOString());
    expect(newsPublishedAt("2026-12-13", now)).toBe(now.toISOString());
    expect(newsPublishedAt("2026-12-12", now)).toBe("2026-12-12");
    expect(newsPublishedAt("2026-12-12T17:00:00Z", now)).toBe("2026-12-12T17:00:00Z");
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
