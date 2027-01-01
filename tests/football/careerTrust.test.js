import { afterEach, describe, expect, it, vi } from "vitest";
import { hasBorrowedFigures, preferredStat, wrongClubSeasons } from "@/modules/football/careerTrust";
import { syncCareerSeasonStats } from "@/modules/football/syncPlayerCareers";
import { dedupeSeasonStats } from "@/lib/playerSeasons";
import playerCareersJob from "@/modules/football/jobs/playerCareers";
import { requiredMigrationsForJob } from "@/lib/jobPreflight";
import { createFakeSupabase } from "../helpers/fakeSupabase";

// Joueurs et clubs fictifs ; formes des lignes relevées le 01/01/2027.
const complete = { substitutes: { in: 2, out: 1, bench: 4 } };
const weak = { substitutes: { in: 2, out: 1, bench: null } };
const stat = (club_id, minutes, ext, extra = {}) => ({ club_id, competition_id: "ligue", season: "2022", minutes, ext, ...extra });

describe("lignes dégradées d'une carrière", () => {
  const borrowed = (row, other) => hasBorrowedFigures(row, [row, other]);
  it("reconnaît les chiffres repris d'un autre club, preuve complète ou contrôlée à la main", () => {
    expect(borrowed(stat("futur", 1610, weak), stat("vrai", 1663, complete))).toBe(true);
    expect(borrowed(stat("futur", 1610, weak), stat("vrai", 1663, { manual_check: {} }, { locked: true }))).toBe(true);
  });
  it("laisse deux vrais temps de jeu : petits et voisins, ou nettement différents", () => {
    expect(borrowed(stat("b", 100, weak), stat("a", 95, complete))).toBe(false);
    expect(borrowed(stat("b", 900, weak), stat("a", 1500, complete))).toBe(false);
  });
  it("ne tranche pas sans preuve : deux lignes dégradées, autre saison, autre championnat", () => {
    expect(borrowed(stat("b", 1600, weak), stat("a", 1600, weak))).toBe(false);
    expect(borrowed(stat("b", 1600, weak), stat("a", 1600, complete, { season: "2023" }))).toBe(false);
    expect(borrowed(stat("b", 1600, weak), stat("a", 1600, complete, { competition_id: "autre" }))).toBe(false);
    expect(borrowed(stat("b", 1600, complete), stat("a", 1600, complete))).toBe(false);
  });
  it("faux club : seulement par le marqueur d'une ligne verrouillée", () => {
    expect([...wrongClubSeasons([stat("x", 0, { wrong_club: true }, { locked: true }), stat("y", 0, { wrong_club: true }), stat("z", 1600, weak)])]).toEqual(["x:2022"]);
  });
  it("préfère la ligne complète à la dégradée plus fournie", () => {
    const good = { stats: { minutes: 900, appearances: 12 }, ext: complete };
    const bad = { stats: { minutes: 950, appearances: 30 }, ext: weak };
    expect(preferredStat(bad, good)).toBe(good);
    expect(preferredStat(good, bad)).toBe(good);
  });
  it("affichage : deux petits temps de jeu voisins restent deux clubs", () => {
    const comps = { ligue: { name: "Ligue", competition_type: "league" } };
    const rows = [{ id: "1", appearances: 2, weak: false, ...stat("a", 95, complete) }, { id: "2", appearances: 11, weak: true, ...stat("b", 100, weak) }];
    expect(dedupeSeasonStats(rows, comps).every((row) => !row.duplicateOf)).toBe(true);
  });
});

describe("import d'une saison", () => {
  const line = (team, minutes, appearances, ext) => ({
    season: "2022", player: { nationality: "Belgium", position: "Attacker" }, team: { external_id: team, name: `Club ${team}`, national: false },
    competition: { external_id: "144", name: "Ligue", type: "league" },
    stats: { appearances, lineups: appearances, minutes, goals: 3, assists: 1, yellow: 0, red: 0, rating: null }, ext,
  });
  const run = async (lines, stored = []) => {
    const db = createFakeSupabase({
      clubs: ["1", "2"].map((id) => ({ id: `c${id}`, source: "apifootball", external_id: id, name: `Club ${id}`, team_type: "first_team", ext: {} })),
      competitions: [{ id: "ligue", source: "apifootball", external_id: "144", name: "Ligue", competition_type: "league", ext: {} }],
      seasons: [{ id: "s22", competition_id: "ligue", label: "2022-2023" }], player_team_seasons: [], player_season_stats: stored,
    });
    await syncCareerSeasonStats(db, { fetchPlayerCareerSeason: async () => lines }, { provider: "apifootball" }, { id: "p", name: "Test", external_id: "9", nationality: "Belgium" }, { season: "2022-2023" });
    return { stats: db.rows("player_season_stats"), clubs: db.rows("player_team_seasons").map((row) => row.club_id) };
  };
  it("n'enregistre pas des chiffres empruntés à un autre club", async () => {
    const result = await run([line("2", 1610, 30, weak), line("1", 1663, 25, complete)]);
    expect(result.clubs).toEqual(["c1"]);
    expect(result.stats.map((row) => row.club_id)).toEqual(["c1"]);
  });
  it("ne remplace pas une ligne complète par une dégradée, mais l'inverse oui", async () => {
    const stored = (ext, minutes) => [{ id: "x", player_id: "p", club_id: "c1", competition_id: "ligue", season: "2022", appearances: 12, minutes, locked: false, ext }];
    expect((await run([line("1", 950, 30, weak)], stored(complete, 900))).stats[0]).toMatchObject({ appearances: 12, minutes: 900 });
    expect((await run([line("1", 900, 12, complete)], stored(weak, 950))).stats[0]).toMatchObject({ appearances: 12, minutes: 900 });
  });
  it("n'écrit rien dans un club retiré après contrôle, même dans une autre compétition", async () => {
    const result = await run([line("1", 950, 30, weak)], [{ id: "x", player_id: "p", club_id: "c1", competition_id: "coupe", season: "2022", minutes: 0, locked: true, ext: { wrong_club: true } }]);
    expect(result.clubs).toEqual([]);
    expect(result.stats).toHaveLength(1);
  });
  it("une ligne dégradée seule reste enregistrée, comme avant", async () => {
    expect((await run([line("1", 950, 30, weak)])).clubs).toEqual(["c1"]);
  });
});

describe("import du parcours", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("ne remet pas un club retiré après contrôle", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => JSON.stringify({ response: [{ team: { id: 1, name: "Club 1", national: false }, seasons: [2022, 2024] }], errors: [], paging: { total: 1 } }) })));
    const db = createFakeSupabase({
      players: [{ id: "p", source: "apifootball", external_id: "9", name: "Test", nationality: "Belgium", tracked: true, active: true, career_synced_at: null, ext: { league_stats: {} } }],
      clubs: [{ id: "c1", source: "apifootball", external_id: "1", name: "Club 1", team_type: "first_team", ext: {} }], player_team_seasons: [],
      player_season_stats: [{ id: "x", player_id: "p", club_id: "c1", competition_id: "ligue", season: "2022", minutes: 0, locked: true, ext: { wrong_club: true } }],
      schema_migrations: requiredMigrationsForJob("football.player-careers", "2026-2027"),
    });
    await playerCareersJob.run({ db, globalScope: true, apifootballKey: "test", batchSize: 5 });
    expect(db.rows("player_team_seasons").map((row) => row.season_start_year)).toEqual([2024]);
  });
});
