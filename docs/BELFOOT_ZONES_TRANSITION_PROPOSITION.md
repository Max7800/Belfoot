# Proposition de transition des zones de classement

**État : préparation, pas une migration appliquée.** La colonne manque en production au contrôle du 10 décembre 2026. La migration historique `0015_season_phase_zones.sql` initialise les saisons récentes avec un objet vide : associée au code actuel, elle masquerait les zones héritées de la Pro League 2026-2027.

La proposition ajoute une colonne nullable sans remplir ni modifier les anciennes données. Le code préparé traite `null` comme « pas encore configuré » et conserve le repli existant sur la phase principale. Un objet vide `{}` signifie au contraire « configuration volontairement vide » ; un objet renseigné contient les zones de chaque phase. Aucun nom de phase n'est déduit lors de la transition.

```sql
BEGIN;
ALTER TABLE public.seasons
  ADD COLUMN IF NOT EXISTS zones_by_phase jsonb;
COMMIT;
```

Avant application : vérifier les droits et sauvegardes, que la colonne est toujours absente, que les pages utilisatrices ont le code compatible avec `null`, et que les cinq zones de la Pro League sont bien visibles sur les deux pages de classement. Tester ensuite l'édition explicite, l'objet vide et le retour arrière dans un environnement isolé. Si la colonne existe déjà avec une valeur ou un défaut différent, cette proposition ne les modifie pas : diagnostiquer séparément. Ne pas supprimer une colonne contenant des configurations en guise de retour arrière. Une exécution en production nécessite une décision explicite et un plan de restauration ; ce document n'est pas cette exécution.
