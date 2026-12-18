# Roadmap Belfoot

## 1. Fiabiliser les données en priorité

1. **Pro League.** Le [contrôle du 17 décembre 2026](../diagnostics/pro_league_player_stats.sql) couvre 539 fiches publiques. Les buts concordent entre les cumuls, les feuilles et les événements. Les passes décisives concordent entre les cumuls et les feuilles. Il reste un écart d’apparitions à vérifier, pour Máté Krisztián Kovács (7 au cumul, 2 sur les feuilles). Les imports conservent les cumuls bruts et les identifiants des événements. La réconciliation conserve les faits vérifiés après réimport et compte les remplacements confirmés, même si la durée de jeu n’est pas renseignée. Les identifiants de Koren, Reumers, Hurtevent, Rousseau et Alliet ont été rapprochés pour leur club et leur saison. La fiche de Jordi Makiese reprend le nom officiel et son entrée contre Beveren. Les nouvelles feuilles signalent les [identifiants fournisseur en conflit](../diagnostics/pro_league_player_identity.sql). Vérifier les attributions restantes sur les feuilles officielles en distinguant les deux Kovács, dont les dates de naissance diffèrent.
   - **Bassette.** Le cumul conservé avant correction indiquait 8 buts en 13 matchs. Les feuilles et les événements valident 9 buts en 14 matchs, désormais affichés. L'archive conserve le cumul importé du 14 décembre. La réponse brute de cet ancien appel est indisponible.
2. **Synchronisations.** La validation d'une feuille individuelle API-Football exige des minutes positives pour onze joueurs distincts de chaque équipe. Une réponse incomplète préserve les chiffres déjà acquis et les autres données du match peuvent être importées. Les reprises des feuilles incomplètes sont espacées d'une journée, ou d'une semaine pour les matchs datant de plus de sept jours. Vérifier les classements et les fiches avant et après correction. Utiliser les traitements existants dans leurs budgets.
3. **Belges à l'étranger.** Vérifier les matchs de championnat, de coupes nationales et d'Europe, en commençant par Noah Fernandez et PSV–Vitesse en KNVB Beker. Contrôler les 16 feuilles remises en file, puis étendre les coupes par pays selon la couverture vérifiée du fournisseur. Surveiller la fraîcheur et les trous de couverture. Vérifier qu'« En forme » et « Dernières performances » se mettent à jour ensemble et que chaque carte mène au bon match.
   - **Noah Fernandez.** Le 6,9 contre Vitesse provient directement de la feuille API-Football. Les 90 minutes sont importées sur la feuille de match. Le cumul de saison disponible pour le PSV ne contient que la C1 (52 minutes au relevé du 18 décembre). Dans « Espoirs & Relève », l’existence de ce cumul empêche le recours à l’instantané Eredivisie, qui contient 434 minutes. Distinguer les périmètres et les dates avant de rapprocher les sources.
4. **Challenger Pro League.** La reprise du 17 décembre 2026 a validé 9 des 11 feuilles individuelles d’août et rattaché 279 performances aux joueurs. Le [contrôle du 18 décembre](../diagnostics/challenger_pro_league_coverage.sql) couvre 96 des 98 matchs terminés pour les minutes. Les deux feuilles manquantes sont Lierse–Patro Eisden et Seraing–Lierse. Avec le contrôle des titulaires et des identités, 109 feuilles d’équipe sur 196 sont complètes, soit 47 matchs avec les deux équipes complètes. Réconcilier seulement les périmètres vérifiés, puis étendre le contrôle aux championnats des Belges suivis.
5. **Directs.** Les clubs belges apparaissent en premier dans les coupes d’Europe sur la page Directs et dans le bloc de l’accueil. Terminer la stabilisation des automatisations belges, UEFA et FIFA, puis contrôler la consommation Vercel et API.
6. **Coefficient UEFA.** La tuile belge ouvre le classement des associations sur cinq saisons. La vérification du relevé de Bert Kassies est planifiée à 23 h 55, heure belge, les mardis, mercredis et jeudis avec un match de C1, C3 ou C4 au calendrier. Le cron dédié suspend les appels entre deux journées. Un relevé invalide laisse le dernier classement validé en ligne.

## 2. Migrer vers le domaine Belfoot

En attente du domaine définitif. Vérifier alors son rattachement, les redirections, les liens canoniques et les retours d'authentification Supabase.

## 3. Consolider le référencement et les performances

Le sitemap recense les articles et les rubriques alimentées, ainsi que les pages publiques de matchs et de classements. Les dates de modification proviennent du contenu lorsqu'elles sont disponibles. Le sitemap reste en cache une heure et ses lectures sont bornées dans le temps. Les articles publiés fournissent les données structurées `NewsArticle`, une carte de partage et l'URL canonique utilisée par les boutons de partage. Après raccordement, revérifier les URL sur le domaine définitif, ouvrir l'indexation et soumettre le sitemap.

## 4. Structurer la rédaction et l'accueil

- **Accueil.** La une et les matchs du jour commencent au même niveau sur ordinateur. Le carrousel permet d'épingler un article. Le fil reste chronologique. Un dossier choisi dans les réglages éditoriaux dispose de sa propre place en dessous des scores, indépendamment des nouvelles publications. Reste à définir la place des brèves Flash, Officiel et Rumeur.
- **Médias.** Le cadrage des couvertures de la une est réglable. Les cartes d’Actualités affichent les bannières entières au format 2,5:1 et utilisent la couverture de leur rubrique si elle est renseignée. Intégrer Getty Embed dans le corps des articles, puis vérifier un article comportant plusieurs photos sur ordinateur et mobile. Vérifier l'aperçu affiché par X après partage.
- **Le Noyau.** La fenêtre d'édition élargie, l'aperçu, la mise en forme et l'édition des titres sont livrés. Améliorer la lisibilité et la hiérarchie des espaces de discussion.
- **Belges à l’étranger et Espoirs & Relève.** Repenser ensemble les deux pages après la fiabilisation des minutes et des performances.

## 5. Préparer le lancement public

Vérifier les inscriptions, les pages légales, le parcours sur mobile et PC, puis suivre les retours, la consommation et les erreurs.
