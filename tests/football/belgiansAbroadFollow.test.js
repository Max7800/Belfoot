import { beforeEach, describe, expect, it } from "vitest";
import { detailRetryHours, dueLeague, endedSinceRead, followBelgiansAbroad, followTargets, scanIntervalDays, scanStep } from "@/modules/football/belgiansAbroadFollow";
import { verifiedHistoricalFixtures } from "@/modules/football/abroadCalendarAudit";
import { registerProvider } from "@/modules/football/providers";
import { preflightJobs, requiredMigrationsForJob } from "@/lib/jobPreflight";
import { createFakeSupabase } from "../helpers/fakeSupabase";

const NOW = new Date("2026-10-28T12:00:00Z");
const H = 3600000;
const stats = (extra = {}) => ({ season: "2026-2027", league: "Eredivisie", league_id: "88", league_logo: "ere.png", country: "Netherlands", appearances: 9, goals: 2, ...extra });

describe("suivi des Belges à l'étranger : cadence", () => {
  it("rattrapage rapide au coup de sifflet, puis espacements des feuilles durablement absentes", () => {
    expect(detailRetryHours(1, new Date(NOW - 2 * H).toISOString(), +NOW, false)).toBe(1);
    expect(detailRetryHours(1, new Date(NOW - 4 * H).toISOString(), +NOW, true)).toBe(2);
    expect(detailRetryHours(5, new Date(NOW - 5 * 24 * H).toISOString(), +NOW, true)).toBe(24);
    expect(detailRetryHours(6, new Date(NOW - 5 * 24 * H).toISOString(), +NOW, true)).toBe(168);
    expect(detailRetryHours(6, new Date(NOW - 5 * 24 * H).toISOString(), +NOW, false)).toBe(24);
  });
  it("balayage : chaque semaine pendant le mercato (juillet, août, janvier), sinon toutes les deux semaines", () => {
    expect(["2026-07-10", "2026-08-31", "2027-01-15", "2026-10-28", "2026-12-01", "2026-06-30"].map((date) => scanIntervalDays(new Date(`${date}T12:00:00Z`)))).toEqual([7, 7, 7, 14, 14, 14]);
  });
  it("ajoute les coupes vérifiées sans inclure les clubs d'un autre pays", () => {
    const targets = followTargets([
      { club_id: "fr", ext: { league_stats: stats({ league_id: "61", country: "France", club_id: "fr" }) } },
      { club_id: "fr2", ext: { league_stats: stats({ league_id: "62", country: "France", club_id: "fr2" }) } },
      { club_id: "en", ext: { league_stats: stats({ league_id: "39", country: "England", club_id: "en" }) } },
      { club_id: "es", ext: { league_stats: stats({ league_id: "141", country: "Spain", club_id: "es" }) } },
      { club_id: "be", ext: { league_stats: stats({ club_id: "former" }) } },
      { club_id: "national", ext: { league_stats: stats() } },
      { club_id: "moved", ext: { league_stats: stats({ club_id: "former" }) } },
    ], {
      fr: { external_id: "100", ext: { country: "France" } },
      fr2: { external_id: "101", ext: { country: "France" } },
      en: { external_id: "200", ext: { country: "England" } },
      es: { external_id: "300", ext: { country: "Spain" } },
      be: { external_id: "400", ext: { country: "Belgium" } },
      national: { external_id: "500", team_type: "national" },
      moved: { external_id: "201", ext: { country: "England", domestic_league: { id: "40", name: "Championship", country: "England" } } },
    });
    const cups = Object.fromEntries(targets.filter((t) => t.type === "cup").map((t) => [t.id, [...t.clubs]]));
    expect(cups).toEqual({ 66: ["100", "101"], 48: ["200", "201"], 143: ["300"], 45: ["200", "201"] });
    expect(targets.some((t) => t.clubs.has("400") || t.clubs.has("500"))).toBe(false);
  });
  it("suit la réserve de Bounida pour la saison vérifiée sans déplacer le joueur ni ajouter la réserve en coupe", () => {
    const players = [{ id: "1c9a8b73-daf2-47ea-ba77-5384ba8ad21d", club_id: "ajax", ext: { league_stats: stats() } }];
    const clubs = { ajax: { external_id: "194" }, former: { external_id: "197" } };
    const targets = followTargets(players, clubs, NOW);
    expect(targets.map((target) => [target.id, [...target.clubs]])).toEqual([["88", ["194"]], ["90", ["194"]], ["89", ["425"]]]);
    expect(followTargets([{ ...players[0], club_id: "former" }], clubs, NOW).some((t) => t.clubs.has("425"))).toBe(false);
    expect(followTargets(players, clubs, new Date("2027-08-01")).some((t) => t.clubs.has("425"))).toBe(false);
  });
  it("ne compte qu'une fois le derby Jong PSV – Jong Ajax audité des deux côtés", () => {
    const shared = { external_id: "derby", home_ext: "411", away_ext: "425", status: "finished", kickoff: "2026-08-31T18:00:00Z", home_score: 1, away_score: 1 };
    const before = Date.parse("2026-12-18T14:00:00Z");
    for (const clubs of [["425"], ["411"], ["425", "411"]]) {
      const result = verifiedHistoricalFixtures({ id: "89", clubs: new Set(clubs) }, 2026, [shared], before);
      expect(result.fixtures).toEqual([shared]);
      expect(result.unmatched).toBe(clubs.length === 2 ? 27 : clubs[0] === "425" ? 16 : 11);
    }
    expect(verifiedHistoricalFixtures({ id: "89", clubs: new Set(["411"]) }, 2027, [shared], before).fixtures).toEqual([]);
  });
  it("cycles de balayage : premier passage sans relancer, cycle en cours poursuivi, nouveau cycle à l'échéance", () => {
    expect(scanStep(null, NOW)).toEqual({ run: false, next: { leagueIndex: 0, page: 1, cycleStartedAt: NOW.toISOString(), cycleCompletedAt: NOW.toISOString() } });
    const running = { leagueIndex: 3, page: 2, cycleStartedAt: "2026-10-27T00:00:00Z", cycleCompletedAt: null };
    expect(scanStep(running, NOW)).toEqual({ run: true, next: running });
    const done = { leagueIndex: 0, page: 1, cycleStartedAt: "2026-10-20T00:00:00Z", cycleCompletedAt: "2026-10-25T00:00:00Z" };
    expect(scanStep(done, NOW).run).toBe(false); // 8 jours < 14
    expect(scanStep({ ...done, cycleStartedAt: "2026-10-14T00:00:00Z" }, NOW)).toEqual({ run: true, next: { leagueIndex: 0, page: 1, cycleStartedAt: NOW.toISOString(), cycleCompletedAt: null } });
  });
  it("championnats suivis d'après les Belges du balayage ; programme relu une fois par jour, le plus ancien d'abord", () => {
    const targets = followTargets([
      { id: "p1", club_id: "k-ajax", ext: { league_stats: stats() } },
      { id: "p2", club_id: "k-az", ext: { league_stats: stats() } },
      { id: "p3", club_id: "k-mls", ext: { league_stats: stats({ league: "MLS", league_id: "253", country: "USA" }) } },
      { id: "p4", club_id: null, ext: { league_stats: stats() } },
      { id: "p5", club_id: "k-ajax", ext: {} },
    ], { "k-ajax": { external_id: "194" }, "k-az": { external_id: "201" }, "k-mls": { external_id: "1600" } });
    expect(targets.map((target) => [target.id, [...target.clubs], target.calendar])).toEqual([["88", ["194", "201"], false], ["253", ["1600"], true], ["90", ["194", "201"], undefined]]);
    expect(dueLeague(targets, {}, NOW.getTime()).id).toBe("90");
    const recentlyRead = (hours) => ({ fixturesAt: new Date(NOW - hours * H).toISOString() });
    const cupsUpToDate = { 90: recentlyRead(1) };
    expect(dueLeague(targets, { ...cupsUpToDate, 88: recentlyRead(2) }, NOW.getTime()).id).toBe("253");
    expect(dueLeague(targets, { ...cupsUpToDate, 88: recentlyRead(25), 253: recentlyRead(30) }, NOW.getTime()).id).toBe("253");
    expect(dueLeague(targets, { ...cupsUpToDate, 88: recentlyRead(2), 253: recentlyRead(19) }, NOW.getTime())).toBeNull();
    expect(dueLeague(targets, { ...cupsUpToDate, 88: { ...recentlyRead(2), error: "API" }, 253: recentlyRead(19) }, NOW.getTime()).id).toBe("88");
    expect(dueLeague(targets, { ...cupsUpToDate, 88: { ...recentlyRead(1), error: "API" }, 253: recentlyRead(19) }, NOW.getTime())).toBeNull();
  });
});

describe("suivi des Belges à l'étranger : championnats dont un match vient de finir", () => {
  const targets = ["88", "39", "61"].map((id) => ({ id }));
  const read = (hours, id) => ({ fixturesAt: new Date(NOW - hours * H).toISOString(), competitionId: "c" + id });
  const match = (id, hours) => ({ competition_id: "c" + id, kickoff: new Date(NOW - hours * H).toISOString() });
  it("passe devant la lecture quotidienne, une seule fois par fin de match", () => {
    const state = { 88: read(21, "88"), 39: read(5, "39"), 61: read(6, "61") };
    expect(dueLeague(targets, state, +NOW).id).toBe("88");
    const ended = endedSinceRead([match("39", 3), match("61", 4), match("inconnu", 5)], state, +NOW);
    expect(ended).toEqual({ 39: NOW - 0.75 * H, 61: NOW - 1.75 * H });
    expect(dueLeague(targets, state, +NOW, ended).id).toBe("61");
    // Relu après la fin présumée : un match reporté ne redemande rien. Match encore en cours : trop tôt.
    expect(endedSinceRead([match("61", 4)], { 61: read(1, "61") }, +NOW)).toEqual({});
    expect(endedSinceRead([match("61", 2)], state, +NOW)).toEqual({});
  });
  it("trois heures au moins entre deux lectures, attente d'erreur respectée, aucun championnat oublié plus de 48 h", () => {
    const ended = { 39: NOW - H };
    expect(dueLeague(targets, { 88: read(1, "88"), 39: read(2, "39"), 61: read(1, "61") }, +NOW, ended)).toBeNull();
    expect(dueLeague(targets, { 88: read(1, "88"), 39: { ...read(1, "39"), error: "API" }, 61: read(1, "61") }, +NOW, ended)).toBeNull();
    expect(dueLeague(targets, { 88: read(49, "88"), 39: read(5, "39"), 61: read(1, "61") }, +NOW, ended).id).toBe("88");
  });
});

describe("suivi des Belges à l'étranger : un passage", () => {
  let calls;
  const fixture = (id, home, away, status, kickoff, extra = {}) => ({ external_id: id, home_ext: home, away_ext: away, home_name: `Club ${home}`, away_name: `Club ${away}`, home_logo: null, away_logo: null, home_score: status === "finished" ? 2 : null, away_score: status === "finished" ? 1 : null, status, minute: null, kickoff, round: "Regular Season - 10", ...extra });
  const completeMatchStats = () => [
    { team_ext: "194", player_ext: "1", player_name: "Belge", minutes: 90, rating: 7.6, goals: 1, starter: true, substitute: false },
    { team_ext: "197", player_ext: "2", player_name: "Adversaire", minutes: 90, starter: true },
    ...["194", "197"].flatMap((team) => Array.from({ length: 10 }, (_, index) => ({
      team_ext: team, player_ext: `${team}${index}`, minutes: 90, starter: true,
    }))),
  ];
  const register = (overrides = {}) => registerProvider({
    key: "apifootball",
    async fetchMatches(competition, ctx) { calls.push(`fixtures:${competition.external_id}:${ctx.season}`); return [fixture("4999", "194", "201", "finished", "2026-10-01T18:00:00Z"), fixture("5004", "194", "201", "scheduled", "2026-11-20T18:00:00Z"), fixture("5001", "194", "197", "finished", "2026-10-27T18:00:00Z"), fixture("5002", "197", "201", "finished", "2026-10-27T16:00:00Z"), fixture("5003", "205", "194", "scheduled", "2026-11-01T14:30:00Z")]; },
    async fetchMatchLineups(match) { calls.push(`lineups:${match.external_id}`); return []; },
    async fetchMatchPlayerStats(match) { calls.push(`players:${match.external_id}`); return completeMatchStats(); },
    async fetchMatchTeamStats(match) { calls.push(`team:${match.external_id}`); return []; },
    async fetchEvents(match) {
      calls.push(`events:${match.external_id}`);
      return [24, 48, 68].map((minute) => ({ minute, type: "goal", detail: "Normal Goal", team_ext: "194", player_ext: "1" }));
    },
    async fetchLeaguePlayersPage() { calls.push("scan"); return { players: [], pages: 1 }; },
    ...overrides,
  });
  const seed = () => {
    const db = createFakeSupabase({
    clubs: [{ id: "k-ajax", source: "apifootball", external_id: "194", name: "Ajax", team_type: "first_team", locked: false, ext: {} }],
    players: [{ id: "p-1", source: "apifootball", external_id: "1", name: "Belge", nationality: "Belgium", club_id: "k-ajax", tracked: true, active: true, locked: false, ext: { league_stats: stats() } }],
    site_settings: [{ id: 1, data: { football_abroad_follow_state: { leagues: { 90: { fixturesAt: NOW.toISOString() } } } } }],
  // clubs.name est NOT NULL en base : une insertion sans nom échoue comme en production (28/10/2026).
    }, { notNull: { clubs: ["name"] }, rpc: {
      replace_provider_match_events({ target_match_id, target_synced_at, mark_complete }) {
        if (mark_complete) db.rows("matches").find(({ id }) => id === target_match_id).events_synced_at = target_synced_at;
        return { data: 1, error: null };
      },
    } });
    return db;
  };
  beforeEach(() => { calls = []; register(); });

  it("programme du championnat, matchs des clubs de Belges seulement, compétition masquée, feuille du match terminé", async () => {
    const db = seed();
    const result = await followBelgiansAbroad(db, { now: NOW });
    expect(calls).toEqual(["fixtures:88:2026", "lineups:5001", "players:5001", "team:5001", "events:5001"]);
    const competition = db.rows("competitions")[0];
    expect(competition).toMatchObject({ external_id: "88", name: "Eredivisie", public_visible: false, competition_scope: "etranger", ext: { country: "Netherlands", imported_for: "belgians-abroad" } });
    expect(db.rows("matches").map((match) => match.external_id).sort()).toEqual(["5001", "5003"]); // ni PSV – AZ, ni les matchs hors fenêtre (1er oct., 20 nov.)
    expect(db.rows("matches").find((match) => match.external_id === "5001")).toMatchObject({ competition_id: competition.id, status: "finished", home_club_id: "k-ajax" });
    expect(db.rows("match_player_stats")).toContainEqual(expect.objectContaining({ player_id: "p-1", minutes: 90, rating: 7.6, goals: 1 }));
    const state = db.rows("site_settings")[0].data.football_abroad_follow_state;
    expect(state.leagues["88"]).toMatchObject({ fixturesAt: NOW.toISOString(), matches: 2, competitionId: competition.id });
    expect(state.scan).toMatchObject({ cycleCompletedAt: NOW.toISOString() }); // le pipeline manuel vient de tourner
    expect(result.detail).toMatch(/Eredivisie : 2 match\(s\) de Belges · 1 feuille\(s\) de match/);
  });
  it("importe une coupe nationale et attribue sa prestation au joueur suivi", async () => {
    const db = seed();
    db.rows("site_settings")[0].data.football_abroad_follow_state.leagues = {};
    db.rows("competitions").push({ id: "cup", external_id: "90", provider: "apifootball", name: "KNVB Beker", public_visible: false, competition_type: "league", competition_scope: "belgique" });
    await followBelgiansAbroad(db, { now: NOW });
    expect(calls[0]).toBe("fixtures:90:2026");
    expect(db.rows("competitions")[0]).toMatchObject({ id: "cup", competition_type: "cup", competition_scope: "etranger" });
    const match = db.rows("matches").find((row) => row.external_id === "5001");
    expect(match).toMatchObject({ competition_id: "cup", player_stats_synced_at: expect.any(String), events_synced_at: expect.any(String) });
    expect(db.rows("match_player_stats")).toContainEqual(expect.objectContaining({ match_id: match.id, player_id: "p-1", minutes: 90 }));
  });

  it("rattrape les matchs récents d'une nouvelle coupe sans dépasser la fenêtre de feuilles", async () => {
    const db = seed();
    db.rows("site_settings")[0].data.football_abroad_follow_state.leagues = {};
    register({ async fetchMatches(competition, ctx) {
      calls.push(`fixtures:${competition.external_id}:${ctx.season}`);
      return [
        fixture("5010", "194", "197", "finished", "2026-10-12T18:00:00Z"),
        fixture("5011", "194", "197", "finished", "2026-10-01T18:00:00Z"),
        fixture("5012", "205", "206", "finished", "2026-10-20T18:00:00Z"),
      ];
    } });
    await followBelgiansAbroad(db, { now: NOW });
    expect(calls.filter((call) => call.startsWith("fixtures:"))).toEqual(["fixtures:90:2026"]);
    expect(db.rows("matches").map((match) => match.external_id)).toEqual(["5010"]);
    expect(db.rows("match_player_stats")).toContainEqual(expect.objectContaining({ player_id: "p-1", minutes: 90 }));
  });

  it("clubs du programme insérés avec nom et logo ; club existant jamais renommé", async () => {
    register({ async fetchMatches(competition, ctx) { calls.push(`fixtures:${competition.external_id}:${ctx.season}`); return [fixture("5001", "194", "197", "finished", "2026-10-27T18:00:00Z", { home_name: "AFC Ajax", away_logo: "https://media/197.png" })]; } });
    const db = seed();
    const result = await followBelgiansAbroad(db, { now: NOW });
    expect(result.detail).not.toMatch(/échec/);
    const byExternal = Object.fromEntries(db.rows("clubs").map((club) => [club.external_id, club]));
    expect(byExternal["194"].name).toBe("Ajax"); // nom existant conservé
    expect(byExternal["197"]).toMatchObject({ source: "apifootball", name: "Club 197", logo_url: "https://media/197.png" });
  });
  it("réconcilie un match ancien déjà importé, reprend sa feuille, sans importer tous les anciens matchs", async () => {
    const db = seed();
    const settings = db.rows("site_settings")[0].data.football_abroad_follow_state;
    settings.leagues["88"] = { fixturesAt: new Date(NOW.getTime() - 25 * H).toISOString(), competitionId: "league", matches: 1 };
    db.rows("competitions").push({ id: "league", external_id: "88", provider: "apifootball", source: "apifootball", name: "Eredivisie", competition_scope: "etranger", public_visible: false });
    db.rows("seasons").push({ id: "season", competition_id: "league", label: "2026-2027" });
    db.rows("clubs").push({ id: "opponent", source: "apifootball", external_id: "197", name: "Adversaire", locked: false });
    db.rows("matches").push(
      { id: "old-match", competition_id: "league", season_id: "season", external_id: "4999", source: "apifootball", locked: false, status: "scheduled", kickoff: "2026-10-01T18:00:00Z", home_club_id: "k-ajax", away_club_id: "opponent" },
      { id: "locked-match", competition_id: "league", season_id: "season", external_id: "4997", source: "apifootball", locked: true, status: "scheduled", kickoff: "2026-10-01T18:00:00Z", home_club_id: "k-ajax", away_club_id: "opponent" },
    );
    register({ async fetchMatches(competition, ctx) {
      calls.push(`fixtures:${competition.external_id}:${ctx.season}`);
      return [
        fixture("4999", "194", "197", "finished", "2026-10-01T18:00:00Z"),
        fixture("4998", "194", "197", "finished", "2026-10-01T18:00:00Z"),
        fixture("4997", "194", "197", "finished", "2026-10-01T18:00:00Z"),
        fixture("5001", "194", "197", "finished", "2026-10-27T18:00:00Z"),
      ];
    } });
    const result = await followBelgiansAbroad(db, { now: NOW });
    expect(calls.filter((call) => call.startsWith("fixtures:"))).toEqual(["fixtures:88:2026"]);
    expect(db.rows("matches").find((m) => m.id === "old-match")).toMatchObject({ status: "finished", player_stats_synced_at: expect.any(String), events_synced_at: expect.any(String) });
    expect(db.rows("matches").find((m) => m.id === "locked-match").status).toBe("scheduled");
    expect(db.rows("matches").find((m) => m.external_id === "4998")).toBeUndefined();
    expect(db.rows("match_player_stats")).toContainEqual(expect.objectContaining({ match_id: "old-match", player_id: "p-1", minutes: 90 }));
    expect(calls).toContain("players:5001");
    expect(result.detail).toContain("1 ancien(s) statut(s) réconcilié(s)");
    expect(db.rows("site_settings")[0].data.football_abroad_follow_state.recoveries).toEqual({});
  });

  it("rattrape les matchs oubliés après audit, en lots de quatre et sans inventer de statistiques", async () => {
    const db = seed();
    const now = new Date("2026-12-20T14:00:00Z");
    db.rows("players")[0].id = "1c9a8b73-daf2-47ea-ba77-5384ba8ad21d";
    db.rows("site_settings")[0].data.football_abroad_follow_state.leagues = {
      88: { fixturesAt: now.toISOString() }, 90: { fixturesAt: now.toISOString() },
    };
    const raw = [
      fixture("rkc", "425", "417", "finished", "2026-09-11T18:00:00Z", { home_score: 0, away_score: 2 }),
      fixture("utrecht", "428", "425", "finished", "2026-09-14T18:00:00Z", { home_score: 6, away_score: 1 }),
      fixture("bosch", "421", "425", "finished", "2026-12-06T14:00:00Z", { home_score: 2, away_score: 2 }),
      fixture("heracles", "425", "206", "finished", "2026-11-27T18:00:00Z", { home_score: 4, away_score: 4 }),
      fixture("az", "425", "418", "finished", "2026-11-23T18:00:00Z", { home_score: 3, away_score: 0 }),
      fixture("wrong-score", "416", "425", "finished", "2026-11-20T18:00:00Z", { home_score: 0, away_score: 0 }),
      fixture("not-audited", "425", "197", "finished", "2026-10-25T18:00:00Z"),
      fixture("wrong-status", "425", "200", "scheduled", "2026-11-02T18:00:00Z", { home_score: 1, away_score: 1 }),
    ];
    register({ async fetchMatches(competition, ctx) { calls.push(`fixtures:${competition.external_id}:${ctx.season}`); return raw; } });
    // Budget déjà consommé pour les feuilles : elles seront reprises plus tard.
    await followBelgiansAbroad(db, { now, requestLimit: 1, requestTracker: { count: 1 } });
    expect(calls).toEqual(["fixtures:89:2026"]);
    expect(db.rows("matches").map((m) => m.external_id).sort()).toEqual(["bosch", "heracles", "rkc", "utrecht"]);
    const state = db.rows("site_settings")[0].data.football_abroad_follow_state;
    const queued = db.rows("matches").filter((m) => state.recoveries[m.id]).map((m) => m.external_id).sort();
    expect(queued).toEqual(["heracles", "rkc", "utrecht"]);
    expect(db.rows("match_player_stats")).toHaveLength(0);
    expect(db.rows("players")[0].club_id).toBe("k-ajax");
    const later = new Date(now.getTime() + 21 * H);
    state.leagues["88"].fixturesAt = later.toISOString();
    state.leagues["90"].fixturesAt = later.toISOString();
    calls = [];
    await followBelgiansAbroad(db, { now: later, requestLimit: 1, requestTracker: { count: 1 } });
    expect(calls).toEqual(["fixtures:89:2026"]);
    expect(db.rows("matches").map((m) => m.external_id).sort()).toEqual(["az", "bosch", "heracles", "rkc", "utrecht"]);
    expect(db.rows("site_settings")[0].data.football_abroad_follow_state.leagues["89"].verifiedBackfillIds).toHaveLength(5);
  });
  it("traite une rencontre récente, le retard le plus ancien, puis le reste des matchs jamais demandés", async () => {
    const db = seed();
    const state = db.rows("site_settings")[0].data.football_abroad_follow_state;
    state.leagues["88"] = { fixturesAt: NOW.toISOString(), competitionId: "league" };
    db.rows("competitions").push({ id: "league", external_id: "88", provider: "apifootball", name: "Eredivisie", competition_scope: "etranger" });
    db.rows("seasons").push({ id: "season", competition_id: "league", label: "2026-2027" });
    db.rows("clubs").push({ id: "opponent", source: "apifootball", external_id: "197", name: "Adversaire" });
    for (const [id, days] of [["recent", 1], ["middle", 3], ["old", 6]]) db.rows("matches").push({ id, external_id: id, competition_id: "league", season_id: "season", source: "apifootball", status: "finished", kickoff: new Date(NOW - days * 24 * H).toISOString(), home_club_id: "k-ajax", away_club_id: "opponent", home_score: 2, away_score: 1 });
    await followBelgiansAbroad(db, { now: NOW });
    expect(calls.filter((call) => call.startsWith("players:"))).toEqual(["players:recent", "players:old", "players:middle"]);
    expect(db.rows("site_settings")[0].data.football_abroad_follow_state.detailOldestNext).toBe(true);
  });
  const waiting = (fresh, retried) => {
    const db = seed();
    const state = db.rows("site_settings")[0].data.football_abroad_follow_state;
    state.leagues["88"] = { fixturesAt: NOW.toISOString(), competitionId: "league" };
    db.rows("competitions").push({ id: "league", external_id: "88", provider: "apifootball", name: "Eredivisie", competition_scope: "etranger" });
    db.rows("seasons").push({ id: "season", competition_id: "league", label: "2026-2027" });
    db.rows("clubs").push({ id: "opponent", source: "apifootball", external_id: "197", name: "Adversaire" });
    state.failures = {};
    const add = (id, hours) => {
      const kickoff = new Date(NOW - hours * H).toISOString();
      db.rows("matches").push({ id, external_id: id, competition_id: "league", season_id: "season", source: "apifootball", status: "finished", kickoff, home_club_id: "k-ajax", away_club_id: "opponent", home_score: 2, away_score: 1 });
      return kickoff;
    };
    // Les nouveaux essais encadrent les autres : ils seraient pris en premier par date.
    for (let i = 0; i < retried; i++) state.failures["retry" + i] = { count: 1, kickoff: add("retry" + i, i % 2 ? 300 : 5), retryAt: new Date(NOW - H).toISOString() };
    for (let i = 0; i < fresh; i++) add("fresh" + i, 24 + i);
    return db;
  };
  const players = () => calls.filter((call) => call.startsWith("players:")).map((call) => call.slice(8));
  it("quatre feuilles au plus quand des matchs attendent, sans nouvel essai avant eux", async () => {
    await followBelgiansAbroad(waiting(6, 3), { now: NOW, requestLimit: 20 });
    expect(players()).toEqual(["fresh0", "fresh5", "fresh1", "fresh4"]);
  });
  it("deux places seulement pour les nouveaux essais, et un seul s'il reste un match jamais demandé", async () => {
    await followBelgiansAbroad(waiting(0, 4), { now: NOW, requestLimit: 20 });
    expect(players()).toHaveLength(2);
    calls = [];
    await followBelgiansAbroad(waiting(1, 4), { now: NOW, requestLimit: 20 });
    expect(players()).toEqual(["fresh0", expect.stringMatching(/^retry/)]);
  });
  it("temps restant trop court : on s'en tient aux deux feuilles ordinaires", async () => {
    await followBelgiansAbroad(waiting(6, 0), { now: NOW, requestLimit: 20, deadline: Date.now() + 9000 });
    expect(players()).toHaveLength(2);
  });
  it("passage suivant (1 h plus tard) : rien à refaire, aucun appel", async () => {
    const db = seed();
    await followBelgiansAbroad(db, { now: NOW });
    calls = [];
    const result = await followBelgiansAbroad(db, { now: new Date(NOW.getTime() + H) });
    expect(calls).toEqual([]);
    expect(result.detail).toMatch(/2 compétition\(s\) suivie\(s\), rien à faire/);
  });
  it("reprend une feuille vide après temporisation et conserve les événements déjà reçus", async () => {
    let empty = true;
    register({ async fetchMatchPlayerStats(match) {
      calls.push(`players:${match.external_id}`);
      return empty ? [] : completeMatchStats();
    } });
    const db = seed();
    await followBelgiansAbroad(db, { now: NOW });
    const match = db.rows("matches").find((row) => row.external_id === "5001");
    expect(match.player_stats_synced_at).toBeUndefined();
    expect(match.events_synced_at).toBeTruthy();
    await followBelgiansAbroad(db, { now: new Date(NOW.getTime() + H) });
    expect(calls.filter((call) => call === "players:5001")).toHaveLength(1);
    empty = false;
    await followBelgiansAbroad(db, { now: new Date(NOW.getTime() + 2 * H) });
    expect(calls.filter((call) => call === "players:5001")).toHaveLength(2);
    expect(calls.filter((call) => call === "events:5001")).toHaveLength(1);
    expect(match.player_stats_synced_at).toBeTruthy();
    expect(db.rows("site_settings")[0].data.football_abroad_follow_state.failures).toEqual({});
  });
  it("échéance dépassée : aucun appel lancé", async () => {
    const db = seed();
    await followBelgiansAbroad(db, { now: NOW, deadline: Date.now() - 1 });
    expect(calls).toEqual([]);
  });
});

describe("tâche planifiée : budget du suivi accepté par le vrai préflight", () => {
  it("20 appels en périmètre global", async () => {
    const db = createFakeSupabase({ schema_migrations: requiredMigrationsForJob("football.abroad-follow", "2026-2027") });
    const result = await preflightJobs(db, { key: "football.abroad-follow", globalScope: true, requestLimit: 20 }, { globalScope: true });
    expect(result.blockers).toEqual([]);
    expect(result.total.max).toBe(20);
  });
});

describe("suivi des Belges : programme refusé par l'API", () => {
  it("noté avec la requête, reporté, et le reste du passage continue", async () => {
    const calls = [];
    registerProvider({
      key: "apifootball",
      async fetchMatches() { calls.push("window"); throw new Error("API-Football: {\"plan\":\"Free plans do not have access to this season, try from 2022 to 2024.\"}"); },
      async fetchLeaguePlayersPage() { calls.push("scan"); return { players: [], pages: 1 }; },
    });
    const db = createFakeSupabase({
      clubs: [{ id: "k-ajax", source: "apifootball", external_id: "194", name: "Ajax", locked: false, ext: {} }],
      players: [{ id: "p-1", source: "apifootball", external_id: "1", name: "Belge", nationality: "Belgium", club_id: "k-ajax", tracked: true, active: true, locked: false, ext: { league_stats: stats() } }],
      site_settings: [{ id: 1, data: { football_abroad_follow_state: { leagues: { 90: { fixturesAt: NOW.toISOString() } }, scan: { leagueIndex: 2, page: 1, cycleStartedAt: "2026-10-27T00:00:00Z", cycleCompletedAt: null } } } }],
    });
    const result = await followBelgiansAbroad(db, { now: NOW, leagues: [{ id: "88", name: "Eredivisie", country: "Netherlands" }, { id: "1", name: "A", country: "X" }, { id: "2", name: "B", country: "Y" }] });
    expect(calls).toEqual(["window", "scan"]); // le balayage continue malgré l'échec
    const state = db.rows("site_settings")[0].data.football_abroad_follow_state;
    expect(state.leagues["88"]).toMatchObject({ fixturesAt: NOW.toISOString(), error: expect.stringContaining("Eredivisie (88, saison 2026) : API-Football") });
    expect(result.detail).toContain("programme en échec — Eredivisie (88, saison 2026)");
  });
});
