-- Service uniquement : bascule atomique d'une saison surveillée et contrôlée.
create or replace function public.auto_publish_competition_season(target_season uuid)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  target public.seasons%rowtype;
  comp public.competitions%rowtype;
  config jsonb;
  plan jsonb;
  active_label text;
begin
  select * into target from public.seasons where id = target_season;
  if not found then raise exception 'Saison introuvable'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target.competition_id::text, 0));
  select * into target from public.seasons where id = target_season for update;
  select * into comp from public.competitions where id = target.competition_id for update;
  select data->'football_import_plan' into plan from public.site_settings where id = 1 for share;
  config := plan->'competitions'->comp.id::text;
  if coalesce(comp.locked, false) or comp.provider is distinct from 'apifootball'
      or coalesce((config->>'enabled')::boolean, false) is not true
      or coalesce((config->>'auto_publish')::boolean, true) is not true
      or coalesce((config->>'auto_rollover')::boolean, true) is not true
      or (comp.public_visible = false and coalesce((config->>'watch')::boolean, false) is not true)
      or coalesce((config->'seasons'->target.label->>'enabled')::boolean, false) is not true
      or not exists (select 1 from jsonb_array_elements(coalesce(plan->'seasons','[]'::jsonb)) s where s->>'label' = target.label and (s->>'enabled')::boolean is true)
  then raise exception 'Publication automatique non autorisée'; end if;
  if target.import_status not in ('importing','ready','active') then raise exception 'Saison non importée'; end if;
  if not exists (select 1 from public.matches m where m.competition_id = comp.id and m.season_id = target.id and m.home_club_id is not null and m.away_club_id is not null and m.home_club_id <> m.away_club_id)
  then raise exception 'Calendrier sans affiche identifiable'; end if;
  select label into active_label from public.seasons where competition_id = comp.id and public_active = true;
  if active_label is not null and active_label > target.label then raise exception 'Une saison plus récente est déjà active'; end if;
  update public.seasons set public_active = false, import_status = case when import_status = 'active' then 'ready' else import_status end, activated_at = null
    where competition_id = comp.id and public_active = true and id <> target.id;
  update public.seasons set public_active = true, import_status = 'active', activated_at = coalesce(activated_at, now()) where id = target.id;
  update public.competitions set public_visible = true where id = comp.id and public_visible = false;
  return 'published';
end;
$$;
revoke all on function public.auto_publish_competition_season(uuid) from public, anon, authenticated;
grant execute on function public.auto_publish_competition_season(uuid) to service_role;
