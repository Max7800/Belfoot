set local lock_timeout = '3s';
-- Proposition : isoler le recalcul statistique des transactions de résultat.
-- Ne pas activer le trigger ni le consommateur avant validation de la file.
create table public.final_match_season_queue (
  match_id uuid primary key,
  version uuid not null default gen_random_uuid(),
  queued_at timestamptz not null default clock_timestamp(),
  next_attempt_at timestamptz not null default clock_timestamp(),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text
);
-- Pas de FK vers matches : une suppression doit pouvoir retirer une ancienne
-- contribution, y compris si le match n'existe plus au moment du calcul.
create index final_match_season_queue_due on public.final_match_season_queue(next_attempt_at, queued_at, match_id);
alter table public.final_match_season_queue enable row level security;
revoke all on public.final_match_season_queue from public,anon,authenticated;
grant select,insert,update,delete on public.final_match_season_queue to service_role;

create or replace function public.on_final_match_season_floor()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
  target uuid;
  competition uuid;
  target_provider text;
  previous_final boolean := false;
  next_final boolean := false;
begin
  if current_user not in ('service_role','postgres') then return null; end if;
  if tg_op <> 'INSERT' then
    previous_final := old.status='finished' and old.player_stats_synced_at is not null;
    target:=old.id; competition:=old.competition_id; target_provider:=old.source;
  end if;
  if tg_op <> 'DELETE' then
    next_final := new.status='finished' and new.player_stats_synced_at is not null;
    target:=new.id; competition:=new.competition_id; target_provider:=new.source;
  end if;
  if not (previous_final or next_final) then return null; end if;
  if tg_op='UPDATE' and
    (old.status,old.player_stats_synced_at,old.lineups_synced_at,old.events_synced_at,old.competition_id,old.season_id,old.home_club_id,old.away_club_id,old.home_score,old.away_score,old.ext->>'status_short',old.source)
    is not distinct from
    (new.status,new.player_stats_synced_at,new.lineups_synced_at,new.events_synced_at,new.competition_id,new.season_id,new.home_club_id,new.away_club_id,new.home_score,new.away_score,new.ext->>'status_short',new.source)
    then return null; end if;
  -- Compétitions couvertes uniquement, ou ancienne contribution à nettoyer.
  if not exists (
    select 1 from public.competitions c where c.id=competition
      and target_provider='apifootball' and c.provider='apifootball'
      and c.competition_scope in ('belgique','europe','etranger')
      and c.competition_type in ('league','cup','hybrid') and c.name !~* '(friendl|amical)'
  ) and not exists (
    select 1 from public.final_player_season_floors f where f.evidence_match_ids @> array[target]
  ) then return null; end if;
  insert into public.final_match_season_queue(match_id) values(target)
  on conflict(match_id) do update set version=excluded.version,queued_at=excluded.queued_at,
    next_attempt_at=excluded.next_attempt_at,attempts=0,last_error=null;
  return null;
end;
$$;
revoke all on function public.on_final_match_season_floor() from public,anon,authenticated;
grant execute on function public.on_final_match_season_floor() to service_role;

-- Remplace le trigger en conservant volontairement l'état désactivé.
drop trigger final_match_season_floor on public.matches;
create trigger final_match_season_floor
after insert or update of status,player_stats_synced_at,lineups_synced_at,events_synced_at,competition_id,season_id,home_club_id,away_club_id,home_score,away_score,ext,source or delete
on public.matches for each row execute function public.on_final_match_season_floor();
alter table public.matches disable trigger final_match_season_floor;

-- Un seul match par passage : pas de rafale ni de verrou de file durable.
-- Le worker ne verrouille pas le match source. Une nouvelle génération arrivée
-- pendant le calcul ne peut pas être effacée par un worker plus ancien.
create or replace function public.drain_final_match_season_queue()
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='500ms' as $$
declare
  task record;
  changed integer;
  failure text;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('belfoot:final-match-season-queue',0)) then
    return jsonb_build_object('status','busy');
  end if;
  select q.match_id,q.version,q.attempts into task
  from public.final_match_season_queue q where q.next_attempt_at<=clock_timestamp()
  order by q.next_attempt_at,q.queued_at,q.match_id limit 1;
  if not found then return jsonb_build_object('status','empty'); end if;
  begin
    changed:=public.refresh_final_match_season_floors(task.match_id);
    delete from public.final_match_season_queue
      where match_id=task.match_id and version=task.version;
    return jsonb_build_object('status','processed','changed',changed,'match_id',task.match_id);
  exception when others then
    -- Le sous-bloc annule toute projection partielle. Ne jamais effacer une
    -- génération fraîche. SQLSTATE seulement : aucune donnée sensible en file.
    failure:=sqlstate;
  end;
  update public.final_match_season_queue
    set attempts=least(attempts+1,1000),last_error=failure,
      next_attempt_at=clock_timestamp()+make_interval(mins=>least(1440,15*(2^least(attempts,7))::integer))
    where match_id=task.match_id and version=task.version;
  return jsonb_build_object('status','retry','match_id',task.match_id,'error',failure);
end;
$$;
revoke all on function public.drain_final_match_season_queue() from public,anon,authenticated;
grant execute on function public.drain_final_match_season_queue() to service_role;
