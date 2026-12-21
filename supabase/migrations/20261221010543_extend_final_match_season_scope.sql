set local lock_timeout = '3s';
-- Étendre les feuilles finales aux compétitions internationales et à toute
-- compétition publique compatible. Ne pas modifier le statut du déclencheur.
-- Couvertures fournisseur incomplètes: uniquement des feuilles certifiées.
create or replace function public.refresh_final_match_season_floors(target_match_id uuid)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  scope record;
  changed integer := 0;
  count_changed integer;
begin
  -- Inclure les anciennes clés si le joueur, le club, la saison ou le statut a
  -- été corrigé. Ne jamais conserver une ancienne borne erronée.
  for scope in
    select distinct x.competition_id,x.season_id from (
      select m.competition_id,m.season_id from public.matches m where m.id=target_match_id
      union all
      select f.competition_id,f.season_id from public.final_player_season_floors f
      where f.evidence_match_ids @> array[target_match_id]
    ) x where x.competition_id is not null and x.season_id is not null
    order by x.competition_id,x.season_id
  loop
    -- Deux fins simultanées d'une même campagne ne doivent pas se remplacer.
    perform pg_advisory_xact_lock(hashtextextended(scope.competition_id::text || ':' || scope.season_id::text,0));
    with affected as materialized (
      select distinct p.player_id,p.club_id from public.match_player_stats p
      join public.matches m on m.id=p.match_id
      where m.id=target_match_id and m.competition_id=scope.competition_id and m.season_id=scope.season_id
        and p.player_id is not null and p.club_id is not null
      union
      select f.player_id,f.club_id from public.final_player_season_floors f
      where f.competition_id=scope.competition_id and f.season_id=scope.season_id
        and f.evidence_match_ids @> array[target_match_id]
    ), season_scope as materialized (
      select c.external_id as league_external_id,c.competition_scope,c.public_visible
      from public.competitions c join public.seasons s on s.competition_id=c.id
      where c.id=scope.competition_id and s.id=scope.season_id
        and c.provider='apifootball' and c.competition_type in ('league','cup','hybrid')
        and c.name !~* '(friendl|amical)'
        and (c.public_visible is true or c.competition_scope in ('belgique','europe','international','etranger'))
    ), affected_players as materialized (
      select distinct player.id as player_id,player.external_id,ss.league_external_id
      from (select distinct player_id from affected) a
      join public.players player on player.id=a.player_id
      cross join season_scope ss
      where player.source='apifootball' and (
        ss.public_visible is true or ss.competition_scope in ('belgique','europe','international') or (
          ss.competition_scope='etranger' and player.tracked is true and player.active is true
          and btrim(player.nationality) ~* '(^|[,;/|][[:space:]]*)(Belgium|Belgique)([[:space:]]*[,;/|]|$)'
          and nullif(btrim(player.country),'') is not null and player.country !~* '^(Belgium|Belgique)$'
        )
      )
    ), candidates as materialized (
      -- Lateral + OFFSET 0 : conserver la lecture indexée par joueur au lieu
      -- d'un parcours de toutes les feuilles du championnat suivi.
      select p.*, count(*) over (partition by p.match_id,p.player_id) as identity_count
      from affected_players a
      cross join lateral (
        select stats.*,m.home_club_id,m.away_club_id,m.home_score,m.away_score,
          m.lineups_synced_at,m.events_synced_at,m.ext->>'status_short' as outcome,
          a.league_external_id
        from public.match_player_stats stats
        join public.matches m on m.id=stats.match_id
          and m.competition_id=scope.competition_id and m.season_id=scope.season_id
        where stats.player_id=a.player_id and stats.competition_id=scope.competition_id
          and m.status='finished' and m.player_stats_synced_at is not null
          and m.source='apifootball' and m.external_id is not null
          and coalesce(m.ext->>'status_short','') not in ('WO','AWD')
          and stats.source='apifootball'
          and nullif(stats.player_external_id,'')=a.external_id and stats.identity_superseded_by is null
          and stats.club_id in (m.home_club_id,m.away_club_id)
        offset 0
      ) p
    ), sheets as materialized (
      select p.* from candidates p join affected a using(player_id,club_id)
      where p.identity_count=1 and p.minutes>0
    ), goal_events as materialized (
      select e.match_id,e.club_id,e.player_id,e.provider_player_id,e.provider_assist_id,lower(e.detail) as detail
      from public.match_events e
      join (select distinct match_id from sheets where league_external_id='144' and events_synced_at is not null) m on m.match_id=e.match_id
      where e.source='apifootball' and e.type='goal' and lower(e.detail) in ('normal goal','own goal','penalty')
    ), scoring_coverage as (
      select m.match_id from (
        select distinct match_id,home_club_id,away_club_id,home_score,away_score from sheets
        where league_external_id='144' and events_synced_at is not null and home_score is not null and away_score is not null
      ) m left join goal_events e on e.match_id=m.match_id
      group by m.match_id,m.home_club_id,m.away_club_id,m.home_score,m.away_score
      having count(e.match_id)=m.home_score+m.away_score
        and count(e.match_id) filter(where e.club_id=m.home_club_id)=m.home_score
        and count(e.match_id) filter(where e.club_id=m.away_club_id)=m.away_score
    ), scoring as (
      select p.player_id,p.match_id,
        count(e.match_id) filter(where e.detail<>'own goal' and (
          (nullif(e.provider_player_id,'') is null and e.player_id=p.player_id)
          or (e.provider_player_id=p.player_external_id and (e.player_id is null or e.player_id=p.player_id))
        )) as goals,
        count(e.match_id) filter(where e.detail='normal goal' and e.provider_assist_id=p.player_external_id) as assists
      from sheets p join scoring_coverage c on c.match_id=p.match_id
      left join goal_events e on e.match_id=p.match_id and e.club_id=p.club_id
      group by p.player_id,p.match_id
    ), totals as materialized (
      select p.player_id,p.club_id,scope.competition_id as competition_id,scope.season_id as season_id,
        count(*)::integer as appearances,
        count(*) filter(where p.starter and p.lineups_synced_at is not null)::integer as lineups,
        sum(p.minutes)::integer as minutes,
        sum(case when p.league_external_id<>'144' then greatest(p.goals,0)
          when p.verified_goal_source is not null then least(greatest(p.goals,0),greatest(p.verified_goals,0))
          when q.goals=p.goals then greatest(p.goals,0) else 0 end)::integer as goals,
        sum(case when p.league_external_id<>'144' then greatest(p.assists,0)
          when p.verified_assist_source is not null then least(greatest(p.assists,0),greatest(p.verified_assists,0))
          when q.assists=p.assists then greatest(p.assists,0) else 0 end)::integer as assists,
        sum(greatest(p.yellow,0))::integer as yellow,sum(greatest(p.red,0))::integer as red,
        count(*) filter(where p.rating>0 and p.rating<=10)::integer as rated,
        coalesce(sum(p.rating) filter(where p.rating>0 and p.rating<=10),0) as rating_sum,
        count(*) filter(where p.starter and p.lineups_synced_at is not null and p.position ~* '^(g|gk|goalkeeper|gardien)$'
          and p.goals_conceded=0 and (case when p.club_id=p.home_club_id then p.away_score else p.home_score end)=0
          and p.minutes>=case when p.outcome in ('AET','PEN') then 120 else 90 end)::integer as clean_sheets,
        array_agg(p.match_id order by p.match_id) as evidence_match_ids
      from sheets p left join scoring q using(player_id,match_id)
      group by p.player_id,p.club_id
    ), removed as (
      delete from public.final_player_season_floors f using affected a
      where f.player_id=a.player_id and f.club_id=a.club_id
        and f.competition_id=scope.competition_id and f.season_id=scope.season_id
        and not exists(select 1 from totals t where t.player_id=f.player_id and t.club_id=f.club_id)
      returning 1
    ), upserted as (
      insert into public.final_player_season_floors as f
        (player_id,club_id,competition_id,season_id,appearances,lineups,minutes,goals,assists,yellow,red,rated,rating_sum,clean_sheets,evidence_match_ids)
      select * from totals
      on conflict(player_id,competition_id,season_id,club_id) do update set
        appearances=excluded.appearances,lineups=excluded.lineups,minutes=excluded.minutes,goals=excluded.goals,
        assists=excluded.assists,yellow=excluded.yellow,red=excluded.red,rated=excluded.rated,rating_sum=excluded.rating_sum,
        clean_sheets=excluded.clean_sheets,evidence_match_ids=excluded.evidence_match_ids
      where (f.appearances,f.lineups,f.minutes,f.goals,f.assists,f.yellow,f.red,f.rated,f.rating_sum,f.clean_sheets,f.evidence_match_ids)
        is distinct from (excluded.appearances,excluded.lineups,excluded.minutes,excluded.goals,excluded.assists,excluded.yellow,excluded.red,excluded.rated,excluded.rating_sum,excluded.clean_sheets,excluded.evidence_match_ids)
      returning 1
    ) select (select count(*) from removed)+(select count(*) from upserted) into count_changed;
    changed:=changed+count_changed;
  end loop;
  return changed;
end;
$$;
revoke all on function public.refresh_final_match_season_floors(uuid) from public,anon,authenticated;
grant execute on function public.refresh_final_match_season_floors(uuid) to service_role;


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
end;
$$;
revoke all on function public.on_final_match_season_floor() from public,anon,authenticated;
grant execute on function public.on_final_match_season_floor() to service_role;

