-- Rapprochements vérifiés par le club, la feuille et une source indépendante.
-- Une paire est limitée à son club et à sa saison. Aucun rapprochement par nom seul.
create table public.pro_league_player_aliases (
  id uuid not null unique default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  alias_id uuid not null references public.players(id) on delete cascade,
  canonical_id uuid not null references public.players(id) on delete cascade,
  evidence_url text not null,
  primary key (season_id, club_id, alias_id),
  unique (season_id, club_id, canonical_id),
  check (alias_id <> canonical_id)
);

create table public.pro_league_identity_archive (
  relation text not null,
  row_id uuid not null,
  snapshot jsonb not null,
  archived_at timestamptz not null default now(),
  primary key (relation, row_id)
);

alter table public.pro_league_player_aliases enable row level security;
alter table public.pro_league_identity_archive enable row level security;
revoke all on public.pro_league_player_aliases, public.pro_league_identity_archive from public, anon, authenticated;
grant select, insert, update on public.pro_league_player_aliases, public.pro_league_identity_archive to service_role;
grant select (id, season_id, club_id) on public.pro_league_player_aliases to authenticated;
create policy "pro_league_aliases_service" on public.pro_league_player_aliases
  for all to service_role using (true) with check (true);
create policy "pro_league_identity_archive_service" on public.pro_league_identity_archive
  for all to service_role using (true) with check (true);
create policy "pro_league_aliases_admin_count" on public.pro_league_player_aliases
  for select to authenticated using ((select public.is_admin()));

alter table public.match_player_stats
  add column if not exists identity_superseded_by uuid,
  add column if not exists identity_reconciled_at timestamptz;
alter table public.player_season_stats
  add column if not exists identity_superseded_by uuid;

create policy "match_player_stats_canonical_read" on public.match_player_stats
  as restrictive for select to anon, authenticated using (identity_superseded_by is null);
create policy "player_season_stats_canonical_read" on public.player_season_stats
  as restrictive for select to anon, authenticated using (identity_superseded_by is null);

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
  select m.season_id, m.home_club_id, m.away_club_id into scope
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
    select a.club_id, a.alias_id, a.canonical_id, old_player.external_id as alias_ext, player.external_id as canonical_ext
    from public.pro_league_player_aliases a
    join public.players old_player on old_player.id = a.alias_id and old_player.source = 'apifootball'
    join public.players player on player.id = a.canonical_id and player.source = 'apifootball'
    where a.season_id = scope.season_id and a.club_id in (scope.home_club_id, scope.away_club_id)
      and (old_player.birth_date is null or player.birth_date is null or old_player.birth_date = player.birth_date)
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

        use_shadow_stats := coalesce(main.minutes, 0) <= 0 and shadow.minutes > 0;
        update public.match_player_stats
        set player_id = identity.canonical_id,
          player_name = coalesce(main.player_name, shadow.player_name),
          number = coalesce(main.number, shadow.number),
          position = coalesce(main.position, shadow.position),
          grid = coalesce(main.grid, shadow.grid),
          starter = main.starter or shadow.starter,
          substitute = not (main.starter or shadow.starter) and (main.substitute or shadow.substitute),
          captain = main.captain or shadow.captain,
          minutes = case when use_shadow_stats then shadow.minutes else coalesce(main.minutes, shadow.minutes) end,
          rating = case when use_shadow_stats then shadow.rating else coalesce(main.rating, shadow.rating) end,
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

-- Les snapshots alternatifs restent consultables pour l'audit. Le classement
-- public utilise une seule ligne lorsque le cumul canonique existe déjà.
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
    join public.player_season_stats canonical on canonical.player_id = a.canonical_id
      and canonical.season_id = a.season_id and canonical.club_id = a.club_id
      and canonical.competition_id = s.competition_id and canonical.source = 'apifootball'
    where a.alias_id = new.player_id and a.club_id = new.club_id and a.season_id = new.season_id
      and canonical.identity_superseded_by is null;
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
create trigger archive_pro_league_alias_season_snapshot
  before insert or update on public.player_season_stats for each row
  execute function public.archive_pro_league_alias_season_snapshot();

-- Une passe corrigée à partir d'une feuille et d'un événement garde sa valeur
-- si le cumul fournisseur est en retard. Le verrou manuel reste prioritaire.
alter table public.player_season_stats
  add column if not exists verified_match_assists integer not null default 0;

create or replace function public.protect_verified_season_assists()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and
    (new.player_id, new.club_id, new.competition_id, new.season_id) is distinct from
    (old.player_id, old.club_id, old.competition_id, old.season_id) then
    new.verified_match_assists := 0;
  end if;
  if new.locked is not true and new.source = 'apifootball' and new.verified_match_assists > coalesce(new.assists, 0) then
    new.assists := new.verified_match_assists;
  end if;
  return new;
end;
$$;

revoke all on function public.protect_verified_season_assists() from public, anon, authenticated;
create trigger protect_verified_season_assists
  before insert or update of player_id, club_id, competition_id, season_id, assists, verified_match_assists
  on public.player_season_stats for each row execute function public.protect_verified_season_assists();

-- Le lien public est corrigé au moment où le flux écrit l'événement.
-- L'identifiant de la réponse du fournisseur reste disponible pour l'audit.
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
    and (shadow.birth_date is null or player.birth_date is null or shadow.birth_date = player.birth_date);

  new.player_id := coalesce(reference_player, new.player_id);
  return new;
end;
$$;

revoke all on function public.resolve_pro_league_event_identity() from public, anon, authenticated;
create trigger resolve_pro_league_event_identity
  before insert or update of match_id, club_id, player_id, provider_player_id on public.match_events
  for each row execute function public.resolve_pro_league_event_identity();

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
