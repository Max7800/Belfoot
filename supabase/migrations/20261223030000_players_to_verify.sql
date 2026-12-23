set local lock_timeout='3s';
-- Belges dont rien ne confirme le club cette saison : ni feuille de match en club, ni bilan
-- de championnat, ni effectif. K. Furo, vendu à Brentford en janvier 2026 et sans minute en
-- équipe première, restait affiché au Club Bruges : 250 joueurs dans ce cas au 23/12/2026.
-- Les plus jeunes et les joueurs suivis d'abord. Un joueur vérifié revient après 30 jours.
create or replace function public.players_to_verify(p_limit integer default 3)
returns table(id uuid,name text,external_id text,club_id uuid,ext jsonb)
language sql stable security invoker set search_path='' set statement_timeout='8s' as $$
  with season as (select case when extract(month from now())>=7 then extract(year from now())::integer else extract(year from now())::integer-1 end as year)
  select p.id,p.name,p.external_id,p.club_id,p.ext
  from public.players p cross join season s
  where p.active is true and p.locked is not true and p.source='apifootball' and p.external_id is not null and p.nationality ~* 'belg'
    and (p.birth_date is null or p.birth_date>(s.year-37||'-07-01')::date)
    and coalesce((p.ext#>>'{club_check,at}')::timestamptz,'2000-01-01')<now()-interval '30 days'
    and coalesce(left(p.ext#>>'{league_stats,season}',4),'')<>s.year::text
    and not exists(select 1 from public.player_team_seasons t join public.clubs c on c.id=t.club_id
      where t.player_id=p.id and t.season_start_year>=s.year and coalesce(c.team_type,'')<>'national' and coalesce(t.ext->>'club_check','')='')
    and not exists(select 1 from public.match_player_stats x join public.matches m on m.id=x.match_id join public.clubs c on c.id=x.club_id
      where x.player_id=p.id and m.kickoff>=(s.year||'-07-10')::date and coalesce(c.team_type,'')<>'national')
  order by coalesce(p.birth_date>=(s.year-23||'-07-01')::date,false) desc,p.tracked is true desc,p.birth_date desc nulls last,p.id
  limit least(greatest(p_limit,1),20)
$$;
revoke all on function public.players_to_verify(integer) from public,anon,authenticated;
grant execute on function public.players_to_verify(integer) to service_role;
