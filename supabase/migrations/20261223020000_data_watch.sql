set local lock_timeout='3s';
-- 1. Bilan de saison de tous les joueurs des championnats lus par le balayage des Belges.
-- Le fournisseur l'envoie déjà page par page ; seuls les Belges étaient gardés. Sert à
-- classer un Belge à l'étranger parmi les joueurs de son poste. Aucun appel de plus.
create table public.league_player_totals (
  league_id text not null, season integer not null, player_external_id text not null,
  name text not null, photo_url text, "position" text, team_external_id text, team_name text, team_logo text,
  appearances integer not null default 0, minutes integer not null, rating numeric, goals integer not null default 0, assists integer not null default 0,
  shots integer not null default 0, passes integer not null default 0, pass_accuracy numeric, key_passes integer not null default 0, dribbles integer not null default 0,
  tackles integer not null default 0, interceptions integer not null default 0, duels integer not null default 0, duels_won integer not null default 0,
  saves integer not null default 0, conceded integer not null default 0, scanned_at timestamptz not null,
  primary key (league_id,season,player_external_id)
);
alter table public.league_player_totals enable row level security;
revoke all on public.league_player_totals from public,anon,authenticated;
grant select on public.league_player_totals to anon,authenticated;
grant select,insert,update,delete on public.league_player_totals to service_role;
create policy league_player_totals_read on public.league_player_totals for select to anon,authenticated using (true);

-- 2. Un Belge identifié dans un club étranger est suivi, même s'il n'a pas encore joué en
-- championnat. Le balayage ne voit que les joueurs qui y ont un bilan : T. Ogunsuyi, sur le
-- banc de Sunderland en Ligue Europa, avait sa nationalité mais n'était suivi nulle part.
create or replace function public.track_identified_belgians()
returns integer language sql security invoker set search_path='' set statement_timeout='8s' as $$
  with changed as (
    update public.players p set tracked=true
    from public.clubs c
    where c.id=p.club_id and p.active is true and p.tracked is not true and p.locked is not true and p.source='apifootball'
      and p.nationality ~* '(^|[,;/|]\s*)belg(ium|ique)\s*($|[,;/|])'
      and coalesce(c.team_type,'')<>'national' and coalesce(c.ext->>'country','')<>'' and c.ext->>'country' !~* '^belg'
      -- Il a choisi une autre équipe nationale : décision éditoriale, pas automatique.
      and not exists(select 1 from public.clubs n where n.id=p.national_team_id and n.name !~* 'belg')
    returning 1
  ) select count(*)::integer from changed;
$$;
revoke all on function public.track_identified_belgians() from public,anon,authenticated;
grant execute on function public.track_identified_belgians() to service_role;

-- 3. Joueurs qui ont joué sans que leur match soit compté. Témoin indépendant : la composition
-- officielle (titulaires) et les remplacements. Un même joueur peut avoir deux identifiants
-- chez le fournisseur : le maillot suffit alors à le reconnaître. Belgique : tout le monde ;
-- ailleurs : les Belges suivis, si le fournisseur a donné les minutes de leurs équipiers.
-- Une entrée après la 87e minute compte souvent zéro : ce n'est pas un oubli. Lecture seule.
create or replace function public.unrecorded_match_players(p_days integer default 30,p_skip integer default 0)
returns table(match_id uuid,kickoff timestamptz,competition text,club text,player text,shirt integer,player_external_id text,started boolean,team_minutes bigint)
language sql stable security invoker set search_path='' set statement_timeout='8s' as $$
  with belgians as materialized (
    select p.club_id,p.external_id,lower(regexp_replace(p.name,'^\S+\s+','')) as family
    from public.players p where p.tracked is true and p.active is true and p.source='apifootball' and p.nationality ~* 'belg'
  ), fixtures as materialized (
    -- Seulement les équipes utiles : ligues et coupe de Belgique, clubs où joue un Belge suivi.
    select m.id,m.kickoff,c.name as competition,c.external_id in ('144','145','147') as belgian,l.club_id,l.ext
    from public.matches m join public.competitions c on c.id=m.competition_id and c.provider='apifootball'
    join public.match_lineups l on l.match_id=m.id
    where m.status='finished' and m.source='apifootball' and m.player_stats_synced_at is not null
      -- Un mois au plus par lecture : 1 s mesurée le 23/12/2026, contre 11 s pour la saison.
      and m.kickoff>now()-make_interval(days=>greatest(p_skip,0)+least(greatest(p_days,1),31)) and m.kickoff<=now()-make_interval(days=>greatest(p_skip,0))
      and (c.external_id in ('144','145','147') or l.club_id in (select b.club_id from belgians b))
  ), counted as materialized (
    -- Une seule lecture des feuilles par équipe, par l'index des matchs.
    select f.*,s.ids,s.shirts,s.minutes from fixtures f cross join lateral (
      select coalesce(array_agg(x.player_external_id) filter(where x.minutes>0),'{}') as ids,
        coalesce(array_agg(x.number) filter(where x.minutes>0 and x.number is not null),'{}') as shirts,coalesce(sum(x.minutes),0) as minutes
      from public.match_player_stats x where x.match_id=f.id and x.club_id=f.club_id and x.identity_superseded_by is null) s
  ), absent as materialized (
    select f.id,f.kickoff,f.competition,f.belgian,f.club_id,f.minutes,x.started,x.pid,x.name,x.shirt
    from counted f cross join lateral (
      select e.started,e.item->'player'->>'id' as pid,e.item->'player'->>'name' as name,
        case when e.item->'player'->>'number' ~ '^\d{1,3}$' then (e.item->'player'->>'number')::integer end as shirt
      from (select true as started,i as item from jsonb_array_elements(case when jsonb_typeof(f.ext->'startXI')='array' then f.ext->'startXI' else '[]' end) i
        union all select false,i from jsonb_array_elements(case when jsonb_typeof(f.ext->'substitutes')='array' then f.ext->'substitutes' else '[]' end) i) e
    ) x
    where x.name is not null and not coalesce(x.pid=any(f.ids),false) and not coalesce(x.shirt=any(f.shirts),false) and (f.belgian or f.minutes>0)
  )
  select a.id,a.kickoff,a.competition,k.name,a.name,a.shirt,a.pid,a.started,a.minutes
  from absent a left join public.clubs k on k.id=a.club_id
  where (a.belgian or exists(select 1 from belgians b where b.external_id=a.pid or (a.pid is null and b.club_id=a.club_id and b.family=lower(regexp_replace(a.name,'^\S+\s+','')))))
    and (a.started or exists(select 1 from public.match_events e where e.match_id=a.id and e.type='sub' and e.club_id=a.club_id and e.minute<88
      and (e.provider_assist_id::text=a.pid or lower(regexp_replace(e.assist_name,'^\S+\s+',''))=lower(regexp_replace(a.name,'^\S+\s+','')))))
  order by a.kickoff desc,k.name,a.name
$$;
revoke all on function public.unrecorded_match_players(integer,integer) from public,anon,authenticated;
grant execute on function public.unrecorded_match_players(integer,integer) to service_role;
