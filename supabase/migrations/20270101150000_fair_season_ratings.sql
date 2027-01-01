set local lock_timeout='3s';
-- Notes moyennes faussées par le fournisseur (01/01/2027) : il compte un match passé sur le
-- banc comme une note de zéro (1,73 affiché pour un seul match noté 6,90).
-- La note vient maintenant de nos feuilles dès trois matchs notés, ou si elles couvrent tous
-- les matchs joués. À défaut, celle du fournisseur est gardée à partir de 6 : sur nos
-- feuilles, 99 % des vraies moyennes sont au-dessus. Sinon, aucune note.
-- Seule la colonne « rating » change ; aucune donnée n'est écrite ni supprimée.
create or replace view public.public_reconciled_player_season_imports with(security_invoker=true) as
select b.id,b.player_id,b.club_id,b.competition_id,b.season,
  greatest(b.appearances,f.appearances) as appearances,
  greatest(b.lineups,f.lineups) as lineups,
  greatest(b.minutes,f.minutes) as minutes,
  greatest(b.goals,f.goals) as goals,
  greatest(b.assists,f.assists) as assists,
  greatest(b.yellow,f.yellow) as yellow,
  greatest(b.red,f.red) as red,
  case when b.locked then b.rating
    when f.rated>=3 or (f.rated>0 and f.rated=greatest(b.appearances,f.appearances)) then f.rating_sum/f.rated
    when b.rating>=6 then b.rating end as rating,
  b.source
from public.player_season_stats b
left join lateral (
  select x.appearances,x.lineups,x.minutes,x.goals,x.assists,x.yellow,x.red,x.rated,x.rating_sum
  from belfoot_projection.final_player_season_public x join public.seasons s on s.id=x.season_id
  where x.player_id=b.player_id and x.competition_id=b.competition_id and x.club_id=b.club_id
    and (x.season_id=b.season_id or (b.season_id is null and left(s.label,4)=left(b.season,4)))
    and (select count(*) from public.seasons ss where ss.competition_id=x.competition_id and left(ss.label,4)=left(s.label,4))=1
    and b.locked is not true and (b.source is null or b.source in ('apifootball','league-scan','match-sheets'))
    and not exists(select 1 from public.player_season_stats o where o.player_id=b.player_id and o.competition_id=b.competition_id
      and (o.season_id=x.season_id or left(o.season,4)=left(s.label,4)) and o.id<>b.id
      and o.identity_superseded_by is null and (o.club_id is null or o.club_id=b.club_id))
  limit 1
) f on true
where b.identity_superseded_by is null
union all
select md5(x.player_id::text||':'||x.club_id::text||':'||x.competition_id::text||':'||x.season_id::text)::uuid,
  x.player_id,x.club_id,x.competition_id,s.label,x.appearances,x.lineups,x.minutes,x.goals,x.assists,x.yellow,x.red,
  case when x.rated>=3 or x.rated=x.appearances then x.rating_sum/nullif(x.rated,0) end,
  'match-sheets'::text
from belfoot_projection.final_player_season_public x join public.seasons s on s.id=x.season_id
where (select count(*) from public.seasons ss where ss.competition_id=x.competition_id and left(ss.label,4)=left(s.label,4))=1
  and not exists(select 1 from public.player_season_stats b where b.player_id=x.player_id and b.competition_id=x.competition_id
    and (b.season_id=x.season_id or left(b.season,4)=left(s.label,4)) and b.identity_superseded_by is null)
  and not exists(select 1 from public.player_season_stats b where b.player_id=x.player_id and b.competition_id is null
    and left(b.season,4)=left(s.label,4) and b.identity_superseded_by is null);
