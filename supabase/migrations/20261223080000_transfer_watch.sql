set local lock_timeout='3s';
-- Mercato suivi tout seul (modules/football/transferWatch.js). Lecture seule.

-- 1. Belges d'un club étranger, du plus anciennement contrôlé au plus récent. Les clubs
-- belges sont lus à part, club par club : ce serait deux fois le même appel.
create or replace function public.players_to_check_transfers(p_limit integer default 2,p_hours integer default 40)
returns table(id uuid,name text,external_id text,club_id uuid,nationality text,locked boolean,ext jsonb)
language sql stable security invoker set search_path='' set statement_timeout='8s' as $$
  select p.id,p.name,p.external_id,p.club_id,p.nationality,p.locked,p.ext
  from public.players p join public.clubs c on c.id=p.club_id
  where p.active is true and p.locked is not true and p.duplicate_of is null and p.source='apifootball' and p.external_id is not null
    and p.nationality ~* 'belg' and coalesce(c.team_type,'')<>'national' and coalesce(c.ext->>'country','') !~* '^belg'
    and (p.birth_date is null or p.birth_date>current_date-interval '41 years')
    and coalesce((p.ext->>'transfers_checked_at')::timestamptz,'2000-01-01')<now()-make_interval(hours=>p_hours)
  order by coalesce((p.ext->>'transfers_checked_at')::timestamptz,'2000-01-01'),p.birth_date desc nulls last,p.id
  limit least(greatest(p_limit,1),20)
$$;

-- 2. Clubs d'un Belge sans pays connu : impossible de dire s'il joue à l'étranger.
create or replace function public.clubs_without_country(p_limit integer default 1)
returns table(id uuid,external_id text,name text,logo_url text)
language sql stable security invoker set search_path='' set statement_timeout='8s' as $$
  select c.id,c.external_id,c.name,c.logo_url from public.clubs c
  where c.source='apifootball' and c.external_id is not null and c.locked is not true and coalesce(c.team_type,'')<>'national' and coalesce(c.ext->>'country','')=''
    and coalesce((c.ext->>'country_checked_at')::timestamptz,'2000-01-01')<now()-interval '30 days'
    and exists(select 1 from public.players p where p.club_id=c.id and p.active is true and p.duplicate_of is null and p.nationality ~* 'belg')
  order by c.id limit least(greatest(p_limit,1),5)
$$;
revoke all on function public.players_to_check_transfers(integer,integer) from public,anon,authenticated;
revoke all on function public.clubs_without_country(integer) from public,anon,authenticated;
grant execute on function public.players_to_check_transfers(integer,integer) to service_role;
grant execute on function public.clubs_without_country(integer) to service_role;
