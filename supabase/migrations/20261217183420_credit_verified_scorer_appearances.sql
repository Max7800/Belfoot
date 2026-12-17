create or replace function public.protect_verified_match_goals()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and
    (new.match_id, new.club_id, new.player_id) is distinct from (old.match_id, old.club_id, old.player_id) then
    new.verified_goals := 0;
    new.verified_goal_source := null;
  end if;
  if new.locked is not true and new.source = 'apifootball'
    and new.verified_goal_source is not null and new.verified_goals > 0 then
    new.goals := greatest(new.goals, new.verified_goals);
    if new.minutes = 0 then new.minutes := null; end if;
  end if;
  return new;
end;
$$;

revoke all on function public.protect_verified_match_goals() from public, anon, authenticated;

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
      (p.minutes > 0 or (f.lineups_synced_at is not null and p.starter) or
        (p.verified_goals > 0 and p.verified_goal_source is not null)) as played,
      lower(btrim(p.player_name)) as name_key,
      count(*) over (partition by p.match_id, p.club_id, lower(btrim(p.player_name))) as name_count
    from fixtures f
    join public.match_player_stats p on p.match_id = f.id
      and p.club_id in (f.home_club_id, f.away_club_id)
      and p.source = 'apifootball' and p.identity_superseded_by is null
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
  where s.season_id = target_season_id and s.source = 'apifootball' and s.identity_superseded_by is null
    and exists (select 1 from public.seasons season where season.id = s.season_id and season.competition_id = s.competition_id);
$$;

revoke all on function public.pro_league_season_stat_evidence(uuid) from public, anon, authenticated;
grant execute on function public.pro_league_season_stat_evidence(uuid) to service_role;

-- Les comptes rendus confirment l'entrée en jeu de Bertaccini et son penalty.
-- La feuille fournisseur ne confirme aucune durée de jeu pour ce remplacement.
update public.match_player_stats sheet
set verified_goals = greatest(sheet.verified_goals, 1),
    verified_goal_source = coalesce(sheet.verified_goal_source,
      'https://www.bruzz.be/actua/sport/adriano-bertaccini-knalt-anderlecht-vanaf-de-stip-voorbij-oh-leuven-2026-11-22')
from public.matches m, public.competitions c, public.seasons season, public.players player
where m.id = sheet.match_id and m.source = 'apifootball' and m.external_id = '1558680'
  and m.status = 'finished' and m.home_score = 1 and m.away_score = 0
  and m.events_synced_at is not null and m.player_stats_synced_at is not null
  and c.id = m.competition_id and c.provider = 'apifootball' and c.external_id = '144'
  and season.id = m.season_id and season.competition_id = c.id and season.label = '2026-2027'
  and player.id = sheet.player_id and player.source = 'apifootball' and player.external_id = '129126'
  and sheet.player_external_id = player.external_id and sheet.club_id = m.home_club_id
  and sheet.identity_superseded_by is null and sheet.source = 'apifootball' and sheet.locked is not true
  and exists (
    select 1 from public.match_events e
    where e.match_id = m.id and e.club_id = sheet.club_id and e.player_id = player.id
      and e.type = 'goal' and e.source = 'apifootball' and lower(btrim(e.detail)) = 'penalty' and e.minute = 86
  );

select public.reconcile_pro_league_season_stats(s.id)
from public.seasons s join public.competitions c on c.id = s.competition_id
where c.provider = 'apifootball' and c.external_id = '144' and s.label = '2026-2027';
