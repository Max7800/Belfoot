import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { dataHealthReport, HEALTH_CHECKS } from "@/lib/dataHealth";

// Clubs et joueurs fictifs. Dates relatives : la saison sportive commence en juillet.
const id = (value) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const now = new Date(); const year = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
let db; let report;
beforeAll(async () => {
  db = new PGlite();
  const cover = (players) => JSON.stringify({ coverage: { fixtures: { lineups: true, statistics_players: players } } });
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table competitions(id uuid primary key,name text,provider text default 'apifootball',public_visible boolean default true,ext jsonb default '{}');
    create table clubs(id uuid primary key,name text,team_type text default 'first_team',parent_club_id uuid,ext jsonb default '{"country":"Belgium"}');
    create table players(id uuid primary key,name text,birth_date date,club_id uuid,nationality text default 'Belgium',active boolean default true,duplicate_of uuid);
    create table player_team_seasons(player_id uuid,club_id uuid,season_start_year integer,active boolean default true,is_primary boolean default true);
    create table matches(id uuid primary key,external_id text default '1',competition_id uuid,home_club_id uuid,away_club_id uuid,kickoff timestamptz,status text default 'finished',lineups_synced_at timestamptz,player_stats_synced_at timestamptz,ext jsonb default '{}');
    create table match_lineups(match_id uuid);
    insert into competitions(id,name,ext,public_visible) values('${id(1)}','Championnat','${cover(true)}',true),('${id(2)}','Coupe','${cover(false)}',true),('${id(3)}','Masquée','${cover(true)}',false);
    insert into clubs(id,name) values('${id(11)}','Nord'),('${id(12)}','Sud'),('${id(13)}','Nord II'); insert into clubs(id,name,ext) values('${id(14)}','Ailleurs','{}');
    insert into matches(id,competition_id,home_club_id,away_club_id,kickoff,status,lineups_synced_at,player_stats_synced_at) values
      ('${id(21)}','${id(1)}','${id(11)}','${id(12)}',now()-interval '5 hours','live',null,null),
      ('${id(22)}','${id(1)}','${id(12)}','${id(11)}',now()-interval '2 days','scheduled',null,null),
      ('${id(23)}','${id(1)}','${id(11)}','${id(12)}',now()-interval '3 days','finished',now(),now()),
      ('${id(24)}','${id(1)}','${id(12)}','${id(11)}',now()-interval '4 days','finished',now(),null),
      ('${id(25)}','${id(2)}','${id(11)}','${id(12)}',now()-interval '5 days','finished',now(),null),
      ('${id(26)}','${id(3)}','${id(11)}','${id(12)}',now()-interval '6 days','live',now(),null),
      ('${id(27)}','${id(2)}','${id(12)}','${id(11)}',now()-interval '3 hours','finished',now(),null);
    insert into match_lineups values('${id(23)}'),('${id(24)}');
    insert into players(id,name,birth_date,club_id) values('${id(31)}','A. Deux',null,'${id(12)}'),('${id(32)}','B. Réserve','2006-01-01','${id(11)}'),('${id(33)}','C. Pareil','2005-05-05','${id(11)}'),('${id(34)}','Claude Pareil','2005-05-05','${id(11)}'),('${id(35)}','D. Perdu','2004-04-04',null),('${id(36)}','E. Inconnu','2003-03-03','${id(14)}');
    insert into player_team_seasons(player_id,club_id,season_start_year) values('${id(31)}','${id(11)}',${year}),('${id(31)}','${id(12)}',${year}),('${id(32)}','${id(11)}',${year}),('${id(32)}','${id(13)}',${year});`);
  await db.exec("begin;" + await readFile(new URL("../../supabase/migrations/20261223090000_data_health.sql", import.meta.url), "utf8") + "commit;");
  report = Object.fromEntries(dataHealthReport((await db.query("select * from data_health()")).rows).map((check) => [check.key, check]));
});
afterAll(async () => { await db?.close(); });

it("chaque anomalie visible est comptée, une compétition masquée jamais", () => {
  expect(Object.fromEntries(Object.entries(report).map(([key, { total }]) => [key, total]))).toEqual({ live_stuck: 1, overdue: 1, no_stats: 1, two_clubs: 1, twins: 1, no_lineups: 1, club_country: 1, no_club: 1 });
  expect(report.two_clubs.examples).toEqual(["A. Deux : Nord et Sud"]);
  expect(report.twins.examples).toEqual(["C. Pareil et Claude Pareil"]);
  expect(report.no_stats.examples[0]).toMatch(/^Sud – Nord, Championnat, \d\d\/\d\d$/);
});
it("composition vide relue ; match du jour, composition connue : non", async () => {
  expect((await db.query("select match_id from matches_without_lineups(100)")).rows.map((row) => row.match_id)).toEqual([id(25)]);
  expect((await db.query("select has_function_privilege('anon','data_health()','execute') ok")).rows[0].ok).toBe(false);
});
it("rien à signaler : zéros, base muette : contrôle indisponible", () => {
  expect(dataHealthReport([]).every((check) => check.total === 0)).toBe(true);
  expect(dataHealthReport([])).toHaveLength(HEALTH_CHECKS.length);
  expect(dataHealthReport(null)).toBeNull();
});
