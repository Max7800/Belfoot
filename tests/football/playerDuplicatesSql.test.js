import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

// Joueurs fictifs.
const uuid = (value) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const [league, cup, season, club] = [900, 901, 902, 903].map(uuid);
let db;
const rows = async (sql, values) => (await db.query(sql, values)).rows;
const duplicateOf = async (name) => (await rows("select d.name from players p left join players d on d.id=p.duplicate_of where p.name=$1", [name]))[0]?.name ?? null;
let match = 1000;
async function sheet(competition, entries, days = 2) {
  const id = uuid(match++);
  await db.query("insert into matches(id,source,status,kickoff,competition_id,season_id) values($1,'apifootball','finished',now()-make_interval(days=>$2),$3,$4)", [id, days, competition, season]);
  for (const [player, number, minutes] of entries) await db.query("insert into match_player_stats(match_id,club_id,player_id,number,minutes) values($1,$2,$3,$4,$5)", [id, club, uuid(player), number, minutes]);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table competitions(id uuid primary key,provider text,external_id text);
    create table seasons(id uuid primary key); create table clubs(id uuid primary key,team_type text);
    create table players(id uuid primary key,source text default 'apifootball',external_id text,name text,birth_date date,nationality text,photo_url text,first_name text,active boolean default true,tracked boolean default false,locked boolean default false,club_id uuid,ext jsonb default '{}');
    create table player_team_seasons(player_id uuid,club_id uuid,season_start_year integer,ext jsonb);
    create table matches(id uuid primary key,source text,status text,kickoff timestamptz,competition_id uuid,season_id uuid);
    create table player_season_stats(player_id uuid);
    create table match_player_stats(id uuid default gen_random_uuid(),match_id uuid,club_id uuid,player_id uuid,player_name text,source text default 'apifootball',number integer,minutes integer,identity_superseded_by uuid);
    create table pro_league_player_aliases(season_id uuid,club_id uuid,alias_id uuid,canonical_id uuid,evidence_url text,misattributed_fixture_ids text[],primary key(season_id,club_id,alias_id),unique(season_id,club_id,canonical_id));
    create table normalized(match_id uuid);
    create function normalize_pro_league_match_identity(target_match_id uuid) returns table(resolved integer,conflicts integer) language sql as $$ insert into public.normalized values(target_match_id); select 1,0 $$;
    insert into competitions values('${league}','apifootball','144'),('${cup}','apifootball','2'); insert into seasons values('${season}'); insert into clubs values('${club}','first_team');
    insert into players(id,external_id,name,birth_date,nationality) values
      ('${uuid(1)}','1','T. Exemple',null,null),('${uuid(2)}','2','Tristan Exemple','2006-01-01','England'),
      ('${uuid(3)}','3','L. Jumeau','2004-01-01','Belgium'),('${uuid(4)}','4','Lenn Jumeau','2004-01-01','Belgium'),
      ('${uuid(5)}','5','M. Ensemble',null,null),('${uuid(6)}','6','Marc Ensemble',null,null),
      ('${uuid(7)}','7','S. Maillot',null,null),('${uuid(8)}','8','S. Maillot',null,null),
      ('${uuid(9)}','9','A. Validé',null,null),('${uuid(10)}','10','Alain Validé','2005-01-01','Belgium'),
      ('${uuid(11)}','694131','A. Accordé','2009-01-01',null),('${uuid(12)}','643492','A. Accordés',null,'Belgium'),
      ('${uuid(13)}','13','A. Homonyme','2004-01-01','Nigeria'),('${uuid(14)}','14','Abel Homonyme',null,null),
      ('${uuid(15)}','15','P. Parcours','2008-01-01','Belgium'),('${uuid(16)}','16','P. Parcours',null,null),
      ('${uuid(17)}','495650','M. Repris','2008-03-25','Belgium'),('${uuid(18)}','551281','M. Repris',null,null);
    insert into player_season_stats values('${uuid(15)}'),('${uuid(15)}');`);
  await sheet(league, [[1, 2, 26], [2, 2, null]]); await sheet(league, [[2, 2, 90]]); await sheet(league, [[2, 2, 90]]);
  await sheet(cup, [[3, 6, 90], [4, 6, null]]); // Deux dates de naissance : deux joueurs.
  await sheet(cup, [[5, 8, 45], [6, 8, 45]]); // Ils ont joué ensemble.
  await sheet(cup, [[7, 34, null], [8, 39, null]]); // Maillots différents.
  await sheet(cup, [[9, 5, 90], [10, 5, null]]);
  // Même maillot, mais une feuille d'un autre club nomme « Ahmed » : deux joueurs.
  await sheet(cup, [[13, 61, 90], [14, 61, null]]);
  await db.query("insert into match_player_stats(match_id,club_id,player_id,player_name) values($1,$2,$3,'Ahmed Homonyme')", [uuid(999), uuid(904), uuid(13)]);
  await sheet(cup, [[15, 21, null], [16, 21, 90]]);
  await db.query("insert into pro_league_player_aliases values($1,$2,$3,$4,'déjà vérifié')", [season, club, uuid(9), uuid(10)]);
  const migrate = async (file) => db.exec("begin;" + await readFile(new URL(`../../supabase/migrations/${file}.sql`, import.meta.url), "utf8") + "commit;");
  await migrate("20261223050000_player_duplicates");
  await db.query("update players set duplicate_of=$1 where id=$2", [uuid(18), uuid(17)]);
  await migrate("20261223060000_player_duplicates_first_names");
});
afterAll(async () => { await db?.close(); });

it("paire vérifiée à la main : rattachée, identité manquante complétée", async () => {
  expect(await duplicateOf("A. Accordé")).toBe("A. Accordés");
  expect((await rows("select birth_date::text b,nationality n from players where name='A. Accordés'"))[0]).toEqual({ b: "2009-01-01", n: "Belgium" });
});
it("correspondance déjà validée : elle décide, même si l'autre fiche a joué davantage", async () => {
  expect(await duplicateOf("A. Validé")).toBe("Alain Validé");
});
it("même maillot dans le même match : réunis ; frères, coéquipiers et homonymes jamais", async () => {
  expect((await rows("select mark_duplicate_players(3) n"))[0].n).toBe(2);
  expect(await duplicateOf("T. Exemple")).toBe("Tristan Exemple");
  for (const name of ["L. Jumeau", "Lenn Jumeau", "M. Ensemble", "Marc Ensemble", "S. Maillot", "Tristan Exemple", "A. Homonyme", "Abel Homonyme"]) expect(await duplicateOf(name), name).toBeNull();
  expect((await rows("select mark_duplicate_players(3) n"))[0].n).toBe(0);
});
it("la fiche gardée est celle qui porte la carrière", async () => {
  expect(await rows("select external_id from players where duplicate_of=$1", [uuid(15)])).toEqual([{ external_id: "16" }]);
  expect(await rows("select external_id from players where duplicate_of=$1", [uuid(17)])).toEqual([{ external_id: "551281" }]);
  expect((await rows("select duplicate_of from players where id=$1", [uuid(17)]))[0].duplicate_of).toBeNull();
});
it("championnats belges : feuilles réunies par le mécanisme existant ; ailleurs, rien n'est réécrit", async () => {
  expect(await rows("select evidence_url from pro_league_player_aliases where alias_id=$1", [uuid(1)])).toEqual([{ evidence_url: "maillot 2 partagé, 1 match(s)" }]);
  expect((await rows("select count(*)::int n from normalized"))[0].n).toBe(1);
});
it("fonctions réservées au serveur", async () => {
  for (const signature of ["mark_duplicate_players(integer,integer)", "link_duplicate_player(uuid,uuid,text)"]) expect((await rows(`select has_function_privilege('anon','${signature}','execute') ok`))[0].ok).toBe(false);
});
