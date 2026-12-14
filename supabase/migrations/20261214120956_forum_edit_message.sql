-- La fonction interne autorise uniquement les modifications de titre et de texte.
create schema if not exists forum_internal;
revoke all on schema forum_internal from public, anon;
grant usage on schema forum_internal to authenticated;

create or replace function forum_internal.edit_message(
  target_topic uuid, target_post uuid, next_title text, next_body text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  moderator boolean := public.is_admin();
begin
  if actor is null then
    raise exception 'Connecte-toi pour modifier un message.' using errcode = '42501';
  end if;

  if next_title is not null then
    if char_length(btrim(next_title)) not between 1 and 200 then
      raise exception 'Le titre doit contenir entre 1 et 200 caractères.' using errcode = '22023';
    end if;
    update public.forum_topics
    set title = btrim(next_title)
    where id = target_topic and (moderator or author = actor);
    if not found then
      raise exception 'Tu ne peux pas modifier le titre de ce sujet.' using errcode = '42501';
    end if;
  end if;

  if next_body is not null then
    if char_length(btrim(next_body)) not between 1 and 10000 then
      raise exception 'Le message doit contenir entre 1 et 10 000 caractères.' using errcode = '22023';
    end if;
    update public.forum_posts
    set body = btrim(next_body)
    where id = target_post and topic_id = target_topic and deleted_at is null and (moderator or author = actor);
    if not found then
      raise exception 'Ce message ne peut plus être modifié.' using errcode = '42501';
    end if;
  end if;
end;
$$;

revoke all on function forum_internal.edit_message(uuid, uuid, text, text) from public, anon;
grant execute on function forum_internal.edit_message(uuid, uuid, text, text) to authenticated;

create or replace function public.edit_forum_message(
  target_topic uuid, target_post uuid, next_title text, next_body text
)
returns void language sql security invoker set search_path = ''
as $$
  select forum_internal.edit_message(target_topic, target_post, next_title, next_body);
$$;

revoke all on function public.edit_forum_message(uuid, uuid, text, text) from public, anon;
grant execute on function public.edit_forum_message(uuid, uuid, text, text) to authenticated;
