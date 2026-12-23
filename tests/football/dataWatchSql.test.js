import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const uuid = (value) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const [be, abroad, home, away, france] = [1, 2, 3, 4, 5].map(uuid);
let db;
const lineup = (starters, subs = []) => JSON.stringify({ startXI: starters.map((player) => ({ player })), substitutes: subs.map((player) => ({ player })) });
const missing = async () => (await db.query("select player,started,competition from unrecorded_match_players(30) order by player")).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create table competitions(id uuid primary key,name text,provider text,external_id text);
    create table clubs(id uuid primary key,name text,team_type text,ext jsonb);
    create table players(id uuid primary key default gen_random_uuid(),name text,source text default 'apifootball',external_id text,nationality text,tracked boolean default false,active boolean default true,locked boolean default false,club_id uuid,national_team_id uuid);
    create table matches(id uuid primary key,source text default 'apifootball',competition_id uuid,status text default 'finished',kickoff timestamptz default now()-interval '3 days',player_stats_synced_at timestamptz default now());
    create table match_lineups(match_id uuid,club_id uuid,ext jsonb);
    create table match_events(match_id uuid,club_id uuid,type text,minute integer,assist_name text,provider_assist_id text);
    create table match_player_stats(match_id uuid,club_id uuid,player_external_id text,number integer,minutes integer,identity_superseded_by uuid);
    insert into competitions values('${be}','Challenger','apifootball','145'),('${abroad}','Ligue 2','apifootball','62');
    insert into clubs values('${home}','Club belge','first_team','{"country":"Belgium"}'),('${away}','Club français','first_team','{"country":"France"}'),('${france}','France','national','{}');
    insert into matches(id,competition_id) values('${uuid(10)}','${be}'),('${uuid(11)}','${abroad}'),('${uuid(12)}','${abroad}');`);
  await db.query("insert into match_lineups values($1,$2,$3)", [uuid(10), home, lineup(
    [{ id: 1, name: "Compté Un", number: 1 }, { id: null, name: "Kamiel Oublié", number: 96 }, { id: 700, name: "A. Double", number: 8 }],
    [{ id: 3, name: "Entré Tard", number: 20 }, { id: 4, name: "Jan Entré", number: 21 }, { id: 5, name: "Resté Assis", number: 22 }])]);
  await db.query("insert into match_lineups values($1,$2,$3),($4,$2,$5)", [uuid(11), away, lineup([{ id: 50, name: "Belge Absent", number: 5 }, { id: 51, name: "Français Absent", number: 6 }]), uuid(12), lineup([{ id: 50, name: "Belge Sans Feuille", number: 5 }])]);
  await db.exec(`insert into match_player_stats values('${uuid(10)}','${home}','1',1,90,null),('${uuid(10)}','${home}','999',8,90,null),('${uuid(10)}','${home}','4',21,0,null),('${uuid(11)}','${away}','60',9,90,null);
    insert into match_events values('${uuid(10)}','${home}','sub',89,'E. Tard','3'),('${uuid(10)}','${home}','sub',60,'J. Entré',null);
    insert into players(name,external_id,nationality,tracked,club_id,national_team_id,locked) values('B. Absent','50','Belgium',true,'${away}',null,false),
      ('Nouveau Belge','70','Morocco, Belgium',false,'${away}',null,false),('Belge De France','71','Belgium',false,'${away}','${france}',false),('Au Pays','72','Belgium',false,'${home}',null,false),('Verrouillé','73','Belgium',false,'${away}',null,true),('Français','74','France',false,'${away}',null,false);`);
  await db.exec("begin;" + await readFile(new URL("../../supabase/migrations/20261223020000_data_watch.sql", import.meta.url), "utf8") + "commit;");
});
afterAll(async () => { await db?.close(); });

it("titulaire ou entrant sans minute ; jamais un doublon d'identifiant, un remplaçant assis ou une entrée en toute fin", async () => {
  expect(await missing()).toEqual([
    { player: "Belge Absent", started: true, competition: "Ligue 2" },
    { player: "Jan Entré", started: false, competition: "Challenger" },
    { player: "Kamiel Oublié", started: true, competition: "Challenger" },
  ]);
});
it("un mois à la fois : la suite se lit en décalant la fenêtre", async () => {
  const count = async (days, skip) => (await db.query("select count(*)::int as n from unrecorded_match_players($1,$2)", [days, skip])).rows[0].n;
  expect([await count(2, 0), await count(400, 0), await count(30, 2), await count(30, 30)]).toEqual([0, 3, 3, 0]);
});
it("suit les Belges identifiés à l'étranger, sauf fiche verrouillée ou autre équipe nationale", async () => {
  expect((await db.query("select track_identified_belgians() as n")).rows[0].n).toBe(1);
  expect((await db.query("select name from players where tracked order by name")).rows.map(({ name }) => name)).toEqual(["B. Absent", "Nouveau Belge"]);
  expect((await db.query("select track_identified_belgians() as n")).rows[0].n).toBe(0);
});
it("contrôles réservés au serveur ; bilans lisibles par tous, écrits par le serveur seul", async () => {
  const can = async (sql) => (await db.query(`select ${sql} as ok`)).rows[0].ok;
  expect(await can("has_function_privilege('anon','unrecorded_match_players(integer,integer)','execute')")).toBe(false);
  expect(await can("has_function_privilege('authenticated','track_identified_belgians()','execute')")).toBe(false);
  expect(await can("has_table_privilege('anon','league_player_totals','select')")).toBe(true);
  expect(await can("has_table_privilege('authenticated','league_player_totals','insert')")).toBe(false);
});
