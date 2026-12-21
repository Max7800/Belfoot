#!/usr/bin/env bash
set -euo pipefail

# Ne jamais pointer ce test vers la production.
if [[ "${PGDATABASE:-}" != "belfoot_test" || "${PGHOST:-}" != "localhost" ]]; then
  echo "Base de test locale requise" >&2
  exit 1
fi

# Les rôles ont été préparés par rbfaConcurrency.sh. Base séparée pour éviter
# toute interaction avec les tables minimales de ses tests.
psql -v ON_ERROR_STOP=1 -c 'create database belfoot_projection_test'
export PGDATABASE=belfoot_projection_test
psql -v ON_ERROR_STOP=1 <<'SQL'
create table players(id uuid primary key, source text, external_id text, tracked boolean, active boolean, nationality text, country text);
create table clubs(id uuid primary key);
create table competitions(id uuid primary key,provider text,external_id text,name text,competition_type text,competition_scope text);
create table seasons(id uuid primary key,competition_id uuid);
create table matches(id uuid primary key,competition_id uuid,season_id uuid,status text,source text default 'apifootball',external_id text default gen_random_uuid()::text,home_club_id uuid,away_club_id uuid,home_score integer,away_score integer,ext jsonb not null default '{}',player_stats_synced_at timestamptz,lineups_synced_at timestamptz,events_synced_at timestamptz);
create table match_player_stats(id uuid primary key default gen_random_uuid(),match_id uuid,competition_id uuid,club_id uuid,player_id uuid,player_external_id text,source text default 'apifootball',identity_superseded_by uuid,minutes integer,starter boolean,goals integer,assists integer,yellow integer,red integer,rating numeric,goals_conceded integer,position text,verified_goal_source text,verified_goals integer,verified_assist_source text,verified_assists integer);
create table match_events(match_id uuid,club_id uuid,player_id uuid,provider_player_id text,provider_assist_id text,source text default 'apifootball',type text,detail text);
create table player_season_stats(id uuid primary key,player_id uuid,club_id uuid,competition_id uuid,season_id uuid,season text,source text default 'apifootball',locked boolean,identity_superseded_by uuid,appearances integer,lineups integer,minutes integer,goals integer,assists integer,yellow integer,red integer,rating numeric);
create index on match_player_stats(player_id,match_id);
create index on match_player_stats(match_id,club_id);
create index on match_events(match_id);
insert into competitions values ('10000000-0000-4000-8000-000000000001','apifootball','145','Challenger Pro League','league','belgique');
insert into seasons values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');
insert into clubs values ('30000000-0000-4000-8000-000000000001'),('30000000-0000-4000-8000-000000000002');
insert into players values ('40000000-0000-4000-8000-000000000001','apifootball','20',true,true,'Belgium','Belgium');
insert into matches(id,competition_id,season_id,status,home_club_id,away_club_id,home_score,away_score,player_stats_synced_at,lineups_synced_at,events_synced_at)
select id,'10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','live','30000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002',1,0,null,null,null
from (values ('50000000-0000-4000-8000-000000000001'::uuid),('50000000-0000-4000-8000-000000000002'::uuid)) as x(id);
insert into match_player_stats(match_id,competition_id,club_id,player_id,player_external_id,minutes,starter,goals,assists,yellow,red,rating,goals_conceded,position)
select id,competition_id,home_club_id,'40000000-0000-4000-8000-000000000001','20',90,true,1,0,0,0,7,0,'F' from matches;
insert into player_season_stats(id,player_id,club_id,competition_id,season_id,season,locked,appearances,lineups,minutes,goals,assists,yellow,red,rating)
values ('60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','2026',false,1,1,90,1,0,0,0,7);
SQL
psql -v ON_ERROR_STOP=1 -1 -f supabase/migrations/20261220230545_final_match_season_floors_shadow.sql
psql -v ON_ERROR_STOP=1 -1 -f supabase/migrations/20261221002639_optimize_final_match_season_floors.sql

outdir="$(mktemp -d)"
trap 'rm -rf "$outdir"' EXIT
# Worker A finalise le premier match et maintient le verrou de campagne.
PGAPPNAME=projection_first psql -v ON_ERROR_STOP=1 >"$outdir/first" 2>&1 <<'SQL' &
begin;
update matches set status='finished',player_stats_synced_at=now(),lineups_synced_at=now(),events_synced_at=now() where id='50000000-0000-4000-8000-000000000001';
select public.refresh_final_match_season_floors('50000000-0000-4000-8000-000000000001');
select pg_sleep(5);
commit;
SQL
first_pid=$!
for attempt in {1..50}; do
  held="$(psql -Atc "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='projection_first' and l.locktype='advisory' and l.granted")"
  [[ "$held" -gt 0 ]] && break
  sleep 0.1
done
[[ "${held:-0}" -gt 0 ]] || { cat "$outdir/first"; exit 1; }

# Worker B finalise une autre feuille du MÊME joueur pendant A.
# Il doit relire la campagne après acquisition du verrou, jamais perdre le match A.
PGAPPNAME=projection_second psql -v ON_ERROR_STOP=1 >"$outdir/second" 2>&1 <<'SQL' &
begin;
update matches set status='finished',player_stats_synced_at=now(),lineups_synced_at=now(),events_synced_at=now() where id='50000000-0000-4000-8000-000000000002';
select public.refresh_final_match_season_floors('50000000-0000-4000-8000-000000000002');
commit;
SQL
second_pid=$!
for attempt in {1..30}; do
  waiting="$(psql -Atc "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='projection_second' and l.locktype='advisory' and not l.granted")"
  [[ "$waiting" -gt 0 ]] && break
  sleep 0.1
done
[[ "${waiting:-0}" -gt 0 ]] || { cat "$outdir/first" "$outdir/second"; exit 1; }
wait "$first_pid" || { cat "$outdir/first"; exit 1; }
wait "$second_pid" || { cat "$outdir/second"; exit 1; }
result="$(psql -Atc 'select count(*),sum(appearances),sum(minutes),sum(goals) from public.final_player_season_floors')"
[[ "$result" == "1|2|180|2" ]] || { echo "Projection incohérente : $result"; exit 1; }
replay="$(psql -Atc "select public.refresh_final_match_season_floors('50000000-0000-4000-8000-000000000001')")"
[[ "$replay" == "0" ]] || { echo "Rejeu non idempotent : $replay"; exit 1; }
source="$(psql -Atc 'select appearances,minutes,goals from public.player_season_stats')"
[[ "$source" == "1|90|1" ]] || { echo "Agrégat source modifié : $source"; exit 1; }
echo "Projection : deux fins de match concurrentes et rejeu vérifiés."

# Test de contention de la file : on bloque volontairement le verrou de
# campagne, puis une nouvelle version de la feuille réinitialise le report.
psql -v ON_ERROR_STOP=1 -1 -f supabase/migrations/20261221004241_final_match_season_queue_shadow.sql
psql -v ON_ERROR_STOP=1 <<'SQL'
alter table public.matches enable trigger final_match_season_floor;
update matches set events_synced_at='2026-12-20T23:00:00Z' where id='50000000-0000-4000-8000-000000000001';
SQL
original_version="$(psql -Atc "select version from public.final_match_season_queue")"
PGAPPNAME=projection_blocker psql -v ON_ERROR_STOP=1 >"$outdir/blocker" 2>&1 <<'SQL' &
begin;
select pg_advisory_xact_lock(hashtextextended('10000000-0000-4000-8000-000000000001:20000000-0000-4000-8000-000000000001',0));
select pg_sleep(3);
commit;
SQL
blocker_pid=$!
for attempt in {1..30}; do
  held="$(psql -Atc "select count(*) from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name='projection_blocker' and l.locktype='advisory' and l.granted")"
  [[ "$held" -gt 0 ]] && break
  sleep 0.1
done
[[ "${held:-0}" -gt 0 ]] || { cat "$outdir/blocker"; exit 1; }
# Au lieu d'attendre, le worker en timeout reporte le calcul et laisse la file.
result="$(psql -Atc "select public.drain_final_match_season_queue()->>'status'")"
[[ "$result" == "retry" ]] || { echo "Worker aurait dû reporter : $result"; exit 1; }
wait "$blocker_pid" || { cat "$outdir/blocker"; exit 1; }
attempts="$(psql -Atc "select attempts from public.final_match_season_queue")"
[[ "$attempts" == "1" ]] || { echo "Retry non enregistré"; exit 1; }
# Une correction source remet immédiatement la nouvelle version en file sans
# attendre l'ancien backoff. Le worker suivant peut la traiter normalement.
psql -v ON_ERROR_STOP=1 <<'SQL'
update match_player_stats set minutes=75 where match_id='50000000-0000-4000-8000-000000000001';
update matches set player_stats_synced_at='2026-12-20T23:01:00Z' where id='50000000-0000-4000-8000-000000000001';
SQL
new_version="$(psql -Atc "select version from public.final_match_season_queue")"
[[ "$new_version" != "$original_version" ]] || { echo "Version non renouvelée"; exit 1; }
result="$(psql -Atc "select public.drain_final_match_season_queue()->>'status'")"
[[ "$result" == "processed" ]] || { echo "Worker non récupéré : $result"; exit 1; }
result="$(psql -Atc 'select count(*),sum(appearances),sum(minutes),sum(goals) from public.final_player_season_floors')"
[[ "$result" == "1|2|165|2" ]] || { echo "Correction perdue : $result"; exit 1; }
echo "File : contention reportée, correction source reprise sans doublon."

# Simuler un calcul lent sans modifier le code de production : enveloppe
# temporaire dans la base de test uniquement. Une correction qui arrive
# pendant le calcul doit conserver sa génération en file.
psql -v ON_ERROR_STOP=1 <<'SQL'
alter function public.refresh_final_match_season_floors(uuid) rename to refresh_final_match_season_floors_test_inner;
create function public.refresh_final_match_season_floors(target_match_id uuid) returns integer language plpgsql set search_path='' as $$
begin
  perform pg_sleep(3);
  return public.refresh_final_match_season_floors_test_inner(target_match_id);
end;
$$;
update matches set events_synced_at='2026-12-20T23:03:00Z' where id='50000000-0000-4000-8000-000000000001';
SQL
original_version="$(psql -Atc "select version from public.final_match_season_queue")"
PGAPPNAME=projection_slow psql -v ON_ERROR_STOP=1 >"$outdir/slow" 2>&1 <<'SQL' &
select public.drain_final_match_season_queue();
SQL
slow_pid=$!
for attempt in {1..30}; do
  sleeping="$(psql -Atc "select count(*) from pg_stat_activity where application_name='projection_slow' and wait_event='PgSleep'")"
  [[ "$sleeping" -gt 0 ]] && break
  sleep 0.1
done
[[ "${sleeping:-0}" -gt 0 ]] || { cat "$outdir/slow"; exit 1; }
busy="$(psql -Atc "select public.drain_final_match_season_queue()->>'status'")"
[[ "$busy" == "busy" ]] || { echo "Deux workers actifs : $busy"; exit 1; }
# La source n'attend pas les trois secondes du travailleur.
psql -v ON_ERROR_STOP=1 <<'SQL'
set statement_timeout='1s';
update match_player_stats set minutes=65 where match_id='50000000-0000-4000-8000-000000000001';
update matches set player_stats_synced_at='2026-12-20T23:04:00Z' where id='50000000-0000-4000-8000-000000000001';
SQL
wait "$slow_pid" || { cat "$outdir/slow"; exit 1; }
new_version="$(psql -Atc "select version from public.final_match_season_queue")"
[[ -n "$new_version" && "$new_version" != "$original_version" ]] || { echo "Nouvelle génération perdue"; exit 1; }
psql -v ON_ERROR_STOP=1 <<'SQL'
drop function public.refresh_final_match_season_floors(uuid);
alter function public.refresh_final_match_season_floors_test_inner(uuid) rename to refresh_final_match_season_floors;
SQL
result="$(psql -Atc "select public.drain_final_match_season_queue()->>'status'")"
[[ "$result" == "processed" ]] || { echo "Nouvelle génération non traitée : $result"; exit 1; }
result="$(psql -Atc 'select count(*),sum(appearances),sum(minutes),sum(goals) from public.final_player_season_floors')"
[[ "$result" == "1|2|155|2" ]] || { echo "Correction perdue pendant calcul : $result"; exit 1; }
[[ "$(psql -Atc 'select count(*) from public.final_match_season_queue')" == "0" ]] || { echo "File non vidée"; exit 1; }
echo "File : génération concurrente conservée et double worker évité."

# Le crédit du pilote est réservé avant le calcul et partagé par les
# instances Vercel concurrentes. Base minimale de test, aucune donnée réelle.
psql -v ON_ERROR_STOP=1 <<'SQL'
create schema belfoot_projection;
alter table public.competitions add column public_visible boolean default true;
SQL
psql -v ON_ERROR_STOP=1 -1 -f supabase/migrations/20261221095016_bound_final_match_projection_pilot.sql
psql -v ON_ERROR_STOP=1 <<'SQL'
insert into belfoot_projection.final_match_season_pilot(id,starts_at,expires_at,remaining_attempts)
values(1,now(),now()+interval '23 hours',4);
update matches set events_synced_at='2026-12-20T23:05:00Z' where id='50000000-0000-4000-8000-000000000001';
SQL
PGAPPNAME=pilot_reserver psql -v ON_ERROR_STOP=1 -At >"$outdir/reserver" 2>&1 <<'SQL' &
begin;
select public.reserve_final_match_season_pilot()->>'status';
select pg_sleep(2);
commit;
SQL
reserver_pid=$!
for attempt in {1..30}; do
  sleeping="$(psql -Atc "select count(*) from pg_stat_activity where application_name='pilot_reserver' and wait_event='PgSleep'")"
  [[ "$sleeping" -gt 0 ]] && break
  sleep 0.1
done
[[ "${sleeping:-0}" -gt 0 ]] || { cat "$outdir/reserver"; exit 1; }
[[ "$(psql -Atc "select public.reserve_final_match_season_pilot()->>'status'")" == "busy" ]] || { echo "Deux réservations concurrentes"; exit 1; }
wait "$reserver_pid" || { cat "$outdir/reserver"; exit 1; }
[[ "$(psql -Atc 'select remaining_attempts from belfoot_projection.final_match_season_pilot')" == "3" ]] || { echo "Budget concurrent incorrect"; exit 1; }
ticket="$(psql -Atc 'select reservation from belfoot_projection.final_match_season_pilot')"
[[ "$(psql -Atc "select public.drain_final_match_season_pilot('$ticket')->>'status'")" == "processed" ]] || { echo "Ticket non traité"; exit 1; }
[[ "$(psql -Atc "select public.drain_final_match_season_pilot('$ticket')->>'status'")" == "paused" ]] || { echo "Ticket rejoué"; exit 1; }
echo "Pilote : réserve unique, compteur atomique et ticket consommé."

# Même un timeout du calcul ne restitue pas le crédit déjà réservé.
psql -v ON_ERROR_STOP=1 <<'SQL'
update matches set events_synced_at='2026-12-20T23:06:00Z' where id='50000000-0000-4000-8000-000000000001';
alter function public.refresh_final_match_season_floors(uuid) rename to refresh_final_match_season_floors_test_inner;
create function public.refresh_final_match_season_floors(target_match_id uuid) returns integer language plpgsql set search_path='' as $$
begin
  perform pg_sleep(2);
  return public.refresh_final_match_season_floors_test_inner(target_match_id);
end;
$$;
SQL
ticket="$(psql -Atc "select public.reserve_final_match_season_pilot()->>'ticket'")"
if psql -v ON_ERROR_STOP=1 -c "set statement_timeout='100ms'; select public.drain_final_match_season_pilot('$ticket')" >"$outdir/timeout" 2>&1; then
  echo "Le calcul aurait dû expirer"; exit 1
fi
grep -q 'statement timeout' "$outdir/timeout" || { cat "$outdir/timeout"; exit 1; }
[[ "$(psql -Atc 'select remaining_attempts from belfoot_projection.final_match_season_pilot')" == "2" ]] || { echo "Le timeout a restitué le crédit"; exit 1; }
[[ "$(psql -Atc 'select count(*) from public.final_match_season_queue')" == "1" ]] || { echo "Le timeout a perdu la tâche"; exit 1; }
echo "Pilote : timeout isolé, crédit dépensé et tâche conservée."
