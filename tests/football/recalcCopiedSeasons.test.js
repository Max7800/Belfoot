import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "../helpers/fakeSupabase";
import { nextCopiedSeason, recalcLeagueSeason, seasonTotals } from "@/modules/football/recalcCopiedSeasons";
import { getProvider, registerProvider } from "@/modules/football/providers";
import { followBelgiansAbroad } from "@/modules/football/belgiansAbroadFollow";
import "@/modules/football/apifootball";

// Championnat fictif : Nord (55) contre Sud (66), quatre matchs, onze titulaires et un remplaçant.
const player = (club, number, extra = {}) => ({ team_ext: club, player_ext: `${club}${number}`, starter: number <= 11, substitute: number > 11, minutes: number <= 11 ? 90 : 20, rating: 7, goals: 0, assists: 0, yellow: 0, red: 0, ...extra });
const team = (club, change = {}) => Array.from({ length: 12 }, (_, index) => player(club, index + 1, change[index + 1]));
const sheets = (count = 4) => Array.from({ length: count }, (_, index) => ({ id: `m${index}`, home_ext: "55", away_ext: "66", players: [...team("55", { 1: { goals: 1, assists: index ? 0 : 1, rating: index ? 7 : 8, minutes: 80 } }), ...team("66")] }));
const row = (id, playerId, external, club, season, figures) => ({ id, player_id: playerId, external_id: external, club_id: club, competition_id: "c1", season, source: "apifootball", locked: false, yellow: 0, red: 0, rating: 7, ...figures });
const GOOD = { appearances: 5, lineups: 5, minutes: 440, goals: 0, assists: 0 };
const WRONG = { appearances: 35, lineups: 29, minutes: 2097, goals: 4, assists: 4, rating: 7.1 };
const setup = ({ control = GOOD, played = sheets() } = {}) => {
  const db = createFakeSupabase({
    competitions: [{ id: "c1", name: "Championnat", external_id: "144" }],
    clubs: [{ id: "k1", external_id: "55" }, { id: "k2", external_id: "66" }],
    player_season_stats: [
      row("old", "p1", "551", "k1", "2023", WRONG), row("new", "p1", "551", "k1", "2024", WRONG),
      row("absent", "p9", "999", "k1", "2023", { ...WRONG, goals: 5 }), row("absent24", "p9", "999", "k1", "2024", { ...WRONG, goals: 5 }),
      row("hand", "p8", "558", "k1", "2023", { ...WRONG, goals: 6, locked: true }), row("hand24", "p8", "558", "k1", "2024", { ...WRONG, goals: 6 }),
      ...Array.from({ length: 11 }, (_, index) => row(`t${index}`, `q${index}`, `66${index + 1}`, "k2", "2023", control)),
    ],
  }, { rpc: { copied_season_rows: async () => ({ data: [{ stat_id: "old", player_id: "p1", season: 2023 }, { stat_id: "absent", player_id: "p9", season: 2023 }], error: null }) } });
  const provider = { fetchSeasonSheets: vi.fn(async () => played) };
  return { db, provider, get: (id) => db.rows("player_season_stats").find((item) => item.id === id) };
};
const target = { competition: { id: "c1", name: "Championnat", external_id: "144" }, season: "2023" };
const now = new Date("2026-12-31T10:00:00Z");
afterEach(() => vi.unstubAllGlobals());

describe("bilan recalculé depuis les feuilles de match", () => {
  it("la copie reçoit les vrais totaux, l'ancien bilan est gardé, la ligne est verrouillée ; la saison juste et la ligne contrôlée à la main ne bougent pas", async () => {
    const { db, provider, get } = setup();
    const result = await recalcLeagueSeason(db, provider, target, {}, now);
    expect(result).toEqual({ control: "11/11", kept: 0, corrected: 2, noMatch: 1, clubsWithoutSheets: 0 });
    expect(get("old")).toMatchObject({ appearances: 4, lineups: 4, minutes: 320, goals: 4, assists: 1, rating: 7.25, locked: true, ext: { recalculated_from_sheets: { at: now.toISOString(), before: { appearances: 35, minutes: 2097, goals: 4, assists: 4, rating: 7.1 } } } });
    expect(get("absent")).toMatchObject({ appearances: 0, minutes: 0, goals: 0, rating: null, locked: true });
    expect(get("new")).toMatchObject({ appearances: 35, locked: false });
    expect(get("hand")).toMatchObject({ appearances: 35, goals: 6 });
    expect(get("t0")).toMatchObject({ appearances: 5, locked: false });
    expect(provider.fetchSeasonSheets).toHaveBeenCalledTimes(1);
  });
  it("contrôle raté ou trop peu de joueurs comparables : aucune écriture", async () => {
    const wrong = setup({ control: { ...GOOD, appearances: 30 } });
    expect(await recalcLeagueSeason(wrong.db, wrong.provider, target, {}, now)).toMatchObject({ refused: true, control: "0/11", corrected: 0 });
    expect(wrong.get("old")).toMatchObject({ appearances: 35, locked: false });
    const few = setup({ control: { ...GOOD, appearances: 4 } });
    expect(await recalcLeagueSeason(few.db, few.provider, target, {}, now)).toMatchObject({ refused: true, control: "0/0" });
  });
  it("un match du club sans feuille, ou à moitié vide : le joueur reste « à vérifier »", async () => {
    for (const players of [null, [...team("55").slice(0, 6), ...team("66")]]) {
      const { db, provider, get } = setup({ played: [...sheets(), { id: "m9", home_ext: "55", away_ext: "66", players }] });
      const result = await recalcLeagueSeason(db, provider, target, {}, now);
      expect(result.corrected).toBe(0);
      expect(get("old")).toMatchObject({ appearances: 35, locked: false });
    }
  });
  it("remplaçant resté sur le banc : ni match ni titularisation", () => {
    const { totals, complete } = seasonTotals([{ home_ext: "55", away_ext: "66", players: [...team("55", { 12: { minutes: null } }), ...team("66")] }]);
    expect(totals.has("5512:55")).toBe(false);
    expect(totals.get("6612:66")).toMatchObject({ appearances: 1, lineups: 0, minutes: 20 });
    expect([...complete].sort()).toEqual(["55", "66"]);
  });
  it("file : la saison la plus touchée d'abord, jamais deux fois, trois essais au plus", async () => {
    const { db } = setup();
    expect(await nextCopiedSeason(db)).toMatchObject({ key: "c1:2023", season: "2023", competition: { external_id: "144" } });
    expect(await nextCopiedSeason(db, { "c1:2023": { tries: 2 } })).not.toBeNull();
    expect(await nextCopiedSeason(db, { "c1:2023": { tries: 3 } })).toBeNull();
    expect(await nextCopiedSeason(db, { "c1:2023": { finished: true, tries: 1 } })).toBeNull();
  });
});

describe("lecture groupée d'une saison", () => {
  it("20 matchs par appel, seuls les matchs joués, feuille absente signalée", async () => {
    const fixture = (id, short = "FT") => ({ fixture: { id, status: { short } }, teams: { home: { id: 55 }, away: { id: 66 } } });
    const calls = [];
    vi.stubGlobal("fetch", async (url) => {
      calls.push(String(url).split(".io")[1]);
      const ids = new URL(url).searchParams.get("ids");
      const response = ids ? ids.split("-").map((id) => ({ ...fixture(Number(id)), players: id === "3" ? [] : [{ team: { id: 55 }, players: [{ player: { id: 7 }, statistics: [{ games: { minutes: 90, substitute: false, rating: "7.5" }, goals: { total: 1, assists: null }, cards: { yellow: 1, red: 0 } }] }] }] }))
        : [...Array.from({ length: 41 }, (_, index) => fixture(index + 1)), fixture(90, "PST"), fixture(91, "AWD")];
      return { ok: true, status: 200, headers: new Headers(), text: async () => JSON.stringify({ response }) };
    });
    const played = await getProvider("apifootball").fetchSeasonSheets("144", "2023", { apifootballKey: "test" });
    expect(calls).toHaveLength(4);
    expect(calls[0]).toBe("/fixtures?league=144&season=2023");
    expect(played).toHaveLength(41);
    expect(played[0]).toMatchObject({ id: "1", home_ext: "55", away_ext: "66", players: [{ player_ext: "7", team_ext: "55", starter: true, minutes: 90, rating: 7.5, goals: 1, assists: 0, yellow: 1 }] });
    expect(played[0].players[0]).not.toHaveProperty("ext");
    expect(played[2].players).toBeNull();
  });
});

describe("dans le suivi existant", () => {
  const real = getProvider("apifootball");
  afterEach(() => registerProvider(real));
  const follow = (db, extra = {}) => followBelgiansAbroad(db, { now, requestLimit: 20, requestTracker: { count: 0 }, ...extra });
  const start = (options) => {
    const { db, provider } = setup(options);
    db.rows("site_settings").push({ id: 1, data: { football_abroad_follow_state: { leagues: { 88: { fixturesAt: now.toISOString() } }, scan: { leagueIndex: 0, page: 1, cycleStartedAt: now.toISOString(), cycleCompletedAt: now.toISOString() } } } });
    registerProvider({ key: "apifootball", ...provider, fetchMatches: async () => [], fetchLeaguePlayersPage: async () => ({ players: [], pages: 1 }) });
    return { db, provider, state: () => db.rows("site_settings")[0].data.football_abroad_follow_state };
  };
  it("un passage entier pour une saison, notée, le reste de l'état conservé ; puis plus aucun appel", async () => {
    const { db, provider, state } = start();
    expect((await follow(db)).detail).toBe("Championnat 2023-2024 : 2 bilan(s) recalculé(s), 0 à vérifier, contrôle 11/11");
    expect(state()).toMatchObject({ leagues: { 88: {} }, copiedSeasons: { "c1:2023": { finished: true, tries: 1, corrected: 2 } } });
    await follow(db);
    expect(state().copiedSeasonsAt).toBe(now.toISOString());
    expect(provider.fetchSeasonSheets).toHaveBeenCalledTimes(1);
  });
  it("fournisseur en panne : trois essais au plus, rien d'écrit ; temps ou budget trop court : pas de recalcul", async () => {
    const { db, provider, state } = start();
    await follow(db, { requestLimit: 12 });
    await follow(db, { deadline: Date.now() + 20000 });
    expect(provider.fetchSeasonSheets).not.toHaveBeenCalled();
    provider.fetchSeasonSheets.mockRejectedValue(new Error("panne"));
    registerProvider({ key: "apifootball", ...provider, fetchMatches: async () => [], fetchLeaguePlayersPage: async () => ({ players: [], pages: 1 }) });
    for (let index = 0; index < 5; index++) await follow(db);
    expect(provider.fetchSeasonSheets).toHaveBeenCalledTimes(3);
    expect(state().copiedSeasons["c1:2023"]).toMatchObject({ tries: 3, error: "panne" });
    expect(db.rows("player_season_stats").find((item) => item.id === "old").appearances).toBe(35);
  });
});
