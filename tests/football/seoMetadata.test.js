import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import CompetitionBannerPreload from "@/components/football/CompetitionBannerPreload";
import StructuredData from "@/components/StructuredData";
import siteConfig from "@/config/site";
import { absoluteUrl, siteOrigin } from "@/lib/siteUrl";
import { clubMetadata, competitionMetadata, competitionTransfersMetadata, forumCategoryMetadata, matchMetadata, playerMetadata, topicMetadata } from "@/lib/pageMetadata";
import { loadClubMetadata, loadCompetitionIdentity, loadCompetitionMetadata, loadMatchMetadata, loadPlayerMetadata } from "@/lib/pageMetadataLoaders";
import { matchStructuredData, playerStructuredData } from "@/lib/structuredSport";
import { sectionMetadata } from "@/lib/seo";
import { newsSeo } from "@/lib/newsSeo";
import robots from "@/app/robots";
import { createFakeSupabase } from "../helpers/fakeSupabase";

const read = (file) => fs.readFileSync(file, "utf8");
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(path.join(dir, entry.name)) : entry.name.endsWith(".js") ? [path.join(dir, entry.name)] : []);

describe("adresse du site : une seule source, aucun domaine en dur", () => {
  it("ordre : SITE_URL → production Vercel → déploiement → local ; https ajouté, barre finale retirée", () => {
    expect(siteOrigin({ SITE_URL: "https://belfoot.be/", VERCEL_PROJECT_PRODUCTION_URL: "belfoot.vercel.app" })).toBe("https://belfoot.be");
    expect(siteOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "belfoot.vercel.app", VERCEL_URL: "belfoot-abc.vercel.app" })).toBe("https://belfoot.vercel.app");
    expect(siteOrigin({ VERCEL_URL: "belfoot-abc.vercel.app" })).toBe("https://belfoot-abc.vercel.app");
    expect(siteOrigin({})).toBe("http://localhost:3000");
    expect(absoluteUrl("/players/1", { VERCEL_PROJECT_PRODUCTION_URL: "belfoot.vercel.app" })).toBe("https://belfoot.vercel.app/players/1");
  });
  it("plus de domaine factice ni d'adresse écrite en dur dans le code", () => {
    const offenders = [...files("app"), ...files("lib"), ...files("components"), "config/site.js"].filter((file) => /a-definir\.be|belfoot\.vercel\.app|siteConfig\.domain/.test(read(file)));
    expect(offenders).toEqual([]);
  });
});

describe("ouverture à Google par étapes", () => {
  const current = siteConfig.seo.stage;
  it("réglage actuel : accueil et articles seulement", () => {
    expect(current).toBe(1);
    const open = robots();
    expect(open.rules.disallow).toEqual(expect.arrayContaining(["/players/", "/clubs", "/matchs", "/competitions", "/forum"]));
    expect(open.sitemap).toMatch(/\/sitemap\.xml$/);
  });
  it("robots.txt : exploration permise (pour lire « noindex »), aucun sitemap annoncé ; ouvert : sitemap et hôte", () => {
    siteConfig.seo.stage = 0;
    expect(robots()).toEqual({ rules: { userAgent: "*", allow: ["/", "/api/article-share/", "/api/public/"], disallow: ["/admin", "/api", "/compte", "/reset", "/login", "/auth"] } });
    siteConfig.seo.stage = 4;
    try {
      const open = robots();
      expect(open.rules).toEqual({ userAgent: "*", allow: ["/", "/api/article-share/", "/api/public/"], disallow: ["/admin", "/api", "/compte", "/reset", "/login", "/auth"] });
      expect(open.sitemap).toMatch(/\/sitemap\.xml$/);
      expect(open.host).toMatch(/^https?:\/\//);
    } finally { siteConfig.seo.stage = current; }
  });
  it("layout racine : noindex selon le réglage, adresse de base depuis lib/siteUrl.js", () => {
    const layout = read("app/layout.js");
    expect(layout).toContain("metadataBase: new URL(siteOrigin()),");
    expect(layout).toContain("...(isIndexable() ? {} : { robots: { index: false, follow: false } }),");
  });
});

describe("métadonnées des pages", () => {
  it("joueur : titre, nationalités traduites une à une, photo, adresse canonique", () => {
    const meta = playerMetadata({ id: "p1", name: "J. Mokio", position: "Midfielder", nationality: "RD Congo, Belgium", photo_url: "https://img/p.png" }, { name: "Ajax" });
    expect(meta.title).toBe("J. Mokio, Ajax : statistiques et parcours");
    expect(meta.description).toBe("J. Mokio : Milieu · Ajax · RD Congo, Belgique. Statistiques, matchs et parcours.");
    expect(meta.openGraph.images).toEqual([{ url: "https://img/p.png" }]);
    expect(meta.alternates.canonical).toMatch(/\/players\/p1$/);
    expect(playerMetadata(null).title).toBe("Joueur introuvable");
  });
  it("club : pays en français ; compétition masquée : jamais indexée", () => {
    expect(clubMetadata({ id: "k1", name: "Gent", country: "Belgium", logo_url: "https://img/l.png" }).description).toBe("Gent (Belgique) : effectif, matchs, résultats et statistiques.");
    const pro = competitionMetadata({ id: "c1", name: "Pro League", slug: "jupiler-pro-league", competition_scope: "belgique", public_visible: true }, "2026-2027");
    expect(pro).toMatchObject({ title: "Pro League 2026-2027 : classement, résultats et calendrier", description: "Pro League (Belgique) : classement, calendrier, résultats et statistiques de la saison 2026-2027." });
    expect(pro.alternates.canonical).toMatch(/\/competitions\/jupiler-pro-league$/);
    expect(pro.robots).toBeUndefined();
    expect(competitionMetadata({ id: "c2", name: "Friendlies Women", public_visible: false }).robots).toEqual({ index: false, follow: false });
  });
  it("match : score dans le titre une fois terminé, sinon « A – B »", () => {
    const home = { name: "Gent" }; const away = { name: "Club Brugge" };
    expect(matchMetadata({ id: "m1", status: "finished", home_score: 2, away_score: 1, kickoff: "2026-10-25T18:00:00Z" }, home, away, { name: "Pro League" })).toMatchObject({ title: "Gent 2-1 Club Brugge", description: "Pro League · 25 octobre 2026 · Score final 2-1" });
    expect(matchMetadata({ id: "m2", status: "scheduled", home_score: null, away_score: null, kickoff: "2026-10-30T19:00:00Z" }, home, away, null)).toMatchObject({ title: "Gent – Club Brugge", description: "30 octobre 2026" });
  });
  it("données structurées : seulement ce que la page affiche", () => {
    expect(playerStructuredData({ id: "p1", name: "J. Mokio", nationality: "Belgium", club: { id: "k1", name: "Ajax" } })).toMatchObject({ "@type": "Person", name: "J. Mokio", nationality: [{ name: "Belgique" }], affiliation: { name: "Ajax", url: absoluteUrl("/clubs/k1") } });
    const match = { id: "m1", status: "postponed", kickoff: "2026-10-25T18:00:00Z" };
    expect(matchStructuredData({ match, home: { id: "k1", name: "Gent" }, away: { id: "k2", name: "Genk" } })).toMatchObject({ "@type": "SportsEvent", startDate: "2026-10-25T18:00:00.000Z", eventStatus: "https://schema.org/EventPostponed" });
    expect(matchStructuredData({ match: { ...match, kickoff: null }, home: { name: "Gent" }, away: { name: "Genk" } })).toBeNull();
  });
  it("section : modèle de titre transmis, adresse canonique seulement si un chemin est donné", () => {
    const meta = sectionMetadata({ title: "Diables Rouges", description: "x" });
    expect(meta.title).toEqual({ default: "Diables Rouges", template: "%s · Belfoot" });
    expect(meta.alternates).toBeUndefined();
    expect(sectionMetadata({ title: "Matchs", path: "/matchs" }).alternates.canonical).toBe(absoluteUrl("/matchs"));
  });
  it("sous-pages : adresse propre ; contenu absent ou compétition masquée : jamais indexés", () => {
    const pro = competitionTransfersMetadata({ id: "c1", name: "Pro League", slug: "jupiler-pro-league", public_visible: true });
    expect(pro.title).toEqual({ absolute: "Transferts · Pro League · Belfoot" });
    expect(pro.alternates.canonical).toMatch(/\/competitions\/jupiler-pro-league\/transferts$/);
    expect(pro.robots).toBeUndefined();
    const noindex = { index: false, follow: false };
    expect(competitionTransfersMetadata({ id: "c2", name: "Eredivisie", public_visible: false }).robots).toEqual(noindex);
    expect(competitionTransfersMetadata(null).robots).toEqual(noindex);
    for (const missing of [topicMetadata(null), forumCategoryMetadata(null)]) {
      expect(missing.robots).toEqual(noindex);
      expect(missing.alternates).toBeUndefined();
    }
    const category = forumCategoryMetadata({ name: "La Tribune", slug: "la-tribune", description: "Premier.\n\nSecond." });
    expect(category).toMatchObject({ title: "La Tribune — Le Noyau", description: "Premier." });
    expect(category.alternates.canonical).toBe(absoluteUrl("/forum/c/la-tribune"));
  });
});

describe("lecture des métadonnées (tolérante)", () => {
  const db = () => createFakeSupabase({
    players: [{ id: "p1", name: "J. Mokio", position: "Midfielder", nationality: "Belgium", photo_url: null, club_id: "k1" }],
    clubs: [{ id: "k1", name: "Ajax", logo_url: null, ext: { country: "Netherlands" } }, { id: "k2", name: "PSV", logo_url: null, ext: {} }],
    competitions: [{ id: "c1", name: "Pro League", slug: "jupiler-pro-league", public_visible: true, competition_scope: "belgique" }, { id: "c2", name: "Eredivisie", slug: null, public_visible: false }],
    seasons: [{ id: "s1", competition_id: "c1", label: "2026-2027", public_active: true }, { id: "s0", competition_id: "c1", label: "2025-2026", public_active: false }],
    matches: [{ id: "m1", status: "finished", home_score: 3, away_score: 0, kickoff: "2026-10-25T18:00:00Z", home_club_id: "k1", away_club_id: "k2", competition_id: "c2" }],
  });
  it("joueur, club, compétition (route + saison par défaut), match", async () => {
    expect((await loadPlayerMetadata(db(), "p1")).title).toBe("J. Mokio, Ajax : statistiques et parcours");
    expect((await loadClubMetadata(db(), "k1")).description).toBe("Ajax (Pays-Bas) : effectif, matchs, résultats et statistiques.");
    expect((await loadCompetitionMetadata(db(), "jupiler-pro-league")).title).toBe("Pro League 2026-2027 : classement, résultats et calendrier");
    expect((await loadMatchMetadata(db(), "m1")).title).toBe("Ajax 3-0 PSV");
  });
  it("absent, sans configuration ou en erreur : métadonnées génériques, jamais d'exception", async () => {
    expect((await loadPlayerMetadata(db(), "inconnu")).title).toBe("Joueur introuvable");
    expect((await loadCompetitionMetadata(db(), "nulle-part")).title).toBe("Compétition introuvable");
    const broken = { from: () => { throw new Error("réseau coupé"); } };
    // Base muette ou absente : jamais « noindex », une vraie fiche sortirait des résultats.
    for (const metadata of [await loadMatchMetadata(broken, "m1"), await loadPlayerMetadata(broken, "p1"), await loadCompetitionMetadata(broken, "pro-league"), await loadClubMetadata(null, "k1")]) {
      expect(metadata).toMatchObject({ title: "Belfoot" });
      expect(metadata.robots).toBeUndefined();
    }
    expect((await loadPlayerMetadata(db(), "inconnu")).robots).toEqual({ index: false, follow: false });
  });
  it("retrouve la bonne bannière avec une ancienne adresse et tolère les erreurs", async () => {
    const database = createFakeSupabase({ competitions: [
      { id: "hidden", name: "Pro League", slug: "autre", public_visible: false },
      { id: "c1", name: "Pro League", slug: "pro-league", public_visible: true, banner_url: "https://img.example/banner.webp", ext: { route_aliases: ["ancienne-ligue"] } },
    ] });
    expect(await loadCompetitionIdentity(database, "ancienne-ligue")).toMatchObject({ id: "c1", banner_url: "https://img.example/banner.webp" });
    expect(await loadCompetitionIdentity(database, "pro-league")).toMatchObject({ id: "c1" });
    expect(await loadCompetitionIdentity({ from: () => { throw new Error("base indisponible"); } }, "pro-league")).toBeUndefined();
  });
  it("annonce la bannière comme image prioritaire dans le rendu serveur", () => {
    const html = renderToString(createElement(CompetitionBannerPreload, { href: "/competition-banner.webp" }));
    expect(html).toContain('rel="preload"');
    expect(html).toContain('as="image"');
    expect(html).toContain('href="/competition-banner.webp"');
    expect(html).toContain('fetchPriority="high"');
  });
});

describe("branchement des layouts", () => {
  it("une sous-page ne reprend jamais l'adresse canonique de sa section", () => {
    const offenders = [];
    for (const layout of files("app").filter((file) => file.endsWith("/layout.js") && file !== "app/layout.js" && /path: "\//.test(read(file)))) {
      const section = path.dirname(layout);
      for (const page of files(section).filter((file) => file.endsWith("/page.js") && path.dirname(file) !== section)) {
        let own = /export (const metadata|async function generateMetadata|function generateMetadata)/.test(read(page));
        for (let dir = path.dirname(page); dir !== section; dir = path.dirname(dir)) own ||= fs.existsSync(path.join(dir, "layout.js")) && /etadata/.test(read(path.join(dir, "layout.js")));
        if (!own) offenders.push(page);
      }
    }
    expect(offenders).toEqual([]);
  });
  it("pages à contenu : métadonnées lues côté serveur", () => {
    for (const [file, loader] of [["app/players/[id]/layout.js", "loadPlayerMetadata"], ["app/clubs/[id]/layout.js", "loadClubMetadata"], ["app/competitions/[slug]/layout.js", "loadCompetitionMetadata"], ["app/matchs/[id]/layout.js", "loadMatchMetadata"]]) {
      expect(read(file), file).toContain(`return ${loader}(publicServerClient(),`);
    }
  });
  it("sections : sectionMetadata ; pages légales sans « · Belfoot » en double", () => {
    for (const dir of ["competitions", "diables-rouges", "belges-a-l-etranger", "classement", "direct", "onze", "forum", "matchs"]) {
      expect(read(`app/${dir}/layout.js`), dir).toContain("export const metadata = sectionMetadata({");
    }
    for (const dir of ["recherche", "proposer"]) expect(read(`app/${dir}/layout.js`)).toContain("robots: { index: false, follow: false }");
    for (const file of ["app/cgu/page.js", "app/confidentialite/page.js", "app/mentions-legales/page.js"]) expect(read(file)).not.toContain(" · Belfoot\"");
  });
});

describe("articles, partage et données structurées", () => {
  const entry = {
    slug: "édition #1", title: "Le Fil Belfoot #1", excerpt: "Les dernières actus", cover_url: "/editorial/le-fil-belfoot.webp",
    published_at: "2026-12-17T17:37:00Z", updated_at: "2026-12-17T17:42:00Z", seo: { title: "Le Fil Belfoot SEO" },
  };
  it("associe la même URL canonique au partage, à la carte X et à l’article structuré", () => {
    const { url, metadata, structured } = newsSeo(entry);
    expect(url).toBe(absoluteUrl("/actus/%C3%A9dition%20%231"));
    expect(metadata.alternates.canonical).toBe(url);
    expect(metadata.openGraph).toMatchObject({ type: "article", url, title: "Le Fil Belfoot SEO", publishedTime: "2026-12-17T17:37:00.000Z" });
    expect(metadata.twitter).toMatchObject({ card: "summary_large_image", images: [{ url: absoluteUrl(`/api/article-share/%C3%A9dition%20%231/v2-${Date.parse(entry.updated_at)}.jpg`), width: 1200, height: 630, alt: entry.title, type: "image/jpeg" }] });
    expect(metadata.openGraph.images).toEqual(metadata.twitter.images);
    // La règle Allow la plus spécifique doit autoriser la vraie URL de la carte,
    // sans permettre l’exploration des autres routes de l’API.
    const { allow, disallow } = robots().rules;
    const mayCrawl = (pathname) => {
      const level = (patterns) => Math.max(-1, ...patterns.filter((prefix) => pathname.startsWith(prefix)).map((prefix) => prefix.length));
      return level(allow) >= level(disallow);
    };
    expect(mayCrawl(new URL(metadata.twitter.images[0].url).pathname)).toBe(true);
    // Données de l'accueil, des Belges à l'étranger, des espoirs et des fiches.
    expect(mayCrawl("/api/public/espoirs")).toBe(true);
    expect(mayCrawl("/api/admin")).toBe(false);
    expect(mayCrawl("/api/article-share-private")).toBe(false);
    expect(mayCrawl("/admin")).toBe(false);
    expect(structured).toMatchObject({ "@type": "NewsArticle", mainEntityOfPage: url, headline: entry.title, datePublished: "2026-12-17T17:37:00.000Z", dateModified: "2026-12-17T17:42:00.000Z", publisher: { name: "Belfoot" } });
    expect(structured).not.toHaveProperty("author");
  });

  it("conserve une date sans heure pour les anciens articles et écarte les métadonnées invalides", () => {
    const { structured, metadata } = newsSeo({ ...entry, cover_url: "//exemple.invalid/image", published_at: "2026-12-17", updated_at: "2026-12-16" });
    expect(structured.datePublished).toBe("2026-12-17");
    expect(structured.dateModified).toBeUndefined();
    expect(structured.image).toBeUndefined();
    expect(metadata.twitter.card).toBe("summary_large_image");
  });

  it("conserve un titre SEO déjà signé sans ajouter Belfoot une seconde fois", () => {
    const branded = `${entry.seo.title} | Belfoot`;
    expect(newsSeo({ ...entry, seo: { title: branded } }).metadata.title).toEqual({ absolute: branded });
    expect(newsSeo(entry).metadata.title).toBe(entry.seo.title);
  });

  it("échappe les caractères HTML dans le JSON-LD sans altérer la valeur lue", () => {
    const { structured } = newsSeo({ ...entry, title: "Un titre </script> & la suite" });
    const html = renderToString(createElement(StructuredData, { value: structured }));
    const body = html.match(/<script type="application\/ld\+json">(.*)<\/script>/)?.[1];
    expect(body).toContain("\\u003c/script>");
    expect(JSON.parse(body)).toEqual(JSON.parse(JSON.stringify(structured)));
  });
});
