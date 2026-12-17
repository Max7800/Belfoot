# Roadmap Belfoot

## 1. Fiabiliser les données en priorité

1. **Pro League.** Le [contrôle du 17 décembre 2026](../diagnostics/pro_league_player_stats.sql) couvre 539 fiches publiques. Les buts concordent entre les cumuls, les feuilles et les événements. Les passes décisives concordent entre les cumuls et les feuilles. Il reste un écart d’apparitions à vérifier, pour Máté Krisztián Kovács (7 au cumul, 2 sur les feuilles). Les imports conservent les cumuls bruts et les identifiants des événements. La réconciliation conserve les faits vérifiés après réimport et compte les remplacements confirmés, même si la durée de jeu n’est pas renseignée. Les identifiants de Koren, Reumers, Hurtevent, Rousseau et Alliet ont été rapprochés pour leur club et leur saison. La fiche de Jordi Makiese reprend le nom officiel et son entrée contre Beveren. Les nouvelles feuilles signalent les [identifiants fournisseur en conflit](../diagnostics/pro_league_player_identity.sql). Vérifier les attributions restantes sur les feuilles officielles en distinguant les deux Kovács, dont les dates de naissance diffèrent.
2. **Synchronisations.** La validation d'une feuille individuelle API-Football exige des minutes positives pour onze joueurs distincts de chaque équipe. Une réponse incomplète préserve les chiffres déjà acquis et les autres données du match peuvent être importées. Les reprises des feuilles incomplètes sont espacées d'une journée, ou d'une semaine pour les matchs datant de plus de sept jours. Vérifier les classements et les fiches avant et après correction. Utiliser les traitements existants dans leurs budgets.
3. **Belges à l'étranger.** Vérifier les matchs de championnat, de coupes nationales et d'Europe, en commençant par Noah Fernandez et PSV–Vitesse en KNVB Beker. Contrôler les 16 feuilles remises en file, puis étendre les coupes par pays selon la couverture vérifiée du fournisseur. Surveiller la fraîcheur et les trous de couverture. Vérifier qu'« En forme » et « Dernières performances » se mettent à jour ensemble et que chaque carte mène au bon match.
4. **Challenger Pro League.** La reprise du 17 décembre 2026 a validé 9 des 11 feuilles individuelles d’août et rattaché 279 performances aux joueurs. Le contrôle des minutes couvre 96 des 98 matchs terminés. Lierse–Patro Eisden et Seraing–Lierse restent en attente de données du fournisseur. Le premier relevé plus strict des titulaires et des identités recensait 91 feuilles d'équipe complètes sur 196. Refaire ce contrôle avant de corriger les cumuls, puis l’étendre aux championnats des Belges suivis.
5. **Directs.** Les clubs belges apparaissent en premier dans les coupes d’Europe sur la page Directs et dans le bloc de l’accueil. Terminer la stabilisation des automatisations belges, UEFA et FIFA, puis contrôler la consommation Vercel et API.

## 2. Migrer vers le domaine Belfoot

Vérifier le domaine, les redirections, les liens canoniques et les retours d'authentification Supabase.

## 3. Consolider le référencement et les performances

Vérifier sitemaps, métadonnées, données structurées, cache et indexation après raccordement du domaine.

## 4. Structurer la rédaction et l'accueil

Préserver la visibilité des dossiers de fond, revoir la place des brèves et des directs, compléter Getty Embed et tester le partage sur X. Vérifier les bannières et la hiérarchie du Noyau sur PC et mobile.

## 5. Préparer le lancement public

Vérifier les inscriptions, les pages légales, le parcours sur mobile et PC, puis suivre les retours, la consommation et les erreurs.
