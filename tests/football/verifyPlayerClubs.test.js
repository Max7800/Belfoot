import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rankTeams, verifyPlayerClubs } from "@/modules/football/verifyPlayerClubs";
import { clubConfirmed } from "@/lib/playerCareer";
import { createFakeSupabase } from "../helpers/fakeSupabase";

const NOW = new Date("2026-12-23T12:00:00Z");
const player = { id: "p", name: "Joueur Vendu", external_id: "9", club_id: "ancien", locked: false, country: "Belgium", competition: "Pro League", ext: { birth: { country: "Belgium" } } };
const team = (external_id, name) => ({ external_id, name, logo_url: null });
function setup(teams, details = {}) {
  const calls = [];
  const db = createFakeSupabase({ players: [{ ...player, source: "apifootball" }], player_team_seasons: [],
    clubs: [{ id: "ancien", source: "apifootball", external_id: "1", name: "Ancien Club", team_type: "first_team", locked: false, ext: { country: "Belgium" } }, { id: "u21", source: "apifootball", external_id: "50", name: "Belgique U21", team_type: "national", locked: false, ext: {} }] },
  { rpc: { players_to_verify: async () => ({ data: [player], error: null }) } });
  return { db, calls, provider: { async fetchPlayerTeams() { calls.push("inscrit"); return teams; }, async fetchClubById(id) { calls.push(`club ${id}`); return details[id] || null; } } };
}

describe("club d'un joueur sans preuve cette saison", () => {
  it("parti ailleurs : nouveau club créé avec son pays, affectation de la saison, ancien championnat retiré", async () => {
    const { db, calls, provider } = setup([team("50", "Belgium U21"), team("56", "Brentford U21"), team("55", "Brentford")], { 55: { national: false, country: "England" } });
    expect(await verifyPlayerClubs(db, provider, {}, { now: NOW })).toBe("clubs vérifiés : 1 (Joueur Vendu : Brentford)");
    const club = db.rows("clubs").find((row) => row.external_id === "55");
    expect(club.ext).toMatchObject({ country: "England" });
    expect(db.rows("players")[0]).toMatchObject({ club_id: club.id, country: "England", competition: null, ext: { birth: { country: "Belgium" }, club_check: { result: "moved" } } });
    expect(db.rows("player_team_seasons")).toHaveLength(1);
    expect(db.rows("player_team_seasons")[0]).toMatchObject({ club_id: club.id, season: "2026-2027", active: true, is_primary: true });
    expect(calls).toEqual(["inscrit", "club 55"]);
  });
  it("toujours là : confirmé en un seul appel ; réponse vide ou sélection seule : rien n'est inventé", async () => {
    const same = setup([team("1", "Ancien Club")]);
    await verifyPlayerClubs(same.db, same.provider, {}, { now: NOW });
    expect(same.calls).toEqual(["inscrit"]);
    expect(same.db.rows("players")[0]).toMatchObject({ club_id: "ancien", competition: "Pro League", ext: { club_check: { result: "confirmed" } } });
    for (const teams of [[], [team("50", "Belgium U21")], [team("77", "Belgium U19")]]) {
      const none = setup(teams, { 77: { national: true, country: "Belgium" } });
      await verifyPlayerClubs(none.db, none.provider, {}, { now: NOW });
      expect(none.db.rows("players")[0]).toMatchObject({ club_id: "ancien", ext: { club_check: { result: "none" } } });
      expect(none.db.rows("player_team_seasons")).toHaveLength(0);
    }
  });
  it("appel en échec : le joueur reste à vérifier", async () => {
    const { db } = setup([]);
    expect(await verifyPlayerClubs(db, { async fetchPlayerTeams() { throw new Error("délai dépassé"); } }, {}, { now: NOW })).toMatch(/clubs vérifiés : 0, arrêt sur Joueur Vendu/);
    expect(db.rows("players")[0].ext.club_check).toBeUndefined();
  });
  it("garde le club connu, puis l'équipe première", () => {
    const clubs = new Map([["1", { id: "ancien", name: "Ancien Club", team_type: "first_team" }]]);
    expect(rankTeams([team("2", "Autre"), team("1", "Ancien Club"), team("3", "Jong Autre")], clubs, "ancien").map(({ team: { name } }) => name)).toEqual(["Ancien Club", "Autre", "Jong Autre"]);
  });
});

it("la fiche n'affirme le club actuel qu'avec une preuve de cette saison", () => {
  const check = (extra) => clubConfirmed({ player: {}, currentClubId: "c", now: NOW, ...extra });
  expect(check({ memberships: [{ club_id: "c", season: "2025" }] })).toBe(false);
  expect(check({ memberships: [{ club_id: "c", season: "2026-2027" }] })).toBe(true);
  expect(check({ lastMatch: { club_id: "c", kickoff: Date.parse("2026-08-02") } })).toBe(true);
  expect(check({ lastMatch: { club_id: "c", kickoff: Date.parse("2026-05-02") } })).toBe(false);
  expect(check({ player: { ext: { league_stats: { club_id: "c", season: "2026-2027" } } } })).toBe(true);
});

describe("liste des joueurs à vérifier", () => {
  let db;
  const uuid = (value) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table clubs(id uuid primary key,team_type text); create table matches(id uuid primary key,kickoff timestamptz);
      create table players(id uuid primary key default gen_random_uuid(),name text,external_id text default '1',source text default 'apifootball',active boolean default true,locked boolean default false,tracked boolean default false,nationality text default 'Belgium',birth_date date default '2000-01-01',club_id uuid,ext jsonb default '{}');
      create table player_team_seasons(player_id uuid,club_id uuid,season_start_year integer,ext jsonb default '{}'); create table match_player_stats(player_id uuid,club_id uuid,match_id uuid);
      insert into clubs values('${uuid(1)}','first_team'),('${uuid(2)}','national'); insert into matches values('${uuid(3)}',now());
      insert into players(id,name) values('${uuid(11)}','A joué'),('${uuid(12)}','Effectif'),('${uuid(13)}','Ancien effectif'),('${uuid(14)}','Sélection seule'),('${uuid(15)}','Vérifié il y a un mois');
      insert into players(name,birth_date) values('Jeune',now()::date-interval '19 years'); insert into players(name,nationality) values('Français','France'); insert into players(name,birth_date) values('Retraité','1980-01-01');
      insert into players(name,ext) values('Vérifié hier',jsonb_build_object('club_check',jsonb_build_object('at',now()-interval '1 day'))),('Bilan',jsonb_build_object('league_stats',jsonb_build_object('season',(extract(year from now()-interval '6 months'))::int||'-x')));
      insert into match_player_stats values('${uuid(11)}','${uuid(1)}','${uuid(3)}'),('${uuid(14)}','${uuid(2)}','${uuid(3)}');
      insert into player_team_seasons values('${uuid(12)}','${uuid(1)}',extract(year from now()-interval '6 months')::int,'{}'),('${uuid(13)}','${uuid(1)}',2020,'{}'),('${uuid(15)}','${uuid(1)}',extract(year from now()-interval '6 months')::int,'{"club_check":"oui"}');
      update players set ext=jsonb_build_object('club_check',jsonb_build_object('at',now()-interval '40 days')) where id='${uuid(15)}';`);
    await db.exec("begin;" + await readFile(new URL("../../supabase/migrations/20261223030000_players_to_verify.sql", import.meta.url), "utf8") + "commit;");
  });
  afterAll(async () => { await db?.close(); });
  it("jeunes d'abord ; ni joueur prouvé cette saison, ni étranger, ni ancien, ni vérifié récemment", async () => {
    const names = (await db.query("select name from players_to_verify(20)")).rows.map(({ name }) => name);
    expect(names[0]).toBe("Jeune");
    expect(names.slice(1).sort()).toEqual(["Ancien effectif", "Sélection seule", "Vérifié il y a un mois"]);
    expect((await db.query("select has_function_privilege('anon','players_to_verify(integer)','execute') as ok")).rows[0].ok).toBe(false);
  });
});
