import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

export const readMigration = (name) => readFile(new URL("../../supabase/migrations/" + name + ".sql", import.meta.url), "utf8");

// Base isolée avec les seules tables lues par les cumuls de fin de match.
export async function createProjectionDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table players(id uuid primary key, source text, external_id text, tracked boolean, active boolean, nationality text, country text);
    create table clubs(id uuid primary key, source text, external_id text);
    create table competitions(id uuid primary key,provider text,external_id text,name text,competition_type text,competition_scope text,public_visible boolean default false);
    create table seasons(id uuid primary key,competition_id uuid,label text default '2026-2027');
    create table matches(id uuid primary key,competition_id uuid,season_id uuid,status text,source text default 'apifootball',external_id text,kickoff timestamptz default now(),home_club_id uuid,away_club_id uuid,home_score integer,away_score integer,ext jsonb not null default '{}',player_stats_synced_at timestamptz default now(),lineups_synced_at timestamptz default now(),events_synced_at timestamptz default now());
    create table match_player_stats(id uuid primary key default gen_random_uuid(),match_id uuid,competition_id uuid,club_id uuid,player_id uuid,player_external_id text,source text default 'apifootball',identity_superseded_by uuid,minutes integer,starter boolean,goals integer default 0,assists integer default 0,yellow integer default 0,red integer default 0,rating numeric,goals_conceded integer,position text,verified_goal_source text,verified_goals integer not null default 0,verified_assist_source text,verified_assists integer not null default 0,locked boolean,ext jsonb,synced_at timestamptz default now());
    create table match_events(match_id uuid,club_id uuid,player_id uuid,provider_player_id text,provider_assist_id text,source text default 'apifootball',type text,detail text);
    create table player_season_stats(id uuid primary key,player_id uuid,club_id uuid,competition_id uuid,season_id uuid,season text,source text default 'apifootball',locked boolean,identity_superseded_by uuid,appearances integer,lineups integer,minutes integer,goals integer,assists integer,yellow integer,red integer,rating numeric);
  `);
  for (const name of ["20261220230545_final_match_season_floors_shadow", "20261221002639_optimize_final_match_season_floors", "20261221004241_final_match_season_queue_shadow",
    "20261221010543_extend_final_match_season_scope", "20261219095319_public_player_season_stats_cup_sheets", "20261221083742_publish_verified_final_season_projections",
    "20261221084409_optimize_final_season_projection_proof"]) await db.exec(await readMigration(name));
  return db;
}
