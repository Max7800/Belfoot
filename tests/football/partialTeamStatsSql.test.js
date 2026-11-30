import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

let db;
const match = "10000000-0000-0000-0000-000000000001";
const comp = "20000000-0000-0000-0000-000000000001";
const home = "30000000-0000-0000-0000-000000000001";
const away = "30000000-0000-0000-0000-000000000002";
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create function is_admin() returns boolean language sql as $$ select true $$;
    create table schema_migrations(module text, version text, primary key(module, version));
    create table competitions(id uuid primary key); create table clubs(id uuid primary key);
    create table matches(id uuid primary key, competition_id uuid, kickoff timestamptz, status text, external_id text);
    insert into competitions values ('${comp}'); insert into clubs values ('${home}'), ('${away}');
    insert into matches values ('${match}', '${comp}', now(), 'finished', '1');`);
  await db.exec(await readFile(new URL("../../modules/football/migrations/0035_match_team_stats.sql", import.meta.url), "utf8"));
  const migration = await readFile(new URL("../../modules/football/migrations/0045_partial_team_stats.sql", import.meta.url), "utf8");
  await db.exec(migration); await db.exec(migration);
});
afterAll(async () => { await db?.close(); });

describe("statistiques collectives avec réponse partielle", () => {
  it("ne supprime pas l'autre équipe et respecte ses lignes verrouillées", async () => {
    await db.query("insert into match_team_stats(match_id,competition_id,club_id,source,shots_total,locked) values ($1,$2,$3,'apifootball',5,false),($1,$2,$4,'apifootball',8,true)", [match, comp, home, away]);
    await db.query("select replace_provider_match_team_stats($1,$2,'apifootball',$3::jsonb,now(),true)", [match, comp, JSON.stringify([{ club_id: home, shots_total: 12 }])]);
    let rows = (await db.query("select club_id,shots_total,locked from match_team_stats order by club_id")).rows;
    expect(rows).toEqual([{ club_id: home, shots_total: 12, locked: false }, { club_id: away, shots_total: 8, locked: true }]);
    await db.query("select replace_provider_match_team_stats($1,$2,'apifootball',$3::jsonb,now(),true)", [match, comp, JSON.stringify([{ club_id: away, shots_total: 99 }])]);
    rows = (await db.query("select club_id,shots_total,locked from match_team_stats order by club_id")).rows;
    expect(rows).toEqual([{ club_id: home, shots_total: 12, locked: false }, { club_id: away, shots_total: 8, locked: true }]);
  });
  it("conserve une mise à jour intercalée de l'équipe absente", async () => {
    await db.query("update match_team_stats set locked=false, shots_total=14 where match_id=$1 and club_id=$2", [match, away]);
    await db.query("select replace_provider_match_team_stats($1,$2,'apifootball',$3::jsonb,now(),true)", [match, comp, JSON.stringify([{ club_id: home, shots_total: 13 }])]);
    const rows = (await db.query("select club_id,shots_total from match_team_stats order by club_id")).rows;
    expect(rows).toEqual([{ club_id: home, shots_total: 13 }, { club_id: away, shots_total: 14 }]);
  });
});
