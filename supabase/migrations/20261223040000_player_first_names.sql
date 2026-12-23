set local lock_timeout='3s';
-- Prénom complet. Le fournisseur nomme presque tout le monde « J. Seys » : 712 des 788
-- joueurs suivis le 23/12/2026. On cherche « Joaquin Seys », dans Google comme sur Belfoot.
-- Le nom du fournisseur reste intact : il sert à reconnaître les joueurs.
alter table public.players add column if not exists first_name text;

-- Les feuilles de match portent souvent le nom entier : on y lit le prénom, sans appel API.
-- Même initiale, même nom de famille (en entier, son premier ou son dernier mot), et un
-- seul prénom possible. Au moindre doute, rien n'est écrit.
create or replace function public.fill_player_first_names()
returns integer language sql security invoker set search_path='' set statement_timeout='8s' as $$
  with waiting as materialized (
    select p.id,p.name,regexp_split_to_array(lower(regexp_replace(normalize(p.name,NFD),'[\u0300-\u036f]','','g')),'[^a-z]+') as parts
    from public.players p
    where p.active is true and p.first_name is null and p.name ~ '^[[:alpha:]]\.\s' and (p.tracked is true or p.nationality ilike '%belg%')
  ), sheets as (
    select w.id,w.parts,s.player_name,regexp_split_to_array(lower(regexp_replace(normalize(s.player_name,NFD),'[\u0300-\u036f]','','g')),'[^a-z]+') as sheet
    from waiting w cross join lateral (
      select distinct m.player_name from public.match_player_stats m
      where m.player_id=w.id and m.player_name ~ '^[[:alpha:]][[:alpha:]''’-]+\s+\S'
    ) s
  ), found as (
    select id,min(split_part(player_name,' ',1)) as first_name
    from sheets
    where left(sheet[1],1)=parts[1]
      and (array_to_string(sheet[2:],'')=array_to_string(parts[2:],'') or sheet[cardinality(sheet)]=parts[cardinality(parts)] or (length(parts[2])>2 and sheet[2]=parts[2]))
    group by id having count(distinct lower(split_part(player_name,' ',1)))=1
  ), changed as (
    update public.players p set first_name=f.first_name from found f where p.id=f.id and p.first_name is null returning 1
  ) select count(*)::integer from changed;
$$;
revoke all on function public.fill_player_first_names() from public,anon,authenticated;
grant execute on function public.fill_player_first_names() to service_role;
select public.fill_player_first_names();
