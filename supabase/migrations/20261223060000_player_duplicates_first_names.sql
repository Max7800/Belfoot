set local lock_timeout='3s';
-- Au rattrapage du 23/12/2026, la règle du maillot a réuni deux joueurs : Ahmed Abdullahi
-- (Eyüpspor) et Abubakar Abdullahi (La Gantoise II), que le fournisseur mélange lui-même.
-- Annulé aussitôt. Deux prénoms entiers différents suffisent maintenant à ne rien réunir.
create or replace function public.mark_duplicate_players(p_days integer default 3,p_skip integer default 0)
returns integer language plpgsql security invoker set search_path='' set statement_timeout='8s' as $$
declare pair record; keep_a boolean; marked integer:=0;
begin
  for pair in
    with fixtures as materialized (
      select m.id from public.matches m where m.status='finished' and m.source='apifootball'
        and m.kickoff>now()-make_interval(days=>greatest(p_skip,0)+least(greatest(p_days,1),31)) and m.kickoff<=now()-make_interval(days=>greatest(p_skip,0))
    ), sheets as materialized (
      select f.id as match_id,s.* from fixtures f cross join lateral (
        select x.club_id,x.number,x.player_id,x.minutes from public.match_player_stats x
        where x.match_id=f.id and x.source='apifootball' and x.number is not null and x.player_id is not null offset 0) s
    ), pairs as (
      select a.player_id as a_id,b.player_id as b_id,min(a.number) as shirt,count(*) as matches
      from sheets a join sheets b on b.match_id=a.match_id and b.club_id=a.club_id and b.number=a.number and a.player_id<b.player_id
      group by 1,2 having bool_and(not(coalesce(a.minutes,0)>0 and coalesce(b.minutes,0)>0))
    ), named as (
      select q.*,x.birth_date as a_birth,y.birth_date as b_birth,x.external_id as a_ext,y.external_id as b_ext,
        regexp_split_to_array(lower(regexp_replace(normalize(replace(x.name,'ø','o'),NFD),'[\u0300-\u036f]','','g')),'[^a-z]+') as a_name,
        regexp_split_to_array(lower(regexp_replace(normalize(replace(y.name,'ø','o'),NFD),'[\u0300-\u036f]','','g')),'[^a-z]+') as b_name
      from pairs q join public.players x on x.id=q.a_id and x.duplicate_of is null join public.players y on y.id=q.b_id and y.duplicate_of is null
    )
    select n.*,known.canonical_id,
      (select count(*) from public.player_season_stats s where s.player_id=n.a_id) as a_career,
      (select count(*) from public.player_season_stats s where s.player_id=n.b_id) as b_career,
      (select count(*) from public.match_player_stats s where s.player_id=n.a_id and s.minutes>0) as a_played,
      (select count(*) from public.match_player_stats s where s.player_id=n.b_id and s.minutes>0) as b_played
    from named n
    left join lateral (select l.canonical_id from public.pro_league_player_aliases l where l.misattributed_fixture_ids is null
      and ((l.alias_id=n.a_id and l.canonical_id=n.b_id) or (l.alias_id=n.b_id and l.canonical_id=n.a_id)) limit 1) known on true
    where left(n.a_name[1],1)=left(n.b_name[1],1) and n.a_name[cardinality(n.a_name)]=n.b_name[cardinality(n.b_name)]
      and (n.a_birth is null or n.b_birth is null)
      -- Tous les prénoms entiers connus des deux fiches doivent être le même.
      and 1>=(select count(distinct lower(regexp_replace(normalize(split_part(t.full_name,' ',1),NFD),'[^a-zA-Z]','','g'))) from (
        select p.name as full_name from public.players p where p.id in (n.a_id,n.b_id)
        union all select p.first_name||' ' from public.players p where p.id in (n.a_id,n.b_id) and p.first_name is not null
        union all select s.player_name from public.match_player_stats s where s.player_id in (n.a_id,n.b_id)
      ) t where t.full_name ~ '^[[:alpha:]][[:alpha:]''’-]')
  loop
    -- La fiche gardée : celle déjà validée, sinon la carrière la plus longue, puis celle qui a joué.
    keep_a:=case when pair.canonical_id is not null then pair.canonical_id=pair.a_id
      when pair.a_career<>pair.b_career then pair.a_career>pair.b_career
      when pair.a_played<>pair.b_played then pair.a_played>pair.b_played
      else pair.a_birth is not null or (pair.b_birth is null and pair.a_ext<pair.b_ext) end;
    if public.link_duplicate_player(case when keep_a then pair.b_id else pair.a_id end,case when keep_a then pair.a_id else pair.b_id end,
      'maillot '||pair.shirt||' partagé, '||pair.matches||' match(s)') then marked:=marked+1; end if;
  end loop;
  return marked;
end;
$$;
revoke all on function public.mark_duplicate_players(integer,integer) from public,anon,authenticated;
grant execute on function public.mark_duplicate_players(integer,integer) to service_role;

-- M. Verhaeghe (LASK) : la fiche gardée était la plus récente, sans son parcours en Belgique.
with pair as (
  select o.id as old_id,n.id as new_id from public.players o join public.players n on n.id=o.duplicate_of
  where o.source='apifootball' and o.external_id='495650' and n.source='apifootball' and n.external_id='551281'
), freed as (
  update public.players p set duplicate_of=null from pair where p.id=pair.old_id returning p.id
)
update public.players p set duplicate_of=pair.old_id from pair,freed where p.id=pair.new_id;
