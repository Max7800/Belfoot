import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const key = (n) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [league, otherLeague, season, otherSeason, home, away, alias, player, unrelated, wrongAlias, wrongPlayer] =
  Array.from({ length: 11 }, (_, i) => key(i + 1));
const [first, conflict, foreign, aliasOnly, unknown, entryFixture, assistFixture] = Array.from({ length: 7 }, (_, i) => key(20 + i));
let db;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create function public.is_admin() returns boolean language sql as $$ select false $$;
    create table competitions(id uuid primary key, provider text, external_id text);
    create table seasons(id uuid primary key, competition_id uuid, label text default '2026-2027');
    create table clubs(id uuid primary key, source text default 'apifootball', external_id text);
    create table players(id uuid primary key, source text, external_id text, birth_date date, name text);
    create table matches(id uuid primary key, season_id uuid, competition_id uuid, home_club_id uuid, away_club_id uuid, source text,
      external_id text, status text default 'finished', kickoff timestamptz, home_score integer, away_score integer,
      events_synced_at timestamptz, player_stats_synced_at timestamptz, lineups_synced_at timestamptz);
    create table match_lineups(match_id uuid, club_id uuid, source text, ext jsonb, locked boolean default false);
    create table match_player_stats(
      id uuid primary key default gen_random_uuid(), match_id uuid, club_id uuid, player_id uuid,
      source text default 'apifootball', player_external_id text, player_name text,
      number integer, position text, grid text, starter boolean default false, substitute boolean default true,
      captain boolean default false, minutes integer, rating numeric, goals integer default 0,
      assists integer default 0, saves integer default 0, goals_conceded integer,
      yellow integer default 0, red integer default 0, ext jsonb default '{}', locked boolean default false,
      synced_at timestamptz, unique (match_id, source, player_external_id)
    );
    create table match_events (
      id uuid primary key default gen_random_uuid(), match_id uuid, club_id uuid, player_id uuid, source text,
      provider_player_id text, provider_assist_id text, player_name text, assist_name text, type text, detail text, minute integer
    );
    create table player_season_stats(
      id uuid primary key default gen_random_uuid(), season_id uuid, competition_id uuid, club_id uuid,
      player_id uuid, source text default 'apifootball', locked boolean default false, assists integer default 0,
      appearances integer default 0, goals integer default 0,
      verified_match_appearances integer default 0, verified_match_goals integer default 0
    );
    alter table match_player_stats enable row level security;
    alter table player_season_stats enable row level security;
    create policy test_match_access on match_player_stats for all using (true) with check (true);
    create policy test_season_access on player_season_stats for all using (true) with check (true);
    grant select on match_player_stats,player_season_stats to anon, authenticated;
    grant select on competitions,seasons,clubs,players,matches,match_lineups,match_player_stats,match_events,player_season_stats to service_role;
    grant update on matches,match_player_stats,match_events,player_season_stats to service_role;
    grant insert on match_player_stats,match_events,player_season_stats to service_role;
    grant delete on match_player_stats,match_events to service_role;
    create function public.reconcile_pro_league_season_stats(uuid) returns integer language sql as $$ select 0 $$;
    create function public.relink_pro_league_scorers(uuid) returns void language plpgsql as $$ begin null; end $$;
    insert into competitions values ('${league}','apifootball','144'), ('${otherLeague}','apifootball','145');
    insert into seasons values ('${season}','${league}'), ('${otherSeason}','${otherLeague}');
    insert into clubs values ('${home}'), ('${away}');
    insert into players values
      ('${alias}','apifootball','10',null), ('${player}','apifootball','20','2000-01-01'),
      ('${unrelated}','apifootball','30',null), ('${wrongAlias}','apifootball','40','2001-01-01'),
      ('${wrongPlayer}','apifootball','50','2003-01-01');
    insert into matches values
      ('${first}','${season}','${league}','${home}','${away}','apifootball'),
      ('${conflict}','${season}','${league}','${home}','${away}','apifootball'),
      ('${aliasOnly}','${season}','${league}','${home}','${away}','apifootball'),
      ('${unknown}','${season}','${league}','${home}','${away}','apifootball'),
      ('${entryFixture}','${season}','${league}','${home}','${away}','apifootball'),
      ('${assistFixture}','${season}','${league}','${home}','${away}','apifootball'),
      ('${foreign}','${otherSeason}','${otherLeague}','${home}','${away}','apifootball');
  `);
  const migration = new URL("../../supabase/migrations/20261217182126_verified_league_player_identity.sql", import.meta.url);
  await db.exec(await readFile(migration, "utf8"));
  const repair = new URL("../../supabase/migrations/20261217182137_reconcile_verified_league_player_aliases.sql", import.meta.url);
  await db.exec(await readFile(repair, "utf8"));
  const audit = new URL("../../supabase/migrations/20261217182429_audit_pro_league_match_identity.sql", import.meta.url);
  await db.exec(await readFile(audit, "utf8"));
  const verifiedGoals = new URL("../../supabase/migrations/20261217183039_preserve_verified_match_goals.sql", import.meta.url);
  await db.exec(await readFile(verifiedGoals, "utf8"));
  const scorerAppearances = new URL("../../supabase/migrations/20261217183420_credit_verified_scorer_appearances.sql", import.meta.url);
  await db.exec(await readFile(scorerAppearances, "utf8"));
  const verifiedAssists = new URL("../../supabase/migrations/20261217183856_preserve_verified_match_assists.sql", import.meta.url);
  await db.exec(await readFile(verifiedAssists, "utf8"));
  const verifiedEntries = new URL("../../supabase/migrations/20261217185711_verify_pro_league_substitution_appearances.sql", import.meta.url);
  await db.exec(await readFile(verifiedEntries, "utf8"));
  const assistTotals = new URL("../../supabase/migrations/20261217190118_reconcile_pro_league_verified_assists.sql", import.meta.url);
  await db.exec(await readFile(assistTotals, "utf8"));
  await db.exec(`
    insert into pro_league_player_aliases(season_id,club_id,alias_id,canonical_id,evidence_url) values
      ('${season}','${home}','${alias}','${player}','https://example.com/team'),
      ('${season}','${home}','${wrongAlias}','${wrongPlayer}','https://example.com/team');
    insert into match_player_stats(match_id,club_id,player_id,player_external_id,grid,starter,minutes,goals,assists,locked) values
      ('${first}','${home}','${alias}','10','3:2',true,68,1,1,false),
      ('${first}','${home}','${player}','20',null,false,null,0,0,false),
      ('${first}','${home}','${wrongAlias}','40','3:1',true,69,0,0,false),
      ('${conflict}','${home}','${alias}','10','3:2',true,68,1,1,false),
      ('${conflict}','${home}','${player}','20',null,false,90,2,0,false),
      ('${aliasOnly}','${home}','${alias}','10',null,false,12,0,0,false),
      ('${foreign}','${home}','${alias}','10',null,false,90,1,0,false);
    insert into match_events(match_id,club_id,player_id,source,provider_player_id) values
      ('${first}','${home}','${alias}','apifootball','10'),
      ('${first}','${home}','${alias}','manual',null),
      ('${first}','${away}','${alias}','apifootball','10');
    insert into player_season_stats(season_id,competition_id,club_id,player_id,assists,verified_match_assists) values
      ('${season}','${league}','${home}','${player}',0,1);
  `);
}, 15000);
afterAll(async () => db?.close());

it("recompte une passe concordante et garde un zéro confirmé même après réimport", async () => {
  await db.exec(`
    reset role;
    update matches set home_score=1, away_score=0, player_stats_synced_at=now(), events_synced_at=now() where id='${assistFixture}';
    insert into match_player_stats(match_id,club_id,player_id,player_external_id,player_name,minutes,assists) values
      ('${assistFixture}','${home}','${unrelated}','30','Joueur sans passe',90,1),
      ('${assistFixture}','${home}','${wrongPlayer}','50','Passeur',90,1);
    insert into match_events(match_id,club_id,source,type,detail,provider_assist_id) values
      ('${assistFixture}','${home}','apifootball','goal','Normal Goal','50');
    insert into player_season_stats(season_id,competition_id,club_id,player_id) values
      ('${season}','${league}','${home}','${wrongPlayer}');
    set role service_role;
  `);
  const evidence = await db.query("select e.assists from public.pro_league_season_assist_evidence($1) e join player_season_stats s on s.id=e.stat_id where s.player_id=$2", [season, wrongPlayer]);
  expect(evidence.rows).toEqual([{ assists: 1 }]);
  await db.query("select public.reconcile_pro_league_season_stats($1)", [season]);
  expect((await db.query("select assists from player_season_stats where player_id=$1", [wrongPlayer])).rows).toEqual([{ assists: 1 }]);
  await db.query("update match_player_stats set verified_assists=0, verified_assist_source='https://example.com/report', verified_assists_exact=true where match_id=$1 and player_id=$2", [assistFixture, unrelated]);
  const retry = await db.query("update match_player_stats set assists=1 where match_id=$1 and player_id=$2 returning assists", [assistFixture, unrelated]);
  expect(retry.rows).toEqual([{ assists: 0 }]);
});

it("reconnaît une entrée dont les minutes manquent uniquement sur le bon banc et avec le bon identifiant", async () => {
  await db.exec(`
    reset role;
    update matches set player_stats_synced_at=now(), events_synced_at=now() where id='${entryFixture}';
    insert into match_lineups values
      ('${entryFixture}','${away}','apifootball','{"substitutes":[{"player":{"id":20}},{"player":{"id":30}}]}');
    insert into match_player_stats(match_id,club_id,player_id,player_external_id,minutes) values
      ('${entryFixture}','${away}','${player}','20',0), ('${entryFixture}','${away}','${unrelated}','30',null);
    insert into match_events(match_id,club_id,source,type,provider_assist_id,assist_name) values
      ('${entryFixture}','${away}','apifootball','sub','20','Joueur entré'),
      ('${entryFixture}','${away}','apifootball','sub',null,'Même nom sans identifiant'),
      ('${entryFixture}','${home}','apifootball','sub','30','Identifiant de l’autre équipe');
    set role service_role;
  `);
  const entries = await db.query("select p.player_id from public.pro_league_confirmed_entries($1) e join match_player_stats p on p.id=e.match_stat_id", [season]);
  expect(entries.rows).toEqual([{ player_id: player }]);
  await db.query("update match_player_stats set verified_entry_source='https://example.com/match', minutes=0 where match_id=$1 and player_id=$2", [entryFixture, unrelated]);
  const proven = await db.query("select minutes, verified_entry_source from match_player_stats where match_id=$1 and player_id=$2", [entryFixture, unrelated]);
  expect(proven.rows).toEqual([{ minutes: null, verified_entry_source: "https://example.com/match" }]);
  await db.query("update match_player_stats set player_id=$3 where match_id=$1 and player_external_id=$2", [entryFixture, "30", wrongPlayer]);
  const detached = await db.query("select verified_entry_source from match_player_stats where match_id=$1 and player_id=$2", [entryFixture, wrongPlayer]);
  expect(detached.rows).toEqual([{ verified_entry_source: null }]);
});

it("répare un doublon confirmé sans perdre les minutes, les événements ou les preuves brutes", async () => {
  const fix = (id) => db.query("select * from public.normalize_pro_league_match_identity($1)", [id]);
  await db.exec("set role anon");
  await expect(fix(first)).rejects.toThrow(/permission denied/);
  await db.exec("reset role; set role service_role");
  expect((await fix(first)).rows).toEqual([{ resolved: 1, conflicts: 0 }]);
  await db.exec("reset role; set role anon");
  const players = await db.query("select player_id, player_external_id, minutes, goals, assists, grid, starter from match_player_stats where match_id=$1 order by player_external_id", [first]);
  expect(players.rows).toEqual([
    { player_id: player, player_external_id: "20", minutes: 68, goals: 1, assists: 1, grid: "3:2", starter: true },
    { player_id: wrongAlias, player_external_id: "40", minutes: 69, goals: 0, assists: 0, grid: "3:1", starter: true },
  ]);
  await db.exec("reset role; set role service_role");
  const sourceRow = await db.query("select identity_superseded_by from match_player_stats where match_id=$1 and player_external_id='10'", [first]);
  expect(sourceRow.rows).toEqual([{ identity_superseded_by: player }]);
  const events = await db.query("select player_id, provider_player_id from match_events where match_id=$1 and club_id=$2 and source='apifootball'", [first, home]);
  expect(events.rows).toEqual([{ player_id: player, provider_player_id: "10" }]);
  const unchanged = await db.query("select distinct player_id from match_events where match_id=$1 and (club_id<>$2 or source='manual')", [first, home]);
  expect(unchanged.rows).toEqual([{ player_id: alias }]);
  expect((await fix(first)).rows).toEqual([{ resolved: 0, conflicts: 0 }]);
  expect((await fix(conflict)).rows).toEqual([{ resolved: 0, conflicts: 1 }]);
  expect((await fix(foreign)).rows).toEqual([{ resolved: 0, conflicts: 0 }]);
  expect((await fix(aliasOnly)).rows).toEqual([{ resolved: 1, conflicts: 0 }]);
  const archived = await db.query("select count(*)::integer as count from pro_league_identity_archive where relation='match_player_stats'");
  expect(archived.rows).toEqual([{ count: 3 }]);
});

it("archive une nouvelle ligne de saison en double et maintient une passe confirmée", async () => {
  await db.exec("reset role; set role service_role");
  const duplicate = await db.query(`
    insert into player_season_stats(season_id,competition_id,club_id,player_id,assists)
    values ($1,$2,$3,$4,3) returning identity_superseded_by`, [season, league, home, alias]);
  expect(duplicate.rows).toEqual([{ identity_superseded_by: player }]);
  await db.exec("reset role; set role anon");
  expect((await db.query("select assists from player_season_stats where player_id=$1", [alias])).rows).toEqual([]);
  await db.exec("reset role; set role service_role");
  const data = await db.query("select snapshot->>'player_id' as id from pro_league_identity_archive where relation='player_season_stats'");
  expect(data.rows).toEqual([{ id: alias }]);
  await db.query("update player_season_stats set assists=0 where player_id=$1", [player]);
  expect((await db.query("select assists from player_season_stats where player_id=$1", [player])).rows).toEqual([{ assists: 1 }]);
  await db.query("update player_season_stats set assists=0, locked=true where player_id=$1", [player]);
  expect((await db.query("select assists from player_season_stats where player_id=$1", [player])).rows).toEqual([{ assists: 0 }]);
});

it("rattache l’événement dès son import en conservant l’identifiant brut et les événements manuels", async () => {
  await db.query("insert into match_events(match_id,club_id,player_id,source,provider_player_id,minute) values ($1,$2,$3,'apifootball','10',70)", [first, home, alias]);
  const events = await db.query("select player_id, provider_player_id, source from match_events where match_id=$1 and (minute=70 or source='manual') order by source", [first]);
  expect(events.rows).toEqual([
    { player_id: player, provider_player_id: "10", source: "apifootball" },
    { player_id: alias, provider_player_id: null, source: "manual" },
  ]);
});

it("signale un nouveau conflit de maillot sans fusionner les fiches", async () => {
  await db.exec(`
    reset role;
    insert into match_lineups values
      ('${unknown}','${home}','apifootball','{"startXI":[{"player":{"id":40,"number":25}}]}');
    insert into match_player_stats(match_id,club_id,player_id,player_external_id,number,minutes)
    values ('${unknown}','${home}','${wrongPlayer}','50',25,90);
    set role service_role;
  `);
  const report = await db.query("select * from public.audit_pro_league_match_identity($1)", [unknown]);
  expect(report.rows).toEqual([{ resolved: 0, conflicts: 1 }]);
  expect((await db.query("select player_id from match_player_stats where match_id=$1", [unknown])).rows)
    .toEqual([{ player_id: wrongPlayer }]);
});

it("protège les buts et passes vérifiés lors du réimport et réinitialise la preuve si le joueur change", async () => {
  const row = [aliasOnly, player];
  await db.query("update match_player_stats set verified_goals=1, verified_goal_source='https://example.com/report' where match_id=$1 and player_id=$2", row);
  await db.query("update match_player_stats set verified_assists=2, verified_assist_source='https://example.com/report' where match_id=$1 and player_id=$2", row);
  await db.query("update match_player_stats set goals=0, assists=0, minutes=0 where match_id=$1 and player_id=$2", row);
  expect((await db.query("select goals, assists, minutes from match_player_stats where match_id=$1 and player_id=$2", row)).rows)
    .toEqual([{ goals: 1, assists: 2, minutes: null }]);
  await db.query("update match_player_stats set goals=0, assists=0, player_id=$3 where match_id=$1 and player_id=$2", [...row, unrelated]);
  expect((await db.query("select goals, assists, verified_goals, verified_assists from match_player_stats where match_id=$1 and player_id=$2", [aliasOnly, unrelated])).rows)
    .toEqual([{ goals: 0, assists: 0, verified_goals: 0, verified_assists: 0 }]);
});

it("corrige seulement les attributions vérifiées de deux personnes distinctes et résiste au réimport", async () => {
  await db.exec("reset role");
  const patch = new URL("../../supabase/migrations/20261218220447_scoped_provider_misattribution.sql", import.meta.url);
  await db.exec(await readFile(patch, "utf8"));
  const scoped = key(90);
  const outside = key(91);
  await db.exec(`
    insert into matches(id,season_id,competition_id,home_club_id,away_club_id,source,external_id) values
      ('${scoped}','${season}','${league}','${home}','${away}','apifootball','verified-fixture'),
      ('${outside}','${season}','${league}','${home}','${away}','apifootball','unverified-fixture');
    update pro_league_player_aliases set misattributed_fixture_ids=array['verified-fixture']
      where alias_id='${wrongAlias}' and canonical_id='${wrongPlayer}';
    insert into match_lineups(match_id,club_id,source,ext) values
      ('${scoped}','${home}','apifootball','{"startXI":[{"player":{"id":40,"number":7}}]}'),
      ('${outside}','${home}','apifootball','{"startXI":[{"player":{"id":40,"number":7}}]}');
    insert into match_player_stats(match_id,club_id,player_id,player_external_id,number,grid,starter,minutes,goals,assists,synced_at) values
      ('${scoped}','${home}','${wrongAlias}','40',7,'3:2',true,null,0,0,'2026-12-01'),
      ('${scoped}','${home}','${wrongPlayer}','50',7,null,false,45,0,0,'2026-12-01'),
      ('${outside}','${home}','${wrongAlias}','40',7,null,false,null,0,0,'2026-12-01'),
      ('${outside}','${home}','${wrongPlayer}','50',7,null,true,90,0,0,'2026-12-01');
    set role service_role;
  `);
  const result = await db.query("select * from public.audit_pro_league_match_identity($1)", [scoped]);
  expect(result.rows).toEqual([{ resolved: 1, conflicts: 0 }]);
  const publicRows = async () => {
    await db.exec("reset role; set role anon");
    const result = await db.query("select player_id,minutes,starter,grid from match_player_stats where match_id=$1", [scoped]);
    await db.exec("reset role; set role service_role");
    return result.rows;
  };
  expect(await publicRows()).toEqual([{ player_id: wrongPlayer, minutes: 45, starter: true, grid: "3:2" }]);
  const unrelated = await db.query("select * from public.audit_pro_league_match_identity($1)", [outside]);
  expect(unrelated.rows).toEqual([{ resolved: 0, conflicts: 1 }]);
  await db.query("update match_player_stats set starter=true,grid='3:2',synced_at='2026-12-18' where match_id=$1 and player_id=$2", [scoped, wrongAlias]);
  expect((await db.query("select * from public.audit_pro_league_match_identity($1)", [scoped])).rows).toEqual([{ resolved: 1, conflicts: 0 }]);
  expect(await publicRows()).toEqual([{ player_id: wrongPlayer, minutes: 45, starter: true, grid: "3:2" }]);
  await db.query("insert into match_events(match_id,club_id,player_id,source,provider_player_id) values ($1,$2,$3,'apifootball','40'),($4,$2,$3,'apifootball','40')", [scoped,home,wrongAlias,outside]);
  expect((await db.query("select player_id,provider_player_id from match_events where match_id=$1", [scoped])).rows).toEqual([{ player_id: wrongPlayer, provider_player_id: "40" }]);
  expect((await db.query("select player_id,provider_player_id from match_events where match_id=$1", [outside])).rows).toEqual([{ player_id: wrongAlias, provider_player_id: "40" }]);
  // New positive statistics for a distinct person are never overwritten.
  await db.query("update match_player_stats set minutes=20,synced_at='2026-12-19' where match_id=$1 and player_id=$2", [scoped,wrongAlias]);
  expect((await db.query("select * from public.normalize_pro_league_match_identity($1)", [scoped])).rows).toEqual([{ resolved: 0, conflicts: 1 }]);
  // Distinct birth dates and historical player rows remain unchanged.
  expect((await db.query("select external_id,birth_date::text from players where id in ($1,$2) order by external_id",[wrongAlias,wrongPlayer])).rows)
    .toEqual([{ external_id:"40",birth_date:"2001-01-01"},{ external_id:"50",birth_date:"2003-01-01"}]);
});

it("archive uniquement le cumul erroné, sans toucher aux autres clubs ni à une apparition réelle", async () => {
  const misattributed = key(92);
  const canonical = key(93);
  await db.exec(`
    reset role;
    insert into players values
      ('${misattributed}','apifootball','60','2000-01-01'),
      ('${canonical}','apifootball','70','2002-01-01');
    insert into pro_league_player_aliases(season_id,club_id,alias_id,canonical_id,evidence_url,misattributed_fixture_ids) values
      ('${season}','${home}','${misattributed}','${canonical}','https://example.com/team',array['verified-fixture']);
    insert into player_season_stats(season_id,competition_id,club_id,player_id,appearances) values
      ('${season}','${league}','${home}','${canonical}',9),
      ('${season}','${league}','${home}','${misattributed}',7),
      ('${season}','${league}','${away}','${misattributed}',5);
    set role service_role;
  `);
  const query = "select club_id,player_id,appearances from player_season_stats where player_id in ($1,$2) order by club_id,player_id";
  const publicRows = async () => {
    await db.exec("reset role; set role anon");
    const result = await db.query(query,[misattributed,canonical]);
    await db.exec("reset role; set role service_role");
    return result.rows;
  };
  expect(await publicRows()).toEqual([
    {club_id:home,player_id:canonical,appearances:9},
    {club_id:away,player_id:misattributed,appearances:5}
  ]);
  await db.query("update player_season_stats set appearances=8 where club_id=$1 and player_id=$2",[home,misattributed]);
  expect(await publicRows()).toEqual([
    {club_id:home,player_id:canonical,appearances:9},
    {club_id:away,player_id:misattributed,appearances:5}
  ]);
  await db.query("insert into match_player_stats(match_id,club_id,player_id,player_external_id,minutes) values ($1,$2,$3,'60',30)",[first,home,misattributed]);
  await db.query("update player_season_stats set appearances=1 where club_id=$1 and player_id=$2",[home,misattributed]);
  expect(await publicRows()).toEqual([
    {club_id:home,player_id:misattributed,appearances:1},
    {club_id:home,player_id:canonical,appearances:9},
    {club_id:away,player_id:misattributed,appearances:5}
  ]);
});

it("réunit en Challenger Pro League les deux identifiants d'un même joueur, sans toucher à un autre club", async () => {
  const [seraing, rival, split, kept, stranger, early, late, elsewhere] = Array.from({ length: 8 }, (_, i) => key(120 + i));
  // Mêmes identifiants que la paire de Seraing dans la migration.
  await db.exec(`
    reset role;
    insert into clubs(id,external_id) values ('${seraing}','10244'), ('${rival}','99999');
    insert into players values
      ('${split}','apifootball','551256',null), ('${kept}','apifootball','460775','2005-01-01'), ('${stranger}','apifootball','77777',null);
    insert into matches(id,season_id,competition_id,home_club_id,away_club_id,source,external_id,kickoff) values
      ('${early}','${otherSeason}','${otherLeague}','${seraing}','${rival}','apifootball','c1','2026-08-14'),
      ('${late}','${otherSeason}','${otherLeague}','${rival}','${seraing}','apifootball','c2','2026-12-06'),
      ('${elsewhere}','${season}','${league}','${seraing}','${rival}','apifootball','c3','2026-12-10');
    insert into match_player_stats(match_id,club_id,player_id,player_external_id,number,minutes,goals) values
      ('${early}','${seraing}','${split}','551256',22,45,1),
      ('${early}','${seraing}','${stranger}','77777',9,90,0),
      ('${late}','${seraing}','${split}','551256',22,null,0),
      ('${late}','${seraing}','${kept}','460775',22,90,0),
      ('${elsewhere}','${seraing}','${split}','551256',22,30,0);
    insert into match_events(match_id,club_id,player_id,source,provider_player_id) values ('${early}','${seraing}','${split}','apifootball','551256');
    insert into player_season_stats(season_id,competition_id,club_id,player_id,appearances) values
      ('${otherSeason}','${otherLeague}','${seraing}','${kept}',4), ('${otherSeason}','${otherLeague}','${seraing}','${split}',8);
  `);
  const migration = await readFile(new URL("../../supabase/migrations/20261222192627_challenger_player_identity.sql", import.meta.url), "utf8");
  await db.exec(migration);
  await db.exec(migration); // rejouable
  await db.exec("set role anon");
  const sheets = await db.query("select match_id,player_id,minutes,goals from match_player_stats where match_id in ($1,$2,$3) order by match_id,player_id", [early, late, elsewhere]);
  expect(sheets.rows).toEqual([
    { match_id: early, player_id: kept, minutes: 45, goals: 1 },
    { match_id: early, player_id: stranger, minutes: 90, goals: 0 },
    { match_id: late, player_id: kept, minutes: 90, goals: 0 },
    { match_id: elsewhere, player_id: split, minutes: 30, goals: 0 }, // Pro League : paire non confirmée pour ce club
  ]);
  expect((await db.query("select player_id,appearances from player_season_stats where club_id=$1", [seraing])).rows).toEqual([{ player_id: kept, appearances: 4 }]);
  await db.exec("reset role; set role service_role");
  expect((await db.query("select player_id,provider_player_id from match_events where match_id=$1", [early])).rows).toEqual([{ player_id: kept, provider_player_id: "551256" }]);
  // Un nouvel import sous l'ancien identifiant est rattaché lui aussi.
  await db.query("insert into match_player_stats(match_id,club_id,player_id,player_external_id,number,minutes,goals,synced_at) values ($1,$2,$3,'551256',22,45,1,now())", [early, seraing, split]);
  expect((await db.query("select * from public.audit_pro_league_match_identity($1)", [early])).rows).toEqual([{ resolved: 1, conflicts: 0 }]);
  expect((await db.query("select minutes,goals from match_player_stats where match_id=$1 and player_id=$2 and identity_superseded_by is null", [early, kept])).rows).toEqual([{ minutes: 45, goals: 1 }]);
});
