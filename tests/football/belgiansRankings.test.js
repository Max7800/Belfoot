import { describe, expect, it } from "vitest";
import { currentSeasonStart, latestTotals, rankBelgians, seasonTotals } from "@/lib/belgiansRankings";

const item = (id, totals) => ({ player: { id, name: id }, club: { name: "Club" }, totals: { appearances: 0, goals: 0, assists: 0, rating: null, ...totals } });

describe("Les Belges en chiffres", () => {
  const boards = Object.fromEntries(rankBelgians([
    item("Openda", { appearances: 9, goals: 5, assists: 1, rating: 7.1 }),
    item("Doku", { appearances: 8, goals: 2, assists: 4, rating: 7.4 }),
    item("Trossard", { appearances: 2, goals: 2, assists: 0, rating: 8.9 }), // < 3 matchs : hors classement des notes
    item("Banc", { appearances: 5 }),
    ...["A", "B", "C", "D"].map((id) => item(id, { appearances: 4, goals: 1, rating: 6.5 })),
  ]).map((board) => [board.key, board]));
  it("buteurs : 5 premiers, égalité par ordre alphabétique, aucun joueur à 0", () => {
    expect(boards.goals.rows.map((row) => [row.item.player.id, row.value])).toEqual([["Openda", 5], ["Doku", 2], ["Trossard", 2], ["A", 1], ["B", 1]]);
    expect(boards.goals.format(1)).toBe("1 but");
    expect(boards.goals.format(5)).toBe("5 buts");
  });
  it("passeurs et meilleures notes (au moins 3 matchs)", () => {
    expect(boards.assists.rows.map((row) => row.item.player.id)).toEqual(["Doku", "Openda"]);
    expect(boards.rating.rows.map((row) => row.item.player.id)).toEqual(["Doku", "Openda", "A", "B", "C"]);
    expect(boards.rating.format(7.4)).toBe("7.40");
  });
});

const NOW = new Date("2026-10-29T12:00:00Z");

describe("chiffres de saison d'un Belge à l'étranger", () => {
  const stats = [{ season: "2026", appearances: 3, minutes: 270, goals: 1, assists: 0, rating: 7.1 }, { season: "2025", appearances: 30, minutes: 2500, goals: 9, assists: 4, rating: 6.9 }];
  it("compétitions importées d'abord (dernière saison)", () => {
    expect(seasonTotals(stats, { season: "2026-2027", appearances: 12, goals: 5 }, NOW)).toMatchObject({ season: 2026, appearances: 3, goals: 1, rating: 7.1 });
  });
  it("sinon chiffres du balayage des championnats (championnat non importé)", () => {
    expect(seasonTotals([], { season: "2026-2027", appearances: 12, minutes: 980, goals: 5, assists: 2, rating: 7.25 }, NOW)).toEqual({ season: 2026, appearances: 12, minutes: 980, goals: 5, assists: 2, rating: 7.25 });
    expect(seasonTotals([], { season: "2026-2027", appearances: 4, rating: 0 }, NOW).rating).toBeNull();
    expect(seasonTotals([], { appearances: 0, goals: 0 })).toMatchObject({ appearances: 0 });
    expect(seasonTotals([], null)).toMatchObject({ appearances: 0, goals: 0 });
  });
  it("note : pondérée par les matchs ; un relevé tiré vers le bas par le banc est ignoré", () => {
    const row = (appearances, rating) => ({ season: "2026", appearances, rating });
    expect(latestTotals([row(18, 7), row(2, 6)], NOW).rating).toBe(6.9);
    expect(latestTotals([row(18, 7), row(2, null)], NOW).rating).toBe(7);
    expect(seasonTotals([], { season: "2026-2027", appearances: 8, rating: 4.07 }, NOW).rating).toBeNull();
  });
  it("additionne le championnat et la coupe confirmée sans modifier le périmètre des notes", () => {
    const cup = { competition_id: "ucl", club_id: "psv", season: "2026", appearances: 3, minutes: 52, rating: 7 };
    const league = { league_id: 88, club_id: "psv", season: "2026-2027", appearances: 9, minutes: 434, assists: 2, rating: 8 };
    const scope = { clubId: "psv", competitions: { ucl: { external_id: "2", competition_scope: "europe" } } };
    const totals = seasonTotals([cup], league, NOW, scope);
    expect(totals).toMatchObject({ appearances: 12, minutes: 486, assists: 2, rating: 7, ratingAppearances: 3 });
    const partialRating = seasonTotals([{ ...cup, appearances: 2 }], league, NOW, scope);
    expect(rankBelgians([item("joueur", partialRating)]).find(({ key }) => key === "rating").rows).toEqual([]);
  });
  it("évite les doubles comptes et les instantanés de l'ancien club", () => {
    const row = { competition_id: "liga", club_id: "psv", season: "2026", appearances: 8, minutes: 430 };
    const league = { league_id: 88, club_id: "psv", season: "2026-2027", appearances: 8, minutes: 434 };
    const scope = { clubId: "psv", competitions: { liga: { external_id: "88", competition_type: "league" } } };
    expect(seasonTotals([row], league, NOW, scope).minutes).toBe(430);
    expect(seasonTotals([row], league, NOW, { clubId: "psv", competitions: {} }).minutes).toBe(430);
    expect(seasonTotals([], league, NOW, { clubId: "other", competitions: {} }).minutes).toBe(0);
    expect(seasonTotals([row], { ...league, season: "2027" }, NOW, scope).minutes).toBe(430);
  });
  it("championnat importé en octobre, balayé en décembre : le relevé le plus récent compte une seule fois, avec la coupe", () => {
    const row = { competition_id: "liga", club_id: "psv", season: "2026", source: "apifootball", appearances: 5, minutes: 404, goals: 0, rating: 6.5 };
    const cup = { competition_id: "ucl", club_id: "psv", season: "2026", source: "apifootball", appearances: 3, minutes: 200, goals: 1, rating: 7 };
    const league = { league_id: 88, club_id: "psv", season: "2026-2027", appearances: 13, minutes: 971, goals: 1, rating: 7 };
    const scope = { clubId: "psv", competitions: { liga: { external_id: "88", competition_type: "league" }, ucl: { external_id: "2", competition_scope: "europe" } } };
    expect(seasonTotals([row, cup], league, NOW, scope)).toMatchObject({ appearances: 16, minutes: 1171, goals: 2, rating: 6.5938 }); // 13 matchs à 6,5 et 3 à 7
    expect(seasonTotals([row, cup], { ...league, club_id: "ajax" }, NOW, scope)).toMatchObject({ appearances: 8, minutes: 604, goals: 1 });
  });
});

describe("saison en cours seulement (import des 5 saisons passées, 29/10/2026)", () => {
  // A. Engels : aucune ligne 2026, six lignes 2025 → « En forme » affichait 83 matchs.
  const engels = [
    { season: "2025", appearances: 30, minutes: 2011, goals: 5, assists: 3, rating: 7 }, { season: "2025", appearances: 35, minutes: 2135, goals: 9, assists: 6 },
    { season: "2025", appearances: 8, minutes: 555, goals: 1, assists: 3 }, { season: "2024", appearances: 35, minutes: 2135, goals: 9, assists: 6 },
  ];
  it("saison en cours = année de début : 2026 d'octobre 2026, 2026 encore en mars 2027, 2027 en août 2027", () => {
    expect(currentSeasonStart(NOW)).toBe(2026);
    expect(currentSeasonStart(new Date("2027-03-01T12:00:00Z"))).toBe(2026);
    expect(currentSeasonStart(new Date("2027-08-01T12:00:00Z"))).toBe(2027);
  });
  it("aucune ligne de la saison en cours : 0, jamais la saison passée", () => {
    expect(latestTotals(engels, NOW)).toMatchObject({ appearances: 0, goals: 0, assists: 0, rating: null });
    expect(seasonTotals(engels, null, NOW)).toMatchObject({ appearances: 0 });
  });
  it("chiffres du balayage de la saison en cours à défaut ; ceux d'une saison passée ignorés", () => {
    expect(seasonTotals(engels, { season: "2026-2027", appearances: 9, goals: 2 }, NOW)).toMatchObject({ season: 2026, appearances: 9, goals: 2 });
    expect(seasonTotals(engels, { season: "2025-2026", appearances: 30, goals: 9 }, NOW)).toMatchObject({ appearances: 0 });
  });
  it("championnat en année civile (MLS « 2026 ») et ligne 2026-2027 additionnés comme saison en cours", () => {
    expect(latestTotals([{ season: "2026", appearances: 20, goals: 4 }, { season: "2026-2027", appearances: 3, goals: 1 }, ...engels], NOW)).toMatchObject({ season: 2026, appearances: 23, goals: 5 });
  });
  it("accueil : même calcul que la page des Belges, chiffres du balayage lus", async () => {
    const fs = await import("node:fs");
    expect(fs.readFileSync("lib/homeBelgians.js", "utf8")).toContain("buildAbroadForm(data, now)");
    expect(fs.readFileSync("lib/abroadForm.js", "utf8")).toContain("readFollowedPlayers(db)");
    expect(fs.readFileSync("lib/footballOverviewReads.js", "utf8")).toContain("league_stats:ext->league_stats");
  });
});
