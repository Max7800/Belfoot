-- Conserver les identifiants avant que les fiches joueurs soient disponibles.
alter table public.match_events
  add column if not exists provider_player_id text,
  add column if not exists provider_assist_id text;

create or replace function public.replace_provider_match_events(
  target_match_id uuid,
  target_source text,
  event_rows jsonb,
  target_synced_at timestamptz default now(),
  mark_complete boolean default true
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  inserted_count integer := 0;
begin
  if target_source is null or target_source = '' or target_source = 'manual' then
    raise exception 'Une source provider explicite est requise';
  end if;
  if jsonb_typeof(coalesce(event_rows, '[]'::jsonb)) <> 'array' then
    raise exception 'event_rows doit être un tableau JSON';
  end if;

  delete from public.match_events
  where match_id = target_match_id and source = target_source;

  insert into public.match_events (
    match_id, minute, type, player_id, club_id, source,
    player_name, assist_name, detail, provider_player_id, provider_assist_id
  )
  select
    target_match_id, event_row.minute, event_row.type, event_row.player_id, event_row.club_id,
    target_source, event_row.player_name, event_row.assist_name, event_row.detail,
    event_row.provider_player_id, event_row.provider_assist_id
  from jsonb_to_recordset(coalesce(event_rows, '[]'::jsonb)) as event_row(
    minute integer,
    type text,
    player_id uuid,
    club_id uuid,
    player_name text,
    assist_name text,
    detail text,
    provider_player_id text,
    provider_assist_id text
  );
  get diagnostics inserted_count = row_count;

  update public.matches
  set events_synced_at = case when mark_complete then target_synced_at else events_synced_at end
  where id = target_match_id;

  if not found then
    raise exception 'Match introuvable : %', target_match_id;
  end if;

  return inserted_count;
end;
$$;

revoke all on function public.replace_provider_match_events(uuid, text, jsonb, timestamptz, boolean)
from public, anon, authenticated;
grant execute on function public.replace_provider_match_events(uuid, text, jsonb, timestamptz, boolean)
to service_role;

-- Les événements anciens n'ont pas toujours d'identifiant. Exiger une correspondance
-- unique dans la composition brute du même club et une feuille au même identifiant.
create or replace function public.relink_pro_league_scorers(target_season_id uuid)
returns void language sql security invoker set search_path = ''
as $$
  with pending as materialized (
    select e.id, e.match_id, e.club_id, e.player_name, e.provider_player_id
    from public.match_events e
    join public.matches m on m.id = e.match_id and e.club_id in (m.home_club_id, m.away_club_id)
    join public.seasons s on s.id = m.season_id and s.competition_id = m.competition_id
    join public.competitions c on c.id = s.competition_id
    where s.id = target_season_id and c.provider = 'apifootball' and c.external_id = '144'
      and m.source = 'apifootball' and m.status = 'finished'
      and e.source = 'apifootball' and e.type = 'goal' and e.player_id is null
      and lower(btrim(coalesce(e.detail, ''))) in ('normal goal', 'penalty')
  ), legacy_ids as (
    select e.id, min(entry.player->'player'->>'id') as external_id
    from pending e
    join public.match_lineups l on l.match_id = e.match_id and l.club_id = e.club_id
      and l.source = 'apifootball'
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(l.ext->'startXI') = 'array' then l.ext->'startXI' else '[]'::jsonb end
      || case when jsonb_typeof(l.ext->'substitutes') = 'array' then l.ext->'substitutes' else '[]'::jsonb end
    ) entry(player)
    where e.provider_player_id is null and nullif(btrim(e.player_name), '') is not null
      and lower(btrim(entry.player->'player'->>'name')) = lower(btrim(e.player_name))
    group by e.id
    having count(distinct entry.player->'player'->>'id') = 1
  ), verified as (
    select e.id, p.id as player_id, p.external_id
    from pending e
    left join legacy_ids legacy on legacy.id = e.id
    join public.players p on p.external_id = coalesce(e.provider_player_id, legacy.external_id)
      and p.source = 'apifootball'
    where e.provider_player_id is not null or exists (
      select 1 from public.match_player_stats ps
      where ps.match_id = e.match_id and ps.club_id = e.club_id and ps.source = 'apifootball'
        and ps.player_external_id = p.external_id and ps.player_id = p.id
    )
  )
  update public.match_events e
  set player_id = v.player_id, provider_player_id = v.external_id
  from verified v
  where e.id = v.id and e.player_id is null;
$$;

revoke all on function public.relink_pro_league_scorers(uuid) from public, anon, authenticated;
grant execute on function public.relink_pro_league_scorers(uuid) to service_role;

create or replace function public.reconcile_pro_league_season_stats(target_season_id uuid)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  updated_count integer;
begin
  perform public.relink_pro_league_scorers(target_season_id);
  update public.player_season_stats s
  set verified_match_appearances = greatest(s.verified_match_appearances, e.appearances),
      verified_match_goals = greatest(s.verified_match_goals, e.goals)
  from public.pro_league_season_stat_evidence(target_season_id) e
  where s.id = e.stat_id and s.locked is not true
    and (s.verified_match_appearances < e.appearances or s.verified_match_goals < e.goals
      or coalesce(s.appearances, 0) < e.appearances or coalesce(s.goals, 0) < e.goals);
  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

revoke all on function public.reconcile_pro_league_season_stats(uuid) from public, anon, authenticated;
grant execute on function public.reconcile_pro_league_season_stats(uuid) to service_role;
