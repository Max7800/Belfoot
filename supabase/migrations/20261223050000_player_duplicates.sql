set local lock_timeout='3s';
-- Un joueur, deux fiches : le fournisseur lui donne deux identifiants. T. Rowe (Charleroi)
-- avait 8 matchs d'un côté et 3 de l'autre. La fiche en trop n'est pas supprimée, le
-- fournisseur la recréerait : elle désigne la bonne, et le site ne montre que celle-là.
alter table public.players add column if not exists duplicate_of uuid references public.players(id) on delete set null;
alter table public.players drop constraint if exists players_duplicate_of_other;
alter table public.players add constraint players_duplicate_of_other check (duplicate_of is null or duplicate_of<>id);
create index if not exists players_duplicate_of on public.players(duplicate_of) where duplicate_of is not null;

-- Rattache une fiche à la bonne : complète l'identité manquante (jamais remplacée), puis réunit
-- les feuilles de Pro League et de Challenger par le mécanisme vérifié du 17/12/2026.
create or replace function public.link_duplicate_player(p_alias uuid,p_canonical uuid,p_evidence text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare other public.players%rowtype; fixture record;
begin
  if p_alias=p_canonical then return false; end if;
  update public.players p set duplicate_of=p_canonical
  where p.id=p_alias and p.duplicate_of is null and p.locked is not true
    and exists(select 1 from public.players c where c.id=p_canonical and c.duplicate_of is null)
    and not exists(select 1 from public.players d where d.duplicate_of=p_alias)
  returning p.* into other;
  if not found then return false; end if;
  update public.players c set birth_date=coalesce(c.birth_date,other.birth_date),nationality=coalesce(c.nationality,other.nationality),
    photo_url=coalesce(c.photo_url,other.photo_url),first_name=coalesce(c.first_name,other.first_name)
  where c.id=p_canonical and c.locked is not true;
  insert into public.pro_league_player_aliases(season_id,club_id,alias_id,canonical_id,evidence_url)
  select distinct m.season_id,s.club_id,p_alias,p_canonical,p_evidence
  from public.match_player_stats s join public.matches m on m.id=s.match_id join public.competitions c on c.id=m.competition_id
  where s.player_id=p_alias and s.identity_superseded_by is null and m.season_id is not null and c.provider='apifootball' and c.external_id in ('144','145')
  on conflict do nothing;
  for fixture in
    select distinct s.match_id from public.match_player_stats s join public.matches m on m.id=s.match_id
    join public.competitions c on c.id=m.competition_id and c.provider='apifootball' and c.external_id in ('144','145')
    join public.pro_league_player_aliases a on a.season_id=m.season_id and a.club_id=s.club_id and a.alias_id=p_alias and a.canonical_id=p_canonical
    where s.player_id=p_alias and s.identity_superseded_by is null
  loop
    perform public.normalize_pro_league_match_identity(fixture.match_id);
  end loop;
  return true;
end;
$$;
revoke all on function public.link_duplicate_player(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.link_duplicate_player(uuid,uuid,text) to service_role;

-- Preuve exigée : même match, même équipe, même maillot, même initiale et même nom de famille,
-- jamais des minutes des deux côtés, jamais deux dates de naissance. Les frères De Smet et
-- Audoor, ou les deux M. Kovács de La Louvière, restent donc séparés.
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
      (select count(*) from public.match_player_stats s where s.player_id=n.a_id and s.minutes>0) as a_played,
      (select count(*) from public.match_player_stats s where s.player_id=n.b_id and s.minutes>0) as b_played
    from named n
    left join lateral (select l.canonical_id from public.pro_league_player_aliases l where l.misattributed_fixture_ids is null
      and ((l.alias_id=n.a_id and l.canonical_id=n.b_id) or (l.alias_id=n.b_id and l.canonical_id=n.a_id)) limit 1) known on true
    where left(n.a_name[1],1)=left(n.b_name[1],1) and n.a_name[cardinality(n.a_name)]=n.b_name[cardinality(n.b_name)]
      and (n.a_birth is null or n.b_birth is null)
  loop
    -- La fiche gardée : celle déjà validée, sinon celle qui a joué, puis celle qui a une date de naissance.
    keep_a:=case when pair.canonical_id is not null then pair.canonical_id=pair.a_id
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

-- Paires vérifiées à la main le 23/12/2026 : même nom exact et même club, l'une des deux fiches
-- sans aucune feuille de match. A. Philips / A. Phillips : maillot 70 de Courtrai partagé.
select public.link_duplicate_player(a.id,c.id,'même nom, même club, 23/12/2026')
from (values ('531447','511314'),('551311','529188'),('610643','483129'),('515986','584943'),('601725','615928'),('598865','613199'),
  ('546790','502377'),('529187','546730'),('659044','535430'),('526820','551303'),('557214','498792'),('526819','551300'),('694131','643492')) v(alias,canonical)
join public.players a on a.source='apifootball' and a.external_id=v.alias join public.players c on c.source='apifootball' and c.external_id=v.canonical;

-- Correspondances déjà validées pour nos championnats (A. Vula, J. Van Britsom, S. Touré…).
select public.link_duplicate_player(v.alias_id,v.canonical_id,'correspondance déjà validée')
from (select distinct on (alias_id) alias_id,canonical_id from public.pro_league_player_aliases where misattributed_fixture_ids is null order by alias_id,canonical_id) v;

-- Une fiche en trop n'est plus vérifiée auprès du fournisseur.
create or replace function public.players_to_verify(p_limit integer default 3)
returns table(id uuid,name text,external_id text,club_id uuid,ext jsonb)
language sql stable security invoker set search_path='' set statement_timeout='8s' as $$
  with season as (select case when extract(month from now())>=7 then extract(year from now())::integer else extract(year from now())::integer-1 end as year)
  select p.id,p.name,p.external_id,p.club_id,p.ext
  from public.players p cross join season s
  where p.active is true and p.locked is not true and p.duplicate_of is null and p.source='apifootball' and p.external_id is not null and p.nationality ~* 'belg'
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
