import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (read) => read }));
import { scanBelgians, SCAN_LEAGUES, SCAN_TARGETS, YOUTH_LEAGUES } from "@/modules/football/scanBelgians";
import { registerProvider } from "@/modules/football/providers";
import { youthSeason } from "@/lib/youthSeason";
import { selectProspects } from "@/lib/belgianProspects";
import { prospectsPayload } from "@/lib/sharedProspects";
import { createFakeSupabase } from "../helpers/fakeSupabase";

// Joueurs et clubs fictifs.
const NOW = new Date("2026-12-23T12:00:00Z");
const ENGLAND = { id: "702", name: "Premier League 2", country: "England", youth: true };
const WORLD = { id: "14", name: "Youth League", country: "World", youth: true };
const row = (id, league, extra = {}) => ({ external_id: id, name: "K. Exemple", first_names: "Karim Marc", nationality: "Belgium", photo_url: null, age: 19, birth_date: "2007-02-01", birth_country: "Belgium", position: "Attacker",
  team: { external_id: "900", name: "Club Fictif U21", logo_url: null }, league: { id: league.id, name: "Nom du fournisseur", country: league.country }, stats: { appearances: 8, lineups: 7, minutes: 610, goals: 4, assists: 1, yellow: 0, red: 0, rating: 7 }, ...extra });
let pages;
beforeEach(() => {
  pages = {};
  registerProvider({ key: "apifootball", async fetchLeaguePlayersPage(id) { return { players: pages[id] || [], pages: 1 }; } });
});
const seed = () => createFakeSupabase({
  clubs: [{ id: "first", source: "apifootball", external_id: "55", name: "Club Fictif", team_type: "first_team", ext: { country: "England" } }],
  players: [{ id: "p1", source: "apifootball", external_id: "1", name: "K. Exemple", first_name: null, nationality: "Belgium", club_id: "first", locked: false, tracked: true, position: "Midfielder", ext: { league_stats: { season: "2026-2027", minutes: 12 } } }],
});
const players = async (db) => (await db.from("players").select("*")).data;

describe("championnats de jeunes", () => {
  it("lus avant les autres, jamais confondus avec les championnats nationaux", () => {
    expect(SCAN_TARGETS.slice(0, YOUTH_LEAGUES.length)).toEqual(YOUTH_LEAGUES);
    expect(SCAN_LEAGUES.some((league) => league.youth)).toBe(false);
    expect(new Set(SCAN_TARGETS.map((league) => league.id)).size).toBe(SCAN_TARGETS.length);
  });
  it("joueur connu : chiffres à part ; club, poste et saison en équipe première intacts", async () => {
    const db = seed();
    pages = { 702: [row("1", ENGLAND)], 14: [row("1", WORLD, { stats: { appearances: 3, minutes: 200, goals: 0, assists: 2 } })] };
    await scanBelgians(db, { leagues: [ENGLAND, WORLD], now: NOW });
    const [player] = await players(db);
    expect(player).toMatchObject({ club_id: "first", position: "Midfielder", first_name: "Karim", ext: { league_stats: { minutes: 12 } } });
    expect(youthSeason(player.ext.youth_stats, NOW)).toEqual([
      { league: "Premier League 2", team: "Club Fictif U21", appearances: 8, minutes: 610, goals: 4, assists: 1 },
      { league: "Youth League", team: "Club Fictif U21", appearances: 3, minutes: 200, goals: 0, assists: 2 },
    ]);
    expect(youthSeason(player.ext.youth_stats, new Date("2027-09-01"))).toEqual([]);
  });
  it("inconnu : créé dans son équipe de jeunes ; jamais depuis la Youth League, qui ne dit pas le pays", async () => {
    const db = seed();
    pages = { 702: [row("2", ENGLAND), row("3", ENGLAND, { nationality: "England", birth_country: "England" }), row("4", ENGLAND, { stats: { appearances: 0, minutes: 0 } })], 14: [row("5", WORLD)] };
    await scanBelgians(db, { leagues: [ENGLAND, WORLD], now: NOW });
    const added = (await players(db)).filter(({ id }) => id !== "p1");
    expect(added.map(({ external_id }) => external_id)).toEqual(["2"]);
    const club = (await db.from("clubs").select("*")).data.find(({ id }) => id === added[0].club_id);
    expect(club).toMatchObject({ name: "Club Fictif U21", team_type: "youth", ext: { country: "England" } });
  });
  it("espoirs : visible même sans minute en équipe première, qui reste à zéro", () => {
    const player = { id: "p1", name: "K. Exemple", nationality: "Belgium", birth_date: "2007-02-01", club_id: "first", youth_stats: { season: "2026-2027", leagues: { 702: { league: "Premier League 2", team: "Club Fictif U21", appearances: 8, minutes: 610, goals: 4, assists: 1 } } } };
    const clubs = { first: { id: "first", name: "Club Fictif", team_type: "first_team", ext: { country: "England" } } };
    expect(selectProspects([player], clubs, [], [], NOW)).toMatchObject([{ totals: { minutes: 0 }, youth: { minutes: 610, goals: 4 }, abroad: true }]);
    const [shown] = prospectsPayload({ prospects: selectProspects([player], clubs, [], [], NOW), clubs, matches: [] }, NOW).prospects;
    expect(shown.youth).toEqual({ league: "Premier League 2", team: "Club Fictif U21", appearances: 8, minutes: 610, goals: 4, assists: 1 });
    expect(selectProspects([{ ...player, youth_stats: null }], clubs, [], [], NOW)).toEqual([]);
  });
});
