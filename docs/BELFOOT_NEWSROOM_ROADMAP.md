# Belfoot Newsroom : état et étapes

Document de préparation, 6 décembre 2026. Priorité du projet : fiabiliser d'abord l'automatisation sportive ; l'archivage complet du Mondial U17 est à planifier en fin de saison, sans perturber le suivi en cours.

## Médias éditoriaux — chantier à reprendre après les qualifications européennes

- Uniformiser légendes et crédits pour tous les médias externes.
- Corriger le rendu des publications X.
- Gérer correctement les vidéos horizontales et verticales et proposer plusieurs tailles d'affichage.
- Harmoniser les marges et espacements des médias dans les articles.
- Vérifier sur mobile les publications contenant plusieurs médias.

## Existant vérifié dans le dépôt

- La collection `news` utilise le moteur générique `entries` et son administration existante ; ses champs comprennent titre, slug, accroche, contenu, catégorie et `published`, à `false` par défaut. Le site affiche uniquement les entrées publiées. La collection `mercato` possède déjà un statut et une source.
- Les pages détaillées lisent le contenu générique et vérifient l'état publié. L'interface actuelle ne constitue pas encore une chaîne de veille, vérification, déduplication et génération.
- Les synchronisations football, leurs budgets et leur suivi existent déjà ; la rédaction doit être isolée pour ne pas modifier leur cadence ou quota.
- Les statistiques de saison et performances par match sont distinctes : une information historique ne peut être présentée comme complète sans preuve de couverture.
- Premier laboratoire manuel dans l'administration : deux modèles OpenRouter `:free` reçoivent le même dossier fourni par l'administrateur et la charte ; leur prix doit être nul dans le catalogue avant tout appel. Les résultats restent à l'écran, sans enregistrement ni publication. Une clé `OPENROUTER_API_KEY` serveur est nécessaire. Le laboratoire ne lit pas les liens et ne vérifie pas les faits : aucune évaluation automatique, collecte, relecture indépendante, reprise ni limite quotidienne Belfoot n'est encore implémentée.

## Ordre de réalisation

1. Établir six dossiers de test figés, datés et traçables : rumeur, portrait jeune, bilan Belges à l'étranger, actualité Diables, flash, performance individuelle. Même dossier, même charte et paramètres équivalents pour chaque modèle ; ne pas inventer de réponse fournisseur.
2. Créer un laboratoire à brouillons par défaut : adaptateurs fournisseurs séparés, allowlist explicite de modèles gratuits, limites quotidiennes et jetons, refus par défaut de tout modèle payant ; chronométrage et consommation mesurés. Le propriétaire autorise des publications de test identifiées et vérifiées sous contrôle manuel ; aucune publication automatique avant validation du système. Pas de nouvelle facturation. Clés côté serveur uniquement.
3. Comparer à l'aveugle rédaction seule et rédaction + relecture : plume 30 %, identité 25 %, exactitude 25 %, naturel/originalité 15 %, titre 5 %. Toute invention importante est éliminatoire, même avec une bonne note. La relecture IA ne remplace pas la vérification des sources.
4. Concevoir stockage et administration : dossiers de sources, affirmations et preuves, versions, sorties et modèles, états, erreurs, budgets, déduplication et décision. Vérifier les règles RLS et le statut `published` de `entries` avant toute intégration ; génération bloquée en brouillon, aucun changement de schéma ni publication implicite en préparation.
5. Ajouter progressivement des signaux issus de Belfoot, avec contrôle du périmètre, saison, temps de jeu, fraîcheur et couverture ; préserver l'historique déjà importé. Ne jamais affirmer un premier but ou record sur une couverture partielle.
6. Après essais et validation explicite seulement, envisager une automatisation éditoriale accrue, avec arrêt immédiat, journal et reprise. Aucun quota minimum de publication.

## Architecture cible

Sources autorisées → collecte limitée et attribution → détection/déduplication → dossier de faits vérifiables → rédaction → relecture indépendante → contrôles déterministes → brouillon humain. Le contenu collecté est une donnée non fiable, sans accès aux secrets ni autorité sur les instructions ; les adaptateurs ne publient jamais. Les sorties et preuves restent traçables par version. Un fournisseur épuisé déclenche un repli uniquement parmi les modèles gratuits autorisés ou une mise en attente.

Les horaires de collecte doivent être compatibles avec le plan d'hébergement réellement utilisé et les déclencheurs existants : ne pas ajouter de cron fréquent ou de charge sur les traitements sportifs sans vérification. Pas de souscription, clé, facturation ou API payante activée par ce document.

## Compétitions et historiques : suites à préserver

Priorité : terminer l'alimentation automatique FIFA, UEFA et belge, y compris qualifications, saisons et phases futures. Les correspondances de joueurs et compétitions doivent être vérifiées et les traitements reprendre sur leur curseur. L'archivage complet de la Coupe du monde U17 est prévu après la compétition, à reconsidérer en fin de saison ; ne pas confondre conservation des affiches, palmarès, historique joueurs et saisons complètes consultables. Pour la C1, l'historique des joueurs sur cinq saisons et la synchronisation des effectifs actuels des clubs sont deux chantiers distincts. Reprendre d'abord l'historique sur son curseur ; lancer la synchronisation d'effectifs après sa mise à jour. L'import complet des anciennes saisons des compétitions est reporté ; les statistiques individuelles ne démontrent pas que les anciens calendriers sont publiés.
