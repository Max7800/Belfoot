-- Les bornes proviennent de feuilles de match et d'événements déjà importés.
alter table public.player_season_stats
  add column if not exists verified_match_appearances integer not null default 0,
  add column if not exists verified_match_goals integer not null default 0;

create or replace function public.protect_verified_season_stats()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and
    (new.player_id, new.club_id, new.competition_id, new.season_id) is distinct from
    (old.player_id, old.club_id, old.competition_id, old.season_id) then
    new.verified_match_appearances := 0;
    new.verified_match_goals := 0;
    new.ext := new.ext - 'before_match_stat_floor';
  end if;
  if new.locked is not true and new.source = 'apifootball' and (
      new.verified_match_appearances > coalesce(new.appearances, 0)
      or new.verified_match_goals > coalesce(new.goals, 0)
    ) then
    new.ext := coalesce(new.ext, '{}'::jsonb) || jsonb_build_object(
      'before_match_stat_floor', jsonb_build_object('appearances', new.appearances, 'goals', new.goals, 'synced_at', new.synced_at)
    );
    new.appearances := greatest(new.appearances, nullif(new.verified_match_appearances, 0));
    new.goals := greatest(new.goals, nullif(new.verified_match_goals, 0));
  end if;
  return new;
end;
$$;

revoke all on function public.protect_verified_season_stats() from public, anon, authenticated;
drop trigger if exists protect_verified_season_stats on public.player_season_stats;
create trigger protect_verified_season_stats
  before insert or update of player_id, club_id, competition_id, season_id, appearances, goals,
    verified_match_appearances, verified_match_goals
  on public.player_season_stats for each row
  execute function public.protect_verified_season_stats();

create or replace function public.pro_league_season_stat_evidence(target_season_id uuid)
returns table (stat_id uuid, appearances integer, goals integer)
language sql stable security invoker set search_path = ''
as $$
  with fixtures as materialized (
    select m.id, m.home_club_id, m.away_club_id, m.home_score, m.away_score, m.events_synced_at, m.lineups_synced_at
    from public.matches m
    join public.seasons s on s.id = m.season_id and s.competition_id = m.competition_id
    join public.competitions c on c.id = s.competition_id
    where s.id = target_season_id and c.provider = 'apifootball' and c.external_id = '144'
      and m.source = 'apifootball' and m.external_id is not null
      and m.status = 'finished' and m.player_stats_synced_at is not null
      and m.home_score is not null and m.away_score is not null
  ), sheets as materialized (
    select p.match_id, p.club_id, p.player_id, p.goals, player.id is not null as same_identity,
      (p.minutes > 0 or (f.lineups_synced_at is not null and p.starter)) as played,
      lower(btrim(p.player_name)) as name_key,
      count(*) over (partition by p.match_id, p.club_id, lower(btrim(p.player_name))) as name_count
    from fixtures f
    join public.match_player_stats p on p.match_id = f.id
      and p.club_id in (f.home_club_id, f.away_club_id)
      and p.source = 'apifootball'
    left join public.players player on player.id = p.player_id and player.source = 'apifootball'
      and player.external_id = p.player_external_id
  ), goals_in_events as materialized (
    select e.match_id, e.club_id, e.player_id, lower(btrim(e.player_name)) as name_key,
      lower(btrim(coalesce(e.detail, ''))) = 'own goal' as own_goal
    from fixtures f join public.match_events e on e.match_id = f.id
    where f.events_synced_at is not null and e.type = 'goal' and e.source = 'apifootball'
      and lower(btrim(coalesce(e.detail, ''))) in ('normal goal', 'penalty', 'own goal')
  ), goal_coverage as (
    select f.id
    from fixtures f
    left join goals_in_events e on e.match_id = f.id
    where f.events_synced_at is not null
    group by f.id, f.home_score, f.away_score
    having count(e.match_id) = f.home_score + f.away_score
  ), confirmed_goals as (
    select p.match_id, p.club_id, p.player_id, count(*)::integer as goals
    from sheets p
    join goal_coverage g on g.id = p.match_id
    join goals_in_events e on e.match_id = p.match_id and e.club_id = p.club_id and not e.own_goal
      and (e.player_id = p.player_id or (
        e.player_id is null and p.name_count = 1 and p.name_key <> '' and e.name_key = p.name_key
      ))
    where p.goals > 0 and p.played and p.same_identity
    group by p.match_id, p.club_id, p.player_id, p.goals
    having count(*) = p.goals
  ), totals as (
    select p.player_id, p.club_id, count(distinct p.match_id)::integer as appearances,
      coalesce(sum(g.goals), 0)::integer as goals
    from sheets p
    left join confirmed_goals g using (match_id, club_id, player_id)
    where p.played and p.same_identity
    group by p.player_id, p.club_id
  )
  select s.id, t.appearances, t.goals
  from public.player_season_stats s
  join totals t on t.player_id = s.player_id and t.club_id = s.club_id
  where s.season_id = target_season_id and s.source = 'apifootball'
    and exists (select 1 from public.seasons season where season.id = s.season_id and season.competition_id = s.competition_id);
$$;

revoke all on function public.pro_league_season_stat_evidence(uuid) from public, anon, authenticated;
grant execute on function public.pro_league_season_stat_evidence(uuid) to service_role;

create or replace function public.reconcile_pro_league_season_stats(target_season_id uuid)
returns integer language sql security invoker set search_path = ''
as $$
  with updated as (
    update public.player_season_stats s
    set verified_match_appearances = greatest(s.verified_match_appearances, e.appearances),
        verified_match_goals = greatest(s.verified_match_goals, e.goals)
    from public.pro_league_season_stat_evidence(target_season_id) e
    where s.id = e.stat_id and s.locked is not true
      and (s.verified_match_appearances < e.appearances or s.verified_match_goals < e.goals
        or coalesce(s.appearances, 0) < e.appearances or coalesce(s.goals, 0) < e.goals)
    returning s.id
  )
  select count(*)::integer from updated;
$$;

revoke all on function public.reconcile_pro_league_season_stats(uuid) from public, anon, authenticated;
grant execute on function public.reconcile_pro_league_season_stats(uuid) to service_role;
