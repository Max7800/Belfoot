import { describe, expect, it, vi } from "vitest";
import { registerProvider } from "@/modules/football/providers";
import { syncLineups } from "@/modules/football/syncLineups";
import { completeMatchLineups, completePlayerStats, matchDetailRequests } from "@/modules/football/matchDetailRequests";
import { createFakeSupabase } from "../helpers/fakeSupabase";

// 28/10/2026 : les compositions prenaient 11 à 23 s par match (une écriture par
// joueur, plus une par convocation en sélection). Écritures désormais groupées.
const player = (team, id, extra = {}) => ({ team_ext: team, player_ext: id, player_name: `Joueur ${id}`, number: Number(id), position: "M", grid: null, starter: true, substitute: false, minutes: 90, rating: 7, ...extra });
function setup() {
  registerProvider({
    key: "batchprov",
    async fetchMatchLineups() { return [{ team_ext: "10", formation: "4-3-3", ext: {}, players: [player("10", "1"), player("10", "5")] }, { team_ext: "30", formation: "4-4-2", ext: {}, players: [player("30", "2"), player("30", "4")] }]; },
    async fetchMatchPlayerStats() { return [player("10", "1", { rating: 8.2 }), player("10", "5"), player("30", "2", { minutes: 70 }), player("30", "4"), player("10", "6", { starter: false, minutes: 0 })]; },
    async fetchMatchTeamStats() { return []; },
  });
  const db = createFakeSupabase({
    clubs: [{ id: "nat-be", source: "batchprov", external_id: "10", name: "Belgique", team_type: "national" }],
    players: [{ id: "p-1", source: "batchprov", external_id: "1", name: "Joueur 1" }, { id: "p-5", source: "batchprov", external_id: "5", name: "Joueur 5" }],
    seasons: [{ id: "s-1", competition_id: "comp-1", label: "2026-2027" }],
    matches: [{ id: "m-1", source: "batchprov", external_id: "700", competition_id: "comp-1", season_id: "s-1", status: "finished", kickoff: "2026-10-20T18:00:00+00:00" }],
    match_player_stats: [
      // Liens déjà résolus d'une synchro précédente : l'équipe 30 et le joueur 2 sont inconnus cette fois.
      { id: "old-2", match_id: "m-1", competition_id: "comp-1", source: "batchprov", player_external_id: "2", club_id: "club-30", player_id: "player-2", locked: false },
      { id: "locked-4", match_id: "m-1", competition_id: "comp-1", source: "batchprov", player_external_id: "4", minutes: 45, locked: true },
    ],
  });
  const writes = [];
  const from = db.from.bind(db);
  db.from = (table) => {
    const builder = from(table);
    const upsert = builder.upsert.bind(builder);
    builder.upsert = (payload, options) => { writes.push({ table, rows: Array.isArray(payload) ? payload.length : 1 }); return upsert(payload, options); };
    return builder;
  };
  return { db, writes };
}
const competition = { id: "comp-1", name: "Test", provider: "batchprov", external_id: "1", ext: {} };

describe("compositions : écritures groupées par match", () => {
  it.each([
    ["match_lineups", "club_id"],
    ["match_player_stats", "player_external_id"],
    ["national_match_callups", "player_id"],
  ])("interrompt les écritures du match si la lecture des verrous %s échoue", async (failedTable, failedColumns) => {
    const { db, writes } = setup();
    const from = db.from.bind(db);
    const failure = new Error("lecture des verrous indisponible");
    db.from = (table) => {
      const builder = from(table);
      const select = builder.select.bind(builder);
      builder.select = (columns, ...args) => {
        const query = select(columns, ...args);
        if (table === failedTable && columns === failedColumns) {
          query.then = (resolve) => resolve({ data: null, error: failure });
        }
        return query;
      };
      return builder;
    };
    await expect(syncLineups(db, competition, { season: "2026-2027" })).rejects.toBe(failure);
    expect(writes.filter((write) => ["match_lineups", "match_player_stats", "national_match_callups"].includes(write.table))).toEqual([]);
    expect(db.rows("match_player_stats").find((row) => row.player_external_id === "4")).toMatchObject({ minutes: 45, locked: true });
    expect(db.rows("matches")[0].lineups_synced_at).toBeUndefined();
  });
  it("performances en un lot par forme de ligne, convocations en un seul lot (et non une écriture par joueur)", async () => {
    const { db, writes } = setup();
    await syncLineups(db, competition, { season: "2026-2027" });
    const stats = writes.filter((write) => write.table === "match_player_stats");
    expect(stats.length).toBe(3); // formes : club + joueur (1, 5), club seul (6), ni l'un ni l'autre (2)
    expect(stats.reduce((sum, write) => sum + write.rows, 0)).toBe(4); // 1, 5, 6, 2 — le 4 est verrouillé
    expect(writes.filter((write) => write.table === "national_match_callups")).toEqual([{ table: "national_match_callups", rows: 2 }]);
    expect(db.rows("national_match_callups").map((row) => row.player_id).sort()).toEqual(["p-1", "p-5"]);
  });
  it("liens « collants » : une ligne sans club ni joueur résolus n'efface pas ceux déjà enregistrés", async () => {
    const { db } = setup();
    await syncLineups(db, competition, { season: "2026-2027" });
    const byExternal = Object.fromEntries(db.rows("match_player_stats").map((row) => [row.player_external_id, row]));
    expect(byExternal["2"]).toMatchObject({ club_id: "club-30", player_id: "player-2", minutes: 70 });
    expect(byExternal["1"]).toMatchObject({ club_id: "nat-be", player_id: "p-1", rating: 8.2 });
    expect(byExternal["6"]).toMatchObject({ club_id: "nat-be", starter: false });
    expect(byExternal["6"].player_id).toBeUndefined();
    expect(byExternal["4"]).toMatchObject({ minutes: 45, locked: true }); // verrouillée : intacte
  });
  it("une composition relue seule conserve les minutes, les buts et la note déjà importés", async () => {
    const { db } = setup();
    db.rows("matches")[0].player_stats_synced_at = "2026-10-20T21:00:00Z";
    db.rows("match_player_stats").push({ id: "kept", match_id: "m-1", competition_id: "comp-1", source: "batchprov",
      player_external_id: "1", player_id: "p-1", club_id: "nat-be", minutes: 81, goals: 1, assists: 2, rating: 7.9 });
    await syncLineups(db, competition, { season: "2026-2027" });
    expect(db.rows("match_player_stats").find(({ id }) => id === "kept"))
      .toMatchObject({ minutes: 81, goals: 1, assists: 2, rating: 7.9, starter: true });
  });
});

describe("feuilles individuelles API-Football après match", () => {
  const teamSheet = (team, firstId) => Array.from({ length: 11 }, (_, i) => player(team, String(firstId + i)));
  const homeSheet = teamSheet("10", 1);
  const awaySheet = teamSheet("20", 21);
  const complete = [...homeSheet, ...awaySheet];
  const clubs = { "10": "home", "20": "away" };
  const teams = { home_club_id: "home", away_club_id: "away" };

  it("exige onze joueurs différents avec des minutes par club parmi les participants", () => {
    expect(completePlayerStats(complete, clubs, teams, 11)).toBe(true);
    expect(completePlayerStats([...homeSheet, ...teamSheet("30", 21)], { ...clubs, "30": "third" }, teams, 11)).toBe(false);
    expect(completePlayerStats([...homeSheet, ...awaySheet.slice(1), awaySheet[1]], clubs, teams, 11)).toBe(false);
    expect(completePlayerStats([...homeSheet, ...teamSheet("20", 1)], clubs, teams, 11)).toBe(false);
    expect(completePlayerStats([...homeSheet, ...awaySheet.slice(1), { ...awaySheet[0], minutes: 0 }], clubs, teams, 11)).toBe(false);
  });

  it.each([{ response: "vide", incomplete: [] }, { response: "une seule équipe", incomplete: homeSheet }])("réponse $response : préserve les chiffres, traite le match suivant et retente la feuille", async ({ incomplete }) => {
    vi.useFakeTimers();
    const now = new Date("2026-12-17T17:00:00Z");
    vi.setSystemTime(now);
    try {
      let repaired = false;
      const request = vi.fn(async (match) => match.external_id === "700" && !repaired ? incomplete : complete);
      registerProvider({ key: "apifootball", fetchMatchPlayerStats: request });
      const clubLeague = { id: "comp-1", name: "Challenger Pro League", provider: "apifootball", external_id: "145" };
      const fixture = { ...teams, competition_id: "comp-1", season_id: "s-1", status: "finished", kickoff: "2026-12-16T18:00:00Z" };
      const db = createFakeSupabase({
        clubs: [{ id: "home", source: "apifootball", external_id: "10" }, { id: "away", source: "apifootball", external_id: "20" }],
        seasons: [{ id: "s-1", competition_id: "comp-1", label: "2026-2027" }],
        matches: [
          { ...fixture, id: "incomplete", external_id: "700" },
          { ...fixture, id: "ready", external_id: "701", kickoff: "2026-12-15T18:00:00Z" },
          { ...fixture, id: "forfeit", external_id: "702", provider_status: "WO" },
        ],
        match_player_stats: [{ id: "kept", match_id: "incomplete", player_external_id: "1", source: "apifootball", minutes: 80, goals: 2 }],
      });
      const ctx = { season: "2026-2027", drain: true };
      const retryAfter = "2026-12-18T17:00:00.000Z";
      expect(await syncLineups(db, clubLeague, ctx)).toMatchObject({ complete: false });
      expect(db.rows("match_player_stats").filter((row) => row.match_id === "incomplete")).toEqual([
        expect.objectContaining({ id: "kept", minutes: 80, goals: 2 }),
      ]);
      expect(db.rows("matches").find((match) => match.id === "incomplete")).toMatchObject({ player_stats_retry_at: retryAfter });
      expect(db.rows("matches").find((match) => match.id === "incomplete").player_stats_synced_at).toBeUndefined();
      expect(await syncLineups(db, clubLeague, ctx)).toMatchObject({ complete: false, meta: { retryAfter } });
      expect(db.rows("matches").find((match) => match.id === "ready")).toMatchObject({ player_stats_synced_at: now.toISOString() });
      await syncLineups(db, clubLeague, ctx);
      expect(request.mock.calls.map(([match]) => match.external_id)).toEqual(["700", "701"]);
      repaired = true;
      vi.setSystemTime(new Date(retryAfter));
      expect(await syncLineups(db, clubLeague, ctx)).toMatchObject({ complete: true });
      expect(request.mock.calls.map(([match]) => match.external_id)).toEqual(["700", "701", "700"]);
      expect(db.rows("matches").find((match) => match.id === "incomplete")).toMatchObject({ player_stats_synced_at: retryAfter, player_stats_retry_at: null });
    } finally { vi.useRealTimers(); }
  });
});

describe("composition officielle avant-match et en direct", () => {
  const match = { id: "early", external_id: "701", competition_id: "comp-1", season_id: "s-1", status: "scheduled", kickoff: "2026-12-20T13:30:00Z", home_club_id: "home", away_club_id: "away", lineups_synced_at: null };
  const full = ["10", "20"].map((team, i) => ({ team_ext: team, formation: "4-3-3", players: Array.from({ length: 11 }, (_, j) => player(team, String(i * 20 + j + 1))) }));
  const dbFor = () => createFakeSupabase({
    matches: [{ ...match }],
    seasons: [{ id: "s-1", competition_id: "comp-1", label: "2026-2027" }],
    clubs: [{ id: "home", source: "batchprov", external_id: "10" }, { id: "away", source: "batchprov", external_id: "20" }],
    match_player_stats: [{ id: "existing", match_id: "early", source: "batchprov", player_external_id: "1", player_name: "Joueur 1", club_id: "home", minutes: 45, goals: 1 }],
  });
  it("n'appelle ni les performances ni les statistiques collectives, conserve les chiffres, confirme une seule fois les deux onze", async () => {
    const db = dbFor();
    const lineups = vi.fn(async () => full);
    const stats = vi.fn(async () => []);
    const teamStats = vi.fn(async () => []);
    registerProvider({ key: "batchprov", fetchMatchLineups: lineups, fetchMatchPlayerStats: stats, fetchMatchTeamStats: teamStats });
    const ctx = { season: "2026-2027", lineupsOnly: true, onlyMatchId: "early" };
    await syncLineups(db, competition, ctx);
    expect(db.rows("match_lineups")).toHaveLength(2);
    expect(db.rows("match_player_stats")).toHaveLength(22);
    expect(db.rows("match_player_stats").find((row) => row.id === "existing")).toMatchObject({ starter: true, minutes: 45, goals: 1 });
    expect(db.rows("matches")[0].lineups_synced_at).toBeTruthy();
    expect(db.rows("matches")[0].player_stats_synced_at).toBeUndefined();
    await syncLineups(db, competition, ctx);
    expect(lineups).toHaveBeenCalledTimes(1);
    expect(stats).not.toHaveBeenCalled();
    expect(teamStats).not.toHaveBeenCalled();
  });
  it("une seule équipe même complète n'établit pas de marqueur et permet de réessayer pendant le direct", async () => {
    const db = dbFor();
    const lineups = vi.fn().mockResolvedValueOnce([full[0]]).mockResolvedValueOnce(full);
    registerProvider({ key: "batchprov", fetchMatchLineups: lineups });
    const ctx = { season: "2026-2027", onlyMatchId: "early", lineupsOnly: true };
    await syncLineups(db, competition, ctx);
    expect(db.rows("matches")[0].lineups_synced_at).toBeNull();
    expect(db.rows("match_lineups")).toHaveLength(0);
    db.rows("matches")[0].status = "live";
    await syncLineups(db, competition, ctx);
    expect(db.rows("matches")[0].lineups_synced_at).toBeTruthy();
    expect(db.rows("match_lineups")).toHaveLength(2);
  });
  it("refuse un titulaire partagé entre les deux équipes et confirme après le coup d'envoi une feuille pré-match", () => {
    expect(completeMatchLineups([full[0], { ...full[1], players: [{ ...full[1].players[0], player_ext: "1" }, ...full[1].players.slice(1)] }], { 10: "home", 20: "away" }, match)).toBe(false);
    expect(matchDetailRequests({ ...match, status: "finished", lineups_synced_at: "2026-12-20T12:50:00Z" }, { lineups: true, playerStats: false, teamStats: false }, Date.now()).lineups).toBe(true);
  });

  it("club corrigé à la main pour la saison : la feuille du fournisseur n'y remet pas le joueur", async () => {
    const { db } = setup();
    db.rows("player_season_stats").push({ id: "w", player_id: "p-5", club_id: "nat-be", season: "2026", locked: true, ext: { wrong_club: true } }, { id: "o", player_id: "p-1", club_id: "nat-be", season: "2025", locked: true, ext: { wrong_club: true } });
    await syncLineups(db, competition, { season: "2026-2027" });
    const written = db.rows("match_player_stats").map((row) => row.player_external_id);
    expect(written).toContain("1");
    expect(written).not.toContain("5");
  });
});
