import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { dedupeSeasonStats, groupStatsBySeason, hasUnknownAssists, isWeakSeasonRow, seasonDisplay } from "@/lib/playerSeasons";

// Doublons de la source relevés le 29/10/2026 (5 793 lignes des Belges suivis).
const competitions = {
  prem: { id: "prem", name: "Premiership", competition_type: "league" },
  fa: { id: "fa", name: "FA Cup", competition_type: "cup" },
  lc: { id: "lc", name: "League Cup", competition_type: "league" }, // mal typée par la source : le nom fait foi
  sa: { id: "sa", name: "Serie A", competition_type: "league" },
  pro: { id: "pro", name: "Pro League", competition_type: "league" },
  uel: { id: "uel", name: "Europa League", competition_type: "cup" },
  unl: { id: "unl", name: "UEFA Nations League", competition_type: "cup" },
};
const stat = (id, competition_id, club_id, season, appearances, minutes, goals, assists, extra = {}) => ({ id, competition_id, club_id, season, appearances, minutes, goals, assists, ...extra });

describe("copies d'un championnat (A. Engels)", () => {
  const engels = [
    stat("p24", "prem", "celtic", "2024", 35, 2135, 9, 6), stat("fa24", "fa", "celtic", "2024", 35, 2135, 9, 6), stat("lc24", "lc", "celtic", "2024", 35, 2135, 9, 6),
    stat("lc25", "lc", "celtic", "2025", 35, 2135, 9, 6), stat("p25", "prem", "celtic", "2025", 30, 2011, 5, 3), stat("uel25", "uel", "celtic", "2025", 8, 555, 1, 3),
  ];
  it("coupes qui recopient la Premiership retirées, même d'une autre saison ; vraies lignes gardées", () => {
    expect(dedupeSeasonStats(engels, competitions).map((row) => row.id)).toEqual(["p24", "p25", "uel25"]);
  });
  it("2025 : 38 matchs (30 + 8), plus 83", () => {
    const season2025 = groupStatsBySeason(dedupeSeasonStats(engels, competitions)).find((season) => season.year === 2025);
    expect(season2025.totals.appearances).toBe(38);
  });
  it("deux championnats identiques gardés (M. Svilar, 38 matchs complets deux saisons) ; moins de 3 matchs : jamais retiré", () => {
    const svilar = [stat("a", "sa", "roma", "2024", 38, 3420, 0, 0), stat("b", "sa", "roma", "2025", 38, 3420, 0, 0)];
    expect(dedupeSeasonStats(svilar, competitions)).toHaveLength(2);
    expect(dedupeSeasonStats([stat("x", "prem", "c", "2024", 2, 71, 0, 0), stat("y", "fa", "c", "2024", 2, 71, 0, 0)], competitions)).toHaveLength(2);
  });
});

describe("même championnat, deux clubs (A. Bertaccini)", () => {
  const bertaccini = [stat("and", "pro", "rsca", "2024", 33, 2656, 18, 4), stat("stvv", "pro", "stvv", "2024", 33, 2765, 21, 4), stat("and25", "pro", "rsca", "2025", 32, 1576, 6, 1), stat("stvv25", "pro", "stvv", "2025", 1, 27, 1, 1)];
  it("lignes voisines (≥ 10 matchs, écart ≤ 25 %) : la moins jouée marquée doublon ; un vrai transfert en cours de saison reste", () => {
    const rows = dedupeSeasonStats(bertaccini, competitions);
    // 33 matchs des deux côtés : le plus de minutes fait foi (Saint-Trond, 2 765 min).
    expect(rows.filter((row) => row.duplicateOf).map((row) => [row.id, row.duplicateOf])).toEqual([["and", "stvv"]]);
    expect(rows).toHaveLength(4); // rien n'est supprimé
  });
  it("total de la saison : 33 matchs, plus 66 ; 2025 : 33 (32 + 1, vrai transfert)", () => {
    const seasons = groupStatsBySeason(dedupeSeasonStats(bertaccini, competitions));
    expect(seasons.find((season) => season.year === 2024).totals.appearances).toBe(33);
    expect(seasons.find((season) => season.year === 2025).totals.appearances).toBe(33);
  });
  it("écart trop grand (11 et 19 matchs) : deux passages réels, aucun doublon", () => {
    expect(dedupeSeasonStats([stat("a", "pro", "x", "2025", 19, 1500, 1, 0), stat("b", "pro", "y", "2025", 11, 800, 0, 0)], competitions).some((row) => row.duplicateOf)).toBe(false);
  });
});

describe("détail d'une saison à l'écran", () => {
  const clubs = { rsca: { id: "rsca", name: "Anderlecht", team_type: "first_team" }, stvv: { id: "stvv", name: "St. Truiden", team_type: "first_team" }, bel: { id: "bel", name: "Belgique", team_type: "national" } };
  it("clubs de la saison (le plus joué d'abord, doublon exclu), club puis sélection, lignes vides retirées", () => {
    const rows = [stat("n", "unl", "bel", "2024", 4, 185, 0, 0), stat("f", "fa", "bel", "2024", 0, 0, 0, 0), stat("s", "pro", "stvv", "2024", 33, 2765, 21, 4, { duplicateOf: "a" }), stat("a", "pro", "rsca", "2024", 33, 2656, 18, 4), stat("u", "uel", "rsca", "2024", 8, 600, 1, 0)];
    const display = seasonDisplay(rows, clubs);
    expect(display.clubIds).toEqual(["rsca"]);
    expect(display.clubRows.map((row) => row.id)).toEqual(["s", "a", "u"]);
    expect(display.nationalRows.map((row) => row.id)).toEqual(["n"]);
  });
  it("vrai transfert en cours de saison : les deux clubs, le plus joué d'abord", () => {
    expect(seasonDisplay([stat("a", "pro", "stvv", "2025", 1, 27, 1, 1), stat("b", "pro", "rsca", "2025", 32, 1576, 6, 1)], clubs).clubIds).toEqual(["rsca", "stvv"]);
  });
  it("matchs amicaux : affichés, hors du total de la saison", () => {
    const rows = [stat("p", "pro", "rsca", "2025", 30, 2500, 5, 3), stat("f", "fr", "rsca", "2025", 2, 71, 0, 0)];
    const [season] = groupStatsBySeason(rows, { ...competitions, fr: { id: "fr", name: "Friendlies Clubs", competition_type: "league" } });
    expect(season.totals.appearances).toBe(30);
    expect(season.rows.map((row) => row.id)).toEqual(["p", "f"]);
  });
  it("fiche : doublons traités une fois pour toute la fiche, signalés, hors des chiffres de la saison en cours", () => {
    const page = fs.readFileSync("app/players/[id]/page.js", "utf8");
    expect(page).toContain("const assigned = dedupeSeasonStats(withLeague.stats, withLeague.competitions).map(");
    expect(page).toContain("locked: locks.get(row.id)");
    expect(page).toContain("reconcileFinalPlayerStats({ stats: assigned,");
    expect(page).toContain("reconcileAbroadSeasonStats({ stats: finalStats,");
    expect(page).toContain("stats: reconciled,");
    expect(page).toContain(".filter((row) => !row.duplicateOf);");
    expect(page).toContain("doublon probable de la source, non compté");
    expect(page).toContain("const display = seasonDisplay(season.rows, clubs);");
  });
});

describe("saison suivante renvoyée à la place de l'ancienne (Y. Verschaeren)", () => {
  const rows = [
    stat("v24", "pro", "rsca", "2024", 35, 2097, 4, 4, { rating: 7.108823 }), stat("v23", "pro", "rsca", "2023", 35, 2097, 4, 4, { rating: 7.108823 }),
    stat("v23u", "uel", "rsca", "2023", 6, 473, 0, 0), stat("v25", "pro", "rsca", "2025", 28, 1409, 1, 3),
  ];
  it("l'ancienne est marquée et sort des totaux, la plus récente compte", () => {
    const kept = dedupeSeasonStats(rows, competitions);
    expect(Object.fromEntries(kept.map((row) => [row.id, row.copiedFrom || null]))).toEqual({ v24: null, v23: "2024-2025", v23u: null, v25: null });
    const seasons = groupStatsBySeason(kept, competitions);
    expect(seasons.map((season) => [season.year, season.totals.appearances, Boolean(season.unverified)])).toEqual([[2025, 28, false], [2024, 35, false], [2023, 6, true]]);
  });
  it("une saison entièrement à vérifier reste visible", () => {
    const seasons = groupStatsBySeason(dedupeSeasonStats(rows.filter((row) => row.id !== "v23u"), competitions), competitions);
    expect(seasons.find((season) => season.year === 2023)).toMatchObject({ unverified: true, totals: { appearances: 0 } });
  });
  it("gardien à matchs complets : copie seulement si la note est la même ; ligne contrôlée à la main, feuilles et petits chiffres jamais marqués", () => {
    const pair = (extraOld, extraNew, apps = 38, minutes = 3420) => dedupeSeasonStats([stat("o", "sa", "roma", "2024", apps, minutes, 0, 0, extraOld), stat("n", "sa", "roma", "2025", apps, minutes, 0, 0, extraNew)], competitions).map((row) => row.copiedFrom || null);
    expect(pair({ rating: 7.189473 }, { rating: 7.094736 })).toEqual([null, null]);
    expect(pair({ rating: 7.189473 }, { rating: 7.189473 })).toEqual(["2025-2026", null]);
    expect(pair({ locked: true }, {}, 20, 1500)).toEqual([null, null]);
    expect(pair({}, { source: "match-sheets" }, 20, 1500)).toEqual([null, null]);
    expect(pair({}, {}, 2, 150)).toEqual([null, null]);
  });
});

describe("copie venue d'un autre championnat (M. Vandevoordt)", () => {
  const comps = { pl: { id: "pl", name: "Pro League", competition_type: "league" }, bl: { id: "bl", name: "Bundesliga", competition_type: "league" }, nl: { id: "nl", name: "UEFA Nations League", competition_type: "league" }, am: { id: "am", name: "Matchs amicaux de clubs", competition_type: "league" }, yl: { id: "yl", name: "Ligue de la jeunesse de l'UEFA", competition_type: "league" } };
  const pair = (old, later, year = "2024", apps = 34, minutes = 428) => dedupeSeasonStats([stat("o", old, "genk", "2023", apps, minutes, 0, 0), stat("n", later, "rbl", year, apps, minutes, 0, 0)], comps).map((row) => row.copiedFrom || null);
  it("l'ancienne saison est marquée ; ni sélection, ni même saison, ni petits chiffres", () => {
    expect(pair("pl", "bl")).toEqual(["2024-2025", null]);
    expect(pair("pl", "nl")).toEqual([null, null]);
    expect(pair("pl", "yl")).toEqual([null, null]);
    // T. Rommens : copie d'un championnat sur des matchs amicaux, écartée ; la vraie saison reste.
    expect(pair("pl", "am")).toEqual([null]);
    expect(pair("pl", "bl", "2023")).toEqual([null, null]);
    expect(pair("pl", "bl", "2024", 4, 200)).toEqual([null, null]);
    expect(pair("pl", "bl", "2024", 34, 3060)).toEqual([null, null]);
  });
});

describe("lignes dégradées de la source : banc compté comme un match joué", () => {
  const clubs2 = { ...competitions, cup: { id: "cup", name: "Croky Cup", competition_type: "cup" } };
  const weak = { weak: true };
  it("la marque : case « banc » vide alors que les entrées sont connues ; une ligne sans ce détail n'est pas jugée", () => {
    expect(isWeakSeasonRow({ bench: null, entered: 17 })).toBe(true);
    expect(isWeakSeasonRow({ bench: null, entered: 0 })).toBe(true);
    expect(isWeakSeasonRow({ bench: 27, entered: 4 })).toBe(false);
    expect(isWeakSeasonRow({ bench: 0, entered: 0 })).toBe(false);
    expect(isWeakSeasonRow({ bench: null, entered: null })).toBe(false);
  });
  it("remplaçant à 35 « matchs » pour 222 minutes : matchs masqués, minutes et buts gardés", () => {
    const rows = dedupeSeasonStats([stat("r", "pro", "genk", "2024", 35, 222, 1, 0, { ...weak, lineups: 18 }), stat("c", "cup", "genk", "2024", 1, 90, 0, 0, { lineups: 1 })], clubs2);
    expect(rows.map((row) => Boolean(row.falseMatches))).toEqual([true, false]);
    const [season] = groupStatsBySeason(rows, clubs2);
    expect(season).toMatchObject({ unverified: true, totals: { matchesUnknown: true, appearances: 1, lineups: 1, minutes: 312, goals: 1 } });
  });
  it("petite coupe au nombre de matchs faux : le total connu reste affiché, avec la mention", () => {
    const rows = dedupeSeasonStats([stat("p", "pro", "rsca", "2024", 35, 2097, 4, 4, { ...weak, lineups: 29 }), stat("e", "cup", "rsca", "2024", 6, 120, 0, 0, { ...weak, lineups: 4 })], clubs2);
    const [season] = groupStatsBySeason(rows, clubs2);
    expect(season).toMatchObject({ unverified: true, totals: { appearances: 35, minutes: 2217 } });
    expect(season.totals.matchesUnknown).toBeUndefined();
  });
  it("gardien à matchs complets recopié d'un autre championnat : reconnu par la note identique", () => {
    const comps = { d2: { id: "d2", name: "Challenger Pro League", competition_type: "league" }, pro: competitions.pro };
    const pair = (note) => dedupeSeasonStats([stat("o", "d2", "nxt", "2022", 37, 3330, 0, 0, { rating: 7.47027 }), stat("n", "pro", "rafc", "2024", 37, 3330, 0, 0, { rating: note })], comps).map((row) => row.copiedFrom || null);
    expect(pair(7.47027)).toEqual(["2024-2025", null]);
    expect(pair(7.1)).toEqual([null, null]);
  });
  it("titulaire aux chiffres cohérents, ligne complète ou ligne contrôlée à la main : rien ne change", () => {
    const kept = (extra, minutes) => dedupeSeasonStats([stat("r", "pro", "genk", "2024", 36, minutes, 0, 0, { lineups: 35, ...extra })], competitions)[0].falseMatches;
    expect(kept(weak, 2870)).toBeUndefined();
    expect(kept({ weak: false }, 222)).toBeUndefined();
    expect(kept({ weak: true, locked: true }, 222)).toBeUndefined();
  });
  it("même saison rangée aussi dans le club suivant : la ligne complète compte, même avec moins de matchs", () => {
    const rows = dedupeSeasonStats([stat("faux", "sa", "naples", "2022", 26, 1663, 10, 6, { ...weak, lineups: 22 }), stat("bon", "sa", "inter", "2022", 25, 1663, 10, 6, { lineups: 19 })], competitions);
    expect(rows.filter((row) => row.duplicateOf).map((row) => [row.id, row.duplicateOf])).toEqual([["faux", "bon"]]);
    expect(groupStatsBySeason(rows, competitions)[0].totals).toMatchObject({ appearances: 25, goals: 10 });
  });
  it("vrai transfert en cours de saison : les minutes diffèrent, les deux clubs comptent", () => {
    const rows = dedupeSeasonStats([stat("a", "sa", "verone", "2023", 20, 1600, 6, 2, { lineups: 18 }), stat("b", "sa", "naples", "2023", 14, 450, 1, 0, { ...weak, lineups: 5 })], competitions);
    expect(rows.some((row) => row.duplicateOf)).toBe(false);
  });
  it("fiche : la marque est lue avec les verrous, et le tiret remplace le nombre de matchs", () => {
    const page = fs.readFileSync("app/players/[id]/page.js", "utf8");
    expect(page).toContain("bench:ext->substitutes->bench,entered:ext->substitutes->in");
    expect(page).toContain("weak: weakRows.has(row.id)");
    expect(page).toContain('"matchs à vérifier"');
  });
});

describe("coupe qui recopie un championnat corrigé depuis", () => {
  const cups = { pro: { name: "Pro League", competition_type: "league" }, cup: { name: "Croky Cup", competition_type: "cup" }, cm: { name: "Qualifications Coupe du monde (Europe)", competition_type: "cup" }, cl: { name: "Ligue des champions", competition_type: "hybrid" }, el: { name: "Ligue Europa", competition_type: "hybrid" } };
  const ids = (rows) => dedupeSeasonStats(rows, cups).map((row) => row.id);
  it("plus de 9 matchs dans une ligne dégradée de coupe nationale : retirée, même sans championnat identique", () => {
    expect(ids([stat("pro", "pro", "a", "2023", 40, 3600, 0, 0, { locked: true }), stat("cup", "cup", "a", "2023", 26, 1079, 0, 0, { weak: true })])).toEqual(["pro"]);
  });
  it("garde une vraie coupe, une ligne contrôlée, une ligne complète et les qualifications", () => {
    expect(ids([stat("a", "cup", "a", "2023", 6, 500, 0, 0, { weak: true }), stat("b", "cup", "a", "2022", 12, 900, 0, 0, { weak: true, locked: true }), stat("c", "cup", "a", "2021", 12, 950, 0, 0), stat("d", "cm", "n", "2024", 14, 900, 1, 0, { weak: true })])).toEqual(["a", "b", "c", "d"]);
  });
  it("deux coupes d'Europe aux mêmes chiffres : la ligne dégradée part, la complète reste", () => {
    expect(ids([stat("el", "el", "a", "2024", 8, 715, 0, 2), stat("cl", "cl", "a", "2024", 8, 715, 0, 2, { weak: true })])).toEqual(["el"]);
  });
});

describe("passes décisives jamais fournies par la source", () => {
  const comps = { pro: { name: "Pro League", competition_type: "league" }, cup: { name: "Croky Cup", competition_type: "cup" } };
  const total = (rows) => groupStatsBySeason(rows, comps)[0].totals;
  it("inconnues pour le championnat : le total de la saison l'est aussi", () => {
    expect(total([stat("a", "pro", "a", "2018", 30, 2500, 5, 0)]).assistsUnknown).toBe(true);
  });
  it("connues : saison couverte, ligne contrôlée à la main, ou passes présentes", () => {
    expect(total([stat("a", "pro", "a", "2025", 30, 2500, 5, 0)]).assistsUnknown).toBeUndefined();
    expect(total([stat("a", "pro", "a", "2023", 30, 2500, 5, 0, { locked: true })]).assistsUnknown).toBeUndefined();
    expect(hasUnknownAssists(stat("a", "pro", "a", "2023", 30, 2500, 5, 3), comps.pro)).toBe(false);
  });
  it("la coupe seule inconnue ne masque pas le total du championnat", () => {
    expect(total([stat("a", "pro", "a", "2024", 30, 2500, 5, 4), stat("b", "cup", "a", "2024", 3, 200, 0, 0)])).toMatchObject({ assists: 4 });
    expect(total([stat("a", "pro", "a", "2024", 30, 2500, 5, 4), stat("b", "cup", "a", "2024", 3, 200, 0, 0)]).assistsUnknown).toBeUndefined();
  });
});
