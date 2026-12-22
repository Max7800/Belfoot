set local lock_timeout='3s';
-- Dernier quota API connu : lu avant chaque tâche, sans index. Mesuré le
-- 22/12/2026 : 1,4 s en moyenne pour une ligne parmi 30 000, et environ 20 % du
-- temps de calcul de la base depuis septembre.
create index job_runs_latest_quota on public.job_runs(finished_at desc) where quota_remaining is not null;

-- Même résultat que 20261222131954, avec beaucoup moins de lignes parcourues :
-- le calcul a pris 6,5 s à 16 h 05 le 22/12/2026, pour une limite de 8 s.
create or replace function public.refresh_belgian_league_since_scan()
returns integer language sql security invoker set search_path='' set statement_timeout='8s' as $$
  with scans as materialized (
    select p.id,p.ext->'league_stats' as league,(p.ext#>>'{league_stats,scanned_at}')::timestamptz as scanned_at
    from public.players p
    where p.tracked is true and p.active is true and p.locked is not true and p.source='apifootball'
      and p.ext#>>'{league_stats,scanned_at}' is not null
  ), recent as materialized (
    -- Seulement les matchs commencés depuis le plus ancien relevé (index statut +
    -- date), au lieu de relire tous les matchs terminés.
    select m.id,m.kickoff,m.home_club_id,m.away_club_id,c.external_id as league_id,left(y.label,4) as season
    from public.matches m
    join public.competitions c on c.id=m.competition_id and c.provider='apifootball'
    join public.seasons y on y.id=m.season_id
    where m.status='finished' and m.kickoff>(select min(scanned_at) from scans) and m.source='apifootball'
      and coalesce(m.ext->>'status_short','') not in ('WO','AWD')
  ), played as (
    select s.id,count(*) as appearances,count(*) filter(where g.starter is true) as lineups,
      sum(g.minutes) as minutes,
      sum(case when g.verified_goal_source is null then greatest(g.goals,0) else least(greatest(g.goals,0),greatest(g.verified_goals,0)) end) as goals,
      sum(case when g.verified_assist_source is null then greatest(g.assists,0) else least(greatest(g.assists,0),greatest(g.verified_assists,0)) end) as assists,
      sum(greatest(g.yellow,0)) as yellow,sum(greatest(g.red,0)) as red,max(m.kickoff) as last_kickoff
    from recent m
    join public.match_player_stats g on g.match_id=m.id and g.source='apifootball'
      and g.minutes>0 and g.identity_superseded_by is null and g.club_id in (m.home_club_id,m.away_club_id)
    join scans s on s.id=g.player_id and s.league->>'league_id'=m.league_id and left(s.league->>'season',4)=m.season
      and m.kickoff>s.scanned_at and g.club_id::text=s.league->>'club_id'
    group by s.id
  ), target as (
    select s.id,s.league-'since' || case when p.id is null then '{}'::jsonb else jsonb_build_object('since',jsonb_build_object(
      'appearances',p.appearances,'lineups',p.lineups,'minutes',p.minutes,'goals',p.goals,'assists',p.assists,
      'yellow',p.yellow,'red',p.red,'last_kickoff',p.last_kickoff)) end as league
    from scans s left join played p using(id)
  ), changed as (
    update public.players p set ext=jsonb_set(p.ext,'{league_stats}',t.league)
    from target t where p.id=t.id and p.ext->'league_stats' is distinct from t.league
    returning 1
  ) select count(*)::integer from changed;
$$;
revoke all on function public.refresh_belgian_league_since_scan() from public,anon,authenticated;
grant execute on function public.refresh_belgian_league_since_scan() to service_role;
