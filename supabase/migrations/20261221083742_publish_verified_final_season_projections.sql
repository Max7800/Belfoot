set local lock_timeout = '3s';
-- Internal schema is not part of the Data API. Public views expose only
-- aggregated fields through column-limited, RLS-checked access.
create schema if not exists belfoot_projection;
revoke all on schema belfoot_projection from public,anon,authenticated;
grant usage on schema belfoot_projection to anon,authenticated,service_role;

-- A public projection carries only numeric aggregates. The proof stays private;
-- reads discard the projection whenever any relevant source input has changed.
-- STABLE is essential: the publication computes the proof in the same SQL
-- statement/snapshot as the totals, including concurrent source corrections.
create or replace function belfoot_projection.final_season_projection_proof(
  target_player uuid, target_competition uuid, target_season uuid
) returns text language sql stable security invoker set search_path='' as $$
  with scope as materialized (
    select p.id,p.external_id as player_external,p.source,p.tracked,p.active,p.nationality,p.country,
      c.external_id as league_external,c.competition_scope,c.competition_type,c.public_visible,c.provider,c.name,s.label
    from public.players p cross join public.competitions c
    join public.seasons s on s.competition_id=c.id
    where p.id=target_player and c.id=target_competition and s.id=target_season
      and p.source='apifootball' and c.provider='apifootball'
      and c.competition_type in ('league','cup','hybrid') and c.name !~* '(friendl|amical)'
      and (c.public_visible is true or c.competition_scope in ('belgique','europe','international') or (
        c.competition_scope='etranger' and p.tracked is true and p.active is true
        and btrim(p.nationality) ~* '(^|[,;/|][[:space:]]*)(Belgium|Belgique)([[:space:]]*[,;/|]|$)'
        and nullif(btrim(p.country),'') is not null and p.country !~* '^(Belgium|Belgique)$'
      ))
  ), inputs as materialized (
    select r.match_id,r.id, jsonb_build_array(
      r.id,r.match_id,r.club_id,r.player_external_id,r.source,r.identity_superseded_by,
      r.minutes,r.starter,r.position,r.goals,r.assists,r.yellow,r.red,r.rating,r.goals_conceded,
      r.verified_goal_source,r.verified_goals,r.verified_assist_source,r.verified_assists,
      m.source,m.external_id,m.home_club_id,m.away_club_id,m.home_score,m.away_score,
      m.ext->>'status_short',m.lineups_synced_at is not null,m.events_synced_at is not null
    ) as data
    from (
      select * from public.match_player_stats
      where player_id=target_player and competition_id=target_competition
        and source='apifootball' and identity_superseded_by is null offset 0
    ) r join public.matches m on m.id=r.match_id
    where m.competition_id=target_competition and m.season_id=target_season
      and m.status='finished' and m.player_stats_synced_at is not null
      and m.source='apifootball' and m.external_id is not null
      and coalesce(m.ext->>'status_short','') not in ('WO','AWD')
      and r.club_id in (m.home_club_id,m.away_club_id)
      and exists(select 1 from scope where player_external=nullif(r.player_external_id,''))
  ), events as (
    select jsonb_build_array(e.match_id,e.club_id,e.player_id,e.provider_player_id,e.provider_assist_id,e.source,e.type,e.detail) as data
    from public.match_events e
    join (select distinct match_id from inputs) m on m.match_id=e.match_id
    where e.type='goal' and e.source='apifootball'
      and exists(select 1 from scope where league_external='144')
  )
  select encode(sha256(convert_to(jsonb_build_array(to_jsonb(scope),
    coalesce((select jsonb_agg(data order by id) from inputs),'[]'::jsonb),
    coalesce((select jsonb_agg(data order by data) from events),'[]'::jsonb)
  )::text,'UTF8')),'hex') from scope
$$;
revoke all on function belfoot_projection.final_season_projection_proof(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function belfoot_projection.final_season_projection_proof(uuid,uuid,uuid) to anon,authenticated,service_role;

create table belfoot_projection.final_player_season_public (
  player_id uuid not null references public.players(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  competition_id uuid not null references public.competitions(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  appearances integer not null check(appearances>0),
  lineups integer not null check(lineups between 0 and appearances),
  minutes integer not null check(minutes>0),
  goals integer not null check(goals>=0),
  assists integer not null check(assists>=0),
  yellow integer not null check(yellow>=0),
  red integer not null check(red>=0),
  rated integer not null check(rated between 0 and appearances),
  rating_sum numeric not null check(rating_sum>=0),
  clean_sheets integer not null check(clean_sheets between 0 and appearances),
  proof text not null,
  primary key(player_id,competition_id,season_id,club_id)
);
create index final_player_season_public_competition on belfoot_projection.final_player_season_public(competition_id,season_id);
create index final_player_season_public_season on belfoot_projection.final_player_season_public(season_id);
create index final_player_season_public_club on belfoot_projection.final_player_season_public(club_id);
alter table belfoot_projection.final_player_season_public enable row level security;
revoke all on belfoot_projection.final_player_season_public from public,anon,authenticated;
grant select(player_id,club_id,competition_id,season_id,appearances,lineups,minutes,goals,assists,yellow,red,rated,rating_sum,clean_sheets)
  on belfoot_projection.final_player_season_public to anon,authenticated;
grant select,insert,update,delete on belfoot_projection.final_player_season_public to service_role;
create policy final_projection_current on belfoot_projection.final_player_season_public for select to anon,authenticated
  using (proof=belfoot_projection.final_season_projection_proof(player_id,competition_id,season_id));

-- Un seul modèle de lecture, sans écriture sur les imports, sans doublons
-- entre les données importées et les feuilles. Les transferts/attributions
-- ambiguës, les sources manuelles et les lignes verrouillées restent intactes.
create view public.public_reconciled_player_season_imports with(security_invoker=true) as
select b.id,b.player_id,b.club_id,b.competition_id,b.season,
  greatest(b.appearances,f.appearances) as appearances,
  greatest(b.lineups,f.lineups) as lineups,
  greatest(b.minutes,f.minutes) as minutes,
  greatest(b.goals,f.goals) as goals,
  greatest(b.assists,f.assists) as assists,
  greatest(b.yellow,f.yellow) as yellow,
  greatest(b.red,f.red) as red,
  case when f.rated=f.appearances and f.appearances>=coalesce(b.appearances,0)
    and f.minutes>=coalesce(b.minutes,0) and (b.rating is null or f.appearances>coalesce(b.appearances,0))
    then f.rating_sum/nullif(f.rated,0) else b.rating end as rating,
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
  case when x.rated=x.appearances then x.rating_sum/nullif(x.rated,0) end,
  'match-sheets'::text
from belfoot_projection.final_player_season_public x join public.seasons s on s.id=x.season_id
where (select count(*) from public.seasons ss where ss.competition_id=x.competition_id and left(ss.label,4)=left(s.label,4))=1
  and not exists(select 1 from public.player_season_stats b where b.player_id=x.player_id and b.competition_id=x.competition_id
    and (b.season_id=x.season_id or left(b.season,4)=left(s.label,4)) and b.identity_superseded_by is null)
  and not exists(select 1 from public.player_season_stats b where b.player_id=x.player_id and b.competition_id is null
    and left(b.season,4)=left(s.label,4) and b.identity_superseded_by is null);

-- Existing cup aggregates can include older, real sheets without a final
-- marker. Keep those live-derived totals rather than replacing them with a
-- smaller certified projection. Imported rows are never duplicated.
create view public.public_reconciled_player_season_stats with(security_invoker=true) as
with legacy as not materialized (
  select l.id,l.player_id,l.club_id,l.competition_id,l.season,l.appearances,l.lineups,l.minutes,l.goals,l.assists,l.yellow,l.red,l.rating,l.source
  from public.public_player_season_stats l
  where l.source='match-sheets'
    and not exists(select 1 from public.player_season_stats b where b.id=l.id and b.identity_superseded_by is null)
)
select u.* from public.public_reconciled_player_season_imports u
where not (u.source is not distinct from 'match-sheets' and not exists(select 1 from public.player_season_stats b where b.id=u.id)
  and exists(select 1 from legacy l where l.player_id=u.player_id and l.competition_id=u.competition_id
    and l.club_id=u.club_id and left(l.season,4)=left(u.season,4)))
union all
select * from legacy;
revoke all on public.public_reconciled_player_season_imports,public.public_reconciled_player_season_stats from public,anon,authenticated;
grant select on public.public_reconciled_player_season_imports,public.public_reconciled_player_season_stats to anon,authenticated,service_role;

create or replace function public.refresh_final_match_season_floors(target_match_id uuid)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  scope record;
  changed integer := 0;
  count_changed integer;
begin
  -- Inclure les anciennes clés si le joueur, le club, la saison ou le statut a
  -- été corrigé. Ne jamais conserver une ancienne borne erronée.
  for scope in
    select distinct x.competition_id,x.season_id from (
      select m.competition_id,m.season_id from public.matches m where m.id=target_match_id
      union all
      select f.competition_id,f.season_id from public.final_player_season_floors f
      where f.evidence_match_ids @> array[target_match_id]
    ) x where x.competition_id is not null and x.season_id is not null
    order by x.competition_id,x.season_id
  loop
    -- Deux fins simultanées d'une même campagne ne doivent pas se remplacer.
    perform pg_advisory_xact_lock(hashtextextended(scope.competition_id::text || ':' || scope.season_id::text,0));
    with affected as materialized (
      select distinct p.player_id,p.club_id from public.match_player_stats p
      join public.matches m on m.id=p.match_id
      where m.id=target_match_id and m.competition_id=scope.competition_id and m.season_id=scope.season_id
        and p.player_id is not null and p.club_id is not null
      union
      select f.player_id,f.club_id from public.final_player_season_floors f
      where f.competition_id=scope.competition_id and f.season_id=scope.season_id
        and f.evidence_match_ids @> array[target_match_id]
    ), season_scope as materialized (
      select c.external_id as league_external_id,c.competition_scope,c.public_visible
      from public.competitions c join public.seasons s on s.competition_id=c.id
      where c.id=scope.competition_id and s.id=scope.season_id
        and c.provider='apifootball' and c.competition_type in ('league','cup','hybrid')
        and c.name !~* '(friendl|amical)'
        and (c.public_visible is true or c.competition_scope in ('belgique','europe','international','etranger'))
    ), affected_players as materialized (
      select distinct player.id as player_id,player.external_id,ss.league_external_id
      from (select distinct player_id from affected) a
      join public.players player on player.id=a.player_id
      cross join season_scope ss
      where player.source='apifootball' and (
        ss.public_visible is true or ss.competition_scope in ('belgique','europe','international') or (
          ss.competition_scope='etranger' and player.tracked is true and player.active is true
          and btrim(player.nationality) ~* '(^|[,;/|][[:space:]]*)(Belgium|Belgique)([[:space:]]*[,;/|]|$)'
          and nullif(btrim(player.country),'') is not null and player.country !~* '^(Belgium|Belgique)$'
        )
      )
    ), candidates as materialized (
      -- Lateral + OFFSET 0 : conserver la lecture indexée par joueur au lieu
      -- d'un parcours de toutes les feuilles du championnat suivi.
      select p.*, count(*) over (partition by p.match_id,p.player_id) as identity_count
      from affected_players a
      cross join lateral (
        select stats.*,m.home_club_id,m.away_club_id,m.home_score,m.away_score,
          m.lineups_synced_at,m.events_synced_at,m.ext->>'status_short' as outcome,
          a.league_external_id
        from public.match_player_stats stats
        join public.matches m on m.id=stats.match_id
          and m.competition_id=scope.competition_id and m.season_id=scope.season_id
        where stats.player_id=a.player_id and stats.competition_id=scope.competition_id
          and m.status='finished' and m.player_stats_synced_at is not null
          and m.source='apifootball' and m.external_id is not null
          and coalesce(m.ext->>'status_short','') not in ('WO','AWD')
          and stats.source='apifootball'
          and nullif(stats.player_external_id,'')=a.external_id and stats.identity_superseded_by is null
          and stats.club_id in (m.home_club_id,m.away_club_id)
        offset 0
      ) p
    ), sheets as materialized (
      select p.* from candidates p join affected a using(player_id,club_id)
      where p.identity_count=1 and p.minutes>0
    ), goal_events as materialized (
      select e.match_id,e.club_id,e.player_id,e.provider_player_id,e.provider_assist_id,lower(e.detail) as detail
      from public.match_events e
      join (select distinct match_id from sheets where league_external_id='144' and events_synced_at is not null) m on m.match_id=e.match_id
      where e.source='apifootball' and e.type='goal' and lower(e.detail) in ('normal goal','own goal','penalty')
    ), scoring_coverage as (
      select m.match_id from (
        select distinct match_id,home_club_id,away_club_id,home_score,away_score from sheets
        where league_external_id='144' and events_synced_at is not null and home_score is not null and away_score is not null
      ) m left join goal_events e on e.match_id=m.match_id
      group by m.match_id,m.home_club_id,m.away_club_id,m.home_score,m.away_score
      having count(e.match_id)=m.home_score+m.away_score
        and count(e.match_id) filter(where e.club_id=m.home_club_id)=m.home_score
        and count(e.match_id) filter(where e.club_id=m.away_club_id)=m.away_score
    ), scoring as (
      select p.player_id,p.match_id,
        count(e.match_id) filter(where e.detail<>'own goal' and (
          (nullif(e.provider_player_id,'') is null and e.player_id=p.player_id)
          or (e.provider_player_id=p.player_external_id and (e.player_id is null or e.player_id=p.player_id))
        )) as goals,
        count(e.match_id) filter(where e.detail='normal goal' and e.provider_assist_id=p.player_external_id) as assists
      from sheets p join scoring_coverage c on c.match_id=p.match_id
      left join goal_events e on e.match_id=p.match_id and e.club_id=p.club_id
      group by p.player_id,p.match_id
    ), totals as materialized (
      select p.player_id,p.club_id,scope.competition_id as competition_id,scope.season_id as season_id,
        count(*)::integer as appearances,
        count(*) filter(where p.starter and p.lineups_synced_at is not null)::integer as lineups,
        sum(p.minutes)::integer as minutes,
        sum(case when p.league_external_id<>'144' then greatest(p.goals,0)
          when p.verified_goal_source is not null then least(greatest(p.goals,0),greatest(p.verified_goals,0))
          when q.goals=p.goals then greatest(p.goals,0) else 0 end)::integer as goals,
        sum(case when p.league_external_id<>'144' then greatest(p.assists,0)
          when p.verified_assist_source is not null then least(greatest(p.assists,0),greatest(p.verified_assists,0))
          when q.assists=p.assists then greatest(p.assists,0) else 0 end)::integer as assists,
        sum(greatest(p.yellow,0))::integer as yellow,sum(greatest(p.red,0))::integer as red,
        count(*) filter(where p.rating>0 and p.rating<=10)::integer as rated,
        coalesce(sum(p.rating) filter(where p.rating>0 and p.rating<=10),0) as rating_sum,
        count(*) filter(where p.starter and p.lineups_synced_at is not null and p.position ~* '^(g|gk|goalkeeper|gardien)$'
          and p.goals_conceded=0 and (case when p.club_id=p.home_club_id then p.away_score else p.home_score end)=0
          and p.minutes>=case when p.outcome in ('AET','PEN') then 120 else 90 end)::integer as clean_sheets,
        array_agg(p.match_id order by p.match_id) as evidence_match_ids
      from sheets p left join scoring q using(player_id,match_id)
      group by p.player_id,p.club_id
    ), removed as (
      delete from public.final_player_season_floors f using affected a
      where f.player_id=a.player_id and f.club_id=a.club_id
        and f.competition_id=scope.competition_id and f.season_id=scope.season_id
        and not exists(select 1 from totals t where t.player_id=f.player_id and t.club_id=f.club_id)
      returning 1
    ), upserted as (
      insert into public.final_player_season_floors as f
        (player_id,club_id,competition_id,season_id,appearances,lineups,minutes,goals,assists,yellow,red,rated,rating_sum,clean_sheets,evidence_match_ids)
      select * from totals
      on conflict(player_id,competition_id,season_id,club_id) do update set
        appearances=excluded.appearances,lineups=excluded.lineups,minutes=excluded.minutes,goals=excluded.goals,
        assists=excluded.assists,yellow=excluded.yellow,red=excluded.red,rated=excluded.rated,rating_sum=excluded.rating_sum,
        clean_sheets=excluded.clean_sheets,evidence_match_ids=excluded.evidence_match_ids
      where (f.appearances,f.lineups,f.minutes,f.goals,f.assists,f.yellow,f.red,f.rated,f.rating_sum,f.clean_sheets,f.evidence_match_ids)
        is distinct from (excluded.appearances,excluded.lineups,excluded.minutes,excluded.goals,excluded.assists,excluded.yellow,excluded.red,excluded.rated,excluded.rating_sum,excluded.clean_sheets,excluded.evidence_match_ids)
      returning 1
    ), publication_removed as (
      delete from belfoot_projection.final_player_season_public f using affected a
      where f.player_id=a.player_id and f.club_id=a.club_id
        and f.competition_id=scope.competition_id and f.season_id=scope.season_id
        and not exists(select 1 from totals t where t.player_id=f.player_id and t.club_id=f.club_id)
      returning 1
    ), publication_proofs as materialized (
      select t.*,belfoot_projection.final_season_projection_proof(t.player_id,t.competition_id,t.season_id) as proof from totals t
    ), publication_upserted as (
      insert into belfoot_projection.final_player_season_public as f
        (player_id,club_id,competition_id,season_id,appearances,lineups,minutes,goals,assists,yellow,red,rated,rating_sum,clean_sheets,proof)
      select player_id,club_id,competition_id,season_id,appearances,lineups,minutes,goals,assists,yellow,red,rated,rating_sum,clean_sheets,proof
      from publication_proofs where proof is not null
      on conflict(player_id,competition_id,season_id,club_id) do update set
        appearances=excluded.appearances,lineups=excluded.lineups,minutes=excluded.minutes,goals=excluded.goals,
        assists=excluded.assists,yellow=excluded.yellow,red=excluded.red,rated=excluded.rated,rating_sum=excluded.rating_sum,
        clean_sheets=excluded.clean_sheets,proof=excluded.proof
      where (f.appearances,f.lineups,f.minutes,f.goals,f.assists,f.yellow,f.red,f.rated,f.rating_sum,f.clean_sheets,f.proof)
        is distinct from (excluded.appearances,excluded.lineups,excluded.minutes,excluded.goals,excluded.assists,excluded.yellow,excluded.red,excluded.rated,excluded.rating_sum,excluded.clean_sheets,excluded.proof)
      returning 1
    ) select (select count(*) from removed)+(select count(*) from upserted) into count_changed;
    changed:=changed+count_changed;
  end loop;
  return changed;
end;
$$;
revoke all on function public.refresh_final_match_season_floors(uuid) from public,anon,authenticated;
grant execute on function public.refresh_final_match_season_floors(uuid) to service_role;


