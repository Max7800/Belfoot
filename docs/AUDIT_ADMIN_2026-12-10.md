# Audit et suite de l'administration — 10 décembre 2026

## Inventaire fonctionnel — navigation et doublons

| Parcours | Écrans | Décision |
| --- | --- | --- |
| Pilotage | Accueil, état des traitements, sources officielles, fiabilité | Conserver des rôles distincts : l'accueil oriente, l'état montre les traitements, les sources orientent vers les diagnostics. Les sources ne certifient pas une couverture complète. |
| Contenu | Actualités, labo, mercato, scouting, catégories, contributions, corrections, page Proposer | Conserver : ce sont des contenus ou réglages différents. La file de contributions n'est pas le forum. |
| Compétitions | Fiches, saisons et phases, matchs | Les saisons/phase servent à éditer des données ; « Saisons (activation) » contrôle leur publication : ce ne sont pas deux copies d'une même action. |
| Clubs et effectifs | Clubs, joueurs, entraîneurs, affectations, transferts, statistiques de carrière | Conserver les accès généraux ; ranger les trois tables techniques en outils avancés. L'espace joueur donne aussi accès aux données d'un joueur particulier. |
| Sélections | Page Diables, classements, convocations et convocations par match | Distinguer présentation, classement et deux niveaux de convocations. |
| Match Center | Événements, formations, performances | Trois tables différentes ; conserver sans les confondre avec la synchronisation automatique. |
| Synchronisation | Jobs, journal, plan, activation, entretien, stratégie direct, fournisseurs | Conserver les actions sensibles séparées et expliquer leur objectif. Les derniers réglages sont rangés en outils avancés. |
| Apparence et communauté | Écrans de présentation, profils, onze, forum et signalements | Contrôles distincts ; à examiner visuellement et avec chaque rôle avant de supprimer des capacités. |

La recherche du menu et son repli des outils avancés sont préparés sans suppression de route. Le champ « intervalle conseillé » du direct est retiré du formulaire de compétition : aucun traitement ne l'utilise comme cadence. Les données existantes ne sont pas supprimées. Les cadences sont pilotées ailleurs.

**Éditeur générique :** l'ancien `upsert` d'une ligne complète pouvait écraser une synchronisation arrivée pendant l'édition. La correction préparée écrit uniquement les champs modifiés et compare leurs valeurs d'origine avant de les enregistrer ; une fiche supprimée ou un champ modifié entre-temps provoque un refus. Les marqueurs éditoriaux sont reconstruits depuis les données courantes et comparés à leur tour. Les tests isolés passent ; la comparaison JSONB et les parcours complets restent à vérifier sur un environnement PostgREST isolé avant production.

**Schéma à vérifier :** la lecture en production du 10 décembre ne renvoyait pas de colonne `seasons.zones_by_phase` alors que le formulaire et une migration du dépôt la prévoient. L'édition de ces zones pourrait donc échouer. Aucune migration n'a été appliquée ; vérifier l'historique et l'effet sur les pages avant de décider d'une correction.

Contrôle complémentaire du 10 décembre : la colonne est effectivement absente et aucun nom de migration contenant « zone » n'a été retrouvé dans l'historique consulté. La Pro League publique 2026-2027 comporte cinq zones au niveau compétition et 306 matchs en phase `Regular Season`. Un test PostgreSQL isolé confirme qu'appliquer la migration 0015 existante sans adaptation laisserait vide la configuration de cette saison : les zones héritées disparaîtraient des pages qui lisent toute la saison. Prévoir une transition explicite, vérifiée et réversible qui conserve ces cinq zones pour la phase identifiée, sans inventer des correspondances pour d'autres saisons. Ne pas appliquer la migration existante telle quelle.

## Direct du Mondial U17 — constat du 10 décembre

À 16 h 30 belge, la compétition était enregistrée avec `live_enabled = false`. France–Italie, début prévu à 16 h, était encore « programmé » ; Espagne–Sénégal restait « en direct ». Les deux fiches avaient été synchronisées à 16 h par `football.sync`, qui a traité la compétition entière. La tâche de fenêtre live était bien planifiée toutes les 15 minutes, mais elle ne sélectionne que les compétitions dont `live_enabled` est vrai. Une actualisation générale qui montre un match en cours ne prouve donc pas que son suivi en direct fonctionne.

Le code de `national-refresh` active et désactive les compétitions internationales selon les matchs proches de sélections suivies ; le dernier match belge U17 enregistré dans cette compétition était le 3 décembre. C'est une explication plausible, non une preuve de l'instant ou de l'auteur du changement : aucun historique du champ n'a été retrouvé dans l'audit consulté. Une activation manuelle peut être annulée par le prochain passage de cette logique. Toute solution durable doit distinguer sélection automatique et choix explicite de suivre une compétition entière, avec une date de fin, une visibilité des coûts et des tests de coexistence. Aucun réglage de production n'a été modifié.

État : travail préparatoire, aucun changement de production. Les contrôles de base ci-dessous sont en lecture seule ; aucune exploitation n'a été tentée. Les 45 écrans n'ont pas encore tous été audités avec chaque rôle ni testés visuellement.

## Points constatés

- **Forum, droits des messages :** la politique `fpost_mod` observée autorise l'auteur ou l'administrateur à modifier sa ligne ; les droits de modification couvrent aussi le sujet, le nom affiché et la date. La création d'un sujet dispose de droits sur les champs épinglé, verrouillé et dates alors que la politique d'insertion vérifiée contrôle l'auteur. Aucun déclencheur de protection des sujets n'a été observé. Les autres contraintes n'ont pas été exhaustivement testées. Une proposition de protection est dans `BELFOOT_FORUM_PROTECTION_PROPOSITION.md` : elle a passé des tests isolés, n'est pas appliquée et donnerait à l'auteur la lecture par API de ses propres messages supprimés ; cette conséquence et la compatibilité des rôles doivent être validées avant migration.
- **Pilotage :** les compteurs pouvaient afficher zéro en cas d'erreur, les erreurs des collections et contributions ressemblaient à des listes vides, et la modération ignorait certaines erreurs. Des corrections sont préparées. Les compteurs décrivent les joueurs suivis et les matchs depuis le début de journée ; l'alerte ne couvre que six exécutions.
- **Utilisation :** un accueil par parcours et des sections repliées sont préparés, en conservant les liens. Ce n'est pas encore une revue complète des écrans et de leurs droits.
- **Relève :** la base consultée lie A. Maamar au Maroc senior. Le correctif le garde dans la liste avec sa sélection, sans le mettre en avant ; il ne déduit pas un choix définitif de la seule double nationalité.

## UEFA et FIFA

Le code comporte déjà des surveillances UEFA d'éditions, tirages et calendriers, ainsi que des traitements FIFA spécifiques, sans couverture universelle garantie. Le tirage Euro 2028 a des places conditionnelles ; l'ancien validateur exige une équipe identifiée. La source officielle a été consultée et un lecteur conditionnel a été préparé, avec contrôle du format, limites et conservation du dernier état valide. Il est **désactivé par défaut** : il ajouterait une lecture et son coût n'est pas mesuré. Les résultats restent distincts des groupes et matchs définitivement validés. Tester les variations de la source, la transition et la couverture des autres éditions avant activation ; ne pas présenter cette préparation comme une automatisation UEFA complète.

État Supabase lu le 10 décembre vers 17 h belge, sans lancer de traitement : Euro U21 2027, quatre groupes enregistrés à 17 h sans erreur ; qualifications Euro 2028, dernière tentative à 15 h, en attente avec « Sélection UEFA incomplète » et aucun groupe définitif ; U17 tour 2 et U19 tour 3, réponses en attente sans groupes définitifs. D'autres tours découverts automatiquement ont chacun 14 groupes relevés : ils concernent des identifiants de tours distincts et ne prouvent pas que les nouveaux tirages sont complets. Le lecteur conditionnel préparé n'est pas activé en production.

Contrôle en lecture seule le 11 décembre 2026 à 1 h 03 belge : le tirage U19 est toujours en attente dans Supabase (dernière tentative à 1 h), alors que la [page officielle des rencontres UEFA](https://www.uefa.com/under19/fixtures-results/2027/) affiche le tirage terminé et place la Belgique avec l'Autriche, la Roumanie et l'Estonie. Le lien du tirage dans le code préparé pointe maintenant vers cette page ; cela ne corrige pas la récupération automatique, qui utilise une autre source UEFA. Identifier et tester le décalage entre les deux sources avant de déclarer l'automatisation fiable. Aucun import, appel de fonction ou lancement de tâche n'a été effectué pour ce contrôle.

## Avant toute mise en ligne

Tester les parcours admin et tous les rôles sur un environnement isolé, terminer la revue des 45 écrans et actions sensibles, finaliser la migration et le retour arrière du forum, vérifier l'impact CPU et la source UEFA et terminer l'outil d'historiques. Trois saisons de compétitions terminées ont été retenues, avec des objectifs joueurs distincts. Les historiques existants restent programmés pour le **31 décembre 2026 à 11 h 07 belge** : revoir consommation et quotas avant la reprise.

## Reprise après interruption

Un espace « Sources officielles » est préparé pour orienter vers les contrôles existants, sans lancer de synchronisation à son ouverture. Les états du tirage UEFA conditionnel distinguent désactivation, erreur, données absentes et données valides ; la lecture éventuelle des autres panneaux peut toujours utiliser les fonctions Vercel.

Le refus d'une contribution n'est pas déclenché lorsqu'on annule la demande de motif. Les erreurs de lecture des catégories et contributions remontent désormais au panneau. Le réordonnancement de catégories ou d'entrées reste constitué de plusieurs écritures non atomiques : en cas d'échec, l'interface recharge et indique que l'ordre peut être partiellement modifié ; une opération transactionnelle reste à concevoir.

Reliaison : un aperçu interrompu pouvait laisser le bouton d'application disponible après un résultat partiel ; une pagination incohérente pouvait aussi provoquer des requêtes répétées. La correction préparée exige un aperçu terminé, une liste de compétitions entièrement lue et une confirmation ; elle refuse les curseurs absents ou répétés. Le serveur journalise le plan avant l'écriture puis, après un lot réussi, les liens effectivement posés sous le même identifiant d'opération. Si ce second journal échoue, l'interface l'indique sans prétendre annuler les modifications. Une interruption pendant l'application peut toujours laisser des changements partiels : le seul plan ne prouve alors pas quels liens ont été posés. Ce contrôle d'interface ne remplace pas une autorisation serveur ni une opération transactionnelle.

Chaque lot d'application est désormais comparé à l'empreinte de son aperçu complet (cible, curseur, liens et avertissements) ; un changement entre les deux bloque ce lot et impose une nouvelle analyse. Les tests isolés couvrent aussi plusieurs lots. Les lots précédents peuvent déjà être appliqués si un suivant échoue, et des changements peuvent toujours intervenir après la comparaison : ce n'est pas une transaction globale.

Le diagnostic hors ligne d'historiques classe désormais les saisons joueurs sans état comme « à vérifier », au lieu de supposer qu'elles manquent. Il ne prouve toujours rien sur la couverture réelle sans extraction validée.

Le panneau de fiabilité pouvait déclarer ses fondations prêtes malgré un rapport incomplet ou des erreurs, et afficher des totaux calculés sur une liste tronquée. Le correctif préparé distingue ces cas et affiche une valeur inconnue ; il ne certifie pas la fraîcheur ni la couverture sportive. L'ouverture de ce panneau utilise une fonction Vercel : son coût réel doit rester suivi.
