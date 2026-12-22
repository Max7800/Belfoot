import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const id = (n) => "f0000000-0000-4000-8000-" + String(n).padStart(12, "0");
const [club, other, league, cup, season, cupSeason, scorer, later, idle] = Array.from({ length: 9 }, (_, i) => id(i + 1));
const migration = await readFile(new URL("../../supabase/migrations/20261222131954_belgian_league_since_scan.sql", import.meta.url), "utf8");
let db;
let sequence = 100;
const league_stats = async (player) => (await db.query("select ext->'league_stats' as l from players where id=$1", [player])).rows[0].l;
const refresh = async () => (await db.query("select refresh_belgian_league_since_scan() as n")).rows[0].n;
async function match({ player = scorer, kickoff, competition = league, seasonId = season, status = "finished", clubId = club, minutes = 90, goals = 0, ext = {}, extra = {} }) {
  const matchId = id(sequence++);
  await db.query("insert into matches values($1,'apifootball',$2,$3,$4,$5,$6,$7,$8)", [matchId, competition, seasonId, status, kickoff, club, other, JSON.stringify(ext)]);
  await db.query("insert into match_player_stats(match_id,player_id,club_id,minutes,starter,goals,assists,yellow,red,verified_goal_source,verified_goals) values($1,$2,$3,$4,true,$5,0,0,0,$6,$7)", [matchId, player, clubId, minutes, goals, extra.source || null, extra.verified ?? null]);
  return matchId;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table players(id uuid primary key,source text default 'apifootball',tracked boolean default true,active boolean default true,locked boolean default false,synced_at timestamptz,ext jsonb);
    create table competitions(id uuid primary key,provider text,external_id text); create table seasons(id uuid primary key,label text);
    create table matches(id uuid primary key,source text,competition_id uuid,season_id uuid,status text,kickoff timestamptz,home_club_id uuid,away_club_id uuid,ext jsonb);
    create table match_player_stats(match_id uuid,player_id uuid,club_id uuid,source text default 'apifootball',minutes integer,starter boolean,goals integer,assists integer,yellow integer,red integer,identity_superseded_by uuid,verified_goal_source text,verified_goals integer,verified_assist_source text,verified_assists integer);
    insert into competitions values('${league}','apifootball','39'),('${cup}','apifootball','48');
    insert into seasons values('${season}','2026'),('${cupSeason}','2026');`);
  const stats = (leagueId) => ({ autre: true, league_stats: { season: "2026-2027", league_id: leagueId, club_id: club, appearances: 7, minutes: 331, goals: 0 } });
  // Championnat 39 lu avant le 40 : la fiche « scorer » a été réécrite le 20 par un autre import.
  for (const [player, synced, leagueId] of [[scorer, "2026-12-20T12:00:10Z", "39"], [later, "2026-12-10T02:20:25Z", "40"], [idle, "2026-12-21T19:00:00Z", "98"]]) {
    await db.query("insert into players(id,synced_at,ext) values($1,$2,$3)", [player, synced, JSON.stringify(stats(leagueId))]);
  }
  await match({ kickoff: "2026-12-06T14:00:00Z", goals: 4 }); // déjà dans le relevé
  await match({ kickoff: "2026-12-12T15:00:00Z", minutes: 76, goals: 2 });
  await match({ kickoff: "2026-12-19T12:30:00Z", minutes: 77, goals: 1 });
  await match({ kickoff: "2026-12-15T12:30:00Z", competition: cup, seasonId: cupSeason, goals: 5 }); // coupe
  await match({ kickoff: "2026-12-16T12:30:00Z", status: "live", goals: 5 }); // en cours
  await match({ kickoff: "2026-12-17T12:30:00Z", clubId: other, goals: 5 }); // autre club
  await match({ kickoff: "2026-12-18T12:30:00Z", ext: { status_short: "AWD" }, goals: 5 }); // tapis vert
  await db.exec("begin;" + migration + "commit;");
  // Version allégée : tous les contrôles qui suivent portent sur elle.
  await db.exec("create table job_runs(id uuid,quota_remaining integer,finished_at timestamptz)");
  const before = (await db.query("select id,ext from players order by id")).rows;
  await db.exec("begin;" + await readFile(new URL("../../supabase/migrations/20261222151539_lighter_quota_and_abroad_reads.sql", import.meta.url), "utf8") + "commit;");
  await refresh();
  expect((await db.query("select id,ext from players order by id")).rows).toEqual(before);
});
afterAll(async () => { await db?.close(); });

it("date de relevé : borne du championnat suivant, sans dépasser la fin du cycle", async () => {
  expect(new Date((await league_stats(scorer)).scanned_at).toISOString()).toBe("2026-12-10T02:20:25.000Z");
  expect(new Date((await league_stats(idle)).scanned_at).toISOString()).toBe("2026-12-20T07:05:22.000Z");
});
it("ajoute seulement les matchs de championnat commencés après le relevé, sans toucher au relevé", async () => {
  const stats = await league_stats(scorer);
  expect(stats).toMatchObject({ appearances: 7, minutes: 331, goals: 0, since: { appearances: 2, lineups: 2, minutes: 153, goals: 3 } });
  expect(await league_stats(idle)).not.toHaveProperty("since");
  expect((await db.query("select ext->>'autre' as a from players where id=$1", [scorer])).rows[0].a).toBe("true");
  expect(await refresh()).toBe(0);
});
it("suit un nouveau match, respecte un but contrôlé et repart de zéro au relevé suivant", async () => {
  await match({ kickoff: "2026-12-21T20:00:00Z", goals: 2, extra: { source: "https://exemple.be", verified: 1 } });
  expect(await refresh()).toBe(1);
  expect((await league_stats(scorer)).since).toMatchObject({ appearances: 3, minutes: 243, goals: 4 });
  await db.query("update players set ext=jsonb_set(ext,'{league_stats}',$2) where id=$1", [scorer, JSON.stringify({ season: "2026-2027", league_id: "39", club_id: club, scanned_at: "2026-12-24T00:00:00Z", appearances: 10, minutes: 574, goals: 4 })]);
  expect(await refresh()).toBe(0);
  expect(await league_stats(scorer)).not.toHaveProperty("since");
});
it("fonction réservée au serveur", async () => {
  expect((await db.query("select has_function_privilege('anon','public.refresh_belgian_league_since_scan()','execute') as a,has_function_privilege('authenticated','public.refresh_belgian_league_since_scan()','execute') as b,has_function_privilege('service_role','public.refresh_belgian_league_since_scan()','execute') as c")).rows[0]).toEqual({ a: false, b: false, c: true });
});
