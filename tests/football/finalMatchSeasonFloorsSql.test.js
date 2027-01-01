import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const key = (n) => "d0000000-0000-4000-8000-" + String(n).padStart(12, "0");
const [league, abroad, europe, season, foreignSeason, euroSeason, home, away, player, teammate, foreign, unrelated, lockedId, baseId] = Array.from({length:14}, (_,i)=>key(i+1));
const [first, second, other, foreignMatch, euroMatch, live] = Array.from({length:6}, (_,i)=>key(i+21));
let db;
const rows=async(sql,params=[]) => (await db.query(sql,params)).rows;
const refresh=async(id)=>(await rows("select public.refresh_final_match_season_floors($1) as n",[id]))[0].n;
const floor=async(id,comp=league)=>(await rows("select * from public.final_player_season_floors where player_id=$1 and competition_id=$2",[id,comp]))[0];

beforeAll(async()=>{
  db=new PGlite();
  await db.exec([
    "create role anon; create role authenticated; create role service_role bypassrls;",
    "create table players(id uuid primary key, source text, external_id text, tracked boolean, active boolean, nationality text, country text);",
    "create table clubs(id uuid primary key);",
    "create table competitions(id uuid primary key,provider text,external_id text,name text,competition_type text,competition_scope text,public_visible boolean default false);",
    "create table seasons(id uuid primary key,competition_id uuid,label text default '2026');",
    "create table matches(id uuid primary key,competition_id uuid,season_id uuid,status text,source text default 'apifootball',external_id text default gen_random_uuid()::text,home_club_id uuid,away_club_id uuid,home_score integer,away_score integer,ext jsonb not null default '{}',player_stats_synced_at timestamptz,lineups_synced_at timestamptz,events_synced_at timestamptz);",
    "create table match_player_stats(id uuid primary key default gen_random_uuid(),match_id uuid,competition_id uuid,club_id uuid,player_id uuid,player_external_id text,source text default 'apifootball',identity_superseded_by uuid,minutes integer,starter boolean,goals integer,assists integer,yellow integer,red integer,rating numeric,goals_conceded integer,position text,verified_goal_source text,verified_goals integer,verified_assist_source text,verified_assists integer,synced_at timestamptz default now());",
    "create table match_events(match_id uuid,club_id uuid,player_id uuid,provider_player_id text,provider_assist_id text,source text default 'apifootball',type text,detail text);",
    "create table player_season_stats(id uuid primary key,player_id uuid,club_id uuid,competition_id uuid,season_id uuid,season text,source text default 'apifootball',locked boolean,identity_superseded_by uuid,appearances integer,lineups integer,minutes integer,goals integer,assists integer,yellow integer,red integer,rating numeric);",
    "create index on match_player_stats(player_id,match_id); create index on match_player_stats(match_id,club_id); create index on match_events(match_id);",
    "grant select on players,clubs,competitions,seasons,matches,match_player_stats,match_events,player_season_stats to service_role; grant update,delete on matches to service_role;",
  ].join("\n"));
  for (const id of [home,away]) await db.query("insert into clubs(id) values($1)",[id]);
  for (const [id,external,name,type,scope] of [[league,"144","Pro League","league","belgique"],[abroad,"66","Coupe de France","cup","etranger"],[europe,"2","C1","cup","europe"]]) await db.query("insert into competitions(id,provider,external_id,name,competition_type,competition_scope) values($1,'apifootball',$2,$3,$4,$5)",[id,external,name,type,scope]);
  for(const [id,comp] of [[season,league],[foreignSeason,abroad],[euroSeason,europe]]) await db.query("insert into seasons values($1,$2)",[id,comp]);
  for(const [id,ext,tracked,nation,country] of [[player,"20",true,"Belgium","France"],[teammate,"21",false,"Belgium","Belgium"],[foreign,"22",true,"France","France"],[unrelated,"23",true,"Belgium","Belgium"]]) await db.query("insert into players values($1,'apifootball',$2,$3,true,$4,$5)",[id,ext,tracked,nation,country]);
  for(const [id,comp,s,status,score] of [[first,league,season,"finished",1],[second,league,season,"finished",1],[other,league,season,"finished",0],[foreignMatch,abroad,foreignSeason,"finished",2],[euroMatch,europe,euroSeason,"finished",0],[live,league,season,"live",0]]) await db.query("insert into matches(id,competition_id,season_id,status,home_club_id,away_club_id,home_score,away_score,player_stats_synced_at,lineups_synced_at,events_synced_at) values($1,$2,$3,$4,$5,$6,$7,0,now(),now(),now())",[id,comp,s,status,home,away,score]);
  for(const [id,comp,p,ext,min,g,a,y,r,position] of [
    [first,league,player,"20",90,1,0,0,8,"G"],[second,league,player,"20",90,1,0,1,6,"G"],
    [first,league,teammate,"21",60,0,1,0,7,"M"],[other,league,unrelated,"23",90,0,0,0,7,"M"],
    [foreignMatch,abroad,player,"20",90,2,0,0,8,"G"],[foreignMatch,abroad,foreign,"22",90,2,0,0,8,"M"],
    [euroMatch,europe,foreign,"22",90,0,0,0,7,"M"],[live,league,player,"20",90,9,0,0,9,"G"]
  ]) await db.query("insert into match_player_stats(match_id,competition_id,club_id,player_id,player_external_id,minutes,starter,goals,assists,yellow,red,rating,goals_conceded,position) values($1,$2,$3,$4,$5,$6,true,$7,$8,$9,0,$10,0,$11)",[id,comp,home,p,ext,min,g,a,y,r,position]);
  await db.query("insert into match_events(match_id,club_id,provider_player_id,provider_assist_id,type,detail) values($1,$2,'20','21','goal','Normal Goal')",[first,home]);
  await db.query("insert into player_season_stats(id,player_id,club_id,competition_id,season_id,season,locked,appearances,lineups,minutes,goals,assists,yellow,red,rating) values($1,$2,$3,$4,$5,'2026',false,1,1,45,0,4,0,0,6),($6,$7,$3,$4,$5,'2026',true,0,0,0,0,0,0,0,null)",[baseId,player,home,league,season,lockedId,teammate]);
  await db.query("insert into match_events(match_id,club_id,player_id,type,detail) values($1,$2,$3,'goal','Normal Goal')",[second,home,player]);
  await db.exec(await readFile(new URL("../../supabase/migrations/20261220230545_final_match_season_floors_shadow.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../../supabase/migrations/20261221002639_optimize_final_match_season_floors.sql",import.meta.url),"utf8"));
});
afterAll(async()=>{await db?.close();});

it("projette uniquement les joueurs du match, intègre leurs feuilles finales, ignore le live et ne double pas lors d'un rejeu",async()=>{
  expect(await refresh(first)).toBe(2);
  expect(await floor(player)).toMatchObject({appearances:2,lineups:2,minutes:180,goals:2,assists:0,yellow:1,clean_sheets:2,rated:2});
  expect((await floor(player)).evidence_match_ids).toEqual([first,second]);
  expect(await floor(teammate)).toMatchObject({assists:1});
  expect(await floor(unrelated)).toBeUndefined();
  expect(await refresh(first)).toBe(0);
});
it("protège les données source plus élevées et les lignes verrouillées, sans aucune réécriture source",async()=>{
  const audit=(await rows("select * from public.final_player_season_stats_audit where id=$1",[baseId]))[0];
  expect(audit).toMatchObject({appearances:2,minutes:180,goals:2,assists:4,confirmed_clean_sheets:2});
  expect(Number(audit.rating)).toBe(7);
  expect((await rows("select * from public.final_player_season_stats_audit where id=$1",[lockedId]))[0]).toMatchObject({appearances:0,minutes:0,confirmed_clean_sheets:null});
  expect((await rows("select appearances,minutes,goals from player_season_stats where id=$1",[baseId]))[0]).toEqual({appearances:1,minutes:45,goals:0});
});
it("étranger limité aux Belges suivis, Europe non limitée aux Belges",async()=>{
  expect(await refresh(foreignMatch)).toBe(1);
  expect(await floor(player,abroad)).toMatchObject({goals:2,appearances:1});
  expect(await floor(foreign,abroad)).toBeUndefined();
  expect(await refresh(euroMatch)).toBe(1);
  expect(await floor(foreign,europe)).toMatchObject({appearances:1});
});
it("refuse un identifiant fournisseur contredisant l'identifiant Belfoot, même si le score concorde",async()=>{
  await db.query("update match_events set provider_player_id='20',player_id=$1 where match_id=$2",[teammate,second]);
  expect(await refresh(second)).toBe(1);
  expect(await floor(player)).toMatchObject({goals:1});
  await db.query("update match_events set provider_player_id=null,player_id=$1 where match_id=$2",[player,second]);
  expect(await refresh(second)).toBe(1);
  expect(await floor(player)).toMatchObject({goals:2});
});
it("une correction d'identité ou une annulation retire l'ancienne contribution",async()=>{
  await db.query("update match_player_stats set identity_superseded_by=$1 where match_id=$2 and player_id=$3",[key(100),first,player]);
  expect(await refresh(first)).toBe(1);
  expect(await floor(player)).toMatchObject({appearances:1,minutes:90,goals:1});
  await db.query("update matches set status='postponed',player_stats_synced_at=null where id=$1",[second]);
  expect(await refresh(second)).toBe(1);
  expect(await floor(player)).toBeUndefined();
});
it("trigger désactivé à l'installation, déclenchement uniquement sur une mise à jour finale",async()=>{
  expect((await rows("select tgenabled from pg_trigger where tgname='final_match_season_floor'"))[0].tgenabled).toBe("D");
  await db.exec("alter table matches enable trigger final_match_season_floor");
  await db.query("update matches set player_stats_synced_at=now() where id=$1",[other]);
  expect(await floor(unrelated)).toMatchObject({appearances:1});
  await db.query("update matches set status='postponed',player_stats_synced_at=null where id=$1",[other]);
  expect(await floor(unrelated)).toBeUndefined();
});
it("aucun accès client aux projections/RPC, service rôle autorisé",async()=>{
  expect((await rows("select has_table_privilege('anon','public.final_player_season_floors','select') as ok"))[0].ok).toBe(false);
  expect((await rows("select has_function_privilege('authenticated','public.refresh_final_match_season_floors(uuid)','execute') as ok"))[0].ok).toBe(false);
  expect((await rows("select relrowsecurity from pg_class where oid='public.final_player_season_floors'::regclass"))[0].relrowsecurity).toBe(true);
  await db.exec("set role service_role");
  try { expect(await refresh(foreignMatch)).toBe(0); } finally { await db.exec("reset role"); }
});

it("file privée : coalesce les marqueurs successifs sans recalcul dans la transaction du résultat",async()=>{
  await db.exec(await readFile(new URL("../../supabase/migrations/20261221004241_final_match_season_queue_shadow.sql",import.meta.url),"utf8"));
  expect((await rows("select tgenabled from pg_trigger where tgname='final_match_season_floor'"))[0].tgenabled).toBe("D");
  await db.exec("alter table matches enable trigger final_match_season_floor");
  await db.query("update matches set status='finished',player_stats_synced_at='2026-12-20T23:00:00Z' where id=$1",[other]);
  const firstVersion=(await rows("select version from public.final_match_season_queue where match_id=$1",[other]))[0].version;
  await db.query("update matches set events_synced_at='2026-12-20T23:01:00Z' where id=$1",[other]);
  const queue=await rows("select * from public.final_match_season_queue");
  expect(queue).toHaveLength(1);
  expect(queue[0].version).not.toBe(firstVersion);
  expect(await floor(unrelated)).toBeUndefined();
  expect((await rows("select public.drain_final_match_season_queue() as result"))[0].result).toMatchObject({status:"processed",changed:1,match_id:other});
  expect(await floor(unrelated)).toMatchObject({appearances:1,minutes:90});
  expect(await rows("select * from public.final_match_season_queue")).toEqual([]);
  expect((await rows("select public.drain_final_match_season_queue() as result"))[0].result).toEqual({status:"empty"});
});

it("échec du calcul isolé : résultat conservé, retry borné, aucun appel fournisseur",async()=>{
  await db.query("update matches set status='finished',player_stats_synced_at='2026-12-20T23:02:00Z' where id=$1",[second]);
  await db.exec("alter table public.final_player_season_floors add constraint test_projection_failure check(minutes=0) not valid");
  try {
    expect((await rows("select public.drain_final_match_season_queue() as result"))[0].result).toMatchObject({status:"retry",error:"23514"});
    expect((await rows("select status,player_stats_synced_at is not null as synced from matches where id=$1",[second]))[0]).toEqual({status:"finished",synced:true});
    const pending=(await rows("select attempts,last_error,next_attempt_at>clock_timestamp() as deferred from public.final_match_season_queue where match_id=$1",[second]))[0];
    expect(pending).toEqual({attempts:1,last_error:"23514",deferred:true});
    expect(await floor(player)).toBeUndefined();
    expect((await rows("select public.drain_final_match_season_queue() as result"))[0].result).toEqual({status:"empty"});
  } finally { await db.exec("alter table public.final_player_season_floors drop constraint test_projection_failure"); }
  await db.query("update public.final_match_season_queue set next_attempt_at=clock_timestamp() where match_id=$1",[second]);
  expect((await rows("select public.drain_final_match_season_queue() as result"))[0].result).toMatchObject({status:"processed",changed:1});
  expect(await floor(player)).toMatchObject({appearances:1,goals:1,minutes:90});
});

it("file et worker réservés au service",async()=>{
  expect((await rows("select has_table_privilege('authenticated','public.final_match_season_queue','select') as ok"))[0].ok).toBe(false);
  expect((await rows("select has_function_privilege('anon','public.drain_final_match_season_queue()','execute') as ok"))[0].ok).toBe(false);
  await db.exec("set role service_role");
  try { expect((await rows("select public.drain_final_match_season_queue() as result"))[0].result).toEqual({status:"empty"}); }
  finally { await db.exec("reset role"); }
});

it("étend la file aux sélections avec une vraie feuille et ignore les réponses vides",async()=>{
  await db.exec(await readFile(new URL("../../supabase/migrations/20261221010543_extend_final_match_season_scope.sql",import.meta.url),"utf8"));
  const national=key(101), nationals=key(102), nationalMatch=key(103), noStats=key(104);
  await db.query("insert into competitions(id,provider,external_id,name,competition_type,competition_scope,public_visible) values($1,'apifootball','587','Mondial U17','hybrid','international',true)",[national]);
  await db.query("insert into seasons values($1,$2)",[nationals,national]);
  // Pas d'appel provider ni de tâche si la feuille est absente.
  await db.query("insert into matches(id,competition_id,season_id,status,home_club_id,away_club_id,home_score,away_score,player_stats_synced_at,events_synced_at) values($1,$2,$3,'finished',$4,$5,0,0,now(),now())",[noStats,national,nationals,home,away]);
  expect(await rows("select * from public.final_match_season_queue")).toEqual([]);
  await db.query("insert into matches(id,competition_id,season_id,status,home_club_id,away_club_id,home_score,away_score) values($1,$2,$3,'finished',$4,$5,0,0)",[nationalMatch,national,nationals,home,away]);
  // Un joueur étranger non suivi peut contribuer à une compétition publique.
  await db.query("insert into match_player_stats(match_id,competition_id,club_id,player_id,player_external_id,minutes,starter,goals,assists,yellow,red,rating,goals_conceded,position) values($1,$2,$3,$4,'22',90,true,0,0,0,0,7,0,'G')",[nationalMatch,national,home,foreign]);
  await db.query("update matches set player_stats_synced_at=now(),lineups_synced_at=now() where id=$1",[nationalMatch]);
  expect(await rows("select match_id from public.final_match_season_queue")).toEqual([{match_id:nationalMatch}]);
  expect((await rows("select public.drain_final_match_season_queue() as result"))[0].result).toMatchObject({status:"processed",changed:1});
  expect(await floor(foreign,national)).toMatchObject({appearances:1,minutes:90,clean_sheets:1});
  // En cas de correction/suppression de l'ancienne feuille, ne pas ignorer la
  // tâche sous prétexte qu'aucune minute ne subsiste.
  await db.query("delete from match_player_stats where match_id=$1",[nationalMatch]);
  await db.query("update matches set player_stats_synced_at='2026-12-20T23:59:00Z' where id=$1",[nationalMatch]);
  expect((await rows("select public.drain_final_match_season_queue() as result"))[0].result).toMatchObject({status:"processed",changed:1});
  expect(await floor(foreign,national)).toBeUndefined();
  // L'ancien périmètre étranger privé reste limité aux Belges suivis.
  expect(await refresh(foreignMatch)).toBe(0);
  expect(await floor(foreign,abroad)).toBeUndefined();
});

it("publie seulement des bornes fraîchement vérifiées, garde les imports et ne révèle pas les preuves",async()=>{
  await db.exec(await readFile(new URL("../../supabase/migrations/20261219095319_public_player_season_stats_cup_sheets.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../../supabase/migrations/20261221083742_publish_verified_final_season_projections.sql",import.meta.url),"utf8"));
  await db.exec(await readFile(new URL("../../supabase/migrations/20261221084409_optimize_final_season_projection_proof.sql",import.meta.url),"utf8"));
  await db.exec("grant select on players,clubs,competitions,seasons,matches,match_player_stats,match_events,player_season_stats to anon,authenticated");
  const readPublic=async(id,view="public_reconciled_player_season_imports")=>{
    await db.exec("set role anon");
    try {return await rows(`select * from public.${view} where player_id=$1 order by competition_id`,[id]);}
    finally {await db.exec("reset role");}
  };
  expect(await rows("select count(*)::int as n from belfoot_projection.final_player_season_public")).toEqual([{n:0}]);
  await refresh(second);
  const projected=(await readPublic(player)).find(r=>r.competition_id===league);
  expect(projected).toMatchObject({id:baseId,appearances:1,minutes:90,assists:4,goals:1});
  expect((await readPublic(teammate)).find(r=>r.competition_id===league)).toMatchObject({id:lockedId,appearances:0,minutes:0});
  expect((await rows("select has_table_privilege('anon','public.final_player_season_floors','select') as ok,has_column_privilege('anon','belfoot_projection.final_player_season_public','proof','select') as proof,has_table_privilege('anon','belfoot_projection.final_player_season_public','insert') as writes"))[0]).toEqual({ok:false,proof:false,writes:false});
  await db.query("update match_events set provider_player_id='21' where match_id=$1",[second]);
  expect((await readPublic(player)).find(r=>r.competition_id===league)).toMatchObject({id:baseId,minutes:45,goals:0});
  await db.query("update match_events set provider_player_id=null where match_id=$1",[second]);
  expect((await readPublic(player)).find(r=>r.competition_id===league)).toMatchObject({id:baseId,minutes:90,goals:1});
  // Direct correction without a final-match marker: old cache falls out of the
  // public result immediately, even though no queue worker has run yet.
  await db.query("update match_player_stats set minutes=50,goals=0 where match_id=$1 and player_id=$2",[second,player]);
  expect((await readPublic(player)).find(r=>r.competition_id===league)).toMatchObject({id:baseId,minutes:45,goals:0});
  await refresh(second);
  expect((await readPublic(player)).find(r=>r.competition_id===league)).toMatchObject({id:baseId,minutes:50,goals:0});
  // Replaying the same data does not write another aggregation.
  expect(await refresh(second)).toBe(0);
  // A new season row based on sheets is projected for an international player.
  await refresh(euroMatch);
  expect((await readPublic(foreign)).find(r=>r.competition_id===europe)).toMatchObject({appearances:1,minutes:90,source:"match-sheets"});
  // Legacy cup rows remain visible exactly once and keep their original totals.
  await refresh(foreignMatch);
  const cups=(await readPublic(player,"public_reconciled_player_season_stats")).filter(r=>r.competition_id===abroad);
  expect(cups).toHaveLength(1);
  expect(cups[0]).toMatchObject({appearances:1,minutes:90,goals:2});
});

it("pilote fermé par défaut, quatre réservations maximum, ticket privé et non rejouable",async()=>{
  await db.exec(await readFile(new URL("../../supabase/migrations/20261221095016_bound_final_match_projection_pilot.sql",import.meta.url),"utf8"));
  const reserve=async()=>(await rows("select public.reserve_final_match_season_pilot() as r"))[0].r;
  const drain=async(ticket)=>(await rows("select public.drain_final_match_season_pilot($1) as r",[ticket]))[0].r;
  await db.exec("delete from public.final_match_season_queue");
  expect(await reserve()).toEqual({status:"paused"});
  await db.query("update matches set events_synced_at='2026-12-21T01:00:00Z' where id=$1",[other]);
  expect(await rows("select * from public.final_match_season_queue")).toEqual([]);
  expect((await rows("select has_table_privilege('anon','belfoot_projection.final_match_season_pilot','select') as ok,has_function_privilege('anon','public.reserve_final_match_season_pilot()','execute') as reserve,has_function_privilege('authenticated','public.drain_final_match_season_pilot(uuid)','execute') as drain"))[0]).toEqual({ok:false,reserve:false,drain:false});
  await db.exec("insert into belfoot_projection.final_match_season_pilot(id,starts_at,expires_at,remaining_attempts) values(1,clock_timestamp(),clock_timestamp()+interval '23 hours',4)");
  expect(await reserve()).toEqual({status:"empty"});
  expect((await rows("select remaining_attempts from belfoot_projection.final_match_season_pilot"))[0]).toEqual({remaining_attempts:4});
  // Chaque événement de test a un marqueur distinct, même lorsque PGlite exécute deux requêtes dans la même milliseconde.
  for(let i=0;i<4;i++){
    await db.query("update matches set events_synced_at=events_synced_at+interval '1 second' where id=$1",[other]);
    await db.exec("set role service_role");
    let ticket;
    try {
      ticket=await reserve();
      expect(ticket).toMatchObject({status:"reserved",remaining:3-i});
      if(i<3) expect(await reserve()).toEqual({status:"busy"});
      expect(await drain(ticket.ticket)).toMatchObject({status:"processed"});
      expect(await drain(ticket.ticket)).toEqual({status:"paused"});
    } finally {await db.exec("reset role");}
  }
  expect(await reserve()).toEqual({status:"paused"});
  await db.query("update matches set events_synced_at=events_synced_at+interval '1 second' where id=$1",[other]);
  expect(await rows("select * from public.final_match_season_queue")).toEqual([]);
  // Un ticket abandonné (ex. timeout) reste comptabilisé. L'expiration ferme
  // également le producteur ; aucune ancienne tâche n'est lancée.
  await db.exec("update belfoot_projection.final_match_season_pilot set remaining_attempts=1");
  await db.query("update matches set events_synced_at=events_synced_at+interval '1 second' where id=$1",[other]);
  const ticket=await reserve();
  expect(ticket).toMatchObject({status:"reserved",remaining:0});
  await db.exec("update belfoot_projection.final_match_season_pilot set starts_at=clock_timestamp()-interval '2 hours',expires_at=clock_timestamp()-interval '1 hour'");
  expect(await reserve()).toEqual({status:"paused"});
  expect(await drain(ticket.ticket)).toEqual({status:"paused"});
  expect((await rows("select remaining_attempts from belfoot_projection.final_match_season_pilot"))[0]).toEqual({remaining_attempts:0});
  expect(await rows("select match_id from public.final_match_season_queue")).toEqual([{match_id:other}]);
});

it("palier 2 : fermé par la migration, 400 tentatives et 8 jours au plus, ouverture sans doublon",async()=>{
  const sql=(file)=>readFile(new URL("../../supabase/"+file,import.meta.url),"utf8");
  const pilot=async()=>(await rows("select remaining_attempts,extract(epoch from expires_at-starts_at)/3600 as hours,reservation from belfoot_projection.final_match_season_pilot"))[0];
  await db.exec("delete from public.final_match_season_queue; insert into public.final_match_season_queue(match_id) values('"+other+"'); update belfoot_projection.final_match_season_pilot set remaining_attempts=0,reservation=null,reserved_until=null; create table public.site_settings(id integer primary key,data jsonb);");
  await db.exec("begin; "+await sql("migrations/20261222123308_final_match_pilot_second_step.sql")+" commit;");
  expect((await pilot()).remaining_attempts).toBe(0);
  expect((await rows("select public.reserve_final_match_season_pilot() as r"))[0].r).toEqual({status:"paused"});
  await expect(db.exec("update belfoot_projection.final_match_season_pilot set remaining_attempts=401")).rejects.toThrow();
  await expect(db.exec("update belfoot_projection.final_match_season_pilot set expires_at=starts_at+interval '193 hours'")).rejects.toThrow();
  const open=await sql("final_match_pilot_open.sql");
  // Sans réglages du site, le pilote reste fermé.
  await expect(db.exec(open)).rejects.toThrow("Réglages du site introuvables");
  expect((await pilot()).remaining_attempts).toBe(0);
  await db.exec("insert into public.site_settings values(1,'{\"_rev\":7,\"autre\":true}')");
  await db.exec(open);
  expect(await pilot()).toMatchObject({remaining_attempts:400,reservation:null});
  expect(Number((await pilot()).hours)).toBe(192);
  const [{data,aligned}]=await rows("select s.data,(s.data->>'football_final_match_queue_pilot_until')::timestamptz=p.expires_at as aligned from public.site_settings s,belfoot_projection.final_match_season_pilot p");
  expect(data).toMatchObject({_rev:8,autre:true,football_final_match_queue_enabled:true}); expect(aligned).toBe(true);
  await expect(db.exec(open)).rejects.toThrow("encore ouvert");
  const ticket=(await rows("select public.reserve_final_match_season_pilot() as r"))[0].r;
  expect(ticket).toMatchObject({status:"reserved",remaining:399});
  expect((await rows("select public.drain_final_match_season_pilot($1) as r",[ticket.ticket]))[0].r).toMatchObject({status:"processed",match_id:other});
  expect(await rows("select * from public.final_match_season_queue")).toEqual([]);
});

it("reprise des matchs manqués : uniquement les cumuls publics en retard, un match par joueur, Belgique d'abord",async()=>{
  const backlog=await readFile(new URL("../../supabase/final_match_pilot_backlog.sql",import.meta.url),"utf8");
  await db.exec("alter table public.matches add column if not exists kickoff timestamptz; delete from public.final_match_season_queue; update public.competitions set public_visible=true where id in ('"+league+"','"+europe+"');");
  const ids=[key(60),key(61),key(62)];
  for(const [id,comp,s,day] of [[ids[0],league,season,"2026-12-13"],[ids[1],league,season,"2026-12-20"],[ids[2],europe,euroSeason,"2026-12-21"]]){
    await db.query("insert into matches(id,competition_id,season_id,status,home_club_id,away_club_id,home_score,away_score,player_stats_synced_at,kickoff) values($1,$2,$3,'finished',$4,$5,0,0,now(),$6)",[id,comp,s,home,away,day]);
    await db.query("insert into match_player_stats(match_id,competition_id,club_id,player_id,player_external_id,minutes,starter,goals) values($1,$2,$3,$4,'23',90,true,0)",[id,comp,home,unrelated]);
  }
  await db.query("delete from public.final_match_season_queue");
  await db.exec(backlog);
  const queued=(await rows("select match_id from public.final_match_season_queue order by next_attempt_at")).map(r=>r.match_id);
  expect(queued.indexOf(ids[1])).toBeGreaterThanOrEqual(0);
  expect(queued.indexOf(ids[2])).toBeGreaterThan(queued.indexOf(ids[1]));
  expect(queued).not.toContain(ids[0]);
  await db.exec(backlog);
  expect(await rows("select match_id from public.final_match_season_queue")).toHaveLength(queued.length);
  // Après la reprise, seule la ligne verrouillée par l'admin reste en retard : elle est protégée.
  for(const id of queued) await refresh(id);
  await db.query("delete from public.final_match_season_queue");
  await db.exec(backlog);
  expect(await rows("select match_id from public.final_match_season_queue")).toEqual([{match_id:first}]);
  await db.query("delete from public.final_match_season_queue");
  // Un signal reçu ensuite passe après la reprise.
  await db.query("insert into public.final_match_season_queue(match_id,next_attempt_at) values($1,now()-interval '20 days')",[ids[1]]);
  await db.query("insert into public.final_match_season_queue(match_id) values($1)",[ids[0]]);
  expect((await rows("select match_id from public.final_match_season_queue order by next_attempt_at desc limit 1"))[0].match_id).toBe(ids[0]);
});

it("mode permanent : priorité aux compétitions affichées, échecs isolés, crédit du jour, rattrapage des oublis",async()=>{
  const sql=(file)=>readFile(new URL("../../supabase/"+file,import.meta.url),"utf8");
  const reserve=async()=>(await rows("select public.reserve_final_match_season_pilot() as r"))[0].r;
  const drain=async(ticket)=>(await rows("select public.drain_final_match_season_pilot($1) as r",[ticket]))[0].r;
  const pilot=async()=>(await rows("select permanent,remaining_attempts as credit,failures,reservation from belfoot_projection.final_match_season_pilot"))[0];
  const queue=async()=>(await rows("select match_id from public.final_match_season_queue order by next_attempt_at,queued_at,match_id")).map(r=>r.match_id);
  await db.exec("begin; "+await sql("migrations/20261222132312_permanent_final_match_projection.sql")+" commit;");
  expect((await pilot()).permanent).toBe(false);
  await db.exec("delete from public.final_match_season_queue");
  const open=await sql("final_match_permanent_open.sql");
  await db.exec(open);
  await expect(db.exec(open)).rejects.toThrow("déjà permanent");
  expect(await pilot()).toMatchObject({permanent:true,credit:240,failures:0});
  expect((await rows("select data->>'football_final_match_queue_pilot_until' as u from public.site_settings"))[0].u).toBe("permanent");
  expect(await reserve()).toEqual({status:"empty"});

  // Pro League affichée, coupe étrangère masquée : la première passe devant, même arrivée après.
  await db.query("update matches set events_synced_at=events_synced_at+interval '1 minute' where id=$1",[foreignMatch]);
  await db.query("update matches set events_synced_at=events_synced_at+interval '1 minute' where id=$1",[other]);
  expect(await queue()).toEqual([other,foreignMatch]);

  // Un match en erreur est mis de côté ; le suivant est traité et remet les échecs à zéro.
  await db.exec("alter function public.refresh_final_match_season_floors(uuid) rename to refresh_reel; create function public.refresh_final_match_season_floors(target uuid) returns integer language plpgsql as $f$ begin if target='"+other+"' then raise exception 'panne'; end if; return public.refresh_reel(target); end $f$;");
  expect(await drain((await reserve()).ticket)).toMatchObject({status:"retry",match_id:other});
  expect(await pilot()).toMatchObject({credit:239,failures:1});
  expect(await drain((await reserve()).ticket)).toMatchObject({status:"processed",match_id:foreignMatch});
  expect(await pilot()).toMatchObject({credit:238,failures:0});
  expect(await reserve()).toEqual({status:"empty"});

  // Calcul expiré : le ticket n'est jamais rendu, le match quitte quand même la tête de file.
  await db.exec("update public.final_match_season_queue set next_attempt_at=clock_timestamp()-interval '1 day',attempts=0");
  expect((await reserve()).status).toBe("reserved");
  expect(await reserve()).toEqual({status:"busy"});
  await db.exec("update belfoot_projection.final_match_season_pilot set reserved_until=clock_timestamp()-interval '1 second'");
  expect(await reserve()).toEqual({status:"empty"});
  expect((await rows("select attempts,last_error from public.final_match_season_queue"))[0]).toEqual({attempts:1,last_error:"timeout"});
  expect(await pilot()).toMatchObject({failures:1,reservation:null});

  // Trois échecs d'affilée : pause. Un nouveau match reste pourtant en file.
  await db.exec("update belfoot_projection.final_match_season_pilot set failures=2; update public.final_match_season_queue set next_attempt_at=clock_timestamp()-interval '1 day'");
  expect(await drain((await reserve()).ticket)).toMatchObject({status:"retry"});
  expect(await reserve()).toEqual({status:"paused"});
  await db.query("update matches set events_synced_at=events_synced_at+interval '1 minute' where id=$1",[euroMatch]);
  expect(await queue()).toContain(euroMatch);

  // Le lendemain : crédit neuf, et un match récent jamais recalculé revient en file.
  await db.exec("drop function public.refresh_final_match_season_floors(uuid); alter function public.refresh_reel(uuid) rename to refresh_final_match_season_floors; delete from public.final_match_season_queue;");
  await db.query("update matches set kickoff=case when id in ($1,$2) then now()-interval '3 days' else now()-interval '30 days' end",[other,foreignMatch]);
  await db.query("delete from public.final_player_season_floors where evidence_match_ids @> array[$1::uuid]",[other]);
  await db.exec("update belfoot_projection.final_match_season_pilot set credited_on=credited_on-1");
  expect(await reserve()).toEqual({status:"empty"});
  expect(await pilot()).toMatchObject({credit:240,failures:0});
  const missed=async()=>(await rows("select public.queue_missed_final_match_floors() as n"))[0].n;
  expect(await missed()).toBe(1);
  expect(await queue()).toEqual([other]);
  const next=await reserve();
  expect(next).toMatchObject({status:"reserved",remaining:239});
  expect(await drain(next.ticket)).toMatchObject({status:"processed",match_id:other});
  expect((await rows("select has_function_privilege('anon','public.queue_missed_final_match_floors()','execute') as a"))[0].a).toBe(false);
  // Une seule vérification par jour.
  await db.query("delete from public.final_player_season_floors where evidence_match_ids @> array[$1::uuid]",[other]);
  expect(await missed()).toBe(0);
  // Arrêt documenté : la file est conservée.
  const stop=open.split("--   update")[1].split(";")[0].replace(/^-- */gm,"");
  await db.exec("update"+stop);
  expect(await reserve()).toEqual({status:"paused"});
  expect(await pilot()).toMatchObject({permanent:false,credit:0});
});

it("lecture rapide : aucune preuve à la lecture, mais corrections, retraits et cumuls périmés sont repris",async()=>{
  await db.exec("begin; "+await readFile(new URL("../../supabase/migrations/20261222150420_fast_final_projection_reads.sql",import.meta.url),"utf8")+" commit;");
  await db.exec("update belfoot_projection.final_match_season_pilot set permanent=true,starts_at=clock_timestamp()-interval '1 minute',expires_at='infinity',remaining_attempts=240; delete from public.final_match_season_queue; update matches set status='finished' where id in ('"+first+"','"+second+"','"+euroMatch+"')");
  await refresh(second); await refresh(euroMatch); await db.exec("delete from public.final_match_season_queue");
  const shown=async(id,comp)=>{
    await db.exec("set role anon");
    try {return (await rows("select minutes,goals,source from public.public_reconciled_player_season_imports where player_id=$1 and competition_id=$2",[id,comp]))[0];}
    finally {await db.exec("reset role");}
  };
  const queue=async()=>(await rows("select match_id from public.final_match_season_queue")).map(r=>r.match_id);
  const verify=async(n=200)=>(await rows("select public.verify_final_projections($1) as n",[n]))[0].n;
  // Les visiteurs n'ont plus accès au calcul de preuve, qui coûtait 99 % du temps de lecture.
  expect((await rows("select has_function_privilege('anon','belfoot_projection.final_season_projection_proof(uuid,uuid,uuid)','execute') as preuve,has_function_privilege('anon','public.verify_final_projections(integer)','execute') as controle"))[0]).toEqual({preuve:false,controle:false});
  expect(await shown(foreign,europe)).toMatchObject({minutes:90,source:"match-sheets"});
  expect(await verify()).toBe(0);
  expect(await queue()).toEqual([]);

  // Feuille corrigée : le match revient en file, puis le nouveau cumul est affiché.
  await db.query("update match_player_stats set rating=5 where match_id=$1",[euroMatch]);
  expect(await queue()).toEqual([]);
  await db.query("update match_player_stats set minutes=70 where match_id=$1 and player_id=$2",[euroMatch,foreign]);
  expect(await queue()).toEqual([euroMatch]);
  await refresh(euroMatch);
  expect(await shown(foreign,europe)).toMatchObject({minutes:70});

  // Une feuille hors de tout cumul (direct) ne met rien en file.
  await db.exec("delete from public.final_match_season_queue");
  await db.query("update match_player_stats set minutes=minutes+1 where match_id=$1",[live]);
  expect(await queue()).toEqual([]);

  // Changement que rien ne signale : repéré par la vérification de fond.
  await db.query("update match_player_stats set rating=9 where match_id=$1",[euroMatch]);
  expect(await verify()).toBeGreaterThanOrEqual(1);
  expect(await queue()).toEqual([euroMatch]);
  await refresh(euroMatch); await db.exec("delete from public.final_match_season_queue");
  expect(await verify()).toBe(0);
  // Lots : les moins récemment contrôlés d'abord.
  await db.exec("update belfoot_projection.final_player_season_public set checked_at=now()-interval '1 day'");
  await verify(1);
  expect((await rows("select count(*)::int as n from belfoot_projection.final_player_season_public where checked_at>now()-interval '1 hour'"))[0].n).toBe(1);

  // Match annulé : le cumul disparaît aussitôt, sans attendre le recalcul.
  await db.query("update matches set status='cancelled' where id=$1",[euroMatch]);
  expect(await shown(foreign,europe)).toBeUndefined();
  expect(await queue()).toEqual([euroMatch]);
});

it("note moyenne : nos feuilles d'abord, jamais une moyenne faussée par le banc",async()=>{
  const types=()=>rows("select attname,atttypid::regtype::text as type from pg_attribute where attrelid='public.public_reconciled_player_season_imports'::regclass and attnum>0 order by attnum");
  const before=await types();
  await db.exec("begin; "+await readFile(new URL("../../supabase/migrations/20270101150000_fair_season_ratings.sql",import.meta.url),"utf8")+" commit;");
  expect(await types()).toEqual(before);
  const P=key(91), one=key(92), few=key(93), lock=key(94), good=key(95), low=key(96);
  for(const [id,ext] of [[P,"91"],[one,"92"],[few,"93"],[lock,"94"],[good,"95"],[low,"96"]]) await db.query("insert into players values($1,'apifootball',$2,true,true,'Belgium','Belgium')",[id,ext]);
  const stat=(id,n,rating,locked=false)=>db.query("insert into player_season_stats(id,player_id,club_id,competition_id,season_id,season,locked,appearances,lineups,minutes,goals,assists,yellow,red,rating) values(gen_random_uuid(),$1,$2,$3,$4,'2026',$5,$6,0,$6,0,0,0,0,$7)",[id,home,league,season,locked,n,rating]);
  const sheets=(id,n,rated,total)=>db.query("insert into belfoot_projection.final_player_season_public(player_id,club_id,competition_id,season_id,appearances,lineups,minutes,goals,assists,yellow,red,rated,rating_sum,clean_sheets,proof) values($1,$2,$3,$4,$5,0,$5,0,0,0,0,$6,$7,0,'x')",[id,home,league,season,n,rated,total]);
  await stat(P,10,4.07); await sheets(P,8,4,27.16);
  await stat(one,1,1.73); await sheets(one,1,1,6.9);
  await stat(few,9,5.2); await sheets(few,2,2,14);
  await stat(lock,9,5.1,true); await sheets(lock,9,9,63);
  await stat(good,9,6.4); await stat(low,9,5.9);
  const note=async(id)=>{const r=(await rows("select rating from public.public_reconciled_player_season_imports where player_id=$1",[id]))[0].rating; return r===null?null:Number(r);};
  expect(await note(P)).toBeCloseTo(6.79);
  expect(await note(one)).toBe(6.9);
  expect(await note(few)).toBeNull();
  expect(await note(lock)).toBe(5.1);
  expect(await note(good)).toBe(6.4);
  expect(await note(low)).toBeNull();
});
