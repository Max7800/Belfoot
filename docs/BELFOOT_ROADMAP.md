# Roadmap Belfoot

## 1. Fiabiliser les données en priorité

1. **Pro League.** Les imports conservent le cumul brut API-Football et les identifiants des événements. Le 17 décembre 2026, 121 événements de but ont été rattachés et les identités de Koren, Reumers, Hurtevent et Rousseau ont été rapprochées pour leur club et leur saison. Huit feuilles individuelles ont retrouvé un but recoupé avec un compte rendu du match. Les buts vérifiés restent acquis après réimport. Un but vérifié confirme aussi l’apparition du joueur lorsque la durée de jeu manque. Sur 540 fiches publiques, les buts concordent entre les cumuls, les feuilles et les événements. Il reste 36 écarts d’apparitions et 12 de passes décisives. Les nouvelles feuilles signalent les [identifiants fournisseur en conflit](../diagnostics/pro_league_player_identity.sql). Examiner le cas Kovács séparément, car les deux fiches ont des dates de naissance différentes. Contrôler les autres entrées à zéro minute et les écarts de passes. Réconcilier à la baisse uniquement après validation d’une couverture exhaustive. Vérifier les classements des buteurs, des passeurs et les fiches des joueurs.
2. **Synchronisations.** Reprendre par match et par type de données après un échec. Contrôler les feuilles vides, les marqueurs trompeurs et les statistiques déjà acquises lors d'une reprise partielle. Vérifier les classements et les fiches avant et après correction. Utiliser les traitements existants dans leurs budgets.
3. **Belges à l'étranger.** Vérifier les matchs de championnat, de coupes nationales et d'Europe, en commençant par Noah Fernandez et PSV–Vitesse en KNVB Beker. Contrôler les 16 feuilles remises en file, puis étendre les coupes par pays selon la couverture vérifiée du fournisseur. Surveiller la fraîcheur et les trous de couverture. Vérifier qu'« En forme » et « Dernières performances » se mettent à jour ensemble et que chaque carte mène au bon match.
4. **Challenger Pro League.** Qualifier les feuilles et événements manquants avant tout rattrapage des cumuls. Étendre ensuite le même contrôle aux championnats des Belges suivis.
5. Terminer la stabilisation des automatisations belges, UEFA et FIFA, puis contrôler la consommation Vercel et API.

## 2. Migrer vers le domaine Belfoot

Vérifier le domaine, les redirections, les liens canoniques et les retours d'authentification Supabase.

## 3. Consolider le référencement et les performances

Vérifier sitemaps, métadonnées, données structurées, cache et indexation après raccordement du domaine.

## 4. Structurer la rédaction et l'accueil

Préserver la visibilité des dossiers de fond, revoir la place des brèves et des directs, compléter Getty Embed et tester le partage sur X. Vérifier les bannières et la hiérarchie du Noyau sur PC et mobile.

## 5. Préparer le lancement public

Vérifier les inscriptions, les pages légales, le parcours sur mobile et PC, puis suivre les retours, la consommation et les erreurs.
