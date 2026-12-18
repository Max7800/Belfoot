-- An attribution error is not an alias between two people. A non-null
-- fixture list is an explicit, reviewed exception to the birth-date check:
-- ONLY these fixtures, club and season may use the attribution.
-- The original rows are kept in the existing identity archive; no player is merged.
alter table public.pro_league_player_aliases
  add column misattributed_fixture_ids text[],
  add constraint pro_league_misattribution_nonempty check (
    misattributed_fixture_ids is null or (
      cardinality(misattributed_fixture_ids) > 0 and
      array_position(misattributed_fixture_ids, null) is null
    )
  );

create or replace function public.normalize_pro_league_match_identity(target_match_id uuid)
returns table (resolved integer, conflicts integer)
language plpgsql security invoker set search_path = ''
as $$
declare
  scope record;
  identity record;
  shadow public.match_player_stats%rowtype;
  main public.match_player_stats%rowtype;
  use_shadow_stats boolean;
begin
  resolved := 0;
  conflicts := 0;
  select m.season_id, m.home_club_id, m.away_club_id, m.external_id into scope
  from public.matches m
  join public.competitions c on c.id = m.competition_id
  join public.seasons s on s.id = m.season_id and s.competition_id = c.id
  where m.id = target_match_id and m.source = 'apifootball'
    and c.provider = 'apifootball' and c.external_id = '144'
    and exists (
      select 1 from public.pro_league_player_aliases a
      where a.season_id = m.season_id and a.club_id in (m.home_club_id, m.away_club_id)
    )
  for update of m;
  if not found then return next; return; end if;

  for identity in
    select a.club_id, a.alias_id, a.canonical_id, old_player.external_id as alias_ext, player.external_id as canonical_ext,
      a.misattributed_fixture_ids is not null as misattribution
    from public.pro_league_player_aliases a
    join public.players old_player on old_player.id = a.alias_id and old_player.source = 'apifootball'
    join public.players player on player.id = a.canonical_id and player.source = 'apifootball'
    where a.season_id = scope.season_id and a.club_id in (scope.home_club_id, scope.away_club_id)
      and ((a.misattributed_fixture_ids is null and (old_player.birth_date is null or player.birth_date is null or old_player.birth_date = player.birth_date))
        or scope.external_id = any(a.misattributed_fixture_ids))
    order by a.club_id, a.alias_id
  loop
    select s.* into shadow from public.match_player_stats s
    where s.match_id = target_match_id and s.source = 'apifootball' and s.player_external_id = identity.alias_ext
      and (s.identity_superseded_by is null or s.synced_at is distinct from s.identity_reconciled_at)
    for update;
    if shadow.id is not null then
      select s.* into main from public.match_player_stats s
      where s.match_id = target_match_id and s.source = 'apifootball' and s.player_external_id = identity.canonical_ext
      for update;
      if shadow.locked or shadow.club_id is distinct from identity.club_id or
        (identity.misattribution and (main.id is null or shadow.number is null or shadow.number is distinct from main.number
          or coalesce(shadow.minutes,0) > 0 or coalesce(shadow.goals,0) > 0 or coalesce(shadow.assists,0) > 0
          or shadow.player_id is distinct from identity.alias_id or main.player_id is distinct from identity.canonical_id)) or
        (main.id is not null and (main.locked or main.club_id is distinct from identity.club_id or
          (main.minutes > 0 and shadow.minutes > 0 and
            (main.minutes, main.goals, main.assists) is distinct from (shadow.minutes, shadow.goals, shadow.assists)
          )
        )) then
        conflicts := conflicts + 1;
        continue;
      end if;

      insert into public.pro_league_identity_archive (relation, row_id, snapshot)
      values ('match_player_stats', shadow.id, to_jsonb(shadow))
      on conflict (relation, row_id) do nothing;
      if main.id is null then
        update public.match_player_stats set player_id = identity.canonical_id, player_external_id = identity.canonical_ext,
          identity_superseded_by = null, identity_reconciled_at = null
        where id = shadow.id;
      else
        insert into public.pro_league_identity_archive (relation, row_id, snapshot)
        values ('match_player_stats', main.id, to_jsonb(main))
        on conflict (relation, row_id) do nothing;

        use_shadow_stats := not identity.misattribution and coalesce(main.minutes, 0) <= 0 and shadow.minutes > 0;
        update public.match_player_stats
        set player_id = identity.canonical_id,
          player_name = coalesce(main.player_name, shadow.player_name),
          number = coalesce(main.number, shadow.number),
          position = coalesce(main.position, shadow.position),
          grid = coalesce(main.grid, shadow.grid),
          starter = main.starter or shadow.starter,
          substitute = not (main.starter or shadow.starter) and (main.substitute or shadow.substitute),
          captain = main.captain or (not identity.misattribution and shadow.captain),
          minutes = case when use_shadow_stats then shadow.minutes when identity.misattribution then main.minutes else coalesce(main.minutes, shadow.minutes) end,
          rating = case when use_shadow_stats then shadow.rating when identity.misattribution then main.rating else coalesce(main.rating, shadow.rating) end,
          goals = case when use_shadow_stats then shadow.goals else main.goals end,
          assists = case when use_shadow_stats then shadow.assists else main.assists end,
          saves = case when use_shadow_stats then shadow.saves else main.saves end,
          goals_conceded = case when use_shadow_stats then shadow.goals_conceded else main.goals_conceded end,
          yellow = case when use_shadow_stats then shadow.yellow else main.yellow end,
          red = case when use_shadow_stats then shadow.red else main.red end,
          ext = case when use_shadow_stats then shadow.ext else main.ext end,
          synced_at = greatest(main.synced_at, shadow.synced_at)
        where id = main.id;
        update public.match_player_stats
        set identity_superseded_by = identity.canonical_id, identity_reconciled_at = shadow.synced_at
        where id = shadow.id;
      end if;
      resolved := resolved + 1;
    end if;

    -- Les ID bruts reçus restent en base. Les liens publics utilisent l'identité validée.
    update public.match_events
    set player_id = identity.canonical_id, provider_player_id = coalesce(provider_player_id, identity.alias_ext)
    where match_id = target_match_id and club_id = identity.club_id and source = 'apifootball'
      and (player_id = identity.alias_id or (player_id is null and provider_player_id = identity.alias_ext));
  end loop;
  return next;
end;
$$;

revoke all on function public.normalize_pro_league_match_identity(uuid) from public, anon, authenticated;
grant execute on function public.normalize_pro_league_match_identity(uuid) to service_role;

create or replace function public.archive_pro_league_alias_season_snapshot()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  reference_player uuid;
begin
  if current_user in ('anon', 'authenticated') or new.locked is true or new.source is distinct from 'apifootball' then
    return new;
  end if;
  select a.canonical_id into reference_player
    from public.pro_league_player_aliases a
    join public.seasons s on s.id = a.season_id and s.competition_id = new.competition_id
    join public.players shadow on shadow.id = a.alias_id and shadow.source = 'apifootball'
    join public.players player on player.id = a.canonical_id and player.source = 'apifootball'
    join public.player_season_stats canonical on canonical.player_id = a.canonical_id
      and canonical.season_id = a.season_id and canonical.club_id = a.club_id
      and canonical.competition_id = s.competition_id and canonical.source = 'apifootball'
    where a.alias_id = new.player_id and a.club_id = new.club_id and a.season_id = new.season_id
      and canonical.identity_superseded_by is null
      and ((a.misattributed_fixture_ids is null and (shadow.birth_date is null or player.birth_date is null or shadow.birth_date = player.birth_date))
        or (a.misattributed_fixture_ids is not null and not exists (
          select 1 from public.match_player_stats sheet
          join public.matches fixture on fixture.id=sheet.match_id and fixture.season_id=a.season_id
          where sheet.player_id=a.alias_id and sheet.club_id=a.club_id
            and sheet.source='apifootball' and sheet.identity_superseded_by is null
            and (sheet.minutes>0 or sheet.starter)
            and not coalesce(fixture.external_id=any(a.misattributed_fixture_ids),false)
        )));
  new.identity_superseded_by := reference_player;
  if reference_player is not null then
    insert into public.pro_league_identity_archive (relation, row_id, snapshot)
    values ('player_season_stats', new.id, to_jsonb(new))
    on conflict (relation, row_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.archive_pro_league_alias_season_snapshot() from public, anon, authenticated;
create or replace function public.resolve_pro_league_event_identity()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  reference_player uuid;
begin
  if current_user in ('anon', 'authenticated') or new.source is distinct from 'apifootball'
    or new.club_id is null or (new.player_id is null and new.provider_player_id is null) then
    return new;
  end if;
  select a.canonical_id into reference_player
  from public.matches m
  join public.seasons s on s.id = m.season_id and s.competition_id = m.competition_id
  join public.pro_league_player_aliases a on a.season_id = s.id and a.club_id = new.club_id
  join public.players shadow on shadow.id = a.alias_id and shadow.source = 'apifootball'
  join public.players player on player.id = a.canonical_id and player.source = 'apifootball'
  where m.id = new.match_id and m.source = 'apifootball' and new.club_id in (m.home_club_id, m.away_club_id)
    and (new.player_id = shadow.id or (new.player_id is null and new.provider_player_id = shadow.external_id))
    and ((a.misattributed_fixture_ids is null and (shadow.birth_date is null or player.birth_date is null or shadow.birth_date = player.birth_date))
      or m.external_id = any(a.misattributed_fixture_ids));

  new.player_id := coalesce(reference_player, new.player_id);
  return new;
end;
$$;

revoke all on function public.resolve_pro_league_event_identity() from public, anon, authenticated;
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
    select m.id, m.season_id, m.home_club_id, m.away_club_id, m.external_id as fixture_ext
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
        and ((a.misattributed_fixture_ids is null and (shadow.birth_date is null or canonical.birth_date is null or shadow.birth_date = canonical.birth_date))
          or f.fixture_ext = any(a.misattributed_fixture_ids))
    );

  resolved := repaired.resolved;
  conflicts := repaired.conflicts + unverified;
  return next;
end;
$$;

revoke all on function public.audit_pro_league_match_identity(uuid) from public, anon, authenticated;
grant execute on function public.audit_pro_league_match_identity(uuid) to service_role;

-- RAAL 2026/27: the club's first-team roster identifies its #7 as Mátyás
-- (born 2003-07-07); Máté Krisztián (born 2001-05-30) is a different player.
-- Evidence: official club roster and match reports (J1, J2, J3, J5, J6, J9, J10),
-- plus Malines 29/08 and Leuven 19/09 confirmed independently.
-- Do not infer this relation for any other fixture, season, or club.
with proof(fixture_ext) as (values
  ('1558588'), ('1558596'), ('1558599'), ('1558609'), ('1558621'),
  ('1558634'), ('1558636'), ('1558659'), ('1558665')
), verified as (
  select s.id as season_id, club.id as club_id,
    wrong.id as alias_id, correct.id as canonical_id, array_agg(distinct m.external_id order by m.external_id) fixtures
  from proof
  join public.matches m on m.source='apifootball' and m.external_id=proof.fixture_ext and m.status='finished'
  join public.competitions c on c.id=m.competition_id and c.provider='apifootball' and c.external_id='144'
  join public.seasons s on s.id=m.season_id and s.competition_id=c.id and s.label='2026-2027'
  join public.clubs club on club.source='apifootball' and club.external_id='5902'
    and club.id in (m.home_club_id,m.away_club_id)
  join public.players wrong on wrong.source='apifootball' and wrong.external_id='133543' and wrong.birth_date='2001-05-30'
  join public.players correct on correct.source='apifootball' and correct.external_id='296098' and correct.birth_date='2003-07-07'
  join public.match_player_stats shadow on shadow.match_id=m.id and shadow.club_id=club.id and shadow.source='apifootball'
    and shadow.player_id=wrong.id and shadow.player_external_id=wrong.external_id and shadow.number=7 and not shadow.locked
    and coalesce(shadow.minutes,0)=0 and coalesce(shadow.goals,0)=0 and coalesce(shadow.assists,0)=0
  join public.match_player_stats main on main.match_id=m.id and main.club_id=club.id and main.source='apifootball'
    and main.player_id=correct.id and main.player_external_id=correct.external_id and main.number=7 and not main.locked
  group by s.id,club.id,wrong.id,correct.id
  having count(distinct m.external_id)=9
)
insert into public.pro_league_player_aliases(season_id,club_id,alias_id,canonical_id,evidence_url,misattributed_fixture_ids)
select season_id,club_id,alias_id,canonical_id,'https://www.raal.be/equipe-premiere/',fixtures from verified
on conflict (season_id,club_id,alias_id) do nothing;

do $$
declare fixture record; rule record; result record;
begin
  for rule in select a.* from public.pro_league_player_aliases a
    join public.players wrong on wrong.id=a.alias_id and wrong.source='apifootball' and wrong.external_id='133543'
    join public.players correct on correct.id=a.canonical_id and correct.source='apifootball' and correct.external_id='296098'
    join public.clubs club on club.id=a.club_id and club.source='apifootball' and club.external_id='5902'
    join public.seasons s on s.id=a.season_id and s.label='2026-2027'
    join public.competitions c on c.id=s.competition_id and c.provider='apifootball' and c.external_id='144'
    where a.misattributed_fixture_ids is not null
  loop
    for fixture in select m.id from public.matches m where m.season_id=rule.season_id
      and m.source='apifootball' and m.external_id=any(rule.misattributed_fixture_ids)
      and rule.club_id in (m.home_club_id,m.away_club_id) order by m.id
    loop
      select * into result from public.normalize_pro_league_match_identity(fixture.id);
      if result.conflicts>0 then raise exception 'Unresolved attribution in fixture %',fixture.id; end if;
    end loop;
    -- The false RAAL season aggregate is archived, not added to the correct
    -- player's totals. Do not modify the source minutes or other seasons.
    update public.player_season_stats snapshot set identity_superseded_by=rule.canonical_id
    where snapshot.player_id=rule.alias_id and snapshot.club_id=rule.club_id and snapshot.season_id=rule.season_id
      and snapshot.source='apifootball' and not snapshot.locked;
    perform public.reconcile_pro_league_season_stats(rule.season_id);
  end loop;
end;
$$;
