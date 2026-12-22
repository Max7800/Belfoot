set local lock_timeout='3s';
-- Le balayage donne le bilan de championnat complet d'un Belge à l'étranger,
-- mais son cycle dure une dizaine de jours. Entre deux relevés, on ajoute les
-- seules feuilles des matchs commencés APRÈS le relevé : le fournisseur ne peut
-- pas les avoir déjà comptées, donc aucun double compte.
-- Le total est rangé dans league_stats.since. Un nouveau relevé remplace tout
-- league_stats : l'ajout repart alors de zéro. Aucun appel API-Football.
create or replace function public.refresh_belgian_league_since_scan()
returns integer language sql security invoker set search_path='' set statement_timeout='8s' as $$
  with scans as materialized (
    select p.id,p.ext->'league_stats' as league,(p.ext#>>'{league_stats,scanned_at}')::timestamptz as scanned_at
    from public.players p
    where p.tracked is true and p.active is true and p.locked is not true and p.source='apifootball'
      and p.ext#>>'{league_stats,scanned_at}' is not null
  ), played as (
    select s.id,count(*) as appearances,count(*) filter(where g.starter is true) as lineups,
      sum(g.minutes) as minutes,
      sum(case when g.verified_goal_source is null then greatest(g.goals,0) else least(greatest(g.goals,0),greatest(g.verified_goals,0)) end) as goals,
      sum(case when g.verified_assist_source is null then greatest(g.assists,0) else least(greatest(g.assists,0),greatest(g.verified_assists,0)) end) as assists,
      sum(greatest(g.yellow,0)) as yellow,sum(greatest(g.red,0)) as red,max(m.kickoff) as last_kickoff
    from scans s
    join public.match_player_stats g on g.player_id=s.id and g.source='apifootball'
      and g.minutes>0 and g.identity_superseded_by is null and g.club_id::text=s.league->>'club_id'
    join public.matches m on m.id=g.match_id and m.source='apifootball' and m.status='finished'
      and m.kickoff>s.scanned_at and g.club_id in (m.home_club_id,m.away_club_id)
      and coalesce(m.ext->>'status_short','') not in ('WO','AWD')
    join public.competitions c on c.id=m.competition_id and c.provider='apifootball' and c.external_id=s.league->>'league_id'
    join public.seasons y on y.id=m.season_id and left(y.label,4)=left(s.league->>'season',4)
    group by s.id
  ), target as (
    select s.id,s.league-'since' || case when p.id is null then '{}'::jsonb else jsonb_build_object('since',jsonb_build_object(
      'appearances',p.appearances,'lineups',p.lineups,'minutes',p.minutes,'goals',p.goals,'assists',p.assists,
      'yellow',p.yellow,'red',p.red,'last_kickoff',p.last_kickoff)) end as league
    from scans s left join played p using(id)
  ), changed as (
    update public.players p set ext=jsonb_set(p.ext,'{league_stats}',t.league)
    from target t where p.id=t.id and p.ext->'league_stats' is distinct from t.league
    returning 1
  ) select count(*)::integer from changed;
$$;
revoke all on function public.refresh_belgian_league_since_scan() from public,anon,authenticated;
grant execute on function public.refresh_belgian_league_since_scan() to service_role;

-- Dates des relevés du cycle du 9 au 20 décembre 2026, qui ne les enregistrait
-- pas. Les championnats sont lus un par un, dans l'ordre ci-dessous : le relevé
-- d'un championnat précède donc la première fiche écrite pour un championnat
-- suivant. Borne haute, jamais trop ancienne : au pire un match n'est pas ajouté.
with scan_order as (
  select id,position from unnest(array['39','40','41','61','62','63','78','79','80','135','136','140','141','88','89','94','95','203','204','197','179','180','207','208','218','119','103','113','106','318','210','345','283','271','172','286','383','261','307','305','301','253','98']) with ordinality as x(id,position)
), scanned as (
  select p.id,p.synced_at,o.position from public.players p join scan_order o on o.id=p.ext#>>'{league_stats,league_id}'
  where p.tracked is true and p.active is true and p.locked is not true and p.source='apifootball'
    and p.synced_at>='2026-12-09T19:20:25Z' and p.ext#>>'{league_stats,scanned_at}' is null
), bounds as (
  select s.id,least(s.synced_at,'2026-12-20T07:05:22Z'::timestamptz,
    (select min(n.synced_at) from scanned n where n.position>s.position)) as scanned_at
  from scanned s
)
update public.players p set ext=jsonb_set(p.ext,'{league_stats,scanned_at}',to_jsonb(b.scanned_at))
from bounds b where p.id=b.id;

select public.refresh_belgian_league_since_scan();
