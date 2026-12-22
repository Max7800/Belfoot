import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeEach, expect, it } from "vitest";

const id = (n) => "e0000000-0000-4000-8000-" + String(n).padStart(12, "0");
const MATCHES = ["1551865", "1551873", "1551892", "1551886", "1551916", "1551919"];
const [reserve, opponent] = [id(1), id(2)];
const migration = await readFile(new URL("../../supabase/migrations/20261222150000_assign_jong_psv_match_sheets.sql", import.meta.url), "utf8");
const run = () => db.exec("begin;" + migration + "commit;").catch(async (error) => { await db.exec("rollback"); throw error; });
const count = async (where) => (await db.query("select count(*)::int as n from match_player_stats where " + where)).rows[0].n;
let db;

beforeEach(async () => {
  await db?.close();
  db = new PGlite();
  await db.exec(`
    create table clubs(id uuid primary key,source text,external_id text);
    create table matches(id uuid primary key,source text,external_id text,home_club_id uuid,away_club_id uuid);
    create table match_lineups(match_id uuid,club_id uuid,ext jsonb);
    create table match_player_stats(id uuid primary key default gen_random_uuid(),match_id uuid,club_id uuid,source text default 'apifootball',identity_superseded_by uuid,locked boolean default false,player_external_id text,minutes integer);
    create table final_match_season_queue(match_id uuid primary key);
    insert into clubs values('${reserve}','apifootball','411'),('${opponent}','apifootball','204');`);
  // 104 feuilles sans club réparties sur les six matchs, comme en production.
  for (const [index, external] of MATCHES.entries()) {
    const players = Array.from({ length: index < 2 ? 18 : 17 }, (_, n) => String(1000 + index * 100 + n));
    await db.query("insert into matches values($1,'apifootball',$2,$3,$4)", [id(10 + index), external, reserve, opponent]);
    await db.query("insert into match_lineups values($1,$2,$3)", [id(10 + index), reserve, JSON.stringify({ players: players.map((player) => ({ id: Number(player) })) })]);
    for (const player of players) await db.query("insert into match_player_stats(match_id,player_external_id,minutes) values($1,$2,90)", [id(10 + index), player]);
    await db.query("insert into match_player_stats(match_id,club_id,player_external_id,minutes) values($1,$2,'9999',90)", [id(10 + index), opponent]);
  }
});
afterAll(async () => { await db?.close(); });

it("rattache les 104 feuilles à Jong PSV sans toucher à l'adversaire, une seule fois", async () => {
  await run();
  expect(await count(`club_id='${reserve}' and minutes=90`)).toBe(104);
  expect(await count(`club_id='${opponent}'`)).toBe(6);
  expect((await db.query("select match_id from final_match_season_queue order by match_id")).rows.map((row) => row.match_id)).toEqual([id(11), id(15)]);
  await expect(run()).rejects.toThrow("0 feuilles trouvées au lieu de 104");
});
it("un joueur absent de la composition officielle : tout est annulé", async () => {
  // 1000 ne doit pas être reconnu à l'intérieur d'un autre identifiant.
  await db.query("update match_lineups set ext=replace(ext::text,'\"id\": 1000}','\"id\": 11000}')::jsonb where match_id=$1", [id(10)]);
  await expect(run()).rejects.toThrow("103 feuilles trouvées au lieu de 104");
  expect(await count("club_id is null")).toBe(104);
  expect((await db.query("select * from final_match_season_queue")).rows).toEqual([]);
});
