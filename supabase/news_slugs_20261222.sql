-- Corriger l'adresse de deux articles publiés, à jouer une fois APRÈS la mise en
-- ligne de lib/movedNewsSlugs.js, qui fait suivre les anciens liens.
-- updated_at avance pour qu'un formulaire resté ouvert ne remette pas l'ancienne adresse.
-- Retour arrière : inverser les deux colonnes d'adresses. Les anciens liens restent valables.
do $$
declare changed integer;
begin
  update public.entries e set slug = v.new_slug, updated_at = now()
  from (values
    ('71b44995-c994-4bc4-90b8-c3fecb0a222c'::uuid, 'test', 'saint-trond-fait-tomber-l-ajax-gand-renverse-thoune'),
    ('30e80a65-def4-42ad-9ca3-7eabbb39d4ee'::uuid, 'Le Café Belfoot #1 : les hommages à Philippe Clement, la folie à Groningen et la fête à Beveren.', 'le-cafe-belfoot-1-courage-phil-onze-buts-et-un-petit-tour-a-beveren')
  ) as v(id, old_slug, new_slug)
  where e.id = v.id and e.slug = v.old_slug and e.collection = 'news';
  get diagnostics changed = row_count;
  if changed <> 2 then raise exception 'Deux articles attendus, % trouvés : rien n''est modifié.', changed; end if;
end $$;
