set local lock_timeout='3s';
-- Pilote fermé par défaut. Une autorisation explicite ouvre au plus 24 h
-- et quatre tentatives, sans réimport ni déclencheur de planification.
create table belfoot_projection.final_match_season_pilot (
  id integer primary key check(id=1),
  starts_at timestamptz not null,
  expires_at timestamptz not null check(expires_at>starts_at and expires_at<=starts_at+interval '24 hours'),
  remaining_attempts integer not null check(remaining_attempts between 0 and 4),
  reservation uuid,
  reserved_until timestamptz,
  check((reservation is null)=(reserved_until is null))
);
alter table belfoot_projection.final_match_season_pilot enable row level security;
revoke all on belfoot_projection.final_match_season_pilot from public,anon,authenticated;
grant select,insert,update,delete on belfoot_projection.final_match_season_pilot to service_role;

create or replace function public.on_final_match_season_floor()
returns trigger language plpgsql security invoker set search_path='' set lock_timeout='500ms' as $$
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
  -- Aucun signal nouveau hors fenêtre de pilote, même si le trigger est actif.
  if not exists (
    select 1 from belfoot_projection.final_match_season_pilot p
    where p.id=1 and p.starts_at<=clock_timestamp() and p.expires_at>clock_timestamp() and p.remaining_attempts>0
  ) then return null; end if;
  -- Compétitions couvertes uniquement, ou ancienne contribution à nettoyer.
  if not exists (
    select 1 from public.competitions c where c.id=competition
      and target_provider='apifootball' and c.provider='apifootball'
      and (c.public_visible is true or c.competition_scope in ('belgique','europe','international','etranger'))
      and c.competition_type in ('league','cup','hybrid') and c.name !~* '(friendl|amical)'
  ) and not exists (
    select 1 from public.final_player_season_floors f where f.evidence_match_ids @> array[target]
  ) then return null; end if;
  -- Un marqueur final peut être posé sur une réponse fournisseur vide (tours
  -- qualificatifs, coupes sans feuilles individuelles). Pas de recalcul inutile.
  -- Une ancienne contribution doit toutefois pouvoir être retirée.
  if not exists(
    select 1 from public.match_player_stats p where p.match_id=target
      and p.source='apifootball' and p.player_id is not null and p.club_id is not null
      and p.identity_superseded_by is null and p.minutes>0
  ) and not exists(
    select 1 from public.final_player_season_floors f where f.evidence_match_ids @> array[target]
  ) then return null; end if;
  insert into public.final_match_season_queue(match_id) values(target)
  on conflict(match_id) do update set version=excluded.version,queued_at=excluded.queued_at,
    next_attempt_at=excluded.next_attempt_at,attempts=0,last_error=null;
  return null;
exception when others then
  -- Le traitement secondaire ne doit jamais annuler l'import du match.
  raise warning 'File de projection post-match ignorée (SQLSTATE %)', sqlstate;
  return null;
end;
$$;
revoke all on function public.on_final_match_season_floor() from public,anon,authenticated;
grant execute on function public.on_final_match_season_floor() to service_role;


-- Réserver dans une transaction séparée AVANT le calcul : même si celui-ci
-- expire ou si la connexion tombe, le crédit consommé n'est pas restitué.
-- Un passage sans tâche ne consomme aucun crédit.
create or replace function public.reserve_final_match_season_pilot()
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='500ms' as $$
declare
  pilot belfoot_projection.final_match_season_pilot%rowtype;
  ticket uuid;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('belfoot:final-match-season-queue',0)) then
    return jsonb_build_object('status','busy');
  end if;
  select * into pilot from belfoot_projection.final_match_season_pilot where id=1 for update;
  if not found or pilot.starts_at>clock_timestamp() or pilot.expires_at<=clock_timestamp()
    or pilot.remaining_attempts=0 then
    return jsonb_build_object('status','paused');
  end if;
  if pilot.reserved_until>clock_timestamp() then return jsonb_build_object('status','busy'); end if;
  if not exists(select 1 from public.final_match_season_queue
    where next_attempt_at<=clock_timestamp()) then return jsonb_build_object('status','empty'); end if;
  ticket:=gen_random_uuid();
  update belfoot_projection.final_match_season_pilot
    set remaining_attempts=remaining_attempts-1,reservation=ticket,
      reserved_until=least(expires_at,clock_timestamp()+interval '30 seconds') where id=1;
  return jsonb_build_object('status','reserved','ticket',ticket,'remaining',pilot.remaining_attempts-1);
end;
$$;
revoke all on function public.reserve_final_match_season_pilot() from public,anon,authenticated;
grant execute on function public.reserve_final_match_season_pilot() to service_role;

-- Le ticket est privé, non journalisé et consommable une seule fois après
-- validation. Le calcul original garde son verrou de campagne et sa file.
create or replace function public.drain_final_match_season_pilot(ticket uuid)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='500ms' set statement_timeout='4s' as $$
declare
  pilot belfoot_projection.final_match_season_pilot%rowtype;
  result jsonb;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('belfoot:final-match-season-queue',0)) then
    return jsonb_build_object('status','busy');
  end if;
  select * into pilot from belfoot_projection.final_match_season_pilot where id=1 for update;
  if not found or ticket is null or pilot.reservation is distinct from ticket
    or pilot.reserved_until<=clock_timestamp() or pilot.expires_at<=clock_timestamp()
    or pilot.starts_at>clock_timestamp() then
    return jsonb_build_object('status','paused');
  end if;
  update belfoot_projection.final_match_season_pilot
    set reservation=null,reserved_until=null where id=1;
  result:=public.drain_final_match_season_queue();
  -- Un problème SQL arrête le pilote, sans perdre la tâche ni toucher l'import.
  if result->>'status'='retry' then
    update belfoot_projection.final_match_season_pilot set remaining_attempts=0 where id=1;
  end if;
  return result;
end;
$$;
revoke all on function public.drain_final_match_season_pilot(uuid) from public,anon,authenticated;
grant execute on function public.drain_final_match_season_pilot(uuid) to service_role;
-- L'installation laisse l'état du trigger inchangé (désactivé en production).
