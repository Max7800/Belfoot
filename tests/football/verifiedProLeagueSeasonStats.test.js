import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const key = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [league, otherLeague, season, otherSeason, home, away, player, teammate, manual, line, locked, unrelated] =
  Array.from({ length: 12 }, (_, i) => key(i + 1));
const [first, second, live, untrusted, foreign] = Array.from({ length: 5 }, (_, i) => key(20 + i));
let db;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create table competitions(id uuid primary key, provider text, external_id text);
    create table seasons(id uuid primary key, competition_id uuid);
    create table players(id uuid primary key, source text, external_id text);
    create table matches(id uuid primary key, season_id uuid, competition_id uuid, status text,
      home_club_id uuid, away_club_id uuid, home_score integer, away_score integer,
      player_stats_synced_at timestamptz, lineups_synced_at timestamptz, events_synced_at timestamptz,
      source text default 'apifootball', external_id text default gen_random_uuid()::text);
    create table match_player_stats(match_id uuid, club_id uuid, player_id uuid,
      source text, player_external_id text, player_name text, starter boolean, minutes integer, goals integer);
    create table match_events(match_id uuid, club_id uuid, player_id uuid, source text, player_name text, type text, detail text,
      id uuid primary key default gen_random_uuid(), minute integer, assist_name text);
    create table match_lineups(match_id uuid, club_id uuid, source text, ext jsonb);
    create table player_season_stats(id uuid primary key, player_id uuid, club_id uuid,
      season_id uuid, competition_id uuid, source text, appearances integer, goals integer,
      assists integer, locked boolean, synced_at timestamptz, ext jsonb not null default '{}'::jsonb);
    grant select on competitions,seasons,players,matches,match_player_stats,match_events,player_season_stats to service_role;
    grant select on match_lineups to service_role;
    grant update on player_season_stats,matches to service_role;
    grant insert,update,delete on match_events to service_role;
    insert into competitions values ('${league}','apifootball','144'), ('${otherLeague}','apifootball','145');
    insert into seasons values ('${season}','${league}'), ('${otherSeason}','${otherLeague}');
    insert into players values ('${player}','apifootball','20'), ('${teammate}','apifootball','21'), ('${manual}','apifootball','22');
    insert into matches values
      ('${first}','${season}','${league}','finished','${home}','${away}',1,0,now(),now(),now()),
      ('${second}','${season}','${league}','finished','${home}','${away}',2,0,now(),null,now()),
      ('${live}','${season}','${league}','live','${home}','${away}',1,0,now(),now(),now()),
      ('${untrusted}','${season}','${league}','finished','${home}','${away}',1,0,null,now(),now()),
      ('${foreign}','${otherSeason}','${otherLeague}','finished','${home}','${away}',1,0,now(),now(),now());
    insert into match_player_stats values
      ('${first}','${home}','${player}','apifootball','20','N. Bassette',true,68,1),
      ('${second}','${home}','${player}','apifootball','20','N. Bassette',false,61,1),
      ('${second}','${home}','${teammate}','apifootball','21','N. Bassette',true,0,1),
      ('${first}','${home}','${manual}','apifootball','22','Autre joueur',false,20,0),
      ('${live}','${home}','${player}','apifootball','20','N. Bassette',true,22,1),
      ('${untrusted}','${home}','${player}','apifootball','20','N. Bassette',true,90,1),
      ('${foreign}','${home}','${player}','apifootball','20','N. Bassette',true,90,1);
    insert into match_events values
      ('${first}','${home}',null,'apifootball',' N. Bassette ','goal','Normal Goal'),
      ('${first}','${home}','${player}','apifootball','N. Bassette','goal','Missed Penalty'),
      ('${second}','${home}',null,'apifootball','N. Bassette','goal','Penalty'),
      ('${second}','${away}','${teammate}','apifootball','N. Bassette','goal','Own Goal');
    insert into player_season_stats values
      ('${line}','${player}','${home}','${season}','${league}','apifootball',1,0,3,false,'2026-12-14'),
      ('${locked}','${manual}','${home}','${season}','${league}','apifootball',0,0,0,true,'2026-12-14'),
      ('${unrelated}','${player}','${home}','${otherSeason}','${otherLeague}','apifootball',0,0,0,false,'2026-12-14');
  `);
  const migration = new URL("../../supabase/migrations/20261217162111_verified_pro_league_season_stats.sql", import.meta.url);
  await db.exec(await readFile(migration, "utf8"));
  const eventMigration = new URL("../../supabase/migrations/20261217165810_preserve_match_event_player_ids.sql", import.meta.url);
  await db.exec(await readFile(eventMigration, "utf8"));
}, 15000);
afterAll(async () => { await db?.close(); });

it("corrige seulement les minima confirmés et protège une nouvelle synchronisation", async () => {
  const stat = async (id) => (await db.query("select appearances, goals, assists, synced_at::date::text synced from player_season_stats where id=$1", [id])).rows[0];
  const refresh = (id = season) => db.query("select public.reconcile_pro_league_season_stats($1) as updated", [id]);
  await db.exec("set role anon");
  await expect(refresh()).rejects.toThrow(/permission denied/);
  await db.exec("reset role; set role service_role;");
  expect((await refresh()).rows).toEqual([{ updated: 1 }]);
  expect(await stat(line)).toEqual({ appearances: 2, goals: 1, assists: 3, synced: "2026-12-14" });
  expect((await db.query("select ext->'before_match_stat_floor' as before from player_season_stats where id=$1", [line])).rows[0].before)
    .toMatchObject({ appearances: 1, goals: 0 });
  expect(await stat(locked)).toMatchObject({ appearances: 0, goals: 0 });
  expect(await stat(unrelated)).toMatchObject({ appearances: 0, goals: 0 });
  expect((await refresh(otherSeason)).rows).toEqual([{ updated: 0 }]);
  expect((await refresh()).rows).toEqual([{ updated: 0 }]);
  await db.query("update player_season_stats set appearances=1, goals=0 where id=$1", [line]);
  expect(await stat(line)).toMatchObject({ appearances: 2, goals: 1 });
  await db.query("update player_season_stats set appearances=4, goals=3 where id=$1", [line]);
  expect(await stat(line)).toMatchObject({ appearances: 4, goals: 3 });
  await db.query("update player_season_stats set club_id=$2, appearances=0, goals=0 where id=$1", [line, away]);
  expect(await stat(line)).toMatchObject({ appearances: 0, goals: 0 });
});

it("conserve les identifiants fournisseur et relie les anciens buts avec preuve par club et match", async () => {
  await db.exec(`
    reset role;
    insert into match_lineups values
      ('${first}','${home}','apifootball',
        '{"startXI":[{"player":{"id":20,"name":"Nom du fournisseur"}},{"player":{"id":20,"name":"Homonyme"}}],
          "substitutes":[{"player":{"id":21,"name":"Homonyme"}}]}');
    set role service_role;
  `);
  const events = [
    { minute: 10, type: "goal", detail: "Normal Goal", club_id: home, player_name: "Nom du fournisseur" },
    { minute: 15, type: "goal", detail: "Normal Goal", club_id: home, player_name: "Homonyme" },
    { minute: 30, type: "goal", detail: "Normal Goal", club_id: home, provider_player_id: "21", provider_assist_id: "20" },
    { minute: 40, type: "goal", detail: "Normal Goal", club_id: away, player_name: "Nom du fournisseur" },
  ];
  await db.query("select public.replace_provider_match_events($1, 'apifootball', $2::jsonb)", [first, JSON.stringify(events)]);
  await db.query("select public.replace_provider_match_events($1, 'apifootball', $2::jsonb)", [foreign, JSON.stringify(events.slice(2, 3))]);
  await db.query("select public.reconcile_pro_league_season_stats($1)", [season]);
  const linked = await db.query(
    "select minute, player_id, provider_player_id, provider_assist_id from match_events where match_id=$1 order by minute", [first]
  );
  expect(linked.rows).toEqual([
    { minute: 10, player_id: player, provider_player_id: "20", provider_assist_id: null },
    { minute: 15, player_id: null, provider_player_id: null, provider_assist_id: null },
    { minute: 30, player_id: teammate, provider_player_id: "21", provider_assist_id: "20" },
    { minute: 40, player_id: null, provider_player_id: null, provider_assist_id: null },
  ]);
  expect((await db.query("select player_id from match_events where match_id=$1", [foreign])).rows).toEqual([{ player_id: null }]);
});
