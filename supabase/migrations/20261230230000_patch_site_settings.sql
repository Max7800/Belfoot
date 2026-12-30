-- Enregistre quelques réglages sans télécharger les 400 Ko de site_settings.
-- Ne supprime rien et ne touche à aucune donnée : ajoute seulement une fonction.
-- Mêmes droits qu'une écriture directe (security invoker : la règle is_admin() s'applique).
-- p_rev fourni : n'écrit que si la révision est encore celle qui a été lue ; sinon renvoie null.
create or replace function public.patch_site_settings(p_patch jsonb, p_rev bigint default null)
returns bigint
language sql
security invoker
set search_path = ''
as $$
  update public.site_settings
  set data = coalesce(data, '{}'::jsonb) || p_patch
    || jsonb_build_object('_rev', coalesce((data->>'_rev')::bigint, 0) + 1)
  where id = 1
    and jsonb_typeof(p_patch) = 'object'
    and (p_rev is null or coalesce((data->>'_rev')::bigint, 0) = p_rev)
  returning (data->>'_rev')::bigint;
$$;

revoke all on function public.patch_site_settings(jsonb, bigint) from public, anon;
grant execute on function public.patch_site_settings(jsonb, bigint) to authenticated, service_role;
