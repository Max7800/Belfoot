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
    alter table competitions add column competition_type text default 'league'; alter table players add column tracked boolean default true;
    create table player_season_stats(id uuid primary key,player_id uuid,competition_id uuid,season text,source text default 'apifootball',appearances integer,lineups integer,minutes integer,goals integer,assists integer,rating numeric,locked boolean default false);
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
  // L'ancienne saison est la copie ; gardien à matchs complets : vraie répétition si la note
  // diffère ; ligne verrouillée : contrôlée à la main ; coupe : traitée ailleurs.
  await db.exec(`insert into player_season_stats(id,player_id,competition_id,season,appearances,lineups,minutes,goals,assists,rating,locked) values
    ('${id(51)}','${id(31)}','${id(1)}','2023',35,29,2097,4,4,7.1,false),('${id(52)}','${id(31)}','${id(1)}','2024',35,29,2097,4,4,7.1,false),
    ('${id(53)}','${id(32)}','${id(1)}','2023-2024',38,38,3420,0,0,7.18,false),('${id(54)}','${id(32)}','${id(1)}','2024',38,38,3420,0,0,7.09,false),
    ('${id(55)}','${id(33)}','${id(1)}','2023',20,20,1500,1,0,6.5,true),('${id(56)}','${id(33)}','${id(1)}','2024',20,20,1500,1,0,6.5,false),
    ('${id(57)}','${id(34)}','${id(1)}','2023',2,2,150,0,0,6.5,false),('${id(58)}','${id(34)}','${id(1)}','2024',2,2,150,0,0,6.5,false),
    ('${id(59)}','${id(31)}','${id(2)}','2023',3,1,90,0,0,6.1,false)`);
  await db.exec("begin;" + await readFile(new URL("../../supabase/migrations/20261231010000_copied_seasons.sql", import.meta.url), "utf8") + "commit;");
  // Autre championnat la saison suivante : même règle que la fiche.
  await db.exec(`insert into competitions(id,name,competition_type) values ('${id(91)}','Autre championnat','league'),('${id(92)}','Matchs amicaux de clubs','league');
    insert into player_season_stats(id,player_id,competition_id,season,appearances,lineups,minutes,goals,assists,rating,locked) values
    ('${id(61)}','${id(34)}','${id(1)}','2021',34,5,428,0,0,6.9,false),('${id(62)}','${id(34)}','${id(91)}','2022',34,5,428,0,0,6.9,false),
    ('${id(63)}','${id(33)}','${id(1)}','2021',12,5,428,0,0,6.9,false),('${id(64)}','${id(33)}','${id(92)}','2022',12,5,428,0,0,6.9,false)`);
  expect((await db.query("select stat_id from copied_season_rows(500)")).rows).toHaveLength(1);
  await db.exec("begin;" + await readFile(new URL("../../supabase/migrations/20261231130000_copied_seasons_other_league.sql", import.meta.url), "utf8") + "commit;");
  report = Object.fromEntries(dataHealthReport((await db.query("select * from data_health()")).rows).map((check) => [check.key, check]));
});
afterAll(async () => { await db?.close(); });

it("chaque anomalie visible est comptée, une compétition masquée jamais", () => {
  expect(Object.fromEntries(Object.entries(report).map(([key, { total }]) => [key, total]))).toEqual({ live_stuck: 1, overdue: 1, no_stats: 1, two_clubs: 1, twins: 1, no_lineups: 1, club_country: 1, no_club: 1, copied_season: 2 });
  expect(report.two_clubs.examples).toEqual(["A. Deux : Nord et Sud"]);
  expect(report.twins.examples).toEqual(["C. Pareil et Claude Pareil"]);
  expect(report.no_stats.examples[0]).toMatch(/^Sud – Nord, Championnat, \d\d\/\d\d$/);
});
it("saison copiée : l'ancienne seule, une fois redemandée elle sort de la file, sauvegarde faite", async () => {
  expect(report.copied_season.examples).toEqual(["A. Deux : Championnat 2023-2024", "Claude Pareil : Championnat 2021-2022"]);
  const rows = async (unchecked) => (await db.query("select stat_id,season,copied_from from copied_season_rows(500,$1)", [unchecked])).rows;
  expect(await rows(true)).toEqual([{ stat_id: id(51), season: 2023, copied_from: 2024 }, { stat_id: id(61), season: 2021, copied_from: 2022 }]);
  await db.exec(`insert into season_rechecks(player_id,season,corrected) values('${id(31)}',2023,false)`);
  expect(await rows(true)).toHaveLength(1);
  expect(await rows(false)).toHaveLength(2);
  expect((await db.query("select id from belfoot_backup.copied_seasons_20261231 order by id")).rows.map((row) => row.id)).toEqual([id(51), id(59)]);
  expect((await db.query("select has_function_privilege('anon','copied_season_rows(integer,boolean)','execute') a, has_table_privilege('anon','season_rechecks','select') b")).rows[0]).toEqual({ a: false, b: false });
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
