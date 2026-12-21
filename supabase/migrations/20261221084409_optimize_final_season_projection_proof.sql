set local lock_timeout = '3s';
-- Keep all lookups bound to the player's sheets and the events of those matches.
create or replace function belfoot_projection.final_season_projection_proof(
  target_player uuid, target_competition uuid, target_season uuid
) returns text language sql stable security invoker set search_path='' as $$
  with scope as materialized (
    select p.id,p.external_id as player_external,p.source,p.tracked,p.active,p.nationality,p.country,
      c.external_id as league_external,c.competition_scope,c.competition_type,c.public_visible,c.provider,c.name,s.label
    from public.players p cross join public.competitions c
    join public.seasons s on s.competition_id=c.id
    where p.id=target_player and c.id=target_competition and s.id=target_season
      and p.source='apifootball' and c.provider='apifootball'
      and c.competition_type in ('league','cup','hybrid') and c.name !~* '(friendl|amical)'
      and (c.public_visible is true or c.competition_scope in ('belgique','europe','international') or (
        c.competition_scope='etranger' and p.tracked is true and p.active is true
        and btrim(p.nationality) ~* '(^|[,;/|][[:space:]]*)(Belgium|Belgique)([[:space:]]*[,;/|]|$)'
        and nullif(btrim(p.country),'') is not null and p.country !~* '^(Belgium|Belgique)$'
      ))
  ), inputs as materialized (
    select r.match_id,r.id,m.events_synced_at is not null as events_final, jsonb_build_array(
      r.id,r.match_id,r.club_id,r.player_external_id,r.source,r.identity_superseded_by,
      r.minutes,r.starter,r.position,r.goals,r.assists,r.yellow,r.red,r.rating,r.goals_conceded,
      r.verified_goal_source,r.verified_goals,r.verified_assist_source,r.verified_assists,
      m.source,m.external_id,m.home_club_id,m.away_club_id,m.home_score,m.away_score,
      m.ext->>'status_short',m.lineups_synced_at is not null,m.events_synced_at is not null
    ) as data
    from (
      select * from public.match_player_stats
      where player_id=target_player and competition_id=target_competition
        and source='apifootball' and identity_superseded_by is null offset 0
    ) r cross join lateral (
      select m.source,m.external_id,m.home_club_id,m.away_club_id,m.home_score,m.away_score,
        m.ext,m.lineups_synced_at,m.events_synced_at
      from public.matches m where m.id=r.match_id
        and m.competition_id=target_competition and m.season_id=target_season
        and m.status='finished' and m.player_stats_synced_at is not null
        and m.source='apifootball' and m.external_id is not null
        and coalesce(m.ext->>'status_short','') not in ('WO','AWD') offset 0
    ) m where r.club_id in (m.home_club_id,m.away_club_id)
      and exists(select 1 from scope where player_external=nullif(r.player_external_id,''))
  ), events as (
    select jsonb_build_array(e.match_id,e.club_id,e.player_id,e.provider_player_id,e.provider_assist_id,e.source,e.type,e.detail) as data
    from (select distinct match_id from inputs where events_final
      and exists(select 1 from scope where league_external='144')) m
    cross join lateral (
      select e.match_id,e.club_id,e.player_id,e.provider_player_id,e.provider_assist_id,e.source,e.type,e.detail
      from public.match_events e where e.match_id=m.match_id
        and e.type='goal' and e.source='apifootball' offset 0
    ) e
  )
  select encode(sha256(convert_to(jsonb_build_array(to_jsonb(scope),
    coalesce((select jsonb_agg(data order by id) from inputs),'[]'::jsonb),
    coalesce((select jsonb_agg(data order by data) from events),'[]'::jsonb)
  )::text,'UTF8')),'hex') from scope
$$;
revoke all on function belfoot_projection.final_season_projection_proof(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function belfoot_projection.final_season_projection_proof(uuid,uuid,uuid) to anon,authenticated,service_role;

