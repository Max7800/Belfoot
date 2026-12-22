set local lock_timeout = '3s';
-- Challenger Pro League : le fournisseur donne deux identifiants au même joueur et
-- partage son bilan entre eux (A. Vula : 10 buts d'un côté, 1 de l'autre). Même
-- mécanisme que la Pro League : aucune fiche supprimée, lignes d'origine archivées.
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
    and c.provider = 'apifootball' and c.external_id in ('144', '145')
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
      and c.provider = 'apifootball' and c.external_id in ('144', '145')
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

-- Preuve de chaque paire, relevée le 22/12/2026 : même club, même maillot, jamais
-- de minutes dans un même match, et les deux cumuls additionnés donnent le total
-- des feuilles. Restent à qualifier, donc exclus : L. et S. Audoor, K. Timmermans,
-- J. Ngoyi, C. Koite, P. Blondeel (526819).
with confirmed(alias_ext, canonical_ext, club_ext, proof) as (values
  ('551252', '503466', '19046', '90 + 1044 = 1134 min, maillot 64'),
  ('626145', '506222', '19046', '90 + 180 = 270 min, maillot 33'),
  ('613198', '558941', '19046', '0 + 81 = 81 min, maillot 41'),
  ('551263', '395885', '19685', '24 + 49 = 73 min, maillot 97'),
  ('551273', '491117', '14130', '195 + 271 = 466 min, maillot 89'),
  ('493466', '570249', '14130', 'feuilles 66 + 492 = 558 min, cumul 558, maillot 78'),
  ('551259', '491026', '14130', 'maillot 85, déjà confirmé en Pro League'),
  ('551256', '460775', '10244', '22 + 869 = 891 min, maillot 22'),
  ('668637', '369953', '10244', '73 + 784 = 857 min, feuilles 856, maillot 20'),
  ('551277', '194196', '263', '146 + 978 = 1124 min, 1 + 10 = 11 buts, maillot 15'),
  ('551243', '383069', '739', '8 + 286 = 294 min, maillot 19')
)
insert into public.pro_league_player_aliases (season_id, club_id, alias_id, canonical_id, evidence_url)
select season.id, club.id, shadow.id, player.id, 'feuilles et cumuls 22/12/2026 : ' || pair.proof
from confirmed pair
join public.competitions league on league.provider = 'apifootball' and league.external_id = '145'
join public.seasons season on season.competition_id = league.id and season.label = '2026-2027'
join public.players shadow on shadow.source = 'apifootball' and shadow.external_id = pair.alias_ext
join public.players player on player.source = 'apifootball' and player.external_id = pair.canonical_ext
join public.clubs club on club.source = 'apifootball' and club.external_id = pair.club_ext
where shadow.birth_date is null or player.birth_date is null or shadow.birth_date = player.birth_date
on conflict (season_id, club_id, alias_id) do nothing;

do $$
declare
  fixture record;
  result record;
begin
  for fixture in
    select distinct m.id, m.kickoff
    from public.pro_league_player_aliases a
    join public.seasons season on season.id = a.season_id
    join public.competitions league on league.id = season.competition_id and league.provider = 'apifootball' and league.external_id = '145'
    join public.matches m on m.season_id = a.season_id and a.club_id in (m.home_club_id, m.away_club_id)
    join public.players shadow on shadow.id = a.alias_id
    where m.source = 'apifootball' and exists (
      select 1 from public.match_player_stats s
      where s.match_id = m.id and s.source = 'apifootball' and s.player_external_id = shadow.external_id
    )
    order by m.kickoff, m.id
  loop
    select * into result from public.normalize_pro_league_match_identity(fixture.id);
    if result.conflicts > 0 then
      raise exception 'Feuilles incompatibles pour le match %', fixture.id;
    end if;
  end loop;

  -- Le bilan de l'identifiant secondaire est archivé et masqué. Celui de la fiche
  -- gardée est complété par le recalcul permanent, à partir des feuilles réunies.
  update public.player_season_stats s set identity_superseded_by = a.canonical_id
  from public.pro_league_player_aliases a, public.seasons season, public.competitions league
  where a.alias_id = s.player_id and a.club_id = s.club_id and a.season_id = s.season_id
    and season.id = a.season_id and season.competition_id = s.competition_id
    and league.id = season.competition_id and league.provider = 'apifootball' and league.external_id = '145'
    and s.source = 'apifootball' and s.locked is not true
    and s.identity_superseded_by is distinct from a.canonical_id;
end;
$$;
