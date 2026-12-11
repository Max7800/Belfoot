-- Les grades éditoriaux ne reçoivent pas les droits administrateur.
alter table public.entries add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.entries alter column created_by set default auth.uid();

create or replace function public.set_profile_role(target_id uuid, next_role text)
returns void language plpgsql security definer set search_path = public as $$
declare old_profile_role text; admin_count integer;
begin
  if not public.is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  if next_role is null or next_role not in ('member', 'admin', 'writer', 'reviewer') then
    raise exception 'Invalid role' using errcode = '22023';
  end if;
  -- Sérialiser les rétrogradations pour protéger le dernier administrateur.
  perform pg_advisory_xact_lock(hashtext('belfoot-profile-role'));
  select role into old_profile_role from public.profiles where id = target_id for update;
  if not found then raise exception 'Profile not found' using errcode = 'P0002'; end if;
  if old_profile_role = 'admin' and next_role <> 'admin' then
    select count(*) into admin_count from public.profiles where role = 'admin';
    if admin_count <= 1 then raise exception 'Cannot demote the last admin' using errcode = '23514'; end if;
  end if;
  update public.profiles set role = next_role where id = target_id;
  insert into public.audit_log (actor, action, target_table, target_id, meta)
  values (auth.uid(), 'profile.role.change', 'profiles', target_id, jsonb_build_object('previous_role', old_profile_role, 'next_role', next_role));
end;
$$;
revoke all on function public.set_profile_role(uuid, text) from public, anon;
grant execute on function public.set_profile_role(uuid, text) to authenticated;

-- Les brouillons des rédacteurs appartiennent à leur auteur ; les relecteurs
-- voient et corrigent tous les brouillons, sans pouvoir les publier.
create policy "news_editorial_draft_read" on public.entries for select to authenticated
using (collection = 'news' and not published and deleted_at is null and
  ((created_by = (select auth.uid()) and (select role from public.profiles where id = (select auth.uid())) = 'writer') or
   (select role from public.profiles where id = (select auth.uid())) = 'reviewer'));
create policy "news_writer_draft_insert" on public.entries for insert to authenticated
with check (collection = 'news' and not published and deleted_at is null and created_by = (select auth.uid()) and
  (select role from public.profiles where id = (select auth.uid())) = 'writer');
create policy "news_editorial_draft_update" on public.entries for update to authenticated
using (collection = 'news' and not published and deleted_at is null and
  ((created_by = (select auth.uid()) and (select role from public.profiles where id = (select auth.uid())) = 'writer') or
   (select role from public.profiles where id = (select auth.uid())) = 'reviewer'))
with check (collection = 'news' and not published and deleted_at is null and
  ((created_by = (select auth.uid()) and (select role from public.profiles where id = (select auth.uid())) = 'writer') or
   (select role from public.profiles where id = (select auth.uid())) = 'reviewer'));

create or replace function public.protect_editorial_author() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() and new.created_by is distinct from old.created_by then
    raise exception 'Only administrators can change an author' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists entries_protect_editorial_author on public.entries;
create trigger entries_protect_editorial_author before update on public.entries
for each row execute function public.protect_editorial_author();
