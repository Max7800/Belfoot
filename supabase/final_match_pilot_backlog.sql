-- Reprise des matchs terminés pendant que le pilote était fermé.
-- Pas une migration : à exécuter juste après supabase/final_match_pilot_open.sql.
--
-- Ne vise que les cumuls publics 2026-2027 inférieurs à nos propres feuilles.
-- Recalculer le dernier match d'un joueur recalcule toute sa saison : un match
-- par joueur suffit. Aucun appel API-Football, aucune feuille modifiée.
-- Ordre : compétitions belges, Europe, puis sélections. Les dates passées
-- placent la reprise avant les nouveaux matchs. Rejouable sans doublon.
insert into public.final_match_season_queue(match_id,next_attempt_at)
with campaigns as (
  select s.id as season_id,c.id as competition_id,c.competition_scope
  from public.seasons s join public.competitions c on c.id=s.competition_id
  where c.provider='apifootball' and c.public_visible is true and left(s.label,4)='2026'
    and c.competition_type in ('league','cup','hybrid') and c.name !~* '(friendl|amical)'
), sheets as materialized (
  select m.competition_id,g.competition_scope,p.player_id,p.club_id,
    count(*) as appearances,sum(p.minutes) as minutes,sum(greatest(p.goals,0)) as goals,
    max(m.kickoff) as last_kickoff,(array_agg(m.id order by m.kickoff desc nulls last,m.id))[1] as match_id
  from public.matches m join campaigns g on g.season_id=m.season_id and g.competition_id=m.competition_id
  join public.match_player_stats p on p.match_id=m.id
  where m.status='finished' and m.source='apifootball' and m.player_stats_synced_at is not null
    and p.source='apifootball' and p.minutes>0 and p.player_id is not null
    and p.identity_superseded_by is null and p.club_id in (m.home_club_id,m.away_club_id)
  group by 1,2,3,4
), shown as materialized (
  select player_id,club_id,competition_id,max(appearances) as appearances,max(minutes) as minutes,max(goals) as goals
  from public.public_reconciled_player_season_stats
  where left(season,4)='2026' and competition_id in (select competition_id from campaigns)
  group by 1,2,3
), late as (
  select s.match_id,min(case s.competition_scope when 'belgique' then 0 when 'europe' then 1 else 2 end) as priority,
    max(s.last_kickoff) as last_kickoff
  from sheets s left join shown v using(player_id,club_id,competition_id)
  where coalesce(v.appearances,0)<s.appearances or coalesce(v.minutes,0)<s.minutes or coalesce(v.goals,0)<s.goals
  group by s.match_id
)
select match_id,clock_timestamp()-interval '30 days'
  +row_number() over(order by priority,last_kickoff desc nulls last,match_id)*interval '1 second'
from late
on conflict(match_id) do nothing;
