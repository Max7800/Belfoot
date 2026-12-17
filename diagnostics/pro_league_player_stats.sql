-- Modifier le libellé ci-dessous pour comparer une autre saison.
-- Les écarts bruts incluent les feuilles incomplètes et les événements sans identifiant.
with target as (
  select s.id, s.competition_id
  from public.seasons s join public.competitions c on c.id=s.competition_id
  where c.slug='pro-league' and c.provider='apifootball' and s.label='2026-2027'
), season_matches as (
  select id, home_club_id, away_club_id, home_score, away_score, player_stats_synced_at, events_synced_at
  from public.matches m
  where exists (select 1 from target t where t.id=m.season_id and t.competition_id=m.competition_id)
    and status='finished'
), confirmed_entries as materialized (
  select entry.match_stat_id
  from target t cross join lateral public.pro_league_confirmed_entries(t.id) entry
), match_sides as (
  select m.*, club_id
  from season_matches m
  cross join lateral (values(m.home_club_id),(m.away_club_id)) sides(club_id)
), fixtures_by_club as (
  select s.club_id,s.id,s.events_synced_at,s.home_score,s.away_score,
    s.player_stats_synced_at is not null and
    count(*) filter(where p.starter)=11 and
    count(*) filter(where p.minutes>0)>=11 as has_sheet,
    count(*) filter(where (p.minutes>0 or p.starter or p.verified_entry_source is not null
      or (p.verified_goals>0 and p.verified_goal_source is not null))
      and p.player_id is null) as unidentified,
    coalesce(sum(p.goals),0) as sheet_goals
  from match_sides s
  left join public.match_player_stats p on p.match_id=s.id and p.club_id=s.club_id and p.source='apifootball'
    and p.identity_superseded_by is null
  group by s.club_id,s.id,s.player_stats_synced_at,s.events_synced_at,s.home_score,s.away_score
), events_by_match as (
  select e.match_id,
    count(*) filter(where lower(coalesce(e.detail,'')) <> 'missed penalty') as goals,
    count(*) filter(where lower(coalesce(e.detail,'')) ='own goal') as own_goals
  from public.match_events e join season_matches sm on sm.id=e.match_id
  where e.type='goal' and e.source='apifootball'
  group by e.match_id
), goals_by_match as (
  select id,
    bool_and(events_synced_at is not null)
    and coalesce(max(eg.goals),0) = max(home_score+away_score)
    and sum(sheet_goals)+coalesce(max(eg.own_goals),0)=max(home_score+away_score) as has_goals
  from fixtures_by_club s left join events_by_match eg on eg.match_id=s.id
  group by s.id
), club_coverage as (
  select s.club_id,count(*) as matches,count(*) filter(where s.has_sheet and s.unidentified=0) as sheets,
    count(*) filter(where g.has_goals) as goal_matches
  from fixtures_by_club s join goals_by_match g using(id)
  group by s.club_id
), appearances as (
  select p.player_id,p.club_id,count(*) filter (where p.minutes>0 or p.starter
      or e.match_stat_id is not null
      or (p.verified_goals>0 and p.verified_goal_source is not null)) as appearances,
    sum(coalesce(p.goals,0)) as goals,sum(coalesce(p.assists,0)) as assists,
    sum(coalesce(p.minutes,0)) as minutes
  from season_matches m join public.match_player_stats p on p.match_id=m.id
    and p.club_id in (m.home_club_id,m.away_club_id) and p.source='apifootball' and p.player_id is not null
    and p.identity_superseded_by is null
  left join confirmed_entries e on e.match_stat_id=p.id
  group by p.player_id,p.club_id
), goal_events as (
  select e.player_id,e.club_id,count(*) as goals
  from season_matches m join public.match_events e on e.match_id=m.id
  where e.type='goal' and e.source='apifootball'
    and lower(coalesce(e.detail,'')) not in ('own goal','missed penalty')
  group by e.player_id,e.club_id
), compared as (
  select st.player_id,st.club_id,st.locked, st.appearances,st.goals,st.assists,
     coalesce(a.appearances,0) as sheet_apps, coalesce(a.goals,0) as sheet_goals,coalesce(e.goals,0) as event_goals,
     coalesce(a.assists,0) as sheet_assists,
     cc.matches=cc.sheets as complete_apps,cc.matches=cc.goal_matches as complete_goal_matches
  from public.player_season_stats st
  join club_coverage cc on st.club_id=cc.club_id
  left join appearances a on a.player_id=st.player_id and a.club_id=st.club_id
  left join goal_events e on e.player_id=st.player_id and e.club_id=st.club_id
  where exists (select 1 from target t where t.id=st.season_id and t.competition_id=st.competition_id)
    and st.source='apifootball' and st.identity_superseded_by is null
)
select (select jsonb_agg(to_jsonb(cov) order by name) from (select clubs.name,cc.* from club_coverage cc join clubs on clubs.id=cc.club_id) cov) as coverage,
  count(*) as rows_audited,count(*) filter(where locked) as locked,
  count(*) filter(where goals is distinct from sheet_goals) as goal_differences,
  count(distinct club_id) filter(where goals is distinct from sheet_goals) as clubs_with_goal_differences,
  count(*) filter(where appearances is distinct from sheet_apps) as appearance_differences,
  count(*) filter(where assists is distinct from sheet_assists) as assist_differences,
  count(*) filter(where complete_apps and appearances is distinct from sheet_apps and not locked) as differences_appearances_sur_feuilles_completes,
  count(*) filter(where complete_apps and complete_goal_matches and sheet_goals=event_goals and goals is distinct from sheet_goals and not locked) as differences_buts_sur_feuilles_et_evenements_concordants,
  count(*) filter(where sheet_goals<>event_goals) as divergent_match_sources,
  count(*) filter(where complete_apps and appearances>sheet_apps and not locked) as totaux_apparitions_superieurs_aux_feuilles,
  count(*) filter(where complete_apps and appearances>0 and sheet_apps=0 and not locked) as apparently_absent,
  count(*) filter(where complete_apps and complete_goal_matches and sheet_goals=event_goals and goals>sheet_goals and not locked) as totaux_buts_superieurs_aux_feuilles
from compared;
