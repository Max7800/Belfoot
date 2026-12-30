set local lock_timeout='3s';
-- Santé des données. Deux fonctions en lecture seule, réservées au serveur.

-- 1. Matchs dont la composition a été demandée trop tôt : réponse vide deux heures après le
-- coup d'envoi, match noté « lu », jamais redemandé. Les huit huitièmes de Croky Cup de
-- décembre 2026 étaient dans ce cas ; relus dix jours après, la moitié des matchs d'octobre
-- avaient bien leur composition.
create or replace function public.matches_without_lineups(p_days integer default 100)
returns table(match_id uuid,kickoff timestamptz)
language sql stable security invoker set search_path='' set statement_timeout='8s' as $$
  select m.id,m.kickoff from public.matches m join public.competitions c on c.id=m.competition_id
  where c.public_visible is not false and c.provider='apifootball' and c.ext->'coverage'->'fixtures'->>'lineups'='true'
    and m.status='finished' and m.external_id is not null and m.lineups_synced_at is not null
    and m.kickoff between now()-make_interval(days=>least(greatest(p_days,1),200)) and now()-interval '24 hours'
    and coalesce(m.ext->>'status_short','') not in ('WO','AWD')
    and not exists(select 1 from public.match_lineups l where l.match_id=m.id)
  order by m.kickoff desc limit 200
$$;

-- 2. Anomalies visibles sur le site, avant qu'un visiteur ne les voie : un compte et huit
-- exemples par contrôle. 0,6 s mesurée le 23/12/2026 ; lue seulement à l'ouverture du panneau.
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
  ) select f.k,count(*),(array_agg(f.label order by f.at desc nulls last,f.label))[1:8] from found f group by f.k order by f.k
$$;
revoke all on function public.matches_without_lineups(integer) from public,anon,authenticated;
revoke all on function public.data_health() from public,anon,authenticated;
grant execute on function public.matches_without_lineups(integer) to service_role;
grant execute on function public.data_health() to service_role;
