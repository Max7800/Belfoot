set local lock_timeout='3s';
-- Même erreur du fournisseur quand le joueur a changé de championnat (31/12/2026) : Genk
-- 2023-2024 porte les chiffres de Bundesliga 2024-2025 de M. Vandevoordt. La règle compare
-- donc aussi deux championnats de clubs différents, comme copiedSeasons (lib/playerSeasons.js).
-- Remplace seulement une fonction de lecture ; aucune donnée modifiée ni supprimée.
create or replace function public.copied_season_rows(p_limit integer default 500, p_unchecked boolean default false)
returns table(stat_id uuid,player_id uuid,season integer,copied_from integer,competition text)
language sql stable security invoker set search_path='' set statement_timeout='8s' as $$
  with figures as materialized (
    select s.id,s.player_id,s.competition_id,substring(s.season from '\d{4}')::integer as y,s.locked,s.appearances,coalesce(s.lineups,0) as lineups,s.minutes,coalesce(s.goals,0) as goals,coalesce(s.assists,0) as assists,s.rating,c.name as competition,
      c.name !~* '(qualif|nations|olymp|euro|world|mondial|champions|conf[eé]rence|gold|uefa|jeunesse|youth|tournoi|tournament)' as club_league
    from public.player_season_stats s
      join public.players p on p.id=s.player_id and p.tracked is true and p.active is true
      join public.competitions c on c.id=s.competition_id and lower(c.competition_type)='league' and c.name !~* '(cup|coupe|beker|pokal|copa|coppa|taça|friendl|amica)'
    where s.source='apifootball' and s.appearances>=3 and s.minutes>0
  )
  select a.id,a.player_id,a.y,min(b.y),a.competition
  from figures a join figures b on b.player_id=a.player_id and b.y>a.y
    and (b.competition_id=a.competition_id or (a.appearances>=5 and a.minutes<a.appearances*90 and a.club_league and b.club_league))
    and b.appearances=a.appearances and b.lineups=a.lineups and b.minutes=a.minutes and b.goals=a.goals and b.assists=a.assists
    and (a.minutes<a.appearances*90 or (a.rating>0 and a.rating=b.rating))
  where a.locked is not true and (not p_unchecked or not exists(select 1 from public.season_rechecks r where r.player_id=a.player_id and r.season=a.y))
  group by a.id,a.player_id,a.y,a.competition order by a.y desc,a.player_id limit least(greatest(p_limit,1),500)
$$;
revoke all on function public.copied_season_rows(integer,boolean) from public,anon,authenticated;
grant execute on function public.copied_season_rows(integer,boolean) to service_role;
