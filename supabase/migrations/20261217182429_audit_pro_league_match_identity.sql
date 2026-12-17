-- Même maillot, même équipe et même match : signal d'incohérence.
-- Seul un rapprochement validé peut faire converger les deux identifiants.
create or replace function public.audit_pro_league_match_identity(target_match_id uuid)
returns table (resolved integer, conflicts integer)
language plpgsql security invoker set search_path = ''
as $$
declare
  repaired record;
  unverified integer;
begin
  select * into repaired from public.normalize_pro_league_match_identity(target_match_id);

  with fixture as (
    select m.id, m.season_id, m.home_club_id, m.away_club_id
    from public.matches m
    join public.competitions c on c.id = m.competition_id
    where m.id = target_match_id and m.source = 'apifootball'
      and c.provider = 'apifootball' and c.external_id = '144'
  ), composition as (
    select l.club_id, raw.player->'player'->>'number' as shirt,
      min(raw.player->'player'->>'id') as external_id
    from fixture f
    join public.match_lineups l on l.match_id = f.id and l.club_id in (f.home_club_id, f.away_club_id)
      and l.source = 'apifootball'
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(l.ext->'startXI') = 'array' then l.ext->'startXI' else '[]'::jsonb end
      || case when jsonb_typeof(l.ext->'substitutes') = 'array' then l.ext->'substitutes' else '[]'::jsonb end
    ) raw(player)
    group by l.club_id, raw.player->'player'->>'number'
    having count(distinct raw.player->'player'->>'id') = 1
  ), performance as (
    select p.club_id, coalesce(p.ext->'games'->>'number', p.number::text) as shirt,
      min(p.player_external_id) as external_id
    from fixture f
    join public.match_player_stats p on p.match_id = f.id and p.club_id in (f.home_club_id, f.away_club_id)
      and p.source = 'apifootball' and p.minutes > 0 and p.identity_superseded_by is null
    group by p.club_id, coalesce(p.ext->'games'->>'number', p.number::text)
    having count(distinct p.player_external_id) = 1
  )
  select count(*)::integer into unverified
  from fixture f cross join composition l
  join performance p using (club_id, shirt)
  where l.shirt ~ '^[1-9][0-9]*$' and l.external_id <> p.external_id
    and not exists (
      select 1
      from public.pro_league_player_aliases a
      join public.players shadow on shadow.id = a.alias_id and shadow.source = 'apifootball'
      join public.players canonical on canonical.id = a.canonical_id and canonical.source = 'apifootball'
      where a.season_id = f.season_id and a.club_id = l.club_id
        and ((shadow.external_id, canonical.external_id) in ((l.external_id, p.external_id), (p.external_id, l.external_id)))
        and (shadow.birth_date is null or canonical.birth_date is null or shadow.birth_date = canonical.birth_date)
    );

  resolved := repaired.resolved;
  conflicts := repaired.conflicts + unverified;
  return next;
end;
$$;

revoke all on function public.audit_pro_league_match_identity(uuid) from public, anon, authenticated;
grant execute on function public.audit_pro_league_match_identity(uuid) to service_role;
