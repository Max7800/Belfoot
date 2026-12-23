import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const uuid = (value) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const [league, cup, season, old, regular, sub, club, buyer] = [1, 2, 3, 4, 5, 6, 7, 8].map(uuid);
let db; let next = 100;
async function sheet(player, { minutes = 90, competition = league, seasonId = season, status = "finished", clubId = club, day = next, ...row } = {}) {
  const match = uuid(next += 1);
  await db.query("insert into matches values($1,$2,$3,$4,$5)", [match, competition, seasonId, status, new Date(Date.UTC(2026, 7, 1) + day * 86400000)]);
  await db.query("insert into match_lineups values($1,$2,'4-3-3')", [match, clubId]);
  const statistics = "statistics" in row ? row.statistics : [{ passes: { total: 40, accuracy: "30", key: null }, duels: { total: 10, won: 6 } }];
  await db.query("insert into match_player_stats(match_id,player_id,club_id,minutes,rating,starter,grid,player_name,goals,assists,verified_goals,verified_goal_source,identity_superseded_by,ext) values($1,$2,$3,$4,$5,true,'2:1',$6,$7,0,$8,$9,$10,$11)",
    [match, player, clubId, minutes, row.rating ?? 7, row.name || "K. Exemple", row.goals || 0, row.verified ?? null, row.verified == null ? null : "events", row.superseded || null, JSON.stringify(statistics ? { statistics } : {})]);
}
const profiles = async (id = "144") => (await db.query("select * from belgian_league_profiles($1)", [id])).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table competitions(id uuid primary key,provider text,external_id text); create table seasons(id uuid primary key,competition_id uuid,label text,public_active boolean);
    create table clubs(id uuid primary key,name text,logo_url text); create table players(id uuid primary key,name text,photo_url text,position text);
    create table matches(id uuid primary key,competition_id uuid,season_id uuid,status text,kickoff timestamptz);
    create table match_lineups(match_id uuid,club_id uuid,formation text);
    create table match_player_stats(match_id uuid,player_id uuid,club_id uuid,minutes integer,rating numeric,starter boolean,grid text,player_name text,goals integer,assists integer,verified_goals integer,verified_goal_source text,verified_assists integer,verified_assist_source text,identity_superseded_by uuid,ext jsonb);
    insert into competitions values('${league}','apifootball','144'),('${cup}','apifootball','147');
    insert into seasons values('${season}','${league}','2026-2027',true),('${old}','${league}','2025-2026',false);
    insert into clubs values('${club}','Ancien',null),('${buyer}','Nouveau','logo'); insert into players values('${regular}','K. Exemple',null,'Defender'),('${sub}','J. Essai',null,'Defender');`);
  for (let index = 0; index < 5; index += 1) await sheet(regular, { goals: index === 0 ? 2 : 0, verified: index === 0 ? 1 : undefined, rating: index === 1 ? 0 : 7, name: index === 2 ? "Karim Exemple" : "K. Exemple", clubId: index === 4 ? buyer : club });
  await sheet(regular, { competition: cup, goals: 5 });
  await sheet(regular, { seasonId: old, goals: 5 });
  await sheet(regular, { status: "live", goals: 5 });
  await sheet(regular, { superseded: sub, goals: 5 });
  await sheet(regular, { statistics: null, goals: 5 });
  await sheet(sub, { minutes: 449 });
  await db.exec("begin;" + await readFile(new URL("../../supabase/migrations/20261223010000_belgian_league_profiles.sql", import.meta.url), "utf8") + "commit;");
});
afterAll(async () => { await db?.close(); });

it("seulement les feuilles détaillées et terminées de la saison du championnat, dès 450 minutes", async () => {
  const rows = await profiles();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ player_id: regular, full_name: "Karim Exemple", club_name: "Nouveau", season: "2026-2027", appearances: 5, minutes: 450, goals: 1, passes: 200, passes_ok: 150, key_passes: 0, duels_won: 30 });
  expect(Number(rows[0].rating)).toBe(7);
  expect(rows[0].starts).toHaveLength(5);
  expect(rows[0].starts[0]).toEqual(["4-3-3", "2:1", 90]);
});
it("aucun autre championnat ne peut être demandé ; lecture ouverte aux visiteurs", async () => {
  expect(await profiles("147")).toEqual([]);
  expect((await db.query("select has_function_privilege('anon','belgian_league_profiles(text)','execute') as ok")).rows[0].ok).toBe(true);
});
