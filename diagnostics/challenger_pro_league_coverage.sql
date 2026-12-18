-- Vérifier la couverture des feuilles avant de réconcilier les cumuls.
-- Les feuilles avec minutes et les feuilles aux identités vérifiées sont deux mesures.
with fixtures as (
  select m.id, m.kickoff, m.home_club_id, m.away_club_id, m.player_stats_synced_at
  from public.matches m
  join public.seasons s on s.id = m.season_id and s.competition_id = m.competition_id
  join public.competitions c on c.id = s.competition_id
  where c.slug = 'challenger-pro-league' and c.provider = 'apifootball'
    and s.label = '2026-2027' and m.status = 'finished'
), sides as (
  select f.id, side.club_id,
    count(distinct p.player_external_id) filter (where p.minutes > 0) as players_with_minutes,
    count(distinct p.player_external_id) filter (where p.starter) as starters,
    count(*) filter (where (p.minutes > 0 or p.starter) and p.player_id is null) as unidentified,
    f.player_stats_synced_at is not null as synced
  from fixtures f
  cross join lateral (values (f.home_club_id), (f.away_club_id)) side(club_id)
  left join public.match_player_stats p on p.match_id = f.id and p.club_id = side.club_id
    and p.source = 'apifootball' and p.identity_superseded_by is null
  group by f.id, side.club_id, f.player_stats_synced_at
), coverage as (
  select id, count(*) = 2 and bool_and(players_with_minutes >= 11) as minutes_complete,
    count(*) = 2 and bool_and(players_with_minutes >= 11 and starters = 11 and unidentified = 0 and synced) as identities_complete
  from sides
  group by id
), missing as (
  select f.kickoff::date as match_date, h.name as home, a.name as away,
    hs.players_with_minutes as home_with_minutes, aws.players_with_minutes as away_with_minutes
  from coverage cv
  join fixtures f on f.id = cv.id
  join public.clubs h on h.id = f.home_club_id
  join public.clubs a on a.id = f.away_club_id
  join sides hs on hs.id = f.id and hs.club_id = f.home_club_id
  join sides aws on aws.id = f.id and aws.club_id = f.away_club_id
  where not cv.minutes_complete
)
select count(*) as finished_matches,
  count(*) filter (where minutes_complete) as complete_match_minutes,
  (select count(*) from sides where players_with_minutes >= 11 and starters = 11 and unidentified = 0 and synced) as complete_team_identities,
  count(*) filter (where identities_complete) as complete_match_identities,
  (select coalesce(jsonb_agg(missing order by match_date, home), '[]'::jsonb) from missing) as matches_missing_minutes
from coverage;
