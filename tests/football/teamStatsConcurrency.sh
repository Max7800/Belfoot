#!/usr/bin/env bash
set -euo pipefail

# Base isolée du service PostgreSQL de CI, jamais la base de production.
if [[ "${PGDATABASE:-}" != "belfoot_test" || "${PGHOST:-}" != "localhost" ]]; then
  echo "Base de test locale requise" >&2
  exit 1
fi
createdb belfoot_team_stats_test
export PGDATABASE=belfoot_team_stats_test
psql -v ON_ERROR_STOP=1 <<'SQL'
create function is_admin() returns boolean language sql as $$ select true $$;
create table schema_migrations(module text, version text, primary key(module, version));
create table competitions(id uuid primary key);
create table clubs(id uuid primary key);
create table matches(id uuid primary key, competition_id uuid, kickoff timestamptz, status text, external_id text);
insert into competitions values ('20000000-0000-0000-0000-000000000001');
insert into clubs values ('30000000-0000-0000-0000-000000000001'),('30000000-0000-0000-0000-000000000002');
insert into matches values ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',now(),'finished','1');
SQL
psql -v ON_ERROR_STOP=1 -f modules/football/migrations/0035_match_team_stats.sql
psql -v ON_ERROR_STOP=1 -f modules/football/migrations/0045_partial_team_stats.sql
psql -v ON_ERROR_STOP=1 <<'SQL'
insert into match_team_stats(match_id,competition_id,club_id,source,shots_total) values
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','apifootball',5),
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','apifootball',8);
SQL
outdir="$(mktemp -d)"
trap 'rm -rf "$outdir"' EXIT
# Une autre session modifie l'équipe absente tandis que le RPC met à jour la première.
psql -v ON_ERROR_STOP=1 >"$outdir/away" 2>&1 <<'SQL' &
begin;
update match_team_stats set shots_total=14 where club_id='30000000-0000-0000-0000-000000000002';
select pg_sleep(3);
commit;
SQL
away_pid=$!
for attempt in {1..30}; do
  held="$(psql -Atc "select count(*) from pg_locks where relation='match_team_stats'::regclass and mode='RowExclusiveLock' and granted")"
  if [[ "$held" -gt 0 ]]; then break; fi
  sleep 0.1
done
if [[ "${held:-0}" -eq 0 ]]; then echo "Mise à jour concurrente non démarrée" >&2; exit 1; fi
psql -v ON_ERROR_STOP=1 <<'SQL'
select replace_provider_match_team_stats('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','apifootball','[{"club_id":"30000000-0000-0000-0000-000000000001","shots_total":12}]'::jsonb,now(),true);
SQL
if ! wait "$away_pid"; then cat "$outdir/away"; exit 1; fi
rows="$(psql -Atc "select string_agg(shots_total::text,',' order by club_id) from match_team_stats")"
if [[ "$rows" != "12,14" ]]; then echo "Statistiques inattendues : $rows" >&2; exit 1; fi
echo "Statistiques partielles et mise à jour concurrente vérifiées."
