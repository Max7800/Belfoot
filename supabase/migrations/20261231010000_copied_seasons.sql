set local lock_timeout='3s';
-- Saisons passées envoyées deux fois par le fournisseur (31/12/2026). Pour 122 joueurs suivis,
-- 2023-2024 en Pro League porte exactement les chiffres de 2024-2025, et 2022-2023 en
-- Challenger ceux de 2023-2024 : l'ancienne est la copie (contrôlé ailleurs sur sept joueurs).
-- Aucune donnée supprimée ni modifiée ici : une sauvegarde, une petite table, un contrôle.

-- 1. Saisons déjà redemandées au fournisseur, avec le résultat : jamais deux fois.
create table if not exists public.season_rechecks(
  player_id uuid not null references public.players(id) on delete cascade,
  season integer not null,
  corrected boolean not null,
  checked_at timestamptz not null default now(),
  primary key(player_id,season)
);
alter table public.season_rechecks enable row level security;
revoke all on public.season_rechecks from public,anon,authenticated;
grant select,insert,update on public.season_rechecks to service_role;

-- 2. Les saisons copiées, même règle que copiedSeasons (lib/playerSeasons.js). Une ligne
-- verrouillée a été contrôlée à la main. Des matchs tous complets (gardien) peuvent se
-- répéter vraiment : il faut alors aussi la même note.
create or replace function public.copied_season_rows(p_limit integer default 500, p_unchecked boolean default false)
returns table(stat_id uuid,player_id uuid,season integer,copied_from integer,competition text)
language sql stable security invoker set search_path='' set statement_timeout='8s' as $$
  with figures as materialized (
    select s.id,s.player_id,s.competition_id,substring(s.season from '\d{4}')::integer as y,s.locked,s.appearances,coalesce(s.lineups,0) as lineups,s.minutes,coalesce(s.goals,0) as goals,coalesce(s.assists,0) as assists,s.rating,c.name as competition
    from public.player_season_stats s
      join public.players p on p.id=s.player_id and p.tracked is true and p.active is true
      join public.competitions c on c.id=s.competition_id and lower(c.competition_type)='league' and c.name !~* '(cup|coupe|beker|pokal|copa|coppa|taça|friendl|amical)'
    where s.source='apifootball' and s.appearances>=3 and s.minutes>0
  )
  select a.id,a.player_id,a.y,min(b.y),a.competition
  from figures a join figures b on b.player_id=a.player_id and b.competition_id=a.competition_id and b.y>a.y
    and b.appearances=a.appearances and b.lineups=a.lineups and b.minutes=a.minutes and b.goals=a.goals and b.assists=a.assists
    and (a.minutes<a.appearances*90 or (a.rating>0 and a.rating=b.rating))
  where a.locked is not true and (not p_unchecked or not exists(select 1 from public.season_rechecks r where r.player_id=a.player_id and r.season=a.y))
  group by a.id,a.player_id,a.y,a.competition order by a.y desc,a.player_id limit least(greatest(p_limit,1),500)
$$;
revoke all on function public.copied_season_rows(integer,boolean) from public,anon,authenticated;
grant execute on function public.copied_season_rows(integer,boolean) to service_role;

-- 3. Copie de toutes les lignes de ces joueurs pour ces saisons, avant toute relecture.
create schema if not exists belfoot_backup;
create table if not exists belfoot_backup.copied_seasons_20261231 as
  select s.* from public.player_season_stats s
  where exists(select 1 from public.copied_season_rows(500) c where c.player_id=s.player_id and c.season=substring(s.season from '\d{4}')::integer);
alter table belfoot_backup.copied_seasons_20261231 enable row level security;
revoke all on belfoot_backup.copied_seasons_20261231 from public,anon,authenticated;

-- 4. « Santé des données » : le contrôle en plus, les huit autres inchangés.
create or replace function public.data_health()
returns table(check_key text,total bigint,examples text[])
language sql stable security invoker set search_path='' set statement_timeout='8s' as $$
  with season as (select case when extract(month from now())>=7 then extract(year from now())::integer else extract(year from now())::integer-1 end as year),
  belgians as materialized (
    select p.id,p.name,p.birth_date,p.club_id from public.players p where p.active is true and p.duplicate_of is null and p.nationality ~* 'belg'
  ), recent as materialized (
    select m.id,m.kickoff,m.status,m.player_stats_synced_at,c.name as competition,c.ext->'coverage'->'fixtures' as cover,concat(h.name,' – ',a.name,', ',c.name,', ',to_char(m.kickoff at time zone 'Europe/Brussels','DD/MM')) as label
    from public.matches m join public.competitions c on c.id=m.competition_id and c.public_visible is not false
      left join public.clubs h on h.id=m.home_club_id left join public.clubs a on a.id=m.away_club_id
    where m.kickoff between now()-interval '60 days' and now()-interval '4 hours'
  ), found as (
    select 'live_stuck' as k,r.label,r.kickoff as at from recent r where r.status='live'
    union all select 'overdue',r.label,r.kickoff from recent r where r.status='scheduled' and r.kickoff<now()-interval '6 hours'
    union all select 'no_stats',r.label,r.kickoff from recent r where r.status='finished' and r.player_stats_synced_at is null and r.cover->>'statistics_players'='true' and r.kickoff<now()-interval '36 hours'
      -- Compétitions dont les feuilles sont réellement lues : au moins une sur la période.
      and exists(select 1 from recent s where s.competition=r.competition and s.player_stats_synced_at is not null)
    union all select 'no_lineups',concat(h.name,' – ',a.name,', ',to_char(w.kickoff at time zone 'Europe/Brussels','DD/MM')),w.kickoff from public.matches_without_lineups(100) w join public.matches m on m.id=w.match_id left join public.clubs h on h.id=m.home_club_id left join public.clubs a on a.id=m.away_club_id
    union all select 'club_country',c.name,null from public.clubs c where coalesce(c.ext->>'country','')='' and coalesce(c.team_type,'')<>'national' and exists(select 1 from belgians b where b.club_id=c.id)
    -- Une équipe et sa réserve : normal. Deux équipes premières : un départ n'a pas été enregistré.
    union all select 'two_clubs',concat(b.name,' : ',string_agg(c.name,' et ' order by c.name)),null from belgians b cross join season s
      join public.player_team_seasons t on t.player_id=b.id and t.season_start_year=s.year and t.active is true and t.is_primary is true join public.clubs c on c.id=t.club_id and coalesce(c.team_type,'')<>'national'
      where c.parent_club_id is null and c.name !~* '(\mII\M|\mB\M|jong|futures|nxt|\mu-?\d\d)' group by b.id,b.name having count(*)>1
    union all select 'twins',concat(a.name,' et ',b.name),null from belgians a join belgians b on a.id<b.id and a.birth_date=b.birth_date and a.club_id=b.club_id and regexp_replace(lower(a.name),'^.* ','')=regexp_replace(lower(b.name),'^.* ','')
    union all select 'no_club',b.name,null from belgians b where b.club_id is null and b.birth_date is not null
    union all select 'copied_season',concat(p.name,' : ',c.competition,' ',c.season,'-',c.season+1),null from public.copied_season_rows(500) c join public.players p on p.id=c.player_id
  ) select f.k,count(*),(array_agg(f.label order by f.at desc nulls last,f.label))[1:8] from found f group by f.k order by f.k
$$;
revoke all on function public.data_health() from public,anon,authenticated;
grant execute on function public.data_health() to service_role;
