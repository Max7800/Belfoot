import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fillClubCountry, latestMove, transferPeriod, validMoves, watchTransfers } from "@/modules/football/transferWatch";
import { resolveCurrentClubId } from "@/lib/playerCareer";
import { createFakeSupabase } from "../helpers/fakeSupabase";

// Joueurs et mouvements fictifs.
const NOW = new Date("2027-01-15T12:00:00Z");
const move = (from, to, date, extra = {}) => ({ player_external_id: "9", player_name: "J. Exemple", transfer_date: date, transfer_type: "Transfer",
  from_club_external_id: from, from_club_name: from && `Club ${from}`, to_club_external_id: to, to_club_name: to && `Club ${to}`, ext: {}, ...extra });
const club = (id, country, extra = {}) => ({ id: `k${id}`, source: "apifootball", external_id: String(id), name: `Club ${id}`, team_type: "first_team", locked: false, ext: country ? { country } : {}, ...extra });
function setup({ teams = {}, players = {}, details = {}, rows = {}, player = {} } = {}) {
  const calls = [];
  const me = { id: "p", source: "apifootball", external_id: "9", name: "J. Exemple", club_id: "k1", nationality: "Belgium", locked: false, active: true, country: "Belgium", competition: "Pro League", ext: { birth: { country: "Belgium" } }, ...player };
  const db = createFakeSupabase({
    competitions: [{ id: "c", provider: "apifootball", external_id: "144" }], seasons: [{ id: "s", competition_id: "c", label: "2026-2027" }],
    matches: [{ id: "m1", season_id: "s", home_club_id: "k1" }, { id: "m2", season_id: "s", home_club_id: "k2" }],
    clubs: [club(1, "Belgium"), club(2, "Belgium"), club(3, "England"), club(4, null), club(11, "Belgium", { team_type: "u23", parent_club_id: "k1" })],
    players: [me], player_transfers: [], match_player_stats: [],
    player_team_seasons: [{ id: "a", player_id: "p", club_id: "k1", season: "2026-2027", season_start_year: 2026, active: true, is_primary: true, locked: false }], ...rows,
  }, { rpc: { players_to_check_transfers: async () => ({ data: Object.keys(players).length ? db.rows("players").filter((row) => row.id === "p") : [], error: null }), clubs_without_country: async () => ({ data: [{ external_id: "4", name: "Club 4", logo_url: null }], error: null }) } });
  const provider = {
    async fetchTeamTransfers(item) { calls.push(`équipe ${item.external_id}`); return teams[item.external_id] || []; },
    async fetchPlayerTransfers(item) { calls.push(`joueur ${item.external_id}`); return players[item.external_id] || []; },
    async fetchClubById(id) { calls.push(`club ${id}`); return details[id] || null; },
  };
  return { db, calls, run: (state = null, now = NOW, extra = {}) => watchTransfers(db, state, {}, { now, provider, ...extra }), provider, me: () => db.rows("players").find((row) => row.id === "p"), memberships: () => db.rows("player_team_seasons") };
}

describe("quand lire le mercato", () => {
  it("hiver dès le 20 décembre avec rattrapage de l'automne, été, rien entre les deux", () => {
    expect(transferPeriod(new Date("2026-12-23T12:00:00Z"))).toEqual({ id: "2027-hiver", season: 2026, from: "2026-09-20" });
    expect(transferPeriod(NOW)).toEqual({ id: "2027-hiver", season: 2026, from: "2026-09-20" });
    expect(transferPeriod(new Date("2027-08-31T12:00:00Z"))).toEqual({ id: "2027-ete", season: 2027, from: "2027-06-01" });
    for (const day of ["2027-02-21", "2027-05-01", "2027-06-30", "2027-10-10"]) expect(transferPeriod(new Date(`${day}T12:00:00Z`))).toBeNull();
  });
  it("ignore les mouvements futurs, anciens, sans date ou vers le même club", () => {
    const period = transferPeriod(NOW);
    expect(validMoves([move("1", "3", "2027-02-01"), move("1", "3", "2026-07-01"), move("1", "3", null), move("1", "1", "2027-01-02"), move("1", "3", "2027-01-10")], period, "2027-01-15")).toHaveLength(1);
  });
  it("même jour : retour de prêt puis départ, la chaîne est suivie ; sinon rien n'est conclu", () => {
    expect(latestMove([move("2", "1", "2027-01-10"), move("1", "3", "2027-01-10")]).to_club_external_id).toBe("3");
    expect(latestMove([move("1", "3", "2027-01-10"), move("1", "2", "2027-01-10")])).toBeNull();
  });
});

describe("Belge de l'étranger", () => {
  it("vendu sans avoir encore joué : nouveau club, ancienne affectation close, affichage à jour", async () => {
    const test = setup({ players: { 9: [move("1", "3", "2027-01-10")] } });
    const { note } = await test.run();
    expect(note).toBe("mercato : J. Exemple : Club 1 → Club 3");
    expect(test.me()).toMatchObject({ club_id: "k3", country: "England", competition: null, ext: { birth: { country: "Belgium" }, transfers_checked_at: NOW.toISOString() } });
    const [old, next] = test.memberships();
    expect(old).toMatchObject({ club_id: "k1", active: false, left_at: "2027-01-10" });
    expect(next).toMatchObject({ club_id: "k3", active: true, is_primary: true, joined_at: "2027-01-10", season: "2026-2027" });
    const clubsById = Object.fromEntries(test.db.rows("clubs").map((row) => [row.id, row]));
    expect(resolveCurrentClubId({ player: test.me(), memberships: test.memberships(), clubsById, lastMatch: { club_id: "k1", kickoff: Date.parse("2027-01-04T18:00:00Z") }, now: NOW })).toBe("k3");
    expect(test.db.rows("player_transfers")).toHaveLength(1);
    // Relu : rien de nouveau, rien de réécrit.
    expect((await test.run()).note).toBeNull();
    expect(test.db.rows("player_transfers")).toHaveLength(1);
  });
  it("destination inconnue de Belfoot : club créé avec son pays", async () => {
    const test = setup({ players: { 9: [move("1", "77", "2027-01-10")] }, details: { 77: { name: "Club 77", country: "Italy", national: false } } });
    await test.run();
    const created = test.db.rows("clubs").find((row) => row.external_id === "77");
    expect(created.ext).toMatchObject({ country: "Italy" });
    expect(test.me()).toMatchObject({ club_id: created.id, country: "Italy" });
    expect(test.db.rows("player_transfers")[0].to_club_id).toBe(created.id);
  });
  it("une feuille de match postérieure dans un autre club l'emporte", async () => {
    const test = setup({ players: { 9: [move("1", "3", "2027-01-05")] }, rows: { match_player_stats: [{ id: "x", player_id: "p", club_id: "k1", minutes: 90, "matches.kickoff": "2027-01-09T18:00:00Z" }] } });
    expect((await test.run()).note).toBeNull();
    expect(test.me().club_id).toBe("k1");
    expect(test.memberships()).toHaveLength(1);
  });
  it("vers la réserve de son club, fin de carrière ou libre sans club : le club affiché ne bouge pas", async () => {
    for (const moves of [[move("1", "11", "2027-01-05")], [move("1", null, "2027-01-05", { transfer_type: "End of career" })], [move("1", null, "2027-01-05", { transfer_type: "Free agent", to_club_name: "Exemple J." })]]) {
      const test = setup({ players: { 9: moves } });
      expect((await test.run()).note).toBeNull();
      expect(test.me().club_id).toBe("k1");
    }
  });
});

describe("clubs belges", () => {
  it("un club par passage, tour complet puis repos ; arrivée d'un inconnu et départ d'un étranger", async () => {
    const arrival = move("3", "1", "2027-01-08", { player_external_id: "20", player_name: "N. Arrivé" });
    const departure = move("2", "500", "2027-01-09", { player_external_id: "30", player_name: "É. Parti", to_club_name: "Loin FC" });
    const test = setup({ teams: { 1: [arrival], 2: [departure] }, rows: { players: [{ id: "q", source: "apifootball", external_id: "30", name: "É. Parti", club_id: "k2", nationality: "France", locked: false, active: true, ext: {} }] } });
    const first = await test.run();
    expect(first.note).toBe("mercato : N. Arrivé : Club 3 → Club 1");
    const second = await test.run(first.state);
    expect(second.note).toBe("mercato : É. Parti : Club 2 → sans club");
    expect(test.calls).toEqual(["équipe 1", "équipe 2"]);
    expect(test.db.rows("players").find((row) => row.external_id === "20")).toMatchObject({ club_id: "k1", tracked: false });
    expect(test.db.rows("players").find((row) => row.id === "q").club_id).toBeNull();
    await test.run(second.state);
    expect(test.calls).toHaveLength(2); // Tour fini il y a moins de 20 h.
    await test.run(second.state, new Date(NOW.getTime() + 21 * 3600000));
    expect(test.calls).toHaveLength(3);
  });
  it("ancien club relu après un second départ : le mouvement le plus récent garde la main", async () => {
    const test = setup({ player: { club_id: "k3" }, teams: { 1: [move("1", "2", "2027-01-03")] }, rows: { player_transfers: [{ id: "t", source: "apifootball", external_id: "9:2027-01-10:2:3", player_external_id: "9", transfer_date: "2027-01-10" }] } });
    expect((await test.run()).note).toBeNull();
    expect(test.me().club_id).toBe("k3");
    expect(test.db.rows("player_transfers")).toHaveLength(2);
  });
  it("fiche verrouillée par la rédaction : jamais modifiée ; panne : le passage continue", async () => {
    const test = setup({ player: { locked: true }, teams: { 1: [move("1", "3", "2027-01-10")] } });
    await test.run();
    expect(test.me().club_id).toBe("k1");
    test.provider.fetchTeamTransfers = async () => { throw new Error("délai dépassé"); };
    expect((await test.run()).note).toBe("mercato interrompu (délai dépassé)");
  });
  it("hors mercato : aucun appel", async () => {
    const test = setup({ players: { 9: [move("1", "3", "2027-01-10")] } });
    expect(await test.run(null, new Date("2027-03-15T12:00:00Z"))).toEqual({ state: null, note: null });
    expect(test.calls).toEqual([]);
  });
});

it("club sans pays : complété, ou marqué pour ne pas être redemandé chaque jour", async () => {
  const known = setup({ details: { 4: { name: "Club 4", country: "England" } } });
  expect(await fillClubCountry(known.db, known.provider, {}, NOW)).toBe("pays de Club 4 : England");
  expect(known.db.rows("clubs").find((row) => row.id === "k4").ext.country).toBe("England");
  const unknown = setup();
  await fillClubCountry(unknown.db, unknown.provider, {}, NOW);
  expect(unknown.db.rows("clubs").find((row) => row.id === "k4").ext).toEqual({ country_checked_at: NOW.toISOString() });
});

describe("listes à contrôler (SQL)", () => {
  let db;
  const uuid = (value) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table clubs(id uuid primary key,source text default 'apifootball',external_id text,name text,logo_url text,locked boolean default false,team_type text,ext jsonb default '{}');
      create table players(id uuid primary key,source text default 'apifootball',external_id text,name text,club_id uuid,nationality text,birth_date date,active boolean default true,locked boolean default false,duplicate_of uuid,ext jsonb default '{}');
      insert into clubs(id,external_id,name,ext) values('${uuid(1)}','1','Belge','{"country":"Belgium"}'),('${uuid(2)}','2','Anglais','{"country":"England"}'),('${uuid(3)}','3','Sans pays','{}'),('${uuid(4)}','4','Demandé','{"country_checked_at":"${new Date().toISOString()}"}');
      insert into players(id,external_id,name,club_id,nationality,ext,duplicate_of) values
        ('${uuid(11)}','11','En Belgique','${uuid(1)}','Belgium','{}',null),('${uuid(12)}','12','Jamais contrôlé','${uuid(2)}','Belgium','{}',null),
        ('${uuid(13)}','13','Contrôlé hier','${uuid(2)}','Belgium','{"transfers_checked_at":"${new Date(Date.now() - 24 * 3600000).toISOString()}"}',null),
        ('${uuid(14)}','14','Contrôlé avant','${uuid(3)}','Belgium','{"transfers_checked_at":"2026-01-01T00:00:00Z"}',null),
        ('${uuid(15)}','15','Étranger','${uuid(2)}','France','{}',null),('${uuid(16)}','16','Doublon','${uuid(2)}','Belgium','{}','${uuid(12)}'),('${uuid(17)}','17','Ailleurs','${uuid(4)}','Belgium','{"transfers_checked_at":"${new Date().toISOString()}"}',null);`);
    await db.exec("begin;" + await readFile(new URL("../../supabase/migrations/20261223080000_transfer_watch.sql", import.meta.url), "utf8") + "commit;");
  });
  afterAll(async () => { await db?.close(); });
  it("Belges de l'étranger, du plus ancien contrôle au plus récent, sans les doublons", async () => {
    expect((await db.query("select name from players_to_check_transfers(10)")).rows.map((row) => row.name)).toEqual(["Jamais contrôlé", "Contrôlé avant"]);
    expect((await db.query("select name from clubs_without_country(5)")).rows.map((row) => row.name)).toEqual(["Sans pays"]);
    expect((await db.query("select has_function_privilege('anon','players_to_check_transfers(integer,integer)','execute') ok")).rows[0].ok).toBe(false);
  });
});
