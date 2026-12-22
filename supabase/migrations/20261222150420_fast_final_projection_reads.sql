set local lock_timeout='3s';
-- Lecture des cumuls : la règle d'accès recalculait une preuve (feuilles, matchs,
-- événements) pour CHAQUE cumul à CHAQUE visite. Mesuré le 22/12/2026 : 300 ms à
-- 2,2 s pour 150 joueurs au repos, jusqu'à 14 s sous charge ; au-delà de 3 s, le
-- site retombait sur les anciens cumuls. Sans elle : 5 ms, mêmes chiffres.
-- La fraîcheur est désormais tenue à l'écriture :
--  1. un match retiré d'un cumul efface aussitôt ce cumul ;
--  2. une feuille corrigée remet son match en file ;
--  3. la preuve reste vérifiée en arrière-plan, par petits lots.
alter policy final_projection_current on belfoot_projection.final_player_season_public using (true);
alter table belfoot_projection.final_player_season_public add column checked_at timestamptz not null default now();
create index final_player_season_public_checked on belfoot_projection.final_player_season_public(checked_at);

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
  -- Un match retiré d'un cumul (annulé, déplacé, supprimé) ne doit plus être
  -- affiché, même quelques minutes : la lecture ne revérifie plus chaque cumul.
  if previous_final and (tg_op='DELETE' or not next_final or new.ext->>'status_short' in ('WO','AWD')
    or (old.competition_id,old.season_id,old.home_club_id,old.away_club_id) is distinct from (new.competition_id,new.season_id,new.home_club_id,new.away_club_id)) then
    delete from belfoot_projection.final_player_season_public x using public.final_player_season_floors f
    where f.evidence_match_ids @> array[target] and x.player_id=f.player_id and x.club_id=f.club_id
      and x.competition_id=f.competition_id and x.season_id=f.season_id;
  end if;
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

-- Correction d'une feuille déjà comptée (but, minute, joueur, club…). Les feuilles
-- d'un direct ne sont dans aucune preuve : une lecture d'index, puis rien.
-- SECURITY DEFINER : une correction peut venir d'un administrateur connecté.
create or replace function public.on_projected_sheet_correction()
returns trigger language plpgsql security definer set search_path='' set lock_timeout='500ms' as $$
begin
  if exists(select 1 from public.final_player_season_floors f where f.evidence_match_ids @> array[old.match_id]) then
    insert into public.final_match_season_queue(match_id,next_attempt_at) values(old.match_id,clock_timestamp()-interval '1 day')
    on conflict(match_id) do update set version=excluded.version,queued_at=excluded.queued_at,
      next_attempt_at=excluded.next_attempt_at,attempts=0,last_error=null;
  end if;
  return null;
exception when others then
  raise warning 'Correction de feuille non mise en file (SQLSTATE %)', sqlstate;
  return null;
end;
$$;
revoke all on function public.on_projected_sheet_correction() from public,anon,authenticated;
create trigger projected_sheet_correction
after update of player_id,club_id,player_external_id,minutes,goals,assists,yellow,red,identity_superseded_by,verified_goals,verified_goal_source,verified_assists,verified_assist_source
on public.match_player_stats for each row
when ((old.player_id,old.club_id,old.player_external_id,old.minutes,old.goals,old.assists,old.yellow,old.red,old.identity_superseded_by,old.verified_goals,old.verified_goal_source,old.verified_assists,old.verified_assist_source)
  is distinct from (new.player_id,new.club_id,new.player_external_id,new.minutes,new.goals,new.assists,new.yellow,new.red,new.identity_superseded_by,new.verified_goals,new.verified_goal_source,new.verified_assists,new.verified_assist_source))
execute function public.on_projected_sheet_correction();

-- Vérification de fond, file vide seulement : les cumuls contrôlés il y a le plus
-- longtemps (lot de 30 : 80 prenaient 6,7 s à froid). Un cumul périmé remet un de ses matchs en file ; sans feuille de
-- référence, il est retiré.
create or replace function public.verify_final_projections(batch integer default 30)
returns integer language plpgsql security invoker set search_path='' set lock_timeout='500ms' set statement_timeout='5s' as $$
declare
  item record;
  outdated integer := 0;
  evidence uuid;
begin
  for item in
    select x.player_id,x.club_id,x.competition_id,x.season_id,
      x.proof is distinct from belfoot_projection.final_season_projection_proof(x.player_id,x.competition_id,x.season_id) as stale
    from (select * from belfoot_projection.final_player_season_public order by checked_at limit least(greatest(batch,1),200)) x
  loop
    update belfoot_projection.final_player_season_public set checked_at=clock_timestamp()
      where player_id=item.player_id and club_id=item.club_id and competition_id=item.competition_id and season_id=item.season_id;
    if not item.stale then continue; end if;
    outdated:=outdated+1;
    select f.evidence_match_ids[1] into evidence from public.final_player_season_floors f
      where f.player_id=item.player_id and f.club_id=item.club_id and f.competition_id=item.competition_id and f.season_id=item.season_id;
    if evidence is null then
      delete from belfoot_projection.final_player_season_public
        where player_id=item.player_id and club_id=item.club_id and competition_id=item.competition_id and season_id=item.season_id;
    else
      insert into public.final_match_season_queue(match_id) values(evidence) on conflict(match_id) do nothing;
    end if;
  end loop;
  return outdated;
end;
$$;
revoke all on function public.verify_final_projections(integer) from public,anon,authenticated;
grant execute on function public.verify_final_projections(integer) to service_role;
-- La preuve n'est plus lue par les visiteurs.
revoke execute on function belfoot_projection.final_season_projection_proof(uuid,uuid,uuid) from anon,authenticated;
