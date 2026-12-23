set local lock_timeout='3s';
-- Fiche joueur : chiffres de la saison pour chaque joueur de Pro League (144) ou de
-- Challenger Pro League (145) ayant au moins 450 minutes. Lecture seule, avec les droits
-- du visiteur ; appelée par un calcul partagé (lib/sharedLeagueProfiles.js), au plus une
-- fois toutes les trois heures.
create or replace function public.belgian_league_profiles(p_league text)
returns table(player_id uuid,name text,full_name text,photo_url text,"position" text,club_id uuid,club_name text,club_logo text,
  season text,appearances integer,minutes integer,rating numeric,goals integer,assists integer,shots integer,passes integer,passes_ok integer,
  key_passes integer,dribbles integer,tackles integer,interceptions integer,duels integer,duels_won integer,saves integer,conceded integer,starts jsonb)
language sql stable security invoker set search_path='' set statement_timeout='8s' as $$
  with league as (
    select c.id,y.id as season_id,y.label from public.competitions c join public.seasons y on y.competition_id=c.id
    where c.provider='apifootball' and c.external_id=p_league and p_league in ('144','145') and y.public_active is true
    order by y.label desc limit 1
  ), sheets as materialized (
    -- Une feuille sans détail (tirs, passes…) ne compte ni en minutes ni en chiffres.
    select s.player_id,s.club_id,m.kickoff,s.minutes,nullif(s.rating,0) as rating,s.starter,s.grid,l.formation,s.player_name,
      case when s.verified_goal_source is null then greatest(s.goals,0) else least(greatest(s.goals,0),greatest(s.verified_goals,0)) end as goals,
      case when s.verified_assist_source is null then greatest(s.assists,0) else least(greatest(s.assists,0),greatest(s.verified_assists,0)) end as assists,
      s.ext#>'{statistics,0}' as v
    from league
    join public.matches m on m.competition_id=league.id and m.season_id=league.season_id and m.status='finished'
    join public.match_player_stats s on s.match_id=m.id and s.player_id is not null and s.identity_superseded_by is null and s.minutes>0
      and s.ext#>'{statistics,0}' is not null
    left join public.match_lineups l on l.match_id=m.id and l.club_id=s.club_id
  ), kept as (
    select s.player_id from sheets s group by 1 having sum(s.minutes)>=450
  ), totals as (
    select s.player_id,(array_agg(s.club_id order by s.kickoff desc))[1] as club_id,
      max(s.player_name) filter(where s.player_name !~ '^.\. ') as full_name,
      count(*)::integer as appearances,sum(s.minutes)::integer as minutes,round(avg(s.rating),2) as rating,
      coalesce(sum(s.goals),0)::integer as goals,coalesce(sum(s.assists),0)::integer as assists,
      coalesce(sum((s.v#>>'{shots,total}')::integer),0)::integer as shots,
      coalesce(sum((s.v#>>'{passes,total}')::integer),0)::integer as passes,
      coalesce(sum((s.v#>>'{passes,accuracy}')::integer),0)::integer as passes_ok,
      coalesce(sum((s.v#>>'{passes,key}')::integer),0)::integer as key_passes,
      coalesce(sum((s.v#>>'{dribbles,success}')::integer),0)::integer as dribbles,
      coalesce(sum((s.v#>>'{tackles,total}')::integer),0)::integer as tackles,
      coalesce(sum((s.v#>>'{tackles,interceptions}')::integer),0)::integer as interceptions,
      coalesce(sum((s.v#>>'{duels,total}')::integer),0)::integer as duels,
      coalesce(sum((s.v#>>'{duels,won}')::integer),0)::integer as duels_won,
      coalesce(sum((s.v#>>'{goals,saves}')::integer),0)::integer as saves,
      coalesce(sum((s.v#>>'{goals,conceded}')::integer),0)::integer as conceded,
      coalesce(jsonb_agg(jsonb_build_array(s.formation,s.grid,s.minutes)) filter(where s.starter and s.grid is not null and s.formation is not null),'[]') as starts
    from kept join sheets s using(player_id) group by 1
  )
  select t.player_id,p.name,t.full_name,p.photo_url,p.position,t.club_id,c.name,c.logo_url,(select label from league),
    t.appearances,t.minutes,t.rating,t.goals,t.assists,t.shots,t.passes,t.passes_ok,t.key_passes,t.dribbles,t.tackles,t.interceptions,
    t.duels,t.duels_won,t.saves,t.conceded,t.starts
  from totals t join public.players p on p.id=t.player_id left join public.clubs c on c.id=t.club_id
$$;
revoke all on function public.belgian_league_profiles(text) from public;
grant execute on function public.belgian_league_profiles(text) to anon,authenticated,service_role;
