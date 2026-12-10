# Protection du forum — proposition à tester et à migrer

Ce document contient un **prototype**, pas une migration appliquée. Il devra être transformé en migration versionnée par le flux habituel, revu, testé sur une base isolée et approuvé avant toute modification en production. La CLI Supabase n'était pas disponible dans cet environnement.

## Objectif

L'objectif est qu'un membre puisse créer un sujet simple, répondre, modifier ou supprimer son propre message. Les boutons d'épinglage et de verrouillage restent réservés aux administrateurs. Les auteurs et dates des nouveaux messages ne doivent pas être fournis librement par un client. La protection de l'anti-flood existant dépend notamment des dates conservées par la base.

**Solution en cours de validation isolée :** la politique de lecture permet à un auteur de voir ses propres messages supprimés, afin que RLS accepte la suppression par mise à jour. Les pages publiques continuent de filtrer `deleted_at` ; le contenu supprimé reste toutefois accessible à son auteur par l’API. Il reste à vérifier cette conséquence et la compatibilité avec les politiques, rôles et appels réellement utilisés avant toute mise en production.

Le prototype conserve les règles RLS existantes : les déclencheurs ci-dessous complètent la politique `author = auth.uid()`, ils ne constituent pas une autorisation à eux seuls. Les sessions administrateur et les opérations serveur sans utilisateur authentifié conservent leur comportement. Les anciennes lignes ne sont pas modifiées. La politique de lecture des messages est adaptée comme expliqué ci-dessus. La politique de réponse aux sujets verrouillés continue de s'appliquer à l'insertion ; les messages ne peuvent pas être déplacés lors d'une modification par un membre.

## SQL de travail — ne pas appliquer sans revue

```sql
begin;

-- L’auteur peut lire ses propres messages supprimés ; l'interface publique
-- filtre toujours deleted_at. Cela permet à RLS de valider le soft-delete.
drop policy if exists "fpost_read" on public.forum_posts;
create policy "fpost_read" on public.forum_posts for select
using (deleted_at is null or author = auth.uid() or public.is_admin());

create or replace function public.forum_guard_topic_insert()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.pinned is distinct from false or new.locked is distinct from false then
    raise exception 'Seule la modération peut épingler ou verrouiller un sujet.' using errcode = '42501';
  end if;
  select coalesce(nullif(trim(username), ''), 'Membre') into new.author_name
    from public.profiles where id = auth.uid();
  new.author_name := coalesce(new.author_name, 'Membre');
  new.created_at := now();
  new.last_activity := now();
  return new;
end;
$function$;

drop trigger if exists forum_topics_guard_insert on public.forum_topics;
create trigger forum_topics_guard_insert before insert on public.forum_topics
for each row execute function public.forum_guard_topic_insert();

create or replace function public.forum_guard_post_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    select coalesce(nullif(trim(username), ''), 'Membre') into new.author_name
      from public.profiles where id = auth.uid();
    new.author_name := coalesce(new.author_name, 'Membre');
    new.created_at := now();
    new.deleted_at := null;
  elsif new.id is distinct from old.id
     or new.author is distinct from old.author
     or new.author_name is distinct from old.author_name
     or new.topic_id is distinct from old.topic_id
     or new.created_at is distinct from old.created_at
     or (old.deleted_at is not null and new.deleted_at is null) then
    raise exception 'Seule la modération peut modifier ces informations.' using errcode = '42501';
  end if;
  return new;
end;
$function$;

drop trigger if exists forum_posts_guard_write on public.forum_posts;
create trigger forum_posts_guard_write before insert or update on public.forum_posts
for each row execute function public.forum_guard_post_write();

commit;
```

## À vérifier avant production

- Tester la compatibilité avec les politiques et droits réellement présents, les suppressions personnelles, les sujets liés à un match, les noms de profil absents et la modération.
- Tester aussi les sessions `authenticated`, `anon`, `service_role`, les comptes sans profil et les sujets verrouillés ; vérifier les éventuels chemins administrateur.
- Vérifier les déclencheurs existants et l'ordre d'exécution de l'anti-flood. Les privilèges des fonctions doivent rester limités à ce qui est nécessaire.
- Créer une migration versionnée et un plan de retour arrière ; ne pas appliquer le prototype ni les tests à la base de production.
