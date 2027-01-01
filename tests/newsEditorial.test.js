import { describe, expect, it } from "vitest";
import { articlePath, compareNewsPublication, editorialSettings, homeDossierSelection, homeEditorialSelection, homePortraitSelection, legacyNewsSlugPrefix, newsRubric, newsType } from "@/lib/editorialTaxonomy";
import { newsArticleUpdate, newsFeedTitle, newsPublication, newsPublishedAt, newsTags, newsTimeInBrussels } from "@/lib/newsEditorial";

describe("articles sur l’accueil", () => {
  const cafe = { id: "cafe", title: "Le Café Belfoot #1", category: "Café du dimanche", published_at: "2026-12-14T09:59:12Z", data: { placement: "brief" } };
  const pro = { id: "pro", category: "Pro League", published_at: "2026-12-13T21:17:14Z", updated_at: "2026-12-15T00:00:00Z" };
  const europe = { id: "europe", title: "Nos club Belge en C3 & C4", category: "Europe", published_at: "2026-12-12T00:00:00Z" };

  it("la chronique du Café Belfoot publiée à 10 h 59 ouvre la une, malgré son ancien réglage Brève", () => {
    const settings = editorialSettings();
    const sorted = [pro, europe, cafe].sort(compareNewsPublication);
    expect(homeEditorialSelection(sorted, settings).map(({ id }) => id)).toEqual(["cafe", "pro", "europe"]);
    expect(newsType(cafe).label).toBe("Chronique");
    expect(newsRubric(europe)?.id).toBe("clubs-en-europe");
  });

  it("ne modifie pas le fil lors d’une mise en avant, et conserve les filtres", () => {
    const sorted = [cafe, pro, europe];
    const settings = { ...editorialSettings(), featuredId: "europe" };
    expect(homeEditorialSelection(sorted, settings).map(({ id }) => id)).toEqual(["europe", "cafe", "pro"]);
    expect(homeEditorialSelection(sorted, settings, "topic:pro-league")).toEqual([pro]);
    expect(homeEditorialSelection(sorted, settings, "rubric:cafe-belfoot")).toEqual([cafe]);
    expect(sorted).toEqual([cafe, pro, europe]);
  });

  it("conserve le dossier choisi après de nouvelles publications, indépendamment de l’article épinglé", () => {
    const dossier = { id: "00000000-0000-4000-8000-000000000001", data: { contentType: "feature" } };
    const pinned = { ...europe, id: "00000000-0000-4000-8000-000000000002" };
    const settings = editorialSettings({ featuredId: pinned.id, dossierId: dossier.id });
    const publications = [cafe, pro, pinned, europe, dossier];
    expect(homeDossierSelection(publications, settings)).toBe(dossier);
    expect(homeEditorialSelection(publications, settings)).toEqual([pinned, cafe, pro, europe]);
    expect(homeDossierSelection(publications.slice(0, -1), settings)).toBeNull();
    expect(homeDossierSelection(publications, { ...settings, dossierId: pinned.id })).toBeNull();
    expect(editorialSettings({ dossierId: "invalide" }).dossierId).toBeNull();
  });

  it("garde les deux derniers portraits sur l’accueil sans répéter la une", () => {
    const portrait = (n) => ({ id: `0000000${n}-0000-4000-8000-000000000000`, published_at: `2026-12-0${n}T00:00:00Z`, data: { contentType: "portrait" } });
    const [one, two, three] = [1, 2, 3].map(portrait);
    const ids = (items, settings) => homePortraitSelection(items, editorialSettings(settings)).map(({ id }) => id);
    expect(ids([cafe, pro, three, two, one])).toEqual([three.id, two.id]);
    expect(ids([three, cafe, two, one])).toEqual([two.id, one.id]);
    expect(ids([cafe, three, two, one], { portraitId: one.id })).toEqual([one.id, three.id]);
    expect(ids([cafe, pro, europe])).toEqual([]);
    expect(editorialSettings({ portraitId: "invalide" }).portraitId).toBeNull();
  });

  it("garde les archives d'une rubrique renommée et encode les anciens slugs", () => {
    const settings = editorialSettings({ rubrics: [{ id: "cafe-belfoot", label: "Le Café du lundi" }] });
    expect(newsRubric(cafe, settings.rubrics)?.label).toBe("Le Café du lundi");
    expect(articlePath("Le Café #1 : l’Union")).toBe("/actus/Le%20Caf%C3%A9%20%231%20%3A%20l%E2%80%99Union");
    expect(newsRubric({ ...cafe, data: { rubric: "" } })).toBe(null);
  });

  it("reconnaît la partie avant le dièse d’un ancien lien sans accepter de jokers", () => {
    expect(legacyNewsSlugPrefix("Le Café Belfoot ")).toBe("Le Café Belfoot ");
    expect(legacyNewsSlugPrefix("Le Café Belfoot")).toBeNull();
    expect(legacyNewsSlugPrefix("Le Café% Belfoot ")).toBeNull();
    expect(legacyNewsSlugPrefix("Le* Café Belfoot ")).toBeNull();
  });

  it("reconnaît Le Fil Belfoot et conserve ses réglages avec une ancienne configuration", () => {
    const entry = { title: "Le Fil Belfoot #1 : le mercato s’anime", data: { placement: "brief" } };
    const settings = editorialSettings({ rubrics: [{ id: "le-fil-belfoot", label: "Le Fil Belfoot" }] });
    const rubric = newsRubric(entry, settings.rubrics);
    expect(rubric).toMatchObject({ id: "le-fil-belfoot", defaultType: "news", coverUrl: "/editorial/le-fil-belfoot.webp" });
    expect(rubric.description).toMatch(/^Un tour de l'actualité/);
    expect(newsType(entry, rubric).label).toBe("Actualité");
    expect(newsType({ ...entry, data: { contentType: "feature" } }, rubric).label).toBe("Dossier");
    expect(newsFeedTitle("Le Fil Belfoot : le mercato s’anime")).toBe("le mercato s’anime");
  });

  it("traduit une heure de publication belge et refuse un créneau inexistant", () => {
    expect(newsTimeInBrussels("2026-12-14", "10:59")).toBe("2026-12-14T09:59:00.000Z");
    expect(newsTimeInBrussels("2026-07-14", "10:59")).toBe("2026-07-14T08:59:00.000Z");
    expect(newsTimeInBrussels("2026-03-29", "02:30")).toBeNull();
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
