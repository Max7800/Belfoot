# Reprise du chantier Belfoot

Branche de travail `sauvegarde-refonte-admin-suite` (suite de `sauvegarde-refonte-admin`) : le dépôt la configure pour ne pas déclencher de déploiement Vercel automatiquement. Elle est destinée à préserver les changements entre sessions, pas à publier une version finie. Ne pas fusionner la configuration de cette branche sans la revoir. Vérifier l'état réel du site, de la branche et des déploiements avant toute action.

La refonte d'administration, la source UEFA et la protection forum ne sont pas terminées. Aucun job, migration ou appel aux fonctions Vercel n'a été lancé pour cette préparation. Le prototype hors ligne d’historiques a été reconstruit ; il ne lit pas la base, ne lance aucun traitement et ne constitue pas l’outil final.
