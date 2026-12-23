import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

let db;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon;
    create table match_player_stats(id uuid default gen_random_uuid(),match_id uuid,player_id uuid,club_id uuid,starter boolean,minutes int,goals int,assists int,yellow int,red int,rating numeric,grid text,synced_at timestamptz,ext jsonb,identity_superseded_by uuid);
    create table player_season_stats(id uuid default gen_random_uuid(),player_id uuid,club_id uuid,competition_id uuid,season_id uuid,season text,appearances int,lineups int,minutes int,goals int,assists int,yellow int,red int,rating numeric,source text,locked boolean,ext jsonb,identity_superseded_by uuid);
    create table player_team_seasons(id uuid default gen_random_uuid(),player_id uuid,club_id uuid,season_start_year int,active boolean,is_primary boolean,joined_at date,created_at timestamptz,updated_at timestamptz,ext jsonb);
    create index match_player_stats_player on match_player_stats(player_id,match_id);
    create index player_team_seasons_player_season on player_team_seasons(player_id,season_start_year desc);
    insert into match_player_stats(match_id,player_id,minutes,ext) select md5('m'||g)::uuid,md5((g%600)::text)::uuid,90,jsonb_build_object('a',repeat(md5(g::text),25)) from generate_series(1,6000) g;
    insert into player_season_stats(player_id,competition_id,season,minutes,ext) select md5((g%600)::text)::uuid,md5('c'||g)::uuid,'2026',90,jsonb_build_object('a',repeat(md5(g::text),25)) from generate_series(1,4000) g;
    insert into player_team_seasons(player_id,season_start_year,ext) select md5((g%600)::text)::uuid,2026,jsonb_build_object('a',repeat('x',150)) from generate_series(1,6000) g;
    alter table match_player_stats enable row level security; create policy lire on match_player_stats for select using(true); create policy garde on match_player_stats as restrictive for select using(identity_superseded_by is null);
    alter table player_season_stats enable row level security; create policy lire on player_season_stats for select using(true); create policy garde on player_season_stats as restrictive for select using(identity_superseded_by is null);
    alter table player_team_seasons enable row level security; create policy lire on player_team_seasons for select using(true);
    grant select on all tables in schema public to anon;`);
  await db.exec("begin;" + await readFile(new URL("../../supabase/migrations/20261223070000_covering_player_indexes.sql", import.meta.url), "utf8") + "commit;");
  await db.query("vacuum analyze");
  await db.query("set role anon");
}, 60000);
afterAll(async () => { await db?.close(); });

const players = "array[md5('1')::uuid,md5('2')::uuid,md5('3')::uuid]";
it.each([
  ["match_player_stats", "id,player_id,match_id,club_id,starter,minutes,goals,assists,yellow,red,rating,grid,synced_at", 30],
  ["player_season_stats", "id,player_id,club_id,competition_id,season_id,season,appearances,lineups,minutes,goals,assists,yellow,red,rating,source,locked", 21],
  ["player_team_seasons", "id,player_id,club_id,season_start_year,active,is_primary,joined_at,created_at,updated_at", 30],
])("%s : un visiteur lit ces joueurs dans l'index seul", async (table, columns, count) => {
  const query = `select ${columns} from ${table} where player_id = any(${players})`;
  const plan = (await db.query(`explain ${query}`)).rows.map((row) => row["QUERY PLAN"]).join("\n");
  expect(plan).toContain(`Index Only Scan using ${table}_player_read`);
  expect((await db.query(query)).rows).toHaveLength(count);
});
