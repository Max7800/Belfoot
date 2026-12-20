-- A club cup can have match sheets before its season totals are imported.
-- Use those appearances only when there is no corresponding season row.
create view public.public_player_season_stats
with (security_invoker = true)
as
select id, player_id, club_id, competition_id, season,
       appearances, lineups, minutes, goals, assists, yellow, red, rating, source
from public.player_season_stats
where identity_superseded_by is null
union all
select (array_agg(detail.id order by detail.id))[1],
       detail.player_id, detail.club_id, detail.competition_id, detail.season,
       count(*)::integer,
       count(*) filter (where detail.starter)::integer,
       sum(detail.minutes)::integer, sum(detail.goals)::integer, sum(detail.assists)::integer,
       sum(detail.yellow)::integer, sum(detail.red)::integer,
       avg(nullif(detail.rating, 0)),
       'match-sheets'::text
from (
  select distinct on (stats.player_id, fixture.id)
         stats.id, stats.player_id, stats.club_id, fixture.competition_id, season.label as season,
         stats.starter, stats.minutes, stats.goals, stats.assists, stats.yellow, stats.red, stats.rating
  from public.matches fixture
  join public.competitions competition on competition.id = fixture.competition_id
  join public.seasons season on season.id = fixture.season_id
  join public.match_player_stats stats on stats.match_id = fixture.id
  where competition.competition_scope = 'etranger'
    and competition.competition_type = 'cup'
    and fixture.status = 'finished'
    and stats.player_id is not null
    and stats.identity_superseded_by is null
    and stats.club_id in (fixture.home_club_id, fixture.away_club_id)
    and stats.minutes > 0
    and not exists (
      select 1
      from public.player_season_stats imported
      where imported.player_id = stats.player_id
        and imported.competition_id = fixture.competition_id
        and (imported.club_id = stats.club_id or imported.club_id is null)
        and (imported.season_id = fixture.season_id or left(imported.season, 4) = left(season.label, 4))
        and imported.identity_superseded_by is null
    )
  order by stats.player_id, fixture.id, stats.synced_at desc nulls last, stats.id
) detail
group by detail.player_id, detail.club_id, detail.competition_id, detail.season;

revoke all on public.public_player_season_stats from public, anon, authenticated;
grant select on public.public_player_season_stats to anon, authenticated;
