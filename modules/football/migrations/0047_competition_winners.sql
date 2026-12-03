-- Palmarès éditorial : ne pas déduire les champions depuis des données partielles.
alter table competitions add column if not exists winners_history jsonb not null default '[]'::jsonb;
alter table competitions add column if not exists winners_history_exclusions jsonb not null default '[]'::jsonb;

-- Ajout serveur sérialisé par compétition. Une saison déjà renseignée,
-- y compris avec une année seule correspondant à l'une de ses années, gagne
-- toujours sur la proposition automatique.
create or replace function public.append_competition_winners(p_competition_id uuid, p_entries jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_history jsonb;
  excluded jsonb;
  item jsonb;
  season_label text;
  start_year text;
  end_year text;
  added integer := 0;
begin
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) > 100 then
    raise exception 'Liste de propositions invalide';
  end if;
  select winners_history, winners_history_exclusions into current_history, excluded from public.competitions where id = p_competition_id for update;
  if not found then raise exception 'Compétition introuvable'; end if;
  if jsonb_typeof(current_history) is distinct from 'array' then raise exception 'Palmarès invalide'; end if;
  if jsonb_typeof(excluded) is distinct from 'array' then raise exception 'Exclusions invalides'; end if;
  for item in select value from jsonb_array_elements(p_entries) loop
    season_label := trim(coalesce(item->>'season', ''));
    if season_label !~ '^[0-9]{4}-[0-9]{4}$' or substring(season_label from 6 for 4)::integer <> substring(season_label from 1 for 4)::integer + 1 or length(trim(coalesce(item->>'winner', ''))) = 0 then
      raise exception 'Proposition de vainqueur invalide';
    end if;
    start_year := substring(season_label from 1 for 4);
    end_year := substring(season_label from 6 for 4);
    if not exists (select 1 from jsonb_array_elements_text(excluded) excluded_season where trim(excluded_season) = season_label or (trim(excluded_season) ~ '^[0-9]{4}$' and trim(excluded_season) in (start_year, end_year)))
       and not exists (select 1 from jsonb_array_elements(current_history) old where trim(coalesce(old->>'season', '')) = season_label or (trim(coalesce(old->>'season', '')) ~ '^[0-9]{4}$' and trim(old->>'season') in (start_year, end_year))) then
      current_history := current_history || jsonb_build_array(item);
      added := added + 1;
    end if;
  end loop;
  if added > 0 then update public.competitions set winners_history = current_history where id = p_competition_id; end if;
  return added;
end;
$$;
revoke all on function public.append_competition_winners(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.append_competition_winners(uuid, jsonb) to service_role;
