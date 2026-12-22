import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followSharedJson, sharedJsonResponse, SHARED_SECONDS } from "@/lib/sharedPublicJson";
import { packAbroadView, unpackAbroadView } from "@/lib/abroadView";
import { buildAbroadForm } from "@/lib/abroadForm";
import { homeBelgiansPayload, resolveHomePlayers } from "@/lib/homeBelgians";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const day = (n) => new Date(NOW + n * 86400000).toISOString();
const data = {
  players: [
    { id: "a", name: "Alice", club_id: "fr", national_team_id: "bel", nationality: "Belgium", country: "France", photo_url: "a.png", birth_date: "2005-01-01", league_stats: { league_logo: "l1.png", appearances: 3 }, external_id: "secret-non-affiché" },
    { id: "b", name: "Bilal", club_id: "be", national_team_id: "mar", nationality: "Belgium, Morocco", country: "Belgium" },
  ],
  clubs: {
    fr: { id: "fr", name: "Paris", logo_url: "p.png", ext: { country: "France", lourd: "x".repeat(1000) } }, be: { id: "be", name: "Bruges", ext: { country: "Belgium" } },
    adv: { id: "adv", name: "Lyon", ext: { country: "France" } }, inutile: { id: "inutile", name: "Jamais affiché" },
    bel: { id: "bel", name: "Belgique", team_type: "national", ext: { country: "Belgium" } }, mar: { id: "mar", name: "Maroc", team_type: "national", ext: { country: "Morocco" } },
  },
  competitions: { l1: { id: "l1", name: "Ligue 1", logo_url: "l1.png", competition_type: "league", competition_scope: "etranger", ext: { country: "France", providerType: "League" } } },
  stats: { a: [{ id: "s", player_id: "a", club_id: "fr", competition_id: "l1", season: "2026-2027", appearances: 4, goals: 2, assists: 1, minutes: 300 }] },
  memberships: { a: [{ player_id: "a", club_id: "fr", season_start_year: 2026, active: true, is_primary: true }] },
  matches: [
    { id: "m1", status: "finished", kickoff: day(-2), home_club_id: "fr", away_club_id: "adv", competition_id: "l1", ext: { lourd: 1 } },
    { id: "m2", status: "scheduled", kickoff: day(2), home_club_id: "adv", away_club_id: "fr", competition_id: "l1" },
  ],
  performances: [{ id: "p1", match_id: "m1", player_id: "a", club_id: "fr", minutes: 90, goals: 1, assists: 0, rating: "7.5" }],
};
const travel = (value) => JSON.parse(JSON.stringify(value));

describe("page des Belges : même affichage après le calcul partagé", () => {
  beforeEach(() => { vi.useFakeTimers({ now: NOW }); });
  afterEach(() => { vi.useRealTimers(); });
  it("rétablit joueurs, matchs, performances et forme", () => {
    const before = buildAbroadForm(data, NOW);
    const view = unpackAbroadView(travel(packAbroadView(data, NOW)));
    expect(view.enriched).toHaveLength(1);
    expect(view.enriched[0]).toMatchObject({ player: { id: "a", name: "Alice", birth_date: "2005-01-01" }, club: { id: "fr", name: "Paris" }, competition: "Ligue 1", watch: before.enriched[0].watch });
    expect(view.enriched[0].totals).toEqual(travel(before.enriched[0].totals));
    expect(view.enriched[0].career).toEqual(travel(before.enriched[0].career));
    expect(view.performances[0]).toMatchObject({ performance: { id: "p1", minutes: 90 }, match: { id: "m1" } });
    expect(view.performances[0].item).toBe(view.enriched[0]);
    expect(view.form[0]).toMatchObject({ player: { name: "Alice" }, goals: 1, rating: 7.5, recentCount: 1 });
    expect(view.otherColors.map(({ player }) => player.id)).toEqual(["b"]);
    expect(view.matches.map(({ id }) => id).sort()).toEqual(["m1", "m2"]);
    expect(Object.keys(view.clubs).sort()).toEqual(["adv", "fr"]);
  });
  it("n'envoie ni données brutes ni champs non affichés", () => {
    const text = JSON.stringify(packAbroadView(data, NOW));
    for (const absent of ["lourd", "secret-non-affiché", "inutile", "memberships"]) expect(text).not.toContain(absent);
  });
  it("accueil : seulement ce qui est affiché", () => {
    const items = resolveHomePlayers(data.players, data.clubs, data.competitions, data.stats.a, new Date(NOW));
    const payload = homeBelgiansPayload({ players: data.players, items, form: buildAbroadForm(data, NOW).form });
    expect(payload.counts).toEqual({ players: 1, leagues: 1 });
    expect(payload.leagues).toEqual([{ name: "Ligue 1", count: 1, logo: "l1.png" }]);
    expect(payload.players).toEqual([{ player: { id: "a", name: "Alice", photo_url: "a.png", club_id: "fr" }, club: { id: "fr", name: "Paris", logo_url: "p.png" }, competition: "Ligue 1" }]);
    expect(payload.followedClubIds).toEqual(["fr", "be"]);
    expect(payload.form[0]).toMatchObject({ player: { id: "a" }, goals: 1, recentCount: 1 });
  });
});

describe("durée de conservation", () => {
  const header = async (load, db = {}) => { const response = await sharedJsonResponse(db, load); return [response.status, response.headers.get("cache-control")]; };
  it("un quart d'heure si tout est lu, une minute si c'est partiel, jamais en cas d'erreur", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await header(async () => ({ players: [] }))).toEqual([200, "public, max-age=0, s-maxage=900, stale-while-revalidate=86400"]);
    expect(await header(async () => ({ limited: true }))).toEqual([200, "public, max-age=0, s-maxage=60"]);
    expect(await header(async () => ({ unavailable: true }))).toEqual([200, "public, max-age=0, s-maxage=60"]);
    expect(await header(async () => { throw new Error("délai dépassé : détail interne"); })).toEqual([503, "no-store"]);
    expect(await header(async () => ({}), null)).toEqual([503, "no-store"]);
    const body = await (await sharedJsonResponse({}, async () => { throw new Error("détail interne"); })).text();
    expect(body).not.toContain("détail interne");
    quiet.mockRestore();
  });
  it("lecture avec les droits d'un visiteur, jamais la clé d'administration", () => {
    for (const name of ["belges-accueil", "belges-a-l-etranger"]) {
      const route = fs.readFileSync(`app/api/public/${name}/route.js`, "utf8");
      expect(route).toContain("sharedJsonResponse(publicServerClient(),");
      expect(route).not.toMatch(/supabaseAdmin|getAdmin/);
    }
  });
});

describe("côté navigateur", () => {
  beforeEach(() => { vi.useFakeTimers({ now: NOW }); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const reply = (generatedAt) => new Response(JSON.stringify({ generatedAt }));
  it("affiche la version reçue, puis la nouvelle si elle datait", async () => {
    const old = new Date(NOW - SHARED_SECONDS * 2000).toISOString(); const fresh = new Date(NOW).toISOString();
    const fetcher = vi.fn().mockResolvedValueOnce(reply(old)).mockResolvedValueOnce(reply(fresh));
    vi.stubGlobal("fetch", fetcher);
    const seen = [];
    followSharedJson("/x", { onData: (payload) => seen.push(payload.generatedAt), onError: () => seen.push("erreur") });
    await vi.advanceTimersByTimeAsync(9000);
    expect(seen).toEqual([old]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(seen).toEqual([old, fresh]);
    await vi.advanceTimersByTimeAsync(60000);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("version récente : une seule lecture ; page quittée : plus rien", async () => {
    const fetcher = vi.fn().mockImplementation(async () => reply(new Date(NOW).toISOString()));
    vi.stubGlobal("fetch", fetcher);
    const seen = [];
    followSharedJson("/x", { onData: () => seen.push("ok"), onError: () => {} });
    followSharedJson("/x", { onData: () => seen.push("quittée"), onError: () => {} })();
    await vi.advanceTimersByTimeAsync(60000);
    expect(seen).toEqual(["ok"]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("signale une erreur", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const onError = vi.fn();
    followSharedJson("/x", { onData: () => {}, onError });
    await vi.advanceTimersByTimeAsync(10);
    expect(onError).toHaveBeenCalledOnce();
  });
});
