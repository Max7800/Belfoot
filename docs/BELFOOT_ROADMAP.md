# Roadmap Belfoot

## 1. Fiabiliser les données en priorité

1. **Pro League.** Comparer les fiches de saison, les feuilles et les événements. Les imports conservent le cumul brut API-Football et les identifiants des joueurs dans les nouveaux événements. Après le rattachement de 121 événements de but, le contrôle du 17 décembre 2026 relève encore 9 écarts de buts, 39 d'apparitions et 14 de passes décisives sur 543 fiches. Traiter en priorité les [identifiants fournisseur en conflit](../diagnostics/pro_league_player_identity.sql). Le même numéro dans le même club et le même match révèle cinq paires récurrentes, dont celles de Koren, Reumers et Hurtevent. Valider chaque identité avant de conserver une fiche de référence et de rattacher les données futures aux deux identifiants. Contrôler ensuite les entrées en jeu à zéro minute et les feuilles en désaccord avec les événements. Réconcilier à la baisse uniquement après validation d'une couverture exhaustive. Vérifier les classements des buteurs, des passeurs et les fiches des joueurs.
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
