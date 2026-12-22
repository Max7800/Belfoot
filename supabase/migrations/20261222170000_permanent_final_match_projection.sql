set local lock_timeout='3s';
-- Recalcul post-match permanent. Il remplace la fenêtre du pilote, qui se
-- refermait et laissait les cumuls prendre du retard.
--  - Plafond de 240 matchs par jour UTC, remis à neuf chaque jour.
--  - Un match en échec est mis de côté (15 min, puis 30, 60…) : il ne bloque pas
--    les suivants. Trois échecs d'affilée : pause jusqu'au lendemain.
--  - Une fois par jour, les matchs récents jamais recalculés reviennent en file.
-- Aucun appel API-Football, aucun nouveau cron. La migration n'active rien :
-- voir supabase/final_match_permanent_open.sql.
alter table belfoot_projection.final_match_season_pilot
  add column permanent boolean not null default false,
  add column failures integer not null default 0 check(failures>=0),
  add column credited_on date,
  add column checked_on date,
  add column reserved_match uuid,
  drop constraint final_match_season_pilot_window_check,
  add constraint final_match_season_pilot_window_check
    check(expires_at>starts_at and (permanent or expires_at<=starts_at+interval '8 days'));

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
  -- Mode permanent : un signal est toujours gardé, même si le plafond du jour
  -- est atteint ou si le calcul est en pause. Sinon, règle du pilote borné.
  if not exists (
    select 1 from belfoot_projection.final_match_season_pilot p
    where p.id=1 and p.starts_at<=clock_timestamp() and p.expires_at>clock_timestamp()
      and (p.permanent or p.remaining_attempts>0)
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
  -- Compétitions affichées d'abord : un match de Pro League n'attend pas la
  -- trentaine de championnats étrangers d'un samedi soir.
  insert into public.final_match_season_queue(match_id,next_attempt_at)
    values(target,clock_timestamp()-case when exists(
      select 1 from public.competitions c where c.id=competition and c.public_visible is true
    ) then interval '1 day' else interval '0' end)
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

-- Filet de sécurité, une fois par jour UTC et seulement file vide : match des 14
-- derniers jours, feuille reçue, mais absent de toutes les preuves de cumul.
-- Séparé de la réservation (1 à 3 s mesurées le 22/12/2026, contre 1,5 s
-- autorisées) : un dépassement ici ne peut pas bloquer le recalcul.
create or replace function public.queue_missed_final_match_floors()
returns integer language plpgsql security invoker set search_path='' set lock_timeout='500ms' set statement_timeout='5s' as $$
declare
  today date := (clock_timestamp() at time zone 'UTC')::date;
  missed integer;
begin
  if not exists(select 1 from belfoot_projection.final_match_season_pilot
    where id=1 and permanent and checked_on is distinct from today) then return 0; end if;
  insert into public.final_match_season_queue(match_id)
  select m.id from public.matches m join public.competitions c on c.id=m.competition_id
  where m.kickoff>now()-interval '14 days' and m.kickoff<now()
    and m.status='finished' and m.player_stats_synced_at is not null and m.source='apifootball'
    and coalesce(m.ext->>'status_short','') not in ('WO','AWD')
    and c.provider='apifootball' and c.public_visible is true
    and c.competition_type in ('league','cup','hybrid') and c.name !~* '(friendl|amical)'
    and exists(select 1 from public.match_player_stats p where p.match_id=m.id and p.source='apifootball'
      and p.player_id is not null and p.club_id in (m.home_club_id,m.away_club_id)
      and p.identity_superseded_by is null and p.minutes>0)
    and not exists(select 1 from public.final_player_season_floors f where f.evidence_match_ids @> array[m.id])
  on conflict(match_id) do nothing;
  get diagnostics missed = row_count;
  update belfoot_projection.final_match_season_pilot set checked_on=today where id=1;
  return missed;
end;
$$;
revoke all on function public.queue_missed_final_match_floors() from public,anon,authenticated;
grant execute on function public.queue_missed_final_match_floors() to service_role;

create or replace function public.reserve_final_match_season_pilot()
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='500ms' as $$
declare
  pilot belfoot_projection.final_match_season_pilot%rowtype;
  today date := (clock_timestamp() at time zone 'UTC')::date;
  ticket uuid;
  head uuid;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('belfoot:final-match-season-queue',0)) then
    return jsonb_build_object('status','busy');
  end if;
  select * into pilot from belfoot_projection.final_match_season_pilot where id=1 for update;
  if not found or pilot.starts_at>clock_timestamp() or pilot.expires_at<=clock_timestamp() then
    return jsonb_build_object('status','paused');
  end if;
  if pilot.reserved_until>clock_timestamp() then return jsonb_build_object('status','busy'); end if;
  if pilot.permanent then
    if pilot.credited_on is distinct from today then
      pilot.remaining_attempts:=240; pilot.failures:=0; pilot.credited_on:=today;
    end if;
    -- Ticket jamais rendu : le calcul a expiré et tout a été annulé, y compris
    -- le report du match. L'écarter ici, sinon il resterait en tête de file.
    if pilot.reservation is not null then
      update public.final_match_season_queue
        set attempts=least(attempts+1,1000),last_error='timeout',
          next_attempt_at=clock_timestamp()+make_interval(mins=>least(1440,15*(2^least(attempts,7))::integer))
        where match_id=pilot.reserved_match and next_attempt_at<=clock_timestamp();
      pilot.failures:=pilot.failures+1;
      if pilot.failures>=3 then pilot.remaining_attempts:=0; end if;
    end if;
    update belfoot_projection.final_match_season_pilot
      set remaining_attempts=pilot.remaining_attempts,failures=pilot.failures,credited_on=pilot.credited_on,
        reservation=null,reserved_until=null,reserved_match=null where id=1;
  end if;
  if pilot.remaining_attempts=0 then return jsonb_build_object('status','paused'); end if;
  -- Même ordre que drain_final_match_season_queue.
  select q.match_id into head from public.final_match_season_queue q where q.next_attempt_at<=clock_timestamp()
    order by q.next_attempt_at,q.queued_at,q.match_id limit 1;
  if head is null then return jsonb_build_object('status','empty'); end if;
  ticket:=gen_random_uuid();
  update belfoot_projection.final_match_season_pilot
    set remaining_attempts=remaining_attempts-1,reservation=ticket,reserved_match=head,
      reserved_until=least(expires_at,clock_timestamp()+interval '30 seconds') where id=1;
  return jsonb_build_object('status','reserved','ticket',ticket,'remaining',pilot.remaining_attempts-1);
end;
$$;
revoke all on function public.reserve_final_match_season_pilot() from public,anon,authenticated;
grant execute on function public.reserve_final_match_season_pilot() to service_role;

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
    set reservation=null,reserved_until=null,reserved_match=null where id=1;
  result:=public.drain_final_match_season_queue();
  -- Pilote borné : une erreur SQL arrête tout. Permanent : trois d'affilée.
  if result->>'status'='retry' then
    update belfoot_projection.final_match_season_pilot
      set failures=failures+1,
        remaining_attempts=case when permanent and failures<2 then remaining_attempts else 0 end where id=1;
  elsif result->>'status'='processed' and pilot.failures>0 then
    update belfoot_projection.final_match_season_pilot set failures=0 where id=1;
  end if;
  return result;
end;
$$;
revoke all on function public.drain_final_match_season_pilot(uuid) from public,anon,authenticated;
grant execute on function public.drain_final_match_season_pilot(uuid) to service_role;
