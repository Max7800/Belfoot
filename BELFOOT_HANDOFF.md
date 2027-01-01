## Coordination Claude / Codex — chantiers occupés

Lire ce tableau avant de toucher à un fichier. Une ligne par chantier, retirée une fois la PR fusionnée.

| Chantier | Qui | Branche | Fichiers | État |
| --- | --- | --- | --- | --- |
| Santé des données dans l'admin, compositions redemandées | Claude, 23/12 | `claude/sante-donnees` | migration `20261223090000_data_health.sql` à appliquer AVANT la fusion, `lib/dataHealth.js`, `SystemStatusPanel.js`, `rereadSheets.js` | PR ouverte, attend l'accord de Max |
| Recalcul post-match permanent (#324) | Claude, 22/12 | — | `lib/finalMatchQueue.js`, `supabase/final_match_permanent_open.sql` | En production, à surveiller |
## Saisons passées dégradées par le fournisseur (1er janvier 2027)
- Repère : `ext.substitutes.bench` vide alors que `in` est connu. Surtout 2022-2023 à 2024-2025, dans tous les championnats ; 2025-2026 et la saison en cours sont saines (vérifié le 31/12 et le 01/01).
- Dans ces lignes, un match passé sur le banc compte comme joué, et la saison est parfois rangée dans un club rejoint plus tard. 155 des 156 saisons copiées portent aussi cette marque.
- Affichage (`lib/playerSeasons.js`) : nombre de matchs masqué sous 60 minutes par titularisation ; ligne complète préférée à la dégradée quand les minutes concordent ; saison recopiée d'un autre championnat reconnue. Rien n'est écrit en base.
- Reste faux : les affectations de club créées depuis ces lignes (`player_team_seasons`), les saisons trop courtes de deux ou trois matchs.
- Import (`modules/football/careerTrust.js`, PR #379) : une ligne dégradée ne remplace plus une ligne complète ; des chiffres repris d'un autre club du même championnat ne sont plus enregistrés. Le club, lui, n'est jamais écarté automatiquement : un transfert d'hiver dans le même championnat laisse la même trace.
- Retirer un faux club pour de bon : verrouiller ses lignes de statistiques de la saison à zéro avec `ext.wrong_club = true`, puis supprimer l'affectation (sauvegarde et accord de Max). Sans ce marqueur, l'import de carrière la recrée. Une date d'arrivée contrôlée est obligatoire.
- Passes décisives : le fournisseur n'en donne aucune pour la Pro League 2016-2017 à 2019-2020 et 2023-2024, la Challenger 2018-2019 à 2022-2023 et la Croky Cup 2021-2022 à 2024-2025. La fiche affiche « – » (`NO_ASSISTS`, `lib/playerSeasons.js`).
- Corriger une ligne de championnat fait réapparaître les coupes qui la recopiaient : elles étaient reconnues à leurs chiffres identiques. `isImpossibleCup` les retire (plus de 9 matchs dans une ligne dégradée de coupe nationale).
- Fait le 01/01/2027 avec l'accord de Max : 71 lignes de Pro League 2023-2024 et 38 faux clubs (sauvegardes `belfoot_backup.saisons_corrigees_20270101_pl2023`, `faux_clubs_20270101_parcours`, `faux_clubs_20270101_stats`).
## Portraits gardés sur l'accueil (1er janvier 2027)

- Les deux derniers articles de type « Portrait » restent sous le fil, avec leur image, tant que de plus récents ne les remplacent pas. Celui qui est en grand dans la une n'est pas répété (`homePortraitSelection`, `lib/editorialTaxonomy.js`).
- Réglage facultatif « Portrait à mettre en premier » dans *Gérer les rubriques et la une* (`editorial.portraitId`). Sans choix, tout est automatique.

## Santé des données (23 décembre)
- `data_health()` (0,6 s, lue à l'ouverture de « Fiabilité des sources ») : matchs bloqués, sans résultat, sans statistiques, sans composition, Belges dans deux équipes premières, fiches en double, clubs sans pays, Belges sans club. Un nouveau contrôle s'ajoute dans la fonction et dans `lib/dataHealth.js`.
- Compositions : demandées deux heures après le coup d'envoi, notées « lues » même vides, jamais redemandées. 55 matchs dans ce cas, dont les huitièmes de Croky Cup. `matches_without_lineups` les ajoute à la relecture existante (deux essais, trois jours d'écart).
- Le fournisseur ne donne aucune statistique de joueur en Croky Cup (`statistics_players: false`) : ne jamais en déduire des minutes.
- #364, #365 et #366 en ligne, migrations appliquées ; les anciens index ont été gardés à la demande de Max.
| Calcul Vercel : fiches gardées par le réseau | Claude, 23/12 | `claude/cpu-robots` | `next.config.js`, `lib/pageMetadataLoaders.js`, `lib/sharedPublicJson.js`, `prefetch={false}` sur tous les liens à adresse variable | PR ouverte, attend l'accord de Max |
## Tableaux de saison (1er janvier 2027)

- Administration → Synchronisation → *Tableaux de saison* : on dépose les CSV de l'effectif complet d'un championnat terminé. Le contrôle ne modifie rien ; l'écriture est une seule requête, verrouille les lignes et s'annule depuis la même page.
- Règle : somme des titularisations = 11 × matchs, minutes entre 96 et 100 % de 990 × matchs, buts ≤ nos scores. Un club dont le compte est faux n'est pas écrit (`lib/seasonTables.js`).
- Une ligne incomplète d'un joueur absent de l'effectif est mise à zéro, jamais marquée `wrong_club` : l'absence prouve qu'il n'a pas joué, pas qu'il n'était pas au club. Le parcours reste à nettoyer avec une date d'arrivée contrôlée.
- Le repère « banc vide alors que les entrées sont connues » est trop étroit : en Pro League 2024-2025, 436 lignes ont un banc vide, 214 seulement portaient l'ancien repère.
- Vérification globale sans aucune source : somme des titularisations de nos lignes / 11, comparée aux matchs du club. 2025-2026 : presque exact partout (saison saine). 2024-2025 : 15 à 30 % de trop.
- Format des fichiers : `nom;naissance;nationalite;club;matchs;titularisations;minutes;buts;passes;jaunes;rouges;statut;source1_url;source2_url;remarque`, noms de clubs exacts.

## Calcul Vercel et robots (23 décembre)
- 9 min 10 de calcul le 23/12 à 14 h, objectif 5. Les tâches planifiées travaillaient moins que la semaine d'avant ; la hausse vient des robots : `meta-externalagent` en continu depuis le 22/12 à 20 h, et environ 2 000 fiches joueurs ouvertes entre minuit et 5 h.
- Les fiches étaient recalculées à chaque visite. `Vercel-CDN-Cache-Control` (`next.config.js`) les garde sur le réseau de Vercel, sans consommer d'écritures ISR (200 000 par mois en Hobby). Ne pas ajouter sur ces pages un contenu serveur propre à un visiteur.
- Calculs partagés : une fois par demi-heure, au rythme des imports, au lieu du quart d'heure.
- Le détail par page n'est pas disponible en offre gratuite ; les journaux Supabase (`edge_logs`, agent `node`) permettent de compter les rendus par type de fiche.

## Pages Espoirs et Belges à l'étranger : contrôle du 1er janvier 2027

- Elles ne lisent que la saison en cours : les saisons passées dégradées ne les touchent pas.
- 297 espoirs et 282 joueurs à l'étranger contrôlés (réponse publique) ; 673 lignes de Belges comparées à nos feuilles. Matchs, minutes, buts et passes concordent, sauf les jumeaux Audoor : le fournisseur inscrit Lynnt (Club Bruges / Club NXT) sur des feuilles du Beerschot, où joue Sem. À corriger en base, avec une protection contre le retour.
- Notes : le fournisseur compte zéro pour un match passé sur le banc (écart moyen 0,77 dans ce cas). La note vient de nos feuilles dès trois matchs notés ; une moyenne du fournisseur sous 6 est masquée (`20270101150000_fair_season_ratings.sql`, `providerRating`).
- Saison des Belges hors des championnats balayés : `modules/football/unscannedSeasons.js`, un joueur par passage du suivi existant, une fois par semaine chacun, un appel. Hommes seulement : les équipes féminines sont masquées de la page Belges à l'étranger (`lib/womenTeams.js`), fiches conservées.
- Une feuille de match n'inscrit plus un joueur dans un club marqué `wrong_club` pour la saison (`syncLineups.js`).
- Un joueur sans match connu affiche « – », pas 0 : plusieurs championnats et les équipes féminines ne sont pas suivis.

## Calcul Vercel (24 décembre)
- Mesuré par page avec `query_observability_metrics` (`vercel.function_invocation.function_cpu_time_ms`, 30 dernières minutes seulement en Hobby) : le robot `meta-externalagent` déclenche 75 à 90 % du calcul ; 40 à 50 % vient de calculs ajoutés depuis le 22/12 (Espoirs, pages légales, profils de championnat).
- Calculs refaits une fois par nuit, à 5 h : `lib/nightlyRefresh.js`, déclenchés par le passage horaire existant de `national-refresh`. Un nouveau calcul lourd sans score en direct prend cette étiquette.
- Une page `force-dynamic` ou un lien à adresse variable n'est jamais préchargé (`tests/cachedPages.test.js`).
- Limite Hobby : 4 h de calcul sur 30 jours pour les trois projets du compte. Une mise en ligne vide les caches : une seule, groupée, par jour.
## Mercato (23 décembre)
- La lecture des transferts n'était que manuelle (dernière : 30 septembre). `transferWatch.js` la fait dans le suivi existant, du 20 décembre au 20 février et du 1er juillet au 19 septembre : un club belge et deux Belges de l'étranger par passage, environ 190 appels par jour, aucun cron ajouté.
- L'effectif ne change que pour le dernier mouvement déjà effectif, sans feuille de match postérieure dans un autre club, jamais entre un club et sa réserve, jamais sur une fiche verrouillée. Un Belge sans destination connue garde son dernier club.
- `fetchClubById` ne renvoyait pas le pays : les clubs créés par la vérification (Brentford U21, réserves de l'Union, de Louvain et de Saint-Trond) étaient sans pays. Corrigé ; les clubs déjà créés sont complétés un par passage.
## Calculs partagés annulés par la base (23 décembre)
- Cause lue dans les journaux : `public_reconciled_player_season_stats`, `abroad_recent_performances` et `player_team_seasons` dépassent 3 s. Une ligne porte 0,8 à 1 Ko de réponse brute (`ext`) ; 60 joueurs ouvrent plus de 550 pages, et une page qui n'a pas servi récemment coûte 1 à 4 ms sur cette instance.
- Réponse : index qui contiennent les colonnes lues (`*_player_read`), nettoyage automatique dès 2 % de lignes changées, et un paquet trop lent coupé en deux au lieu d'être relancé à l'identique (`readChunks`). Une colonne ajoutée à ces lectures doit l'être aussi dans l'index, sinon la lecture redevient lourde.
- Doublons (#362, #363) en ligne : 54 fiches réunies. Abdullahi (417801 / 388461) : deux joueurs que le fournisseur mélange à La Gantoise II, à traiter à la main.

## Ouverture à Google (préparée le 30 décembre)
- `siteConfig.seo.stage` et `lib/seoStages.js` : 0 fermé, 1 accueil et articles (28 adresses), 2 compétitions et grandes pages, 3 joueurs (1 178 fiches annoncées, pas 11 824), 4 clubs (296), matchs, forum. Une étape par mise en ligne, après mesure du calcul Vercel et des données envoyées par Supabase.
- Étape 1 (accueil et articles) demandée par Max le 1er janvier 2027, « pour commencer petit ». Après la mise en ligne : envoyer `https://belfoot.com/sitemap.xml` dans la Search Console, puis mesurer une semaine avant l'étape 2. Reste à trancher : nom affiché dans les mentions légales, ou inscriptions et forum fermés. À l'étape 3, Google peut suivre les liens vers les autres fiches : mesurer d'abord.
- Architecture hybride étudiée : garder Next.js sur Vercel et Supabase pour ce qui bouge. D'abord alléger nos tâches (9 lectures sur 10 viennent du serveur), puis servir les matchs terminés depuis le cache de Vercel au-delà de 120 Mo envoyés par jour, puis Cloudflare R2 si la base repasse 420 Mo. Next.js complet sur Workers gratuit : non (10 ms de calcul par requête, 3 Mo).
## Coupure Supabase (30 décembre)
- Quotas gratuits dépassés sur le cycle du 5 décembre au 5 janvier : données envoyées 9,5/5 Go, journaux 2,2/1 Go, recherches dans les journaux 102/100 Go. Restriction possible dès le 31/12 (réponses 402). Ne plus interroger les journaux Supabase d'ici là. `cron.job_run_details` vidé avec l'accord de Max (base 473 → 352 Mo) ; il se remplit d'environ 1 Mo par jour.
- Mode secours : `lib/rescueArticles.js` sert `data/secours/articles.json` (articles publiés seulement, dépôt PUBLIC : jamais de brouillon). Base fermée : copie ; base lente sur un article : erreur, l'ancienne page reste. Images copiées dans `public/secours` avant chaque compilation (`scripts/rescue-images.mjs`), jamais bloquant. Bandeau `components/MaintenanceNotice.js`, déclenché par la première réponse 402 du navigateur.
- À chaque mise en ligne : régénérer `data/secours/articles.json` depuis la base.
- Reprise des imports historiques repoussée au 15/01/2027 à 11 h 07.
## Saisons passées copiées par le fournisseur (31 décembre)
- API-Football renvoie parfois la saison suivante à la place d'une ancienne : 122 joueurs suivis, presque tous en Pro League (2023 = 2024) et en Challenger (2022 = 2023). Vérifié ailleurs sur sept joueurs : la plus ancienne est toujours la copie. `copiedSeasons` (`lib/playerSeasons.js`) la sort des totaux et la fiche dit « À vérifier » ; `copied_season_rows` applique la même règle en SQL (à garder identiques).
- Redemander `/players?season=` ne sert à rien (essais du 31/12 : même copie). `recalcCopiedSeasons.js` recalcule donc le bilan depuis les feuilles (`fetchSeasonSheets`, `/fixtures?ids=`, 20 matchs par appel, rien de stocké par match) : une saison de championnat par passage du suivi à l'étranger, 17 appels. Écrit seulement si chaque match du club a sa feuille et si la méthode retrouve au moins 85 % des joueurs non copiés. Ligne ensuite verrouillée, ancien bilan dans `ext.recalculated_from_sheets.before`. Résultat dans `football_abroad_follow_state.copiedSeasons`.
- Migration `20261231010000_copied_seasons.sql` appliquée le 31/12. Sauvegarde : `belfoot_backup.copied_seasons_20261231`. `season_rechecks` (deux lignes) ne sert plus.
- Une saison à l'étranger est dans `players.ext.league_stats` ou les feuilles de match, pas dans `player_season_stats` : un contrôle qui ne lit que cette table croit la saison absente (Y. Verschaeren, Serie B).

## Lectures Supabase allégées (30 décembre, soir)
- `site_settings` pèse 400 Ko, dont 200 Ko de plan d'import. Un passage « détails » le téléchargeait cinq fois, et 72 passages ont lieu par jour. Crons et tâches lisent maintenant les clés utiles : `readSettingsKeys`, et `readImportPlan` partagé pendant une minute au plus (`lib/settingsKeys.js`). Un réglage ajouté à `competition-refresh` doit entrer dans `REFRESH_SETTINGS_KEYS` (contrôlé par `tests/settingsKeys.test.js`).
- `patch_site_settings` (migration `20261230230000`, appliquée le 30/12 à 23 h avec l'accord de Max) : la base fusionne les clés changées, sans lecture ni réécriture complète. Si elle manque, `updateSiteSettings` garde l'ancienne méthode.
- Laissés en lecture complète : `national-refresh` (24 par jour), les historiques (en pause) et les écrans d'administration.

- Mentions légales remplies par Max le 30/12 (aucune adresse postale demandée à un particulier). Avant l'ouverture à Google : afficher son nom, ou fermer inscriptions et forum.

## Référencement et jour du domaine (23 décembre)

- « En bref » (`InBrief`) : phrases et liens écrits par le serveur au bas des fiches, pour les moteurs et les assistants qui n'exécutent pas la page. Joueurs belges seulement (lecture gardée 12 h) ; les liens vers coéquipiers et joueurs d'un club viennent de l'annuaire partagé, sans lecture de plus.
- Fil d'Ariane sur toutes les rubriques. `OnlyAt` évite un double fil sur les pages en dessous ; `visible={false}` quand la page montre déjà son chemin.
- `/llms.txt` décrit le site et le sens des chiffres. Les robots d'assistants sont admis par la règle générale de `robots.js`.
- Jour du domaine (belfoot.com, choisi par Max), dans l'ordre : 1. domaine acheté et relié au projet Vercel `belfoot`, `www` redirigé vers `belfoot.com` ; 2. Supabase Auth : adresse du site `https://belfoot.com` et adresse de retour `https://belfoot.com/**` (garder l'ancienne) ; 3. éditeur saisi dans l'admin, Mentions légales ; 4. fusionner `claude/domaine` : indexation ouverte et ancienne adresse redirigée ; 5. contrôler canonique, sitemap, robots, connexion et un passage de chaque cron ; 6. Search Console et Bing Webmaster.
- Google, Discord et Twitch : rien à changer, leur adresse de retour est celle de Supabase. Les visiteurs connectés sur l'ancienne adresse se reconnectent une fois.
- Les sept tâches planifiées appellent `belfoot_site_url`, l'ancienne adresse, et ne suivent pas une redirection : ne jamais rediriger `belfoot.vercel.app` depuis le tableau de bord Vercel tant que ce secret n'a pas changé. La redirection de `next.config.js` laisse `/api` de côté.

## Limite de déploiements Vercel (22 décembre, 20 h 28)

L'offre gratuite refuse tout déploiement au-delà de 100 par jour, tous projets confondus. Sur les 100 derniers, 69 venaient de `belfoot-apercu-isole`, qui échoue toujours faute de variables d'environnement. #343 et #344 sont fusionnées mais pas en ligne : la production reste sur #342. Max a déconnecté ce projet de GitHub le 22 décembre : seul `belfoot` se déploie encore. Regrouper les poussées.

## Page Espoirs, version magazine (22 décembre, soir)

- `page.js` est rendu côté serveur (900 s) avec les données partagées ; `ProspectsExplorer.js` gère onglets, filtres et relecture. Google voit donc les joueurs, un lien vers chaque fiche, un titre et une description propres et une liste structurée.
- La base n'est jamais lue pendant la compilation : page compilée vide, périmée après 1 s, remplie par la première visite. En cas de lecture en échec ensuite, la dernière bonne version reste servie.
- Onze de la relève (`bestEleven`) : 4-3-3, 30 derniers jours, minutes + 60 par but ou passe décisive, deuxièmes divisions et réserves à 70 %. Chacun à son vrai poste : `lib/pitchRole.js` lit système et place sur les feuilles (colonne 1 = gauche), au moins 2 titularisations au poste sur 45 jours ; ce poste s'affiche aussi sur les cartes. Exclut les joueurs d'une autre sélection, jeunes compris. Un poste sans candidat reste vide, bloc masqué sous 8 joueurs.
- Un seul filtre championnat (`inScope`) agit sur le onze, les classements, les prochains matchs et les cartes ; le menu de la liste règle le même filtre. Le onze a deux vues : 30 derniers jours ou minutes de la saison avec l'équipe affichée (`ownMinutes`).
- Prénoms complets (`withFirstName`) lus dans nos feuilles de match, pour l'affichage de cette page seulement ; rien n'est écrit en base. Championnat des dernières feuilles si aucun total ne le donne (Moreira).
- Filtres dans l'adresse (`?championnat=…`), donc gardés au retour d'une fiche et partageables ; adresse canonique inchangée.
- Trou connu : 95 joueurs de clubs belges sans date ni nationalité (39 avec 270 minutes ou plus) n'apparaissent pas. Ne pas relire leurs profils : ils viennent déjà de `/players` (relus jusqu'au 21/12), le fournisseur n'a pas l'information. Seules des sources publiques (club, presse) peuvent la donner, joueur par joueur.
- Derniers buts et passes (`latestDecisive`) : 10 jours, matchs terminés seulement.
- Jeunes des listes officielles sans fiche (`unlinkedYouth`) : nom, club, sélection. Jamais de date de naissance.
- Clé de cache `espoirs-partages-v10`.

## Suite du 22 décembre 2026, 13 h (Claude)

Appliqué en production avec l'accord de Max :

- **Filtre des directs (#315).** `belfoot-live-window` n'appelle plus Vercel sans match proche. Cadence inchangée : 3 minutes. Dernier appel inutile à 12 h 48, heure belge. Retour arrière : rejouer `supabase/live_cron_setup.sql`.
- **Qualifications des clubs belges (#317).** Migration `20261222115430` : 185 lignes, identiques à celles testées. Cumuls publics contrôlés : Sikan 5 buts, Cvetković 5, Ambros 2, Pétrot, Biancone et Degreef 1, Goore 2, Volckaert 1, Florucz 2 et David 1 en C1. Lignes repérables par `ext.minutes_source`.
- **Région (#318).** Les fonctions Vercel tournent à Dublin (`dub1`), dans la même région que Supabase, au lieu de Washington.
- **Qualifications des Belges à l'étranger (#319).** Migration `20261222121751` : 40 lignes, 33 matchs, 12 joueurs, identiques à celles testées. Le chiffre de 74 matchs donné plus bas était faux : il comptait des joueurs non belges.
- **Accueil mobile (#320).** Les scores ne passent en haut que pendant un direct.

**Pilote post-match, 2e palier (#316), ouvert le 22 décembre à 13 h 33, heure belge.** Max a délégué sa conduite.

- Migration `20261222123308`. Fenêtre de 8 jours, jusqu'au 30 décembre à 13 h 33, et 400 tentatives au plus. Un match toutes les 20 minutes, arrêt à la première erreur, aucun appel API, aucun nouveau cron.
- Constat avant ouverture : 722 cumuls publics 2026-2027 inférieurs à nos propres feuilles, surtout sur les matchs de décembre et les journées européennes, jamais recalculés.
- `supabase/final_match_pilot_backlog.sql` a mis 128 matchs en file, la Belgique d'abord. Simulation annulée : 4 retards restants, tous des U17 étrangers. Fin attendue le 24 décembre.
- Premier passage à 13 h 50 : 38 cumuls corrigés, 1 559 ms au total, aucune erreur. Vanaken passe de 1 163 à 1 236 minutes.
- Remplacé le jour même par le mode permanent, ci-dessous. Les commandes de cette section ne s'appliquent plus.

**Recalcul post-match permanent (#324), accord de Max le 22 décembre**

- Migration `20261222132312`, puis `supabase/final_match_permanent_open.sql`. Même cron, aucun appel API.
- Jusqu'à 3 matchs par passage de 20 minutes, 240 par jour au plus, compétitions affichées d'abord.
- Un match en échec est mis de côté sans bloquer les autres. Trois échecs d'affilée : pause jusqu'au lendemain (UTC), sans perdre les matchs suivants.
- Une fois par jour, file vide, les matchs affichés des 14 derniers jours jamais recalculés reviennent en file.
- Commande d'arrêt : en tête de `supabase/final_match_permanent_open.sql`. Une ancienne version du code laisse le recalcul arrêté.
- `supabase/final_match_pilot_backlog.sql` compare tous les cumuls : 28 secondes le 22 décembre. À réserver à un contrôle manuel.

**Lenteurs des articles : cause trouvée et corrigée (#326), accord de Max le 22 décembre**

- Les délais dépassés sur les articles sont une conséquence. À 15 h 29 le 22 décembre, la lecture de `public_reconciled_player_season_imports` et `_stats` a pris 10 à 14 secondes, avec deux erreurs 500, et bloqué les autres requêtes.
- Cause : la règle d'accès de `final_player_season_public` recalculait une preuve par cumul et par visite. Au-delà de 3 secondes, le site affiche les anciens cumuls. Le recalcul permanent ajoute des lignes, donc aggrave le problème.
- Migration `20261222150420` : lecture directe, 300 ms → 4 à 17 ms pour 150 joueurs une fois les données en mémoire, mêmes chiffres. Premier appel à froid : 0,4 à 1,6 s. Retrait immédiat d'un match annulé, remise en file d'une feuille corrigée, vérification de fond par lots de 30.
- Seul changement de comportement : après une correction, l'ancien cumul reste affiché jusqu'au recalcul, au lieu de disparaître.

- **#327**, migration `20261222151539` : index sur le dernier quota API connu (1,4 s → moins de 10 ms, une centaine de lectures par jour) et calcul allégé des matchs récents à l'étranger (jusqu'à 6,5 s → 15 à 35 ms), résultats identiques.

- **Réglages publics (#328).** Chaque page publique téléchargeait tout `site_settings.data` (416 Ko, dont 203 Ko de plan d'import). `readPublicSettings(db, clés)` ne demande plus que les clés utiles : 6 Ko pour les textes, 27 Ko pour les classements, 22 Ko pour la FIFA, 68 Ko pour les tirages UEFA. Une nouvelle clé publique doit être ajoutée à la bonne liste, sinon son bloc disparaît sans erreur (`tests/publicSettingsKeys.test.js`).

- **Crons coupés à 60 secondes.** Quatre tâches interrompues entre le 1er et le 22 décembre, démarrées entre la 42e et la 62e seconde : les contrôles préalables lisaient une base lente après la vérification du temps. `runJob` accepte `startBefore`. Au-delà, il lève `JOB_TOO_LATE` sans appel ni trace, et le cron reprend la tâche au passage suivant sans la compter comme un échec. Près de l'échéance, une feuille n'attend plus le fournisseur 20 secondes.

PR fermées avec l'accord de Max le 22 décembre : #191, #237, #238, #253, #255, #257. Branches conservées.

**Belges à l'étranger, audit du 22 décembre**

- 200 des 204 joueurs suivis ont un bilan de championnat relevé par le balayage. Pour 29 d'entre eux, l'affichage gardait un import plus ancien, du 30 septembre au 29 octobre : 150 matchs et 16 buts manquants. Corrigé dans #321, sans écriture en base.
- Le balayage complet a pris 11 jours (9 au 20 décembre). #323, migration `20261222131954` : les matchs commencés après la date du relevé sont ajoutés depuis nos feuilles, dans `players.ext.league_stats.since`. Un nouveau relevé remet cet ajout à zéro. Au 22 décembre : 113 joueurs, 144 matchs, 16 buts, tous recoupés avec les événements. Le calcul tourne à la fin du suivi des Belges à l'étranger, sans appel API.
- Le cumul partiel de nos feuilles masquait le relevé complet de trois joueurs, dont Courtois (7 matchs de Liga au lieu de 15). Corrigé dans #323.
- **Débit des feuilles.** Au 22 décembre, sur 426 matchs terminés en trois semaines, 32 sans feuille : 16 jamais demandés, 16 en nouvel essai (8 à Chypre, le reste en Segunda Liga et en coupes d'Espagne et de France). Passage de 2 à 4 feuilles par passage, uniquement tant que des matchs jamais demandés attendent ; ils passent avant les nouveaux essais. Plafond de 20 appels par passage au lieu de 12 ; les historiques gardent leur plafond de 12. Un championnat dont un match vient de finir est relu en premier, toujours un seul par passage. Fréquence du cron inchangée.
- Reste : une feuille refusée par le contrôle de cohérence manque jusqu'à sa reprise ou au relevé suivant.
- 104 feuilles de Jong PSV sans club, dont celles de Noah Fernandez et de Monamay : rattachées par la migration `20261222130930` (#322).
- Nos feuilles de championnats étrangers commencent fin octobre. Elles ne suffisent donc pas à calculer une saison entière.

**Rafales de lectures, accueil et page des Belges à l'étranger**

- Le ralentissement n'avait pas disparu après #326. Le 22 décembre à 16 h 39, heure belge, une soixantaine de lectures ont pris 3 à 31 secondes et six ont échoué.
- Cause : `loadAbroadPerformances` découpait environ 490 joueurs par lots de 10, soit une cinquantaine d'appels par ouverture de l'accueil, et autant pour la page des Belges à l'étranger.
- Correction : lots de 80, soit 7 appels. Mêmes 1 698 lignes en production avec les deux découpages, lecture seule. Un lot qui dépasse le délai est relu une fois, par 20, une requête à la fois.
- #329, #330 et #331 sont en production depuis le 22 décembre à 17 h 10, heure belge.
- **Insuffisant.** Visite de Max à 17 h 21 : jusqu'à 19 s par lecture, quatre erreurs 500, et 12 s pour lire un article. L'accueil et la page des Belges téléchargeaient chacun environ 4 à 5 Mo de données brutes par visiteur, dont 8 591 lignes de parcours, puis refaisaient tout le calcul sur le téléphone.
- Correction : `lib/sharedBelgians.js` calcule une fois l'accueil et la page des Belges, avec les droits d'un visiteur. `/api/public/belges-accueil` et `/api/public/belges-a-l-etranger` en servent chacun leur part. Résultat relu au plus tous les quarts d'heure, et gardé d'une mise en ligne à l'autre. Une lecture partielle ou en échec ne le remplace jamais. **Ne jamais y mettre un score en direct** : l'accueil lit toujours les matchs lui-même.
- Première version (#334) : à froid, huit lectures lourdes en même temps. Juste après la mise en ligne, les deux premiers calculs ont dépassé les 3 secondes accordées (17 h 56, heure belge). Les lectures se font maintenant une par une, en petits lots.
- Le plan du site n'est plus lu à la compilation : une base lente à ce moment-là avait annulé la mise en ligne de #334.
- Contrôle sur les données du 22 décembre : mêmes joueurs, clubs, cumuls, parcours, forme et performances qu'avant.

**Club actuel d'un joueur (signalé par Max sur L. Noubi)**

- 224 joueurs suivis gardent une affectation « active » de 2024 ou 2025, importée le 29 septembre, alors qu'une saison plus récente existe. Noubi s'affichait au Standard, et La Corogne dans ses anciens clubs.
- `resolveCurrentClubId` : une affectation active dépassée ne compte plus. Dans la dernière saison connue, le club de la fiche l'emporte ; s'il n'y a qu'un club, c'est lui ; sinon rien n'est deviné.
- Contrôle sur 464 joueurs ayant joué dans les 45 jours : 141 clubs différents du dernier match avant, 45 après, dont une bonne partie joue en équipe réserve. Aucun club juste n'est devenu faux.
- Page des Belges à l'étranger : 185 → 257 joueurs. Il en manquait 72, dont Verschaeren, Stassin, Fernandez-Pardo, Mandela Keita, Penders et Deman.
- **Dernier match joué.** Prêts et transferts récents : le club du dernier match l'emporte sur la fiche et les affectations, sauf au-delà de 45 jours, en équipe réserve, ou si le club connu a été enregistré après ce match. 26 joueurs corrigés, dont Vázquez (Birmingham) et Meijer (Sampdoria). Sur 464 joueurs ayant joué récemment, il reste 19 différences, toutes en équipe réserve. La page Espoirs suit la même règle.
- **Coupes.** 145 coupes portent le type « league » en base. Sans type du fournisseur, `isNationalLeague` les écarte par leur nom. Un championnat relevé par le balayage est retrouvé par son identifiant : « Serie A » et « Serie A (Italie) » ne font plus deux groupes.
- **Accueil.** Même calcul que la page des Belges : même total, mêmes clubs, moins de lectures en base.
- Les lignes périmées restent en base. Les nettoyer est une écriture, à proposer à Max.

**Mise en ligne de #333 et #334, 22 décembre**

- Premier essai en échec : `/sitemaps/actualites.xml` lit la base à la compilation et a dépassé 8 secondes, pendant qu'une visite de l'ancien accueil la saturait. Même code relancé avec succès à 17 h 55, heure belge.
- À faire : une lecture lente du sitemap ne doit plus annuler un déploiement.

**Mondial U17.** Max se contente des matchs de la Belgique et de la phase finale. Sur les 32 matchs à élimination directe, 31 ont des feuilles, souvent partielles. Manquent Mali–Sénégal (quart) et deux matchs de groupe : Belgique–Vietnam et Mali–Belgique. Le fournisseur n'a donné aucune composition belge exploitable pour ces deux-là. Scores et buteurs sont présents. Ne pas dépenser d'appels pour les autres matchs de groupe.

**Page Espoirs**

- `lib/sharedProspects.js` et `/api/public/espoirs` : un calcul pour tous, gardé un quart d'heure, comme les deux autres pages. Le téléphone reçoit 34 Ko.
- Club du dernier match joué, comme ailleurs. « Club à confirmer » disparaît quand ce match confirme le club : 4 → 1 (Kenan Haroun).

**Page Espoirs complétée** (audit du 22 décembre, #341 en production)

- Constat : 98 joueurs affichés. Les listes U17 à U19 étaient ignorées, les fiches sans date de naissance exclues, et les minutes en réserve non comptées (A. Vanden Driessche : 0 au lieu de 810).
- Règle : 23 ans et moins, avec une minute en club ou en réserve cette saison, ou présence dans une sélection belge de jeunes. Sur les données du jour : 98 → 267, aucun joueur perdu, dont 72 dans une liste officielle actuelle.
- Catégories (`lib/prospectViews.js`) : Pépites (18 et moins, 55), Espoirs (19 à 21, 125), À confirmer (22 et 23, 87), plus Déjà Diables (8) et À l'étranger (75). « À la une » : en forme sur 30 jours, temps de jeu, décisifs, pépites. Un international A d'un autre pays (A. Maamar, I. Baouf, K. Karetsas) reste dans la liste avec un badge, mais n'est pas mis en avant.
- Sans date de naissance : l'âge maximum déduit de la sélection (« 18 ans ou moins »), jamais l'âge du fournisseur.
- `lib/youthSelections.js` relie les listes RBFA et FIFA aux fiches : nom compatible, plus même club ou présence dans l'effectif de jeunes du fournisseur, une seule fiche possible, année de naissance plausible. En cas de doute, pas de lien. Les effectifs U17 et U19 d'API-Football sont anciens : affichés « Déjà repris en U19 », jamais comme sélection actuelle.
- Dates de naissance officielles FIFA utilisées pour l'âge de 12 fiches, sans écriture en base. La réponse publique ne contient que l'âge.
- `lib/clubFamily.js` : équipe première et réserve. `parent_club_id` n'est rempli que pour Club NXT.
- Écrit en base le 22 décembre avec l'accord de Max : les 12 dates FIFA, et la sélection représentée (verrouillée) de S. Idumbo, N. Mbamba et M. Stroeykens (RD Congo), I. Camara (Sénégal), I. Baouf (Maroc), d'après la presse et les listes publiées. A. Abid (Standard) n'a pas encore choisi entre la Belgique et le Maroc : rien n'est enregistré.
- « Autres couleurs » : la page suit `players.national_team_id`, comme « Belges à l'étranger ». R. Bounida et J. Mokio y étaient déjà correctement renseignés, la première version ne lisait pas ce champ. Une équipe de jeunes étrangère n'est pas un choix : badge « Passé par ».
- Piège : écrire une date sur une fiche sans nationalité la faisait sortir de la recherche. Corrigé et testé.
- Reste, avec accord de Max : créer les fiches des jeunes RBFA absents de la base.
- D. Moreira (AC Milan) n'avait aucun chiffre de Serie A : le fournisseur le donne « Portugal, né au Portugal » et le relevé l'écartait. Le relevé garde maintenant tout joueur suivi dont la fiche porte la nationalité belge, une lecture en base par page, aucun appel en plus. Ses chiffres arriveront au prochain cycle, attendu début janvier. Vérifié : c'était le seul dans ce cas. A. Onana n'a pas de chiffres parce qu'il est blessé depuis le Mondial.

**Joueurs en double, Challenger Pro League**

- Le fournisseur donne parfois deux identifiants au même joueur et partage son bilan entre eux : A. Vula (Beerschot) avait 10 buts d'un côté et 1 de l'autre, A. De Ridder « 4 matchs, 1 044 minutes ».
- Même mécanisme que la Pro League (`pro_league_player_aliases`), étendu à la Challenger. Migration `20261222192627_challenger_player_identity.sql` : aucune fiche supprimée, lignes d'origine archivées, 11 paires.
- Preuve exigée : même club, même maillot, jamais ensemble sur le terrain, et les deux cumuls additionnés égalent nos feuilles.
- Appliquée le 22 décembre avec l'accord de Max : 66 matchs, aucun conflit. Le recalcul permanent met ensuite les bilans à jour.
- Les bilans de saison suivent par le recalcul permanent, trois matchs par passage : 166 matchs en file le 22 décembre à 20 h 30.
- Restent à corriger : Sem Audoor (Beerschot) et Lynnt Audoor (Club Bruges) sont deux joueurs différents, mais 951 minutes de Sem sont comptées à Lynnt. P. Blondeel (526819) est un double de 551300 (maillot 71, La Gantoise II). A. Murenzi, A. Mahroug et M. Verhaeghe (LASK) ont une deuxième fiche sans effet sur les totaux.
- K. Timmermans, J. Ngoyi, C. Koite, M. Kone et S. Dauletov ne sont pas des doublons : voir ci-dessous.

**Joueurs envoyés sans identifiant** (branche `claude/compos-sans-identifiant`)

- Le fournisseur envoie parfois un joueur sans identifiant dans une composition. L'import l'écartait : 32 titulaires et 131 remplaçants en Belgique cette saison, surtout des jeunes. Et un seul titulaire sans identifiant empêchait d'afficher la composition avant le match.
- `modules/football/missingPlayerIds.js` retrouve l'identifiant dans le bilan de saison du même club : nom compatible, un seul candidat, absent du reste du match. Une lecture en base, uniquement dans ce cas, aucun appel en plus. Vérifié sur les compositions de la saison : 30 des 32 titulaires retrouvés.
- Les feuilles déjà enregistrées ne changent pas. Les compléter demande de relire ces matchs chez le fournisseur : à proposer à Max.

**Accueil : listes allégées**

- L'accueil ne lit plus les 472 compétitions et les 1 935 saisons, mais seulement celles qu'il peut montrer : publiques, ou choisies dans l'admin (`readHomeCompetitions`, `readCompetitionSeasons`). Données lues par le téléphone : 2,0 → 0,95 Mo, même texte affiché.
- Attention : une requête Supabase repart à chaque `.then()`. La partager demande `Promise.resolve(...)`.
- Reste surtout les matchs des compétitions du carrousel, 0,6 Mo, nécessaires aux classements.

**Articles : liens automatiques vers les joueurs**

- `lib/articlePlayers.js` ajoute les liens à l'affichage, sans toucher au texte enregistré. Un lien par joueur, à sa première mention, jamais dans un titre, une légende ou un lien existant.
- Règle : prénom et nom écrits en entier, et un seul joueur actif compatible parmi toute la base, suivi par Belfoot. Au moindre doute, pas de lien. Index des noms relu une fois par jour.
- Contrôle sur les 16 articles publiés : 153 liens vers 111 joueurs, liste relue, texte inchangé.
- Pas de liens vers les clubs : « Bruges » ou « Union » désignent aussi une ville ou l'Union belge.

**Adresses canoniques**

- `/competitions`, `/matchs`, `/forum` et `/diables-rouges` ont leur adresse canonique. Chaque sous-page a la sienne, avec son titre : transferts, sujets et catégories du forum, matchs et joueurs des sélections. Un test refuse une sous-page qui reprendrait l'adresse de sa section.
- `/matchs/officiel/…` n'est jamais indexée : la page mène à la fiche du match.
- Le site reste fermé aux moteurs (`siteConfig.seo.indexable`) tant qu'il n'a pas son domaine : aucun effet visible dans Google avant.
- **Deux mauvaises adresses d'articles** : `test` (clubs belges en C3 et C4) et le Café #1 (espaces, « : » et « # »). `lib/movedNewsSlugs.js` fait suivre les anciens liens, y compris coupés au « # ». Ordre : mettre le code en ligne, puis jouer `supabase/news_slugs_20261222.sql`. Fait le 22 décembre à 17 h 24, heure belge, avec l'accord de Max : 2 lignes. Le titre de l'article sur les clubs belges a été corrigé en même temps (« Nos clubs belges en C3 et C4 »).
- Une adresse saisie à la main est nettoyée à la première publication. Une adresse déjà publiée ne bouge jamais seule.

## Compte rendu du 22 décembre 2026 (Claude)

Fusionnées avec l'accord de Max : #311 (liens dorés), #313 (dépendances) et #314 (ouverture des articles). Production READY sur `8f3c234`. Rien n'est écrit en base, aucun appel API-Football. À contrôler sur un vrai téléphone : liens dorés et bouton « Modifier cet article ». Le site et Supabase ne sont pas joignables depuis le terminal de cette session : le rendu a été contrôlé sur un build local, avec le contenu réel des articles.

**Écarts entre les documents et la production**

- `belfoot-live-window` tourne toutes les 3 minutes (480 appels par jour), et non toutes les 15 minutes. Max confirme la cadence de 3 minutes le 22 décembre.
- `belfoot-resume-history-20261231` est actif. Le 31 décembre à 11 h 07, heure belge, il réactive le cron horaire `belfoot-jpl-history` et lève la pause des imports historiques. Max la garde pour le moment (22 décembre).
- Consommation CPU illisible par l'API Vercel sur ce plan. Max la relève lui-même.

**Pilote post-match.** Quatre traitements réussis (383 ms en moyenne, 617 ms au plus). 321 fiches comparées aux feuilles : aucun écart d'apparitions, de titularisations, de minutes ni de buts. 12 fiches de Pro League comptent moins de passes que les feuilles, par application de la règle qui exige une confirmation. En attente : MVV–Jong PSV, NAC–Den Bosch, PSV–Zwolle. Pilote fermé, les nouveaux matchs terminés n'entrent pas dans la file.

**Qualifications européennes et buts manquants (#317).** Pour les clubs belges, 12 matchs sur 16 n'ont aucune minute, et non 10 : Gand 5, Anderlecht 6, Union 1.

- Cause : le fournisseur n'a donné que les compositions et les événements. Ses cumuls comptent ces matchs dans les apparitions, avec zéro minute et zéro but. Ne pas dépenser d'appels pour un nouvel import.
- Manquaient sur les feuilles : 13 buts d'Anderlecht (Sikan 5, Cvetković 3, Ambros 2, Degreef, Pétrot, Biancone) et 2 de Gand (Goore, Volckaert). Les 3 buts de l'Union (Florucz 2, David 1) sont sur la feuille, mais absents du cumul, car une feuille sans minutes n'est pas projetée.
- Contre son camp, à ne créditer à aucun joueur du club : Chaiwa pour Gand (Hibernian), Oksanen pour Anderlecht (Kairat).
- Correction préparée : minutes calculées avec la composition, les remplacements et les exclusions. Sur 180 matchs aux minutes connues, ce calcul est exact à 92 %, et à une minute près à 98 %.
- Suite : 74 autres matchs de qualification sans minutes concernent des joueurs suivis de clubs étrangers. L'ancien écart 52/60 n'a pas été reproduit.

**Challenger.** Deux matchs sans minutes : Lierse–Patro Eisden et Seraing–Lierse, 40 lignes chacun. Reprises programmées le 24 décembre à 20 h 33 et 20 h 32, heure belge.

**Vues SECURITY DEFINER.** Six vues sont concernées, pas deux : `top_assists`, `votw_appearances`, `top_scorers`, `standings`, `player_match_ratings`, `match_motm`.

- Les quatre premières ne lisent que des tables déjà publiques. `security_invoker` peut y être activé sans changer le résultat. Le code ne les utilise pas.
- `player_match_ratings` et `match_motm` publient des moyennes et des totaux de votes dont le détail est privé. Avec `security_invoker`, chaque membre ne verrait plus que son propre vote : ne pas les modifier ainsi.
- `top_scorers` compte aussi les penalties manqués, les tirs au but et les buts contre son camp. Ne pas l'utiliser en l'état.

**Fonctions signalées par Supabase.** `activate_competition_season`, `archive_secondary_club_data` et `set_profile_role` vérifient elles-mêmes le rôle administrateur. `merge_competition` est appelable sans connexion, mais s'exécute avec les droits de l'appelant et reste donc soumise aux politiques RLS. Retirer son droit d'exécution public serait plus propre. La protection contre les mots de passe compromis est toujours désactivée.

**PR en brouillon, avis à valider par Max**

- À fermer, contenu repris par des PR déjà fusionnées : #253 et #257 (sitemaps et SEO, voir #277, #278 et #292), #255 (coefficient UEFA, voir #281 et #282), #238 (cadence de 30 minutes déjà en place).
- À fermer si #315 est retenue : #237.
- À fermer sauf besoin : #191, liée au Mondial U17 terminé, en conflit avec `main`.
- À reprendre sur une branche neuve : #170 (matchs incomplets anciens exclus par la limite de 500, protections contre les réponses vides), #123 (clubs verrouillés), #258 (portail Compétitions plus léger, lien de confirmation d'inscription).
- À garder pour plus tard : #119 (palmarès), nouvelle fonctionnalité avec migration.

**Audit SEO, lecture seule**

- En place : index et six sitemaps, robots.txt, `noindex` global, fils d'Ariane sur les articles, clubs, joueurs, matchs et compétitions, balisage NewsArticle.
- Sans URL canonique : `/competitions`, `/matchs`, `/forum` et ses sujets, `/diables-rouges` et ses deux sous-pages. Les sous-pages reprennent aussi le titre de leur section.
- Deux adresses d'article à corriger avant l'indexation, avec redirection : `/actus/test` et celle du Café #1, qui contient espaces, deux-points et dièse.
- Deux articles sans titre ni description SEO : `test` et `bertaccini-regale-l-union-…`.
- Maillage : 2 articles publiés sur 16 contiennent un lien interne. Les fiches de joueurs et de clubs cités ne reçoivent presque aucun lien.

**Non traité :** « Les matchs du jour » et hauteur de l'introduction sur l'accueil, titre de `/joueurs`, timeouts des crons (3 relevés, le dernier le 19 décembre), Belges à l'étranger.

## Mondial U17 et convocations — 21 novembre 2026

- PR #124 fusionnée, commit main 6ad2d346 ; Vercel production dpl_FbS1VHe3itUkfMCe8hp8Yt8rnVGx READY, domaine belfoot.vercel.app associé, /diables-rouges HTTP 200. L'utilisateur a exécuté la migration 0043 et rapporté « Succès » ; absence d'accès direct à sa base, migration et première synchronisation des convocations pas encore vérifiées indépendamment. Voir le corps PR #124. Code déployé ne prouve pas que les convocations sont à jour.
- Diagnostic communiqué par l'utilisateur : Mondial U17 `d7088941-8ca5-4d6f-aa3d-c3724d44ba2b`, API-Football 587, international, compétition `public_visible=false`, `live_enabled=true`; 2026-2027 `draft`, `public_active=false`, 10 matchs connus, plan compétition et saison désactivés. Valeurs 20/380 dans le plan sont des valeurs génériques inadaptées. Aucune donnée ou réglage U17 modifié en production ; pas d'import lancé. La source FIFA annonce 48 équipes et 104 matchs pour le tournoi entier ; le fournisseur peut publier les phases finales plus tard.
- Une branche U17 corrige les estimations génériques seulement pour l'édition 2026-2027 de la compétition 587, sans toucher aux valeurs personnalisées ; elle ne publie pas la compétition. Poursuivre : vérifier la couverture API 2026, autoriser l'import sur la bonne saison, synchroniser et contrôler le calendrier, puis utiliser les mécanismes d'activation/publication et vérifier le direct et les données disponibles ; l'utilisateur a autorisé le chantier. Respecter le quota, ne pas dupliquer.

## Reprise du 21 novembre 2026 — convocations et Mondial U17

- L'utilisateur autorise la mise en production de la PR #124 et souhaite finir les convocations avant de poursuivre le Mondial U17. La branche fix/national-squad-empty pointe sur 6981d97 ; tests, lint, build et test de concurrence PostgreSQL CI réussis pour ce commit. Aucun merge ni déploiement de cette PR réalisé au moment de cette note.
- Le résultat SQL fourni par l'utilisateur est `migration_deja_installee=false, table_convocations=true, table_reglages=true`. Cela vérifie la version exacte 0043_rbfa_callups_atomic, pas tous les prérequis, ni l'absence d'une autre version 0043. Le connecteur Supabase n'est pas disponible dans cette conversation. Ne pas prétendre que la migration a été installée ; vérifier la base cible, les autres migrations 0043, les fonctions/objets existants avant application et procéder suivant l'autorisation déjà donnée. Vérifier le résultat et le déploiement.
- Prévisualisation Vercel en échec car les variables publiques Supabase sont configurées pour production uniquement. La production précédemment observée est main 7cec5a7 ; ne pas supposer que le build preview défaillant prouve une panne de production.
- En attente ensuite : Coupe du monde U17 Qatar 2026 (début 19 novembre). Aucun résultat du diagnostic de la compétition en base n'a encore été fourni ; nom, identité fournisseur, couverture effective 2026, saison, autorisation du plan d'import et état public restent à vérifier avant import. Ne pas confondre cette tâche avec la migration des convocations.
- Attention au contenu opérationnel : la page RBFA peut refléter le dernier rassemblement ; le rapprochement nom/date est inféré ; l'autorité RBFA ne s'efface pas automatiquement. Contrôler les logs et effectifs réels après activation. L'utilisateur souhaite changer de conversation après transmission.

## Validation simultanée PostgreSQL — 18 novembre 2026

- Ajout d'un service PostgreSQL 16 isolé dans la CI et d'un test sur deux sessions : un ancien worker API tente d'écrire pendant la transaction RBFA. Le test vérifie le refus de l'écriture et la liste finale. Base strictement locale et éphémère ; le SQL de préparation a été vérifié avec PGlite. Résultat CI à consulter impérativement avant déploiement.
- Déploiement preview Vercel ab6a688 en échec : variables NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY configurées uniquement pour production. Production actuelle encore sur main 7cec5a7. Accès direct Supabase indisponible ; aucune migration ni synchronisation de production réalisée. L'utilisateur a autorisé l'activation, après vérifications et accès effectifs.

## Raccordement transactionnel des convocations — 18 novembre 2026

- Si 0043 est installée, syncNationalTeam agrège les joueurs puis applique la transaction API ; en erreur il ne retombe jamais sur une écriture directe. Sans migration, le chemin historique reste utilisé. Une réponse API vide ne désactive toujours rien.
- Après observation RBFA valide et résolution complète des identités, le monitor vérifie la migration, localise la sélection A/U21 et appelle la transaction. L'administration reçoit l'état appliqué, identités incomplètes, migration absente ou erreur ; un snapshot plus récent ne reçoit pas l'état d'une ancienne observation. Nouvelle tentative au prochain contrôle.
- La migration ajoute un trigger qui refuse les insertions/mises à jour directes API après établissement de l'autorité RBFA, notamment les anciens workers ; les transactions utilisent le verrou commun. La priorité RBFA ne s'efface pas automatiquement ; prévoir un retour arrière contrôlé. Les tests PGlite vérifient l'ancien worker séquentiellement mais PAS une concurrence multi-connexions réelle.
- Risques non levés : la source peut correspondre au dernier rassemblement, l'identification par nom/date est une inférence, la disponibilité réelle et la couverture des identités sont inconnues ; migration 0043 non installée, aucun import ni changement en production. 976 tests locaux et ESLint ciblé réussis ; CI à vérifier. Ne pas fusionner/activer sans accord et validation de concurrence et de déploiement.

## Priorité RBFA même sur les lignes protégées — 18 novembre 2026

- La migration 0043 mémorise une autorité RBFA après application transactionnelle, même lorsque toutes les convocations étaient manuelles et ne pouvaient pas être converties. La transaction API prend le même verrou et consulte cette autorité avant toute écriture. Test PostgreSQL ajouté pour ce cas ; 971 tests locaux et ESLint ciblé réussis.
- Cette autorité ne s'efface pas automatiquement : prévoir une procédure explicite et sécurisée de retour à l'API avant activation. Aucun chemin applicatif ne doit appeler ces fonctions isolément ; concurrence réelle multi-connexions, reprise et processus anciens restent à traiter. Migration non installée, aucun changement ni appel de production.

## Transactions coordonnées préparées — 18 novembre 2026

- La migration 0043 prépare aussi `apply_api_callups_atomic` : les fonctions RBFA et API prennent le même verrou transactionnel, et une liste RBFA active bloque l'application d'un ancien effectif API. L'API vide et les conflits protégés sont traités sans suppression. Tests PGlite couvrent les deux ordres séquentiels API/RBFA, les protections et le rollback ; pas encore de test multi-connexions concurrents.
- Aucune fonction n'est appelée par l'application. Pour terminer : brancher les DEUX chemins de façon cohérente (y compris reprise et gestion des fonctions absentes), vérifier les anciens processus en vol et la disponibilité/validité des sources, exécuter des tests concurrents réels. Ne pas activer un seul chemin en isolant l'autre : l'ancien import JS peut encore écrire après la transaction. La migration n'a pas été installée et aucune synchronisation de production n'a été lancée.
- 970 tests locaux et ESLint ciblé réussis ; CI à vérifier.

## Transaction RBFA préparée — 18 novembre 2026

- Migration 0043 ajoute `apply_rbfa_callups_atomic`, réservée à service_role et non appelée par l'application. Elle verrouille les convocations pendant la transaction, relit le snapshot courant, impose une observation récente et complète, des identités uniques existantes et l'absence de conflits manuels/verrouillés, puis applique en une transaction. Une erreur annule toutes les modifications. Elle ne crée ni joueur ni club.
- Attention : verrouiller pendant la transaction ne suffit pas à empêcher un import API-Football ultérieur de réintroduire son ancien effectif. Ne PAS brancher/activer la fonction avant d'avoir coordonné tous les écrivains (y compris jobs déjà en cours), testé la concurrence et défini le repli si migration absente. La correspondance RBFA est inférée et la page peut correspondre au dernier rassemblement ; la disponibilité réelle des identités est inconnue.
- 968 tests locaux réussis, dont tests PostgreSQL PGlite de rejeu, autorisations, échecs, anciennes données et annulation forcée ; ESLint ciblé réussi. CI à vérifier. Migration non installée, aucun changement ou synchronisation en production.

## Préparation sécurisée des convocations — 18 novembre 2026

- `rbfaCallupPlan` calcule en lecture seule les ajouts, réactivations et retraits candidats. Refuse les listes incomplètes, identifiants dupliqués et conflits avec convocations manuelles/verrouillées. L'administration affiche le résultat lors de la comparaison RBFA ; aucune écriture en base n'a été ajoutée.
- Le rapprochement nom+date n'accepte plus deux prénoms complets différents avec la même initiale. Les initiales restent compatibles, sous réserve d'unicité ; ce n'est pas un identifiant officiel partagé.
- Une réelle mise à jour automatique exige encore une transaction en base et une sérialisation avec tous les imports API-Football ; ne pas appeler le plan comme s'il était atomique. La source peut représenter le dernier rassemblement et les catégories autres que A/U21 ne sont pas couvertes. Aucun déploiement ou synchronisation de production.
- 960 tests locaux avant ajout d'un test d'intégration route supplémentaire ; celui-ci réussit séparément. ESLint ciblé réussi ; CI à vérifier.

## Liens joueurs et clubs RBFA — 18 novembre 2026

- À chaque lecture RBFA A/U21 valide, recherche des fiches Belfoot par date de naissance, nom et unicité dans les deux sens ; les ambiguïtés et absences restent sans lien et sont retentées au passage suivant. Aucun nouveau joueur ni club n'est créé et aucun champ de joueur ou de convocation n'est modifié. Une correspondance automatique reste une inférence, pas un identifiant officiel commun.
- Le snapshot garde uniquement l'identifiant Belfoot résolu, et la page lit les photos, postes et clubs actuels depuis Belfoot. Liens vers les fiches joueur et club ; si le nom de club RBFA diffère, les deux noms sont explicitement affichés. L'admin montre le nombre de fiches reliées et les éventuelles erreurs. En cas d'échec de résolution, la liste source reste disponible sans lien et une nouvelle tentative aura lieu.
- Limites : aucune validation de la couverture des dates de naissance en production, aucune garantie de parution immédiate à l'annonce, aucune mise à jour de national_team_callups ou des autres catégories jeunes. Les identités non résolues n'ont ni photo ni lien. Aucun accès ni synchronisation de production. 957 tests locaux et ESLint ciblé sans erreur ; CI à vérifier.

## Affichage automatique des listes RBFA — 18 novembre 2026

- La page Diables et la page sélection complète présentent la dernière liste RBFA A/U21 observée par le cron existant, quand elle est valide ; l'interface indique la date de vérification et précise qu'elle peut concerner le dernier rassemblement. La source doit être mise à jour par la RBFA : aucune garantie sur sa rapidité après annonce.
- Repli sur les convocations Belfoot en l'absence de liste valide. Correspondance de catégorie strictement bornée aux identifiants API-Football 1 et 8183. Les joueurs de la source sont affichés par nom et club, sans association hasardeuse à une fiche Belfoot ; photos, liens, filtres par poste et autres usages de national_team_callups ne sont pas mis à jour par cette vue. Les autres jeunes ne sont pas encore couverts.
- Aucun changement ni fusion de production, aucune migration et aucun appel provider déclenché. Le cron doit être actif et l'accès à RBFA fonctionnel en production ; aucune vérification en conditions réelles n'a été possible. 953 tests locaux et ESLint ciblé sans erreur. CI à vérifier.

## Surveillance des pages RBFA — 18 novembre 2026

- `national-refresh` surveille en parallèle les pages RBFA A/U21, au maximum une source par passage et une tentative par source/heure ; délai réseau de 5 s, aucun appel API-Football. Cela suppose que le cron national existant fonctionne ; aucun lancement ni vérification de production effectué.
- Stockage CAS dans `site_settings.football_rbfa_monitor` : dernière liste valide, trois versions précédentes, date de vérification et éventuelle erreur. En cas de page incomplète ou d'échec, la dernière observation est conservée. Un état de surveillance apparaît dans l'administration. Les changements reflètent des identifiants de joueurs différents, pas nécessairement une annonce.
- La page officielle A précise qu'elle présente le dernier rassemblement (https://www.rbfa.be/en/national-teams/red-devils/red-devils-team-selection). Elle peut donc ne pas correspondre à une annonce récente. Les actualités RBFA mentionnent séparément les annonces A/U21/U17 (https://www.rbfa.be/en/news), mais leur accès et leurs formats complets ne sont pas validés. Ne pas présenter cette surveillance comme une mise à jour automatique des convocations : aucune écriture des convocations ni annonce publique n'a été ajoutée ; source des nouvelles listes, identité et publication atomique restent à résoudre, notamment pour les autres jeunes.
- 950 tests locaux réussis, ESLint ciblé réussi ; CI et accès depuis la production restent à vérifier. Aucun merge ni import en production.

## Comparaison RBFA en lecture seule — 18 novembre 2026

- Pages officielles RBFA A et U21 lues en lecture seule ; observation ponctuelle le 17/11 UTC : 26 et 24 joueurs. La page ne fournit pas de date fiable de l'annonce, Last-Modified concerne le document, et un rapprochement n'est pas une preuve officielle.
- `rbfaSelections.js` parse la structure réelle (HTML ancien mal imbriqué, iso-8859-1), refuse listes vides/incomplètes/doublons, compare date de naissance + nom et refuse les ambiguïtés. Aucun ajout ou retrait si des identités sont incertaines. L'absence ne peut pas être déduite lorsque des identités manquent.
- Route admin authentifiée GET `rbfa-selection-preview` et panneau Synchros : comparaison exclusivement en lecture, sans appel API-Football, aucune écriture. Aucune publication automatique ni historique d'annonces ; l'automatisation et l'identification des joueurs absents demeurent à concevoir et tester.
- 70 tests ciblés et ESLint sans erreur en local ; CI à vérifier. Aucun import en production ni fusion.

## Import des convocations — suite du 18 novembre 2026

- L'import enregistre les nouveaux joueurs et leurs convocations avant de désactiver les anciennes ; une réponse vide ou une erreur d'enregistrement ne vide pas l'effectif précédent. Les lignes verrouillées ou de source manuelle de la même saison ne sont pas écrasées ; les désactivations concernent seulement les anciennes lignes API non verrouillées. Cette séquence limite les dégâts mais n'est pas une transaction atomique : une interruption peut laisser temporairement un mélange ancien/nouveau.
- Tests : réponse vide, échec pendant l'import, verrou, source manuelle, répétition et saison ; 106 tests ciblés et ESLint réussis localement. Aucun appel API ni synchronisation en production.
- La RBFA publie une page officielle des joueurs (https://static.rbfa.be/project/publiek/rencintstat/spelers_fr_145.htm) qui inclut dates de naissance et clubs, source potentielle de comparaison. Sa fraîcheur, ses droits d'usage, sa relation exacte à la liste d'un rassemblement et la correspondance des identités doivent être validés avant automatisation ; pas de scraping ou modification production ajouté.

## Statistiques internationales automatiques — 18 novembre 2026

- `competition-refresh` rend éligibles les compétitions internationales API-Football avec `ext.coverage.players === true`, saison publique et plan d'import autorisé. Après un match récent ou en reprise, le job existant `football.squads` traite une sélection par passage ; entraîneurs internationaux exclus du job coaches. Le quota et les checkpoints existants restent utilisés.
- Les statistiques alimentent `player_season_stats` et les classements existants ; elles ne touchent ni au club actuel ni aux convocations. Les compétitions sans couverture explicite ne sont pas traitées. Le fournisseur plafonne actuellement fetchSquadPlayers à trois pages par équipe : les données peuvent rester partielles ; disponibilité et saison effectives des qualifs U17 à vérifier avant de promettre un classement complet.
- 98 tests ciblés réussis et ESLint sans erreur en local. Pas de synchronisation de production ni fusion. Le diagnostic de la liste actuelle des Diables reste à faire ; le fournisseur peut renvoyer un effectif courant différent de la liste officielle.

## Audit sélections et classements — 18 novembre 2026

- Le cron national-refresh lance `football.national-team` sur les sélections suivies et autorisées (4 h en fenêtre, 20 h hors fenêtre par défaut). La source `/players/squads` est l'effectif courant du fournisseur : aucune garantie que ce soit la liste officielle d'un rassemblement. Cause exacte de la liste ancienne non vérifiée en production.
- Une réponse effectif vide n'efface plus les convocations existantes et produit un avertissement. Ce garde-fou ne corrige pas une liste fournisseur ancienne ou incomplète.
- `refreshTargets` exclut explicitement les compétitions internationales du passage automatique `football.squads` : leurs lignes player_season_stats et classements peuvent rester périmés. Prévoir un import distinct, borné, reprenable, respectant couverture et plan d'import ; vérifier les saisons API et distinguer l'absence de données de zéro. Les endpoints API top scorers/assists ne couvrent que le top 20 et ne remplacent pas toutes les statistiques.
- Aucune synchronisation de production lancée. 17 tests ciblés et ESLint sans erreur en local. À compléter : diagnostic du cron et source en production, disponibilité par compétition, mise à jour atomique des convocations, plan de tests et suivi admin.

### 04/11/2026 — Lisibilité des compositions sur les fiches match

- Noms sur fond sombre et sur deux lignes au besoin ; terrain mobile plus haut. Le nom complet reste disponible au survol et pour les lecteurs d’écran. Liens et données inchangés.
- Contrôles locaux : ESLint et tests ciblés des compositions. Vérifier visuellement plusieurs formations, noms longs et formats desktop/mobile avant fusion ; les noms les plus longs peuvent rester tronqués sur le terrain, la liste complète reste accessible dans l’onglet compositions.
- Aucun appel API-Football ni synchronisation de production.

### 04/11/2026 — Statut des matchs sur la page Direct

- À la demande de l'utilisateur, la page Direct ne présente plus de pastilles V/N/D ambiguës sous le statut ; les matchs terminés gardent « FIN ». La mise en avant des équipes suivies et les scores colorés restent en place. Le bandeau d'accueil utilise toujours son comportement existant.
- Tests ciblés Direct et accueil : 25 réussis ; lint sans erreur (un avertissement image existant). Aucun appel API-Football ni changement de données.

### 03/11/2026 — Chargements du calendrier, du classement et du direct

- Les pages attendent leurs compétitions et saisons avant d'afficher un état vide ; erreurs et données non publiées restent distinguées. La réponse tardive d'une ancienne compétition ne remplace plus la saison choisie. Le direct attend les compétitions avant d'afficher ses matchs.
- Tests ciblés des états publics et des horaires de vote ; vérifier également les interactions réelles en navigateur après déploiement. Aucun changement des données ni de la synchronisation de production.

### 03/11/2026 — États de vote et coefficient UEFA

- Le onze affiche un état cohérent avec son statut et ses heures d'ouverture et de fermeture, actualisé aux échéances ; les compositions partagées n'annoncent plus à tort un vote fermé. L'ordre par défaut privilégie les votes réellement ouverts puis à venir. Les règles serveur et les données ne changent pas.
- Le coefficient UEFA est une saisie manuelle. Une valeur très élevée ou non numérique est signalée « Valeur à vérifier » au public et dans l'admin, sans insérer une décimale supposée ni modifier les données. La valeur 59450 observée doit être vérifiée et corrigée manuellement d'après une source officielle avant affichage fiable ; l'historique et la date d'actualisation restent à concevoir.
- Aucun appel API-Football, changement de données ou synchronisation de production.

### 03/11/2026 — Carte panoramique des Belges

- La carte utilise un format large sur ordinateur avec cadrages adaptés et une version plus haute sur petit écran. Les destinations principales ou, après sélection, quatre fiches joueurs et l'accès à la liste filtrée sont placés sous la carte. La sélection du Royaume-Uni conserve des liens distincts pour ses nations ; les interactions existantes sont conservées.
- Un test vérifie le cadrage européen par projection. Les captures et essais réels desktop/mobile restent nécessaires avant publication : la preview Vercel ne dispose pas de l'URL Supabase. Aucun appel API-Football ou changement de données.

### 03/11/2026 — Carte des Belges sur ordinateur

- Sur desktop, la carte conserve sa taille et pilote un panneau latéral : sélection sur la carte ou dans le classement, quelques joueurs et liens vers les listes filtrées. Sur mobile, les joueurs sélectionnés restent sous la carte. Les nations britanniques sont regroupées et explicitement indiquées en Royaume-Uni ; accès clavier ajouté aux pays actifs.
- Les données restent celles déjà chargées pour la page ; aucune nouvelle synchronisation ni requête API-Football. Tests ciblés et CI à vérifier ; contrôle visuel réel desktop/mobile nécessaire avant toute fusion.

### 03/11/2026 — Fiches club et notes de match

- La fiche club affiche son identité puis un indicateur pendant le chargement des détails, au lieu de présenter des informations en cours de chargement comme manquantes. Les clubs des matchs sont chargés par lots avec un message explicite en cas d'erreur. L'observation initiale sur l'AC Milan était transitoire : les noms finissent par apparaître.
- Sur la fiche joueur, une note de match nulle ou absente n'est plus affichée 0,0 ; une durée manquante n'est plus assimilée à zéro. Aucune modification des données en base.

### 03/11/2026 — Fins de contrat dans les transferts

- Affichage : rapprochement prudent de la sortie « nom du joueur » et d'une destination unique API-Football dans les 90 jours, pour un même joueur et club d'origine. Si plusieurs dates sont fournies pour cette destination, elles restent à confirmer. Les cas ambigus, les prêts et les lignes manuelles sont préservés.
- Les données en base ne sont ni fusionnées ni supprimées. Les résultats Rits et Verschaeren fournis par l'utilisateur sont couverts par des tests ; cette règle ne résout pas tous les doublons possibles. Pas de synchronisation de production.

### 03/11/2026 — Classement de forme partagé

- Accueil et page Belges utilisent le même chargement et calcul : joueurs à l'étranger, clubs courants, performances de club et cinq matchs au maximum dans les 45 derniers jours. Les statistiques anciennes ou de sélection ne contribuent pas au classement. L'accueil charge ce bloc séparément du reste et indique les erreurs.
- Les choix éditoriaux distincts de joueur mis en avant restent possibles en administration et peuvent produire une différence d'affichage. En l'absence de matchs récents, le joueur en avant peut utiliser ses chiffres de saison avec mention. L'accueil effectue désormais des lectures Supabase supplémentaires : leur coût et la latence restent à mesurer en conditions réelles ; aucun appel API-Football ni synchronisation.
- Branche basée sur la PR #111. Tests locaux complets et build à vérifier dans la CI ; pas de fusion automatique.

### 03/11/2026 — Chargement Belges à l’étranger et transferts

- Signalement utilisateur : page Belges à l’étranger très lente. Deux lots de performances maximum sont désormais lus en parallèle ; la lecture des prochains matchs et celle des matchs des performances s’effectuent aussi en parallèle, sans changer le budget API-Football. L’effet réel et la charge Supabase doivent être mesurés après déploiement : le reste du chargement demeure regroupé, donc aucune amélioration chiffrée garantie.
- Audit affichage transferts Pro League : Rits montre deux départs d’Anderlecht (sans club le 29 juin, Beerschot le 26 août) ; Verschaeren trois (sans club et Sampdoria le 29 juin, Sampdoria le 11 août). Les mouvements bruts et identifiants doivent être examinés avant une règle de rapprochement ; aucune suppression en base.
- Tests ciblés : 15 réussis ; ESLint sans erreur, avertissements existants images. Aucun SQL ni appel API-Football exécuté.

### 02/11/2026 — Bandeau et carte des Belges à l’étranger

- Sur desktop, suppression du portrait agrandi dans le bandeau par défaut : deux prochains matchs connus sont mis en avant, avec liens et joueurs concernés. Le bandeau personnalisé avec image reste pris en charge ; sans matchs, un message neutre s’affiche. À la demande de l’utilisateur, la carte reste bien visible mais perd ses encadrements rectangulaires et son fond carré ; elle est intégrée au fond de page, avec un panneau discret des pays filtrant l’annuaire sur grand écran. Sur mobile, ce classement latéral est masqué.
- Aucun changement de synchronisation, SQL ou données ; aucun appel API-Football. Tests ciblés page : 8 réussis ; ESLint sans erreur, avertissements existants sur images. Vérification visuelle responsive encore nécessaire.

### 02/11/2026 — Performances récentes des Belges : lecture bornée

- PR empilée sur la PR #107 : la migration 0041 ajoute une fonction PostgreSQL SECURITY INVOKER limitée à 80 joueurs suivis et actifs, 5 matchs par joueur et 45 jours, dédoublonnés par match et sans sélections. L’index existant (player_id,match_id) sert au filtrage. Le client découpe les listes par 80 ; si la fonction est absente (PGRST202), repli sur l’ancienne requête de 500 lignes avec mention visible. Les autres erreurs sont remontées.
- Le 02/11/2026, l’utilisateur a exécuté la migration 0041 dans Supabase et a confirmé « success ». L’utilisateur a ensuite confirmé en lecture seule que la fonction et son enregistrement existent tous deux (true, true) ; aucun appel API-Football ou synchronisation n’a été lancé par cette migration. En l’absence de migration, les données restent partielles. Tests réels PostgreSQL PGlite et repli client ; 934 tests locaux réussis sur cet environnement. Les temps d’exécution sur le volume réel et les politiques RLS production restent à vérifier avant généralisation.

### 02/11/2026 — Page Belges à l’étranger : première amélioration

- Accès rapide à l’annuaire, filtres réinitialisables et cohérents, recherche sans accents, noms de pays avec tirets traduits, listes de ligues et profils repliées, compteurs masqués en chargement ou erreur. Les chargements de clubs en erreur ne sont plus silencieux. L’adversaire d’une performance est établi à partir du club de la performance et non du club actuel.
- La sélection « En forme » exige un match enregistré depuis moins de 45 jours et indique le nombre de matchs disponibles ; le Belge du moment précise la période. Les données peuvent rester partielles : la requête actuelle conserve son plafond global de 500 performances triées par date de synchronisation. Ne pas présenter ces classements comme exhaustifs. À traiter séparément : accès équitable et performant aux derniers matchs, dédoublonnage fiable des championnats et exclusion des coupes, refonte visuelle complète et validation mobile.
- Aucun appel API-Football, changement de données, synchronisation ni migration. Trois fichiers de tests ciblés : 20 tests réussis ; ESLint sans erreur, avec avertissements existants sur les images.

### 2026-11-02 — ChatGPT — reprise des entraîneurs après échec

- Diagnostic transmis par l’admin : le 28 octobre plusieurs jobs entraîneurs ont échoué sur le quota API ; l’ancien cron effaçait le lot de reprise et considérait l’échec comme une vérification hebdomadaire. Le cron conserve désormais le dernier lot confirmé et réessaie après 24 h, y compris les anciens états d’erreur. Les autres compétitions restent éligibles pendant l’attente.
- L’API a également renvoyé le 2 novembre un mandat de Leko toujours ouvert à Gand (id 1153), tandis qu’une autre fiche Leko existe à Bruges (id 25726). Le simple rafraîchissement ne garantit pas une correction : identité et mandats doivent être vérifiés ; aucune fiche n’a été fusionnée ou corrigée en production par cette PR. Les dates des autres fiches et les erreurs du 28 octobre ne suffisent pas à attribuer chaque fiche obsolète à ces erreurs.
- Aucun SQL ni appel API lancé par ce changement. La reprise automatique consommera des appels après déploiement ; une correction manuelle protégée et vérifiée peut rester nécessaire si le provider est inexact.

- Le 02/11/2026, l’admin a confirmé dans Supabase trois fiches manuelles protégées : Vítor Bruno (Anderlecht), Rik De Mil (La Gantoise) et Mario Kohnen (Charleroi), établies après vérification sur les sites des clubs. Les fiches API précédentes restent en base. Les synchronisations ignorent ces trois clubs tant que la protection est active : suivre et modifier manuellement ces affectations en cas de changement.

# BELFOOT — Passation technique

## 02/11/2026 — Statistiques de match

- PR #104 : lignes plus compactes, chiffres et libellés plus lisibles, barres centrées cyan/rose et équipes identifiées. Les données manquantes restent distinctes des zéros. Rendu mobile et desktop à vérifier ; voir la PR pour la CI et le déploiement.
- L'utilisateur signale plusieurs entraîneurs périmés en Pro League : Leko à Gand et Hasi à Anderlecht. Audit global à poursuivre ; pas de modification de données sur la base de ces seuls exemples.

## 02/11/2026 — Collision de synchronisations d'historiques

- Capture utilisateur : pipeline `jpl-history` en erreur « Ce job est déjà en cours pour cette sélection » à 1348/1545 appels ; carte cron 76/634 et quota observé environ 5923. État au moment de la capture, à recontrôler. Deux autres pipelines en erreur de budget insuffisant sont indépendants ; ne pas les relancer sans diagnostic.
- Cause dans le code : l'index de job actif empêche bien les exécutions concurrentes mais une collision retourne une erreur ordinaire, interrompant le pipeline. PR proposée : code d'erreur typé et pause de 2 minutes pour division-history, avec plafond de 5 collisions consécutives et maintien du budget ; tests ciblés 84/84. Ne pas désactiver les verrous, ne pas créer de pipeline doublon ; vérifier avant reprise la cible, le budget restant et les tâches actives.
- L'utilisateur souhaite des statistiques de match plus compactes et lisibles, inspirées de sa capture API-Football, sans copie ; Leko à Gand reste à diagnostiquer. PR #99 de compteur global encore en attente.

## 02/11/2026 — Match Center

- PR #102 : compositions et statistiques du direct actualisées via notifications et repli périodique, actualisation manuelle étendue, affichage prudent des données manquantes et événements sans équipe centrés. Vérifier en conditions réelles la couverture Realtime et la charge ; aucun appel API-Football depuis le navigateur. Voir la PR pour les vérifications et l'état du déploiement.
- L'utilisateur souhaite ensuite une refonte visuelle de la fiche match et des couleurs ; cette PR ne la réalise pas.

## 02/11/2026 — Fiche club

- PR #101 : logo du club en filigrane, aperçu de saison conditionné aux sections administrables (classement calculé, effectif et année, prochain match programmé) ; test visuel à effectuer, CI et déploiement à consulter sur la PR.
- L'utilisateur signale I. Leko à Gand ; une ancienne fiche API distincte (1153) reste liée à Gand alors qu'une autre est liée à Bruges. Recherche « De Mil » sans résultat selon l'utilisateur ; la synchronisation club n'a pas corrigé l'affichage. Rechercher la cause fournisseur et les journaux avant modification des données.

## 02/11/2026 — Présentation des fiches joueurs

- PR de présentation : navigation Vue d'ensemble / Statistiques / Parcours / Matchs ; portrait mobile légèrement plus compact. Elle inclut le correctif de la PR #97 : exclusion des matchs amicaux et doublons du résumé et indication de la saison. Aucun changement de synchronisation ou de données.
- Tests ciblés 25/25 ; vérification visuelle mobile et ordinateur toujours nécessaire (aperçu local `sites-preview` incompatible avec l'option `--host` de Next.js). Voir PR pour CI et déploiement.
- Historiques : l'utilisateur a repris le lot avec 1 000 appels additionnels et a observé 22/634 ; la PR #99 corrige le compteur partiel, son résultat en production reste à vérifier. La PR #98 est fusionnée et déployée (`36a793e`).
- Diego Moreira apparaît désormais parmi les Belges à l'étranger selon l'utilisateur ; sa double nationalité belge et portugaise reste à contrôler sur sa fiche.

## 02/11/2026 — Timeout du rattrapage des historiques

- L'utilisateur a observé 37/634 joueurs vérifiés, puis `FUNCTION_INVOCATION_TIMEOUT` sur le pipeline manuel Pro League à budget 500. L'état exact du pipeline et la réconciliation effective en production ne sont pas encore vérifiés. Le progrès durable par saison et les compteurs d'appels sont conçus pour permettre la reprise ; ne pas présumer que la dernière étape interrompue est terminée ni créer un doublon de pipeline.
- Correctif proposé sur une PR séparée : chaque invocation du pipeline division-history a une échéance mesurée dès l'entrée de la route (25 s), 3 appels maximum par lot, délai fournisseur 6 s ; budget global conservé. Lot sans progrès faute de temps : reprise différée pour éviter une boucle rapide. Les délais DB et fournisseur peuvent encore dépasser les marges ; validation en production nécessaire après accord. Tests ciblés 23/23.
- PR #97 de fiche joueur reste distincte. L'utilisateur a confirmé que Diego Moreira apparaît désormais parmi les Belges à l'étranger ; il précise aussi que Diego a les nationalités belge et portugaise (mise à jour de sa fiche non confirmée).

## 02/11/2026 — Diego Moreira

- Diagnostic en base communiqué par l'utilisateur : `D. Moreira` (API 335056) actif et suivi, nationalité Portugal, sélection Belgique, club AC Milan ; naissance absente. L'annuaire écartait les joueurs sans nationalité/naissance/suivi binational belge AVANT de consulter leur sélection, et `belgianWatchStatus` rejetait également ces joueurs avant d'examiner l'équipe nationale.
- PR dédiée : la sélection belge explicite est reconnue comme lien suffisant, sans réécrire la nationalité ; annuaire et accueil chargent la sélection avant le filtre. Tests ciblés 23 réussis, ESLint ciblé sans erreur. Statut de la PR et CI à vérifier sur GitHub ; aucun changement de données et aucune synchronisation lancée pour ce diagnostic.
- Suivi historiques : PR #94 fusionnée et en production, migration et cron installés et confirmés ; premier passage manuel 5 étapes / 5 appels, 0/634 joueurs complets, quota 7360. Le résultat du lot de rattrapage demandé de 500 appels reste à confirmer.
- Freddie Potts : PR #95 fusionnée et déployée (`2fa46bb`) ; le propriétaire a rattaché West Ham U21 à West Ham. Vérification visuelle du doublon restant à confirmer.

## 02/11/2026 — Historiques et transferts

- PR #94 fusionnée (`137bb0b`), production Vercel READY ; migration 0040 confirmée et contrôlée par l'utilisateur. Cron `belfoot-jpl-history` installé et actif, réglage activé. Premier passage manuel : 5 étapes, 5 appels, quota 7360, 0/634 joueurs entièrement vérifiés ; rattrapage manuel 500 appels lancé ou en cours, résultat à confirmer.
- Freddie Potts : 3 lignes API pour la même arrivée à Bruges les 2–3 août 2026, départ West Ham ou West Ham U21. Le propriétaire a renseigné et confirmé dans Supabase le lien `parent_club_id` West Ham U21 → West Ham le 02/11/2026 ; aucun transfert ni joueur n'a été supprimé ou déplacé. Correctif d'affichage proposé dans la PR dédiée : seuls les liens parent explicites servent au regroupement ; aucun transfert supprimé.

## Historiques automatiques Pro League — PR #94 en brouillon (02/11/2026)

- Branche `feat/automated-player-history`, PR https://github.com/Max7800/Belfoot/pull/94 ; base `main` `c518d048`, code vérifié sur `cee7bab`. CI GitHub réussie : 926 tests, lint sans erreur (121 avertissements), build réussi avec Supabase fictif. Recontrôler les vérifications sur le dernier commit avant toute fusion.
- Aperçu Vercel du commit `cee7bab` : compilation réussie puis échec lors de la préparation de `/sitemap.xml` : `supabaseUrl is required` ; `NEXT_PUBLIC_SUPABASE_URL` absente pendant ce build Preview. Cela ne vérifie pas l'environnement Production ni le fonctionnement en conditions réelles. L'utilisateur accepte de ne pas bloquer l'avancement sur l'aperçu visuel.
- Le déploiement Preview utilise Node 26 malgré le réglage Vercel 24, à cause de `engines.node >=20.9.0` dans `package.json` ; vérifier la compatibilité de l'environnement de production avant mise en service.

- Périmètre : joueurs de la Pro League API-Football 144 de la saison publique, toutes nationalités, y compris les joueurs transférés pendant la saison. Les affectations `player_team_seasons` sont dédupliquées ; effectifs absents, fiches sans identifiant et clubs incomplets restent signalés.
- Parcours en club puis cinq saisons précédant la saison courante, toutes compétitions fournies par le fournisseur. Les données absentes de l'API ne sont pas inventées. Les affectations existantes et verrouillées sont préservées. L'import d'effectif conserve les joueurs transférés sans leur réattribuer leur ancien club courant.
- `0040_player_history_work` : état indépendant par joueur et saison (saison 0 = parcours), succès existants repris depuis les marqueurs valides, prise atomique par jeton, bail de 5 minutes et nouvelle tentative différée de 2 h après erreur. Les pipelines Belges et Pro League utilisent le même état. Les mutations de marqueurs sont fusionnées côté base sans réécrire tout `players.ext`.
- Un cron distinct `/api/cron/jpl-history` exécute au maximum 5 appels d'historique par heure. Une vérification hebdomadaire de l'effectif traite un club par passage, avec au plus 4 appels supplémentaires et reprise par index. L'automatisation est désactivée par défaut ; le panneau Synchronisations affiche l'état et permet son activation explicite. Ce même réglage active aussi l'élargissement automatique aux cinq saisons des Belges à l'étranger. Le pipeline manuel `jpl-history` conserve budget, préflight et reprise. « Vérifié » signifie que l'API a répondu pour les étapes, y compris lorsqu'elle ne fournit pas de statistiques.
- **Migration `0040`** : exécutée manuellement dans Supabase par l'utilisateur, qui a confirmé son succès le 02/11/2026 ; statut rapporté par l'utilisateur, non vérifié directement en base. Aucun lancement de synchronisation ni installation du cron n'a été réalisé dans cette session. Vérifier la cible et la CI, puis obtenir l'accord explicite avant fusion ; installer séparément `supabase/jpl_history_cron_setup.sql` et activer l'automatisation seulement après accord pour la synchronisation. Contrôler la couverture et le quota avant le premier passage.
- Diego Moreira, le doublon Freddie Potts et les améliorations visuelles des fiches restent des chantiers séparés.

## Roadmap des synchronisations — 8 PR (audit du 12/10/2026, Claude)

Audit complet des synchronisations (lecture seule) puis plan validé avec l'utilisateur : **une seule PR à la fois, feu vert explicite à chaque étape**. Les boutons de synchronisation contextuels (fiches compétition, club, joueur) sont conservés ; le futur panneau central les complète sans les remplacer.

1. **Collisions de compétitions — TERMINÉE** (PR #9, merge `e73e485`, déployée en production le 12/10). `ensureCompetitions` lève `CompetitionCollisionError` (slug ou identifiant ambigu) au lieu d'ignorer l'erreur d'unicité ; `syncNationalTeam` s'arrête avant toute écriture ; `runJob` enregistre `params.error_code` ; le cron `national-refresh` ne relance plus une sélection en collision avant l'intervalle normal (4 h en rassemblement, 20 h sinon). Aucune migration. Vérification de production avant fusion : 0 collision.
2. **Pipelines abandonnés ou bloqués — TERMINÉE** (PR #10, merge `2369129`, déployée en production le 13/10). Complément **PR 2b** (branche `fix/lease-lost-propagation`) : la perte de bail n'est plus avalée par les appels facultatifs. Voir ci-dessous.
3. **Périmètre explicite des jobs — TERMINÉE** (PR #12, merge `78f7d53`, déployée en production le 13/10). Chaque job déclare ses périmètres dans `JOB_CATALOG` (`scopes` : `competition`, `national`, `live`, `none`, `global`) ; `lib/jobScope.js` (`resolveJobScope`) les valide dans `runJob` AVANT le préflight : un job ciblé sans identifiant est refusé sans lecture, sans écriture ni appel API. Le périmètre `global` n'est accepté que pour un pipeline déclaré `globalScope` (découverte « monde ») ; le préflight ignore désormais tout `globalScope` envoyé par le client. Défense en profondeur : les jobs `sync`, `squads`, `events`, `coaches`, `track-belgians`, `transfers`, `player-careers`, `lineups` et `discover-belgians` refusent eux-mêmes l'absence de compétition (`requireCompetitionId`) au lieu de tout parcourir ; `live-sync` sans compétition reste limité aux compétitions `live_enabled`. Le verrou `job_runs.target_key` suit le périmètre (`team:<id>` pour une sélection même si une compétition est sélectionnée dans l'admin ; `live`, `none`, `global` au lieu de `all`). Aucune migration.
4. **Carte « Prochaine journée » — TERMINÉE** (PR #13, merge `a0bd72b`, déployée en production le 13/10). Règle unique `lib/matchdays.js` (`nextMatchday`, `upcomingMatches`, `isSeasonOver`), harmonisée avec `isMatchOver` (même délai de 3 h). Une journée est **entamée** dès qu’un de ses matchs est joué, en direct, interrompu ou que son coup d’envoi est passé ; la carte montre alors la journée **complète** suivante (matchs reportés compris, triés par date), le reliquat restant visible dans la carte des résultats. La prochaine journée est la première, **par date**, sans aucun match entamé et avec au moins un match à venir. Ne retiennent jamais la carte : match reporté sans date (`PST`), annulé, abandonné, acté (`CANC`, `ABD`, `AWD`, `WO`), direct bloqué ou match programmé jamais mis à jour au-delà de 3 h après son coup d’envoi. Sans journée numérotée (coupes) ou après la dernière journée : les 10 prochains matchs réellement à venir. « Saison terminée » = chaque match joué (`isMatchOver`) ou annulé, et non plus seulement `status = finished`. Affichage uniquement : aucune synchronisation, aucune migration.
5. **U21 (ligue 850) — code TERMINÉ** (PR #14, merge `bf52c1e`, déployée en production le 14/10) ; préparation de l'import TERMINÉE (PR #15, merge `6c76d01`, 16/10) ; affichage des groupes réels TERMINÉ (PR #16, merge `858fdd4`) ; opérations U21 de production TERMINÉES le 18/10 (journal ci-dessous). Objectifs : tous les matchs de la compétition, classements officiels des groupes, une saison par campagne (aucune saison artificielle), pas de tableau à élimination injustifié. Code d'abord ; imports et réparations de production séparés, sur autorisation. Voir « PR 5 » ci-dessous.
6. **Identité des joueurs et « Synchroniser ce club » — identité TERMINÉE** (PR #24, merge `8e90b90`) ; **« Synchroniser ce club » TERMINÉE** (PR #25, merge `4761354`, voir « PR 6b ») : noms et photos corrigés à la main protégés (`ext.editorial_fields`) ; compétitions homonymes distinguées sans renommage ; action ciblée sur un club (effectif, entraîneur, matchs de la saison choisie).
7. **Façade commune et panneau central** — **panneau en lecture seule TERMINÉ** (PR #26, merge `8ecc122`, voir « PR 7a ») ; **correctif statistiques TERMINÉ** (PR #27, merge `87869bf`, premiers lots vérifiés en production le 25/10 à 20:00 UTC) ; **façade TERMINÉE** (PR #28, merge `c59fa20`, voir « PR 7b »).
8. **Garde-fous d'administration — TERMINÉE** (PR #29, merge `d7dd058`, voir « PR 8 ») : modifications de `external_id`, suppressions de compétitions et écritures concurrentes de `site_settings` confirmées et auditées.

### Audit visiteur (26/10) — lectures publiques complètes (PR A)

- **Constat** : Supabase plafonne chaque lecture à 1 000 lignes sans erreur. Pages de compétition : stats de saison lues à 1 000 sur 1 723 (C1) / 1 754 (C4) / 1 180 (Ligue des nations) ; performances par match lues par paquets de 150 matchs, chaque paquet tronqué (jusqu'à 4 100 lignes, Pro League comprise) ; affectations des coupes d'Europe 1 000 sur 2 504 (C1) / 2 375 (C3) / 4 853 (C4) (« 1000 joueurs ») ; portail des compétitions : type deviné sur 1 000 matchs seulement ; fiche club « Belgium » : 1 513 joueurs.
- **Correctif** : `lib/readAll.js` (pages de 1 000 = plafond Supabase par défaut, ordre stable par `id`, même forme `{ data, error }`, plafond de sécurité 50 000) appliqué aux lectures à risque : page compétition, portail, fiche club, Diables, transferts de compétition, lecteurs par paquets (`lib/publicFootballData.js`), vote de la semaine. Un test parcourt les pages publiques : toute lecture de `player_team_seasons` / `player_season_stats` / `match_player_stats` passe par `readAll` ou est bornée (une entité, une limite).
- Si le plafond Supabase (« Max rows ») est un jour modifié, ajuster `READ_PAGE_SIZE`.
- **Suivi après la PR #37** : la page Ligue des champions (désormais ~35 lectures complètes) a affiché par intermittence « canceling statement due to statement timeout » (délai d'exécution de la base dépassé, surtout quand le cron écrit), et toute la saison tombait à zéro. Correctif : `readAll` réessaie une page en dépassement de délai (PostgreSQL 57014, 2 nouveaux essais avec pause croissante) ; lecteurs par paquets via `readChunks` (au plus 3 paquets en vol au lieu d'une rafale de 17). Test de charge (3 navigateurs simultanés, aperçu local branché sur la production) : dépassements de délai rencontrés puis absorbés, 2 504 joueurs affichés à chaque chargement.
- Vérifié sur aperçu local branché en lecture seule sur la production : C1 2 504 joueurs, C3 2 375, C4 4 853 (au lieu de 1 000). Tests : `tests/football/publicReads.test.js` (6 ; 3 échouent sur l'ancien code).
- Suite de l'audit : règles d'affichage (club actuel ≠ sélection, un seul « ACTUEL », français), nettoyage SQL (club_id → sélection 1 513, pays « World » 1 718, affectations, doublons de transferts, 36 noms mal encodés), enrichissements des pages club et joueur.

### Titres, aperçus de partage et adresse du site (26/10)

- **Constat** : toutes les pages s'appelaient « Belfoot » (pages rendues côté navigateur, sans métadonnées) ; `robots.txt` et le sitemap annonçaient le domaine factice « a-definir.be » (`siteConfig.domain`), et les canoniques des pages légales aussi ; titres des pages légales en double (« … · Belfoot · Belfoot »).
- **Adresse** : une seule source, `lib/siteUrl.js` — `SITE_URL` (facultatif) → `VERCEL_PROJECT_PRODUCTION_URL` (adresse de production du projet, fournie par Vercel) → `VERCEL_URL` → local. Aucun domaine écrit en dur (test). `siteConfig.domain` = null.
- **Indexation FERMÉE** tant que le site n'a pas son domaine (décision utilisateur, 26/10) : `siteConfig.seo.indexable = false` → `noindex, nofollow` sur toutes les pages, `robots.txt` sans sitemap (exploration permise pour que les robots lisent la consigne). Compétition masquée : toujours `noindex`.
- **Métadonnées par page** (layouts serveur, lecture publique `lib/publicServerClient.js`, repli générique en cas d'erreur) : joueur (« J. Mokio — Ajax », poste · club · nationalités en français, photo), club (pays, logo), compétition (nom + saison par défaut, bannière), match (« Gent 2-1 Club Brugge » ou « Gent – Club Brugge », compétition, date). Sections (Compétitions, Diables Rouges, Belges à l'étranger, Classements, Direct, 11 de la semaine, Le Noyau, Recherche, Proposer, Matchs) : `sectionMetadata` — titre et modèle « … · Belfoot » transmis aux sous-pages, sans canonique (une sous-page ne se déclare pas doublon).
- **Le jour du domaine** (aucune ligne de code à changer pour l'adresse) : 1) brancher le domaine dans Vercel comme domaine de production (l'adresse suit automatiquement) ; 2) `config/site.js` : `seo.indexable: true` ; 3) Supabase → Authentication → URL Configuration : Site URL + redirections vers le domaine ; 4) rediriger l'ancienne adresse .vercel.app vers le domaine (301, réglage Vercel) ; 5) Google Search Console : déclarer le domaine et soumettre `/sitemap.xml`.
- Vérifié sur un aperçu local branché en lecture seule sur la production. Tests : `tests/football/seoMetadata.test.js` (13) ; mutations 10/10.

### Recherche : compétitions (26/10)

- La recherche publique ne trouvait que les actualités, clubs et joueurs (« pro league » : aucun résultat). Nouveau type **Compétitions** (`modules/football/search.js`, `matchingCompetitions`) : compétitions VISIBLES seulement, sans accents (`lib/textMatch.js`, partagé avec les préférences d'affichage de l'admin), sur le nom, le titre du bandeau et le slug (« jupiler » → Pro League) ; portée en sous-titre ; lien par `competitionHref` (homonymes gérés comme partout) ; au plus 10, les masquées ne prennent jamais la place des visibles.
- Vérifié sur les 74 fiches de production (lecture seule) : « pro league » → Challenger Pro League + Pro League (pas la Pro League saoudienne masquée), « conference » → Conférence League, « u21 », « nations » trouvés.
- Tests : `tests/football/competitionSearch.test.js` (8) ; mutations 9/9.

### Renouvellement des campagnes privé par les statistiques (26/10) — PR #33, merge `f3cdbad`

- Constat (lecture seule en production, 26/10 ~15:00 UTC) : aucun renouvellement depuis le 25/10 17:00 alors que les 10 compétitions étaient dues. Depuis la PR #27, le passage statistiques avance des lots à chaque passage (≈ 10–30 s ; C4 135/165, C3 51/76 clubs) avant le renouvellement, qui ne démarre que dans les 12 premières secondes : il n'était plus jamais lancé — y compris pour les compétitions surveillées (PR #32).
- Correctif : renouvellement placé après les résultats et AVANT les statistiques (1 appel le plus souvent) ; les statistiques reprennent leur lot au passage suivant.
- Test : `tests/jobs/campaignRollover.test.js` « des lots de statistiques longs ne privent plus le renouvellement » (échoue avec l'ancien ordre).

### Contrôle qualité du site public (26/10) — PR #34, merge `d943edf`

- Navigation réelle de la production (Edge sans interface, lecture seule, scratchpad `crawl/`) : 26 pages publiques en ordinateur et mobile (390 px) — aucune erreur JavaScript, aucun texte « undefined / NaN / [object Object] / Invalid Date », recherche joueurs et clubs fonctionnelle.
- Corrigés :
  - **Jargon d'administration visible par les visiteurs** (≈ 20 textes : « job plafonné », « migration SQL 0027 », « après la synchronisation », « à compléter dans l'administration », « Import en préparation »…) → textes neutres ; l'indication technique reste visible pour un administrateur connecté via `components/AdminHint.js`.
  - **Page de match** : textes vides selon l'état (à venir / en direct / terminé) ; date du coup d'envoi plus affichée deux fois pour un match à venir.
  - **Page Diables Rouges, mobile** : débordement horizontal de 15 px (4 tuiles « Classement FIFA ») → tuiles 2 × 2 sous 640 px et colonnes `min-w-0` (mesuré 405 → 390 px).
  - **Console** : directive CSP `upgrade-insecure-requests` retirée de la politique Report-Only (ignorée et signalée en erreur sur chaque page ; HSTS impose déjà le HTTPS).
  - **Icône d'onglet** : `app/icon.svg` provisoire (`/favicon.ico` répondait 404) — à remplacer par le logo officiel.
  - **Carte du monde des Belges** : pays tous noirs, sans couleur ni survol depuis sa création — composant écrit pour l'API de react-simple-maps 3 (`style={{ default, hover, pressed }}`) alors que le projet utilise la v5 (attributs SVG ordinaires) ; couleurs en attributs `fill`/`stroke`, survol et clic en CSS (`.bf-geo`). Vérifié sur un aperçu local branché en lecture seule sur la production (clé publique).
  - **Libellés « inconnu »** : « À renseigner », « Championnat à renseigner », « Club à renseigner » → « Pays / Championnat / Club non précisé », constantes partagées (`lib/belgiansAbroad.js`) — la carte ignore exactement le pays inconnu affiché ; en-tête de compétition : pays en français (`frenchNationName`, « Belgium » → « Belgique »).
- Constats laissés à l'administrateur : titre de la page Diables saisi dans l'admin « RED DEVIL'S » (le défaut du code est « Les Diables Rouges ») ; compétitions non cherchables → corrigé (« Recherche : compétitions » ci-dessus) ; aucune violation CSP relevée en Report-Only, passage en mode bloquant envisageable.
- Tests : `tests/football/publicPolish.test.js` (10 ; 6 échouent sur l'ancien code).

### Compétitions surveillées (26/10)

- Besoin : les prochaines échéances (qualifications Euro 2028 [960], phase finale Euro U21 2027 [38], qualifications Coupe du monde 2030 [32], Euro 2028 [4]) sont des fiches masquées jamais importées ; le renouvellement automatique (PR #23) ne traitait que les compétitions visibles déjà importées en entier.
- Case **« Surveiller »** par compétition dans le Plan d'import (`config.watch`, active seulement si « Autoriser ») : le passage 3 du cron `competition-refresh` vérifie aussi les compétitions surveillées (même masquées, même sans saison publiée), 1 appel par jour ; nouvelle campagne → plan, import « Archive résultats », contrôles, **prête en restant masquée**. Publication = geste de l'administrateur (rendre visible, puis activer depuis « Saisons »). Conseil : niveau « Archive résultats » pour les saisons d'une compétition surveillée (sinon les contrôles exigent compositions et statistiques).
- **Défaut corrigé (PR #23)** : un import complet sans aucun match marquait la campagne « importée en entier » ; une saison annoncée par l'API avant son calendrier n'était alors plus jamais réessayée. Une campagne n'est désormais « à jour » qu'avec au moins un match ; sinon statut « en attente » et nouvel essai toutes les 72 h (`WAITING_RETRY_HOURS`).
- **Défaut corrigé** : `hydrateCompetitionConfig` effaçait `auto_rollover: false` (et tout réglage inconnu) à chaque enregistrement du plan depuis le panneau ; `watch` et `auto_rollover` sont conservés.
- Résultat structuré du job (`meta.status` : ineligible, no-campaign, up-to-date, not-prepared, waiting, incomplete, ready), transmis par `runJob` (`meta`) et enregistré dans `football_campaign_rollover_state`. Le cron garde le passage de renouvellement même sans compétition visible à rafraîchir si des compétitions sont surveillées.
- Vue d'ensemble : section « Compétitions surveillées » ; alertes « PRÊTE, compétition non publiée — à publier », « calendrier pas encore publié », « contrôles incomplets », « surveillée mais non autorisée ».
- Tests : `tests/jobs/competitionWatch.test.js` (18), `tests/jobs/campaignRollover.test.js` (24, dont le scénario « importée vide puis calendrier publié ») ; mutations 16/16.

### Pages Synchronisation réorganisées (26/10)

- L'ancienne page « Plan d'import » empilait plan, audit des doublons, entretien des données et activation des saisons (outil de reliaison introuvable sous 70 compétitions dépliées). Elle devient trois pages du menu Synchronisation, sans changement de comportement :
  - **Plan d'import** (`ImportPlanPanel`) : saisons et budget, compétitions et sélections autorisées, ordre quotidien ;
  - **Saisons (activation)** (`SeasonActivationPanel`, clé `season-activation`) : contrôles et activation publique ;
  - **Entretien des données** (`DataMaintenancePanel`, clé `data-maintenance`) : reliaison sans appel API, audit des doublons, inventaire et archivage d'une saison.
- Affichage (préférences de ce navigateur, `lib/adminViewPrefs.js`, jamais écrites dans le plan) : catégories et pays repliables (état mémorisé, Belgique ouverte par défaut), recherche sans accents, « Autorisées seulement », « À traiter seulement », bouton **masquer** sur chaque compétition / sélection (partagé entre Plan et Saisons) avec « Afficher les masquées (N) » ; les masquées encore autorisées sont signalées (elles restent importées).
- Corrigés : compétitions chargées sans `ext` (la catégorie « Étranger » rangeait tout sous « Autre pays ») ; un changement de saison dans l'archivage (choix ou filtre) efface désormais rapport et simulation, pour qu'un archivage ne vise jamais une autre saison que celle analysée.
- Textes « à activer depuis le plan d'import » → « depuis la page Saisons » (vue d'ensemble, renouvellement de campagne).
- Tests : `tests/admin/importPlanSplit.test.js` (13 : chaque action une seule fois et à sa place, confirmations conservées, JSX valide, préférences robustes) ; mutations 12/12.

### PR 8 — garde-fous d'administration (25/10)

**Écritures concurrentes de `site_settings`** (`lib/siteSettings.js`)
- Constat : 14 écrivains (11 panneaux, route des tuiles, cron `competition-refresh` à chaque réussite, job de renouvellement) lisaient tout le JSON puis réécrivaient tout. Une écriture intercalée était perdue sans bruit (ex. plan d'import enregistré pendant un passage du cron, ou complété par le renouvellement pendant qu'un formulaire est ouvert). Deux panneaux (« Textes », « Fiche club — sections ») ignoraient en plus les erreurs.
- `updateSiteSettings(db, patch, { expected })` : révision `_rev` dans le JSON, UPDATE conditionné par la révision lue (`data->>_rev`, IS NULL au premier passage), relecture et réapplication en cas de course (8 tentatives, pause aléatoire croissante) ; chaque écrivain ne remplace que SES clés. `patch` peut être une fonction rappelée sur les données relues (`null` = ne rien écrire). `expected` : refus explicite (`SettingsConflictError`) si la clé a changé depuis l'ouverture du formulaire — plan d'import et stratégie du direct. Statistiques par compétition : fusion par compétition.
- Plus aucun écrivain direct hors `lib/siteSettings.js` (test qui parcourt app/, components/, lib/, modules/).
- **SQL manuel** sur `site_settings` : incrémenter aussi `_rev` : `data = jsonb_set(data || '{...}', '{_rev}', to_jsonb(coalesce((data->>'_rev')::int, 0) + 1))`.
- Validé sur un banc RÉEL (PostgreSQL 17.10 embarqué + PostgREST 14.18 et 13.0.8 officiels, SHA-256 vérifiés, scratchpad `realpg/settings-bench.mjs`) : 7/7 — premier passage IS NULL, révision périmée refusée, 20 écrivains simultanés sans perte, PATCH en attente de verrou réévalué après commit concurrent, réapplication après course, refus de conflit sur la même clé ; témoin : l'ancien schéma ne conserve que 1 écriture sur 20.

**Suppressions et identité fournisseur** (`lib/adminGuards.js`, EntityManager)
- Constats : suppression = `confirm("Supprimer ?")` pour toute table, erreur ignorée (un club joué en match n'est pas supprimable — clé sans ON DELETE — mais l'admin croyait l'avoir supprimé), rien journalisé ; `provider` / `external_id` d'une compétition modifiables sans avertissement (incident 666).
- `DELETE_IMPACT` : toutes les clés étrangères vers compétitions, saisons et clubs avec leur règle ON DELETE (relevé des migrations ; un test relit les migrations et échoue si une nouvelle clé n'y figure pas). Avant suppression : comptes réels par table, blocage annoncé (club joué en match), sinon conséquences chiffrées et **nom exact à taper** ; suppression vérifiée (erreur, 0 ligne) ; **copie de la ligne supprimée et impact dans `audit_log`** (`<table>.delete`). Autres tables : confirmation simple, mais vérification et journal aussi.
- Compétitions : `identityFields: ["provider", "external_id"]` ; valeur de référence relue en base, changement confirmé en tapant le nom, journalisé (`competitions.identity.update`, avant → après).
- Tests : `tests/admin/siteSettings.test.js` (12), `tests/jobs/settingsConcurrency.test.js` (1, échoue avec l'ancien cron), `tests/admin/adminGuards.test.js` (15) ; mutations 20/20 (1 code mort supprimé).

### PR 7b — façade commune des lancements (25/10)

- `lib/adminJobs.js` : `adminRequest` (session, JSON, erreurs en texte brut des routes admin conservées mot pour mot), `preflightSummary` (texte détaillé du panneau Jobs), `confirmationText` (texte court des fiches), `launchJob` (préflight → blocages → confirmation → lancement, toujours dans cet ordre ; confirmation obligatoire ou `null` explicite pour un lot déjà confirmé).
- Branchés : « Synchroniser ce club » et carrières (fiche club), carrière (fiche joueur), bouton « Sync » (page compétition), panneau Jobs (job, pipeline, préflight). Plus aucun `fetch` direct vers `run-job`, `job-preflight` ou `run-pipeline` dans l'interface.
- Corrigés au passage : le bouton « Sync » de la page compétition lançait `football.sync` **sans préflight ni confirmation** et sur `competition.ext.season` → désormais la saison affichée (repli sur `ext.season` si aucune saison publiée) ; les fiches club et joueur perdaient le vrai message d'erreur du préflight (réponse texte lue comme JSON → « Préflight impossible »).
- Le contrôle reste serveur : `runJob` refait le préflight et trace chaque exécution dans `job_runs`.
- Tests : `tests/admin/adminJobs.test.js` (15), 14/14 mutations.

### PR 7a-bis — statistiques joueurs du cron débloquées (25/10)

- **Constat** (contrôle de cohérence après PR 7a, lecture seule en production) : `football_competition_stats_state` vide et `player_season_stats.synced_at` figé au 4–6/10 pour toutes les compétitions de clubs (Pro League, Challenger, C1, C3, C4 ; Croky Cup jamais), malgré des matchs joués jusqu'au 25/10.
- **Cause** : le passage « statistiques » du cron envoie `football.squads` par lot (`clubBatchSize` 3, budget 12), mais le préflight estimait l'effectif complet restant (Pro League 18 × 4 = 72, C4 165 × 4 = 660) et refusait chaque lot avant tout appel et sans ligne `job_runs`. Les tests du cron simulaient `runJob` et ne voyaient pas le refus. Vérifié avec le vrai préflight sur la production (lecture seule) avant et après correctif.
- **Correctif** : `lib/jobPreflight.js` estime seulement le lot (`clubBatchSize`, borné aux clubs restants) pour `football.squads` et `football.coaches` ; sans lot, comportement inchangé. Le cron borne `stats_per_call` ≥ `stats_club_batch` × 4.
- **Panneau** : une saison « prête » non par défaut n'est « à activer » que si elle est plus récente que la saison par défaut (une saison `ready` est déjà consultable : archive) ; nouvelle alerte « statistiques joueurs jamais rafraîchies / non rafraîchies depuis N jours » (> 7 jours, hors lot en cours).
- **Coût API attendu** : premier tour complet ≈ 403 clubs (C4 165, C1 81, C3 76, Croky 48, Pro League 18, Challenger 15) × 2–4 appels, au plus 2 lots de 12 appels par passage (≤ ~1 700 appels/jour), puis un tour après chaque nouveau match terminé. Réglages `football_competition_refresh` (`max_stats_per_tick`, `stats_club_batch`, `stats_per_call`) pour ralentir.
- Tests : `tests/jobs/statsBatchPreflight.test.js` (7, échouent sans correctif : 4/7), `tests/admin/syncOverview.test.js` (13).

### PR 7a — vue d'ensemble des synchronisations, lecture seule (25/10)

- Panneau admin **Synchronisation → « Vue d'ensemble (lecture seule) »** (`sync-overview`, `components/admin/SyncOverviewPanel.js`) ; il remplace l'entrée vide « Erreurs de synchronisation » (`sync-errors`, sans panneau).
- `lib/syncOverview.js` : `loadSyncOverviewData` (lectures seules : compétitions, saisons, `site_settings`, 300 derniers `job_runs`, sélections suivies) et `buildSyncOverview`.
- Mêmes règles que les crons : saison rafraîchie = `refreshSeasonFor` ; autorisation = `assertImportTargetAllowed` appelée telle quelle sur les réglages déjà lus (`football.sync`, `football.squads` pour les statistiques des clubs, `football.national-team` pour les sélections) ; `refresh_idle_hours` borné 6–72 h.
- Par compétition visible : saison, dernier rafraîchissement, état (à jour / en retard au-delà du repos + 6 h / non autorisée / aucune saison publiée), statistiques, dernier renouvellement de campagne, nouvelles saisons « prêtes » à activer (voir PR 7a-bis). Par sélection suivie : dernière synchro et état.
- Jobs des 24 h : nombre, appels API, erreurs et coupures (15 dernières), dernier quota connu. Alertes : retards, saisons non autorisées, saisons à activer, renouvellement en échec, ≥ 3 échecs identiques en 24 h, quota < 1000.
- Aucune écriture, aucun job, aucun `fetch` : vérifié par les tests (`tests/admin/syncOverview.test.js`).

### PR 6b — « Synchroniser ce club » (25/10)

- Job `football.club-sync` (`modules/football/jobs/clubSync.js`) : pour un club et une saison de sa compétition de référence, matchs de la compétition (synchro complète, ~4 appels : classement cohérent), effectif du club (≤ 4 appels) et entraîneur du club (1 appel) — jusqu'à 9 appels.
- `syncSquads` et `syncCoaches` acceptent `onlyClubId` : un seul club, message explicite s'il ne joue pas la saison dans la compétition.
- Refus avant tout appel : club manquant ou introuvable, club non relié au fournisseur de la compétition, sélection nationale (« Synchroniser une sélection »). Plan d'import : niveau « Archive enrichie » au moins exigé (comme les effectifs).
- Fiche club (administrateur) : bouton **« Synchroniser ce club »** avec préflight et confirmation (coût estimé) ; le bouton existant « Actualiser les joueurs du club » (carrières) est conservé. `clubId` transmis par `/api/admin/run-job` et enregistré dans le journal des jobs.

### PR 6a — nom et photo des joueurs corrigés à la main protégés (25/10)

- `lib/playerIdentity.js` : `ext.editorial_fields` (`["name", "photo_url"]`) ; `providerIdentityPatch` applique au nom et à la photo les règles de la nationalité : une valeur corrigée à la main n'est jamais remplacée, une valeur absente de l'API n'efface jamais la valeur connue (une photo vide de l'API ne supprime plus la photo).
- Branché dans `syncSquads`, `discoverPlayers`, `syncTeamTest` et `syncNationalTeam` (joueur existant lu avec `ext`) ; les créations de joueurs (compositions, transferts) ne remplacent rien.
- Administration (Football › Joueurs) : `editorialFields` dans `config/football-admin.js`, `EntityManager` marque un nom ou une photo modifié (`editorialFieldsAfterEdit`) ; vider le champ le rend aux synchronisations.
- Limite : les corrections faites avant cette PR ne sont pas marquées (elles peuvent encore être remplacées jusqu'à leur prochaine édition) ; aucune migration.

### Renouvellement automatique des campagnes (25/10)

Décision de l'utilisateur : **automatique jusqu'à « prête »** (l'activation comme saison par défaut reste un clic de l'administrateur).
- `lib/campaignRollover.js` (règles pures) + job `football.campaign-rollover` : pour une compétition **visible, déjà importée en entier au moins une fois et autorisée dans le plan d'import**, 1 appel `/leagues?id=` ; si l'API annonce une saison « en cours » pas encore importée en entier (libellé `seasonLabel(année API)`, convention U21), la saison est ajoutée au plan et autorisée pour **cette compétition seulement** en « Archive résultats » (niveau de l'administrateur conservé si déjà autorisée), importée (~4 appels), contrôlée (`auditSeasonReadiness`) puis marquée **prête** si les contrôles passent ; jamais activée.
- Garde-fous : saison présente au plan mais désactivée globalement = choix de l'administrateur, jamais réactivée ; `auto_rollover: false` sur l'entrée d'une compétition la désactive ; compétition masquée, jamais importée en entier, non autorisée ou hors API-Football : aucun appel ; plan relu juste avant l'écriture.
- Cron `competition-refresh`, passage 3 : une compétition au plus par passage, une vérification par jour et par compétition (la plus ancienne d'abord), seulement si le passage a commencé depuis moins de 12 s (budget de 60 s) ; tentative mémorisée même en échec (`football_campaign_rollover_state`).
- Coût au repos : ~1 appel par compétition et par jour (10 compétitions visibles).
- Outil de test : le faux Supabase renvoie désormais `count` sur une lecture normale et pose les valeurs par défaut de `seasons` (0032).
- Limite : une compétition **nouvelle** (Coupe du monde, Euro…) créée par la synchro des sélections reste masquée et partielle tant qu'elle n'a pas été importée en entier une première fois (décision séparée).

### Correctif — budget de temps des crons (21/10)

Constat (journaux cron et `job_runs` relevés par l'utilisateur) : depuis la PR B, 10 compétitions éligibles ; à chaque passage du cron `competition-refresh` (toutes les 20 min), 4 à 5 synchros de 10 à 20 s puis coupure par Vercel à 60 s (`timeout` du job). L'état n'étant enregistré qu'en fin de passage, rien n'était sauvegardé : les mêmes compétitions étaient refaites à chaque passage (~16 appels API gaspillés toutes les 20 min), et les dernières de la liste (Pro League, Challenger, U21, U19…) n'étaient plus jamais rafraîchies depuis le 19-20/10. Le cron `national-refresh` répondait 500 à chaque passage : Red Flames suivies mais non autorisées par le plan.
- `REFRESH_TIME_BUDGET_MS` (35 s, `lib/competitionRefresh.js`) : aucune nouvelle synchro au-delà ; les suivantes sont reportées au passage suivant (`postponedForTime`).
- État enregistré **après chaque réussite** (relu juste avant, rien d'autre dans `site_settings` n'est écrasé).
- `national-refresh` : sélection non autorisée par le plan pour la saison écartée avant tout lancement (`skipped`), sans compter comme un échec ; 500 seulement si toutes les tentatives échouent.
- Mesure immédiate proposée en attendant le déploiement : `football_competition_refresh.max_competitions_per_tick = 3` (réglage, réversible).

### Sélections jeunes U17 / U19 — compétitions et groupes sur plusieurs tours

Opérations (18-19/10, utilisateur, vérifiées en lecture publique) : diagnostics `league-check` des ligues 886 (U17) et 893 (U19) — saisons API 2022 → 2027, classements seulement en 2026 et 2027 ; décision : importer les campagnes 2026 et 2027 (convention U21 : 2026-2027 et 2027-2028). Sauvegarde `belfoot_backup.youth_*` et préparation des fiches (portée `international`, type `hybrid`, slugs `international-886` / `international-893`, **toujours masquées**) ; plan d'import (2026-2027 et 2027-2028 en « Archive résultats ») ; 4 imports (U19 : 119 + 156 matchs ; U17 : 156 + 78). Effet de bord bénéfique de la PR B : la Ligue des nations rafraîchie a reclassé la Belgique A en sélection (`national · senior · men`), désormais suivie par le cron des sélections ; l'utilisateur a conservé son autorisation dans le plan.

Constats sur les données importées (simulation du vrai code) :
- formats hétérogènes : U19 2026-2027 « Qualifying Round » (sans classement officiel) puis « Elite Round » (7 groupes) ; U19 2027-2028 tour 1 en League A et League B (7 + 7 groupes) **plus** 78 matchs « Group Stage » à venir du cycle suivant ; U17 2026-2027 tout en « Group Stage » mais en deux tours (14 groupes, puis League A / League B), les mêmes équipes dans deux groupes ; U17 2027-2028 phase unique à 54 équipes ;
- 6 équipes U19 et 19 U17 rangées comme clubs : l'API les déclare `national: false` (comme Kosovo U21).

Correctifs (code) :
- `classifyNationalTeams(…, { allParticipants })` + `syncCompetition` : dans une compétition de sélections (`isNationalTeamsCompetition` : portée internationale ou import des sélections), **tout participant du calendrier** est une sélection (catégorie et genre du nom), quelle que soit la valeur API ; jamais pour une ligne verrouillée, valeurs existantes jamais écrasées. Les équipes déjà importées sont reclassées à la prochaine synchronisation de la compétition.
- `phaseGroups` : **groupes sur plusieurs tours** — si les groupes officiels se chevauchent mais que chaque match de la phase appartient à un seul d'entre eux, tous sont affichés, par date de leur premier match ; sinon (match ambigu ou hors groupe), pas de rattachement officiel.
- `groupDisplayLabel` : « League A · Groupe 4 » / « League B · Groupe 4 » (la ligue est conservée).
- `mergeGroupStagePhases` : pas de regroupement si une autre phase porte déjà le nom « Group Stage » (U19 2027-2028 : jamais de mélange de deux tours).
- `selectionGroupStanding` : sélection présente dans deux groupes → celui de son dernier match.
- Simulation sur les données réelles : U17 2026-2027 = 28 groupes officiels (tour 1 puis League A / B) ; U19 2027-2028 = League A et League B officielles, matchs du cycle suivant à part ; U21 inchangée.

### PR C — genre des sélections distinct de la catégorie (synchro et administration)

Constat : `syncNationalTeam` déduisait le genre de la seule catégorie (`women` = femmes, tout le reste = hommes) ; une sélection féminine de jeunes ne pouvait être enregistrée qu'en « hommes » ; le panneau Jobs proposait « Red Flames » comme une catégorie d'âge.
- `nationalIdentity` (`modules/football/syncNationalTeam.js`) : genre = choix explicite (admin, cron), sinon nom API (« Belgium U19 W »), sinon catégorie historique `women`. Une sélection féminine de jeunes garde son âge (`u19` + `women`) ; l'équipe A féminine reste stockée `women` (représentation existante des Red Flames, aucune migration). Adversaires enregistrés avec la même catégorie et le même genre.
- Catégories U15 et U16 reconnues (synchro, reclassement automatique, administration).
- Genre transmis de bout en bout : cron `national-refresh` (`national_gender` de la sélection suivie), `/api/admin/run-job`, `/api/jobs/[key]`, `runJob` (journal), job `football.national-team`.
- Panneau Jobs : catégorie (A, U21, U19, U17, U16, U15) et **genre** (« Selon l'API » par défaut, Hommes, Femmes) choisis séparément.
- Aucun effet sur les sélections suivies actuelles (Belgique A senior/men, U21 u21/men, Red Flames women/women).

### PR B — rafraîchissement automatique de toutes les compétitions visibles

Constat (18/10, lecture publique) : le cron `competition-refresh` excluait les compétitions internationales et synchronisait toujours la saison du calendrier (2026-2027) ; la U21 (campagne 2027-2028) et la Ligue des nations n'avaient jamais été rafraîchies. Il ne consultait pas le plan d'import avant de lancer, et lançait le passage statistiques même quand le plan ne l'autorisait pas.
- `lib/competitionRefresh.js` + cron : **toute compétition visible avec un fournisseur**, internationales comprises, rafraîchie sur **sa saison publique** (active, sinon la plus récente publiée : même règle que l'affichage) ; sans saison publiée, rien n'est lancé.
- Plan d'import vérifié **avant** tout lancement (`assertImportTargetAllowed`) : une cible non autorisée est écartée sans job ni appel, et listée dans `excluded`.
- Passage « statistiques joueurs » : compétitions de clubs uniquement, et seulement si le plan autorise les effectifs pour la saison.
- Fenêtre « jour de match » et matchs terminés : seulement ceux de la saison rafraîchie.
- Mode simulation (`?dryRun=1`) : expose la saison retenue par compétition et les exclusions.
- Coût : environ 4 appels par compétition et par passage (8 compétitions visibles : ~1 passage par jour au repos, toutes les 6 h en fenêtre de match), dans la réserve existante de 120 appels par passage.

### PR A — pages des sélections : catégories, FIFA, classement de groupe

Audit du 18/10 (lecture publique) : l'onglet « U23 » de la page Diables était **Belgium U23 W** (sélection féminine, 0 match) et l'onglet « U17 » **Belgium U17 W** ; la page devinait la catégorie depuis le nom sans en déduire le genre (« W » ignoré), et rangeait une catégorie inconnue (U16) en équipe A. Aucune U23 masculine n'existe en base. Le classement FIFA de la Belgique A (bloc et tuile) s'affichait pour toutes les sélections, au-dessus du classement de groupe.
- `lib/nationalCategories.js` (règle unique, page Diables et annuaire) : genre = `national_gender`, sinon nom API (« W », « Women », « Red Flames »), sinon catégorie historique `women` (= équipe A féminine) ; âge lu du nom ; catégorie inconnue jamais rangée en A ; **sélections féminines de jeunes masquées, sans suppression** (lignes, matchs, imports intacts).
- Page Diables : classement FIFA (bloc, tuile, notes du dernier match) **seulement pour l'équipe A masculine**, par condition de rendu ; tuiles en 3 colonnes sinon ; classement de groupe en tête de la colonne, au-dessus du FIFA ; titre « Red Flames » pour l'équipe A féminine.
- `lib/selectionGroup.js` + `NationalGroupStandings` : pour une compétition importée en entier, groupe de la sélection selon la règle de la page compétition (officiel de la saison, phases regroupées, officiel daté, « détecté ») ; sinon calcul historique (amicaux, compétitions partielles).
- Limite : sur mobile, la colonne latérale (groupe compris) reste affichée après le bloc principal, comme avant.

### PR 5c — groupes U21 fidèles aux données réelles (affichage)

Constats sur les données importées le 16/10 (simulation du vrai code sur les vraies données) :
- **2023-2024** : l'API range 52 matchs de groupe sous le tour « Ranking of second-placed teams » et les autres sous « Group A » … « Group I » ; chaque phase seule donnait un classement amputé. Groupe C : la Russie U21, exclue en 2022, a 6 matchs « terminés » en base mais 0 au classement officiel (résultats annulés) ; la règle « officiel à jour équipe par équipe » recalculait à tort un classement avec ces résultats.
- **2025-2026** : `/standings?league=850&season=2025` a renvoyé les groupes de la campagne **2023** (ex. « Group I » = Belgique, Danemark, Turquie, Écosse, Kazakhstan) ; les matchs (corrects) forment 9 autres groupes. Le code refusait ces groupes (aucun mélange) mais affichait un tableau unique de 52 équipes.

Correctifs (`lib/groupedStandings.js`, pages compétition, Classement et accueil) :
- `mergeGroupStagePhases` : les phases dont tous les matchs restent dans un même groupe officiel de la saison sont regroupées en « Group Stage » (dérivé mémoïsé, l'état et `round_raw` ne changent pas). Conditions : au moins deux groupes officiels disjoints (Pro League et ses groupes de play-offs exclues), Ligue des nations exclue, au moins deux phases concernées, jamais une phase à élimination directe.
- **Officiel daté** : avec `ext.full_competition_seasons[saison]` (heure de la synchro complète qui a enregistré le classement), l'officiel fait foi pour tout match commencé avant l'instantané (marge de 3 h pour un match alors en cours) : résultats annulés, pénalités et tapis verts respectés ; seul un match commencé après le rend périmé. Sans date : règle équipe par équipe de la PR 5. Limite : un score corrigé après l'instantané pour un match antérieur n'est visible qu'à la synchro complète suivante.
- **Groupes officiels contredits par les matchs** (au moins deux groupes, pas de partition) : groupes reconstitués depuis les matchs, signalés « détecté », sans classement annexe. Un seul tableau officiel : tableau unique (inchangé).
- Résultat simulé : 2023-2024 = 9 groupes officiels (groupe C conforme, Russie 0 match) + classement des deuxièmes ; 2025-2026 = 9 groupes détectés ; 2027-2028 = 9 groupes officiels + classement des deuxièmes ; « Play-offs » en élimination directe partout.

### Opérations U21 de production (journal)

Toutes faites par l'utilisateur (session admin), vérifiées en lecture publique après chacune ; aucune suppression.
- **0 · Sauvegarde** (16/10) : `belfoot_backup.u21_competition` (1), `u21_seasons` (4), `u21_matches` (28), `u21_site_settings` (1), `u21_clubs` (1 696). Script testé sur PGlite (14/14).
- **1 · Plan d'import** : saisons ajoutées 2023-2024 et 2027-2028 ; compétition U21 autorisée pour 2023-2024, 2025-2026 et 2027-2028 en « Archive résultats » ; sélection Belgium U21 restaurée à l'identique de la sauvegarde après une erreur de carte (2026-2027 nécessaire au cron national-refresh) ; « Friendlies Women » ajoutée au plan, non autorisée. Contrôle SQL : aucune autre différence avec la sauvegarde.
- **2 · Type** `hybrid` (SQL conditionné, 1 ligne).
- **3 · Imports** `football.sync` : 2023-2024 (268 matchs, 53 équipes), 2025-2026 (256, 52), 2027-2028 (248, 51 ; 240 terminés, 8 barrages à venir du 9 au 16/11/2026) ; 12 appels ; aucun match sans équipe ni d'une autre ligue ; 2024-2025 toujours vide ; pointeur de la fiche sur 2027 ; Kosovo U21 rangée `first_team` (à traiter avec le reclassement des sélections).
- **4 · Publication** (18/10) : 2023-2024 et 2025-2026 `ready`, 2027-2028 `active` (saison par défaut) ; contrôles à 100 %.
- **5 · Suppression** de la saison vide 2024-2025 (SQL conditionné, testé PGlite 7/7) : 3 saisons, 772 matchs intacts. Copie dans `belfoot_backup.u21_seasons`.
- **6 · Kosovo U21** (18/10) : reclassée sélection U21 masculine (SQL conditionné, testé PGlite 5/5 ; sauvegarde `belfoot_backup.kosovo_u21_club`), car l'API la déclare `national: false` (pays « USA »).
- **Décisions du 18/10** : rafraîchissement automatique pour TOUTES les compétitions visibles (PR B) ; Kosovo U21 à reclasser en sélection (opération) ; U17 et U19 masculines suivies comme la U21 (même procédure) ; sélections féminines de jeunes masquées sans suppression (PR A).

### PR 5b — saisons importables durables et diagnostic de ligue (préparation de l'import U21)

Décisions de l'utilisateur (14/10) : **conserver la convention des libellés** (saison Belfoot = `seasonLabel(saison API)`, la saison API de la ligue 850 étant l'année de la phase finale : 2027-2028 = campagne de l'Euro U21 2027) ; vérifications API par l'administration.

- **Saisons importables sans modification annuelle du code** (`lib/importPlan.js`) : le plan d'import conserve toute saison enregistrée au libellé canonique `AAAA-AAAA+1` au-delà d'`IMPORT_SEASONS` (rôle `added`). Une saison ajoutée est **désactivée partout** tant qu'elle n'est pas explicitement activée : dans le plan, pour chaque compétition et chaque sélection (aucun héritage de l'activation d'une compétition), périmètre par défaut « Archive résultats » ; elle ne coûte rien au budget tant qu'elle est désactivée. Le préflight l'autorise seulement si la saison ET la compétition sont activées pour elle. Les saisons de base et leur comportement sont inchangés.
- **Administration** (`components/admin/ImportPlanPanel.js`) : champ « Ajouter une saison » (libellé validé, ajout désactivé partout, à enregistrer) et « Retirer du plan » pour une saison ajoutée uniquement ; titre et nombre de saisons calculés (plus « 2024 → 2027 » en dur).
- **Diagnostic « 🩺 Vérifier la compétition (lecture API) »** (`football.league-check`, `modules/football/jobs/leagueCheck.js`, synthèse `lib/leagueCheck.js`) : 1 appel `/leagues?id=` (toutes les saisons : dates, saison en cours, couverture des classements), puis, si une saison est choisie, 1 appel `/standings` (groupes). N'écrit **rien** en base hormis le journal `job_runs` de `runJob` ; hors whitelist d'import (aucun import), compétition obligatoire, budget strict. Le résultat se lit dans l'historique du panneau Jobs (`job_runs` réservé aux administrateurs).
- **Limites** : l'indicateur « saisons 2026 » de l'état du système reste figé. **Corrigé le 18/10** (`jobSeasonOptions`, `lib/importPlan.js`) : le sélecteur de saison du panneau Jobs propose les saisons du plan d'import (de base et ajoutées) et celles déjà en base pour la compétition choisie, au lieu d'une liste figée — 2027-2028 manquait pour les U17/U19 dont la saison n'existait pas encore ; écritures concurrentes de `site_settings` toujours non protégées (PR 8).

### PR 5 — U21 : groupes, campagnes, saisons non publiées (code)

- **Groupes** (`lib/groupedStandings.js`, `components/football/GroupStandings.js`) : toute phase à plusieurs groupes (hors Ligue des nations, inchangée) s'affiche en un tableau par groupe, dans la vue d'ensemble et l'onglet Classement. Seuls les groupes officiels de **la saison affichée** (`ext.standings_by_season[saison]`) sont lus ; un groupe ne vaut que si ses équipes jouent dans la phase affichée ; le découpage exige une vraie partition (aucun match entre deux groupes), sinon tableau unique (protège les ligues dont l'API renvoie aussi des groupes de play-offs, ex. Pro League). Classement officiel conservé tant qu'il est à jour **équipe par équipe** (mêmes matchs joués, victoires, nuls, défaites et buts que la base : critères officiels et confrontations directes respectés ; les points ne sont pas comparés, une pénalité officielle reste appliquée) ou plus complet que la base (import partiel) ; dès qu'une équipe a en base un résultat qu'il ignore (match terminé en direct, score corrigé), le groupe est recalculé ; équipes sans match présentes à zéro. « Classement des deuxièmes » affiché tel que fourni. Sans classement officiel : groupes reconstitués depuis les matchs (au moins deux groupes d'au moins trois équipes), signalés « détecté ».
- **Actualisation en direct** (`lib/useCompetitionMatchUpdates.js`, règle pure `lib/matchUpdates.js`) : même mécanisme Supabase Realtime que la page Matchs (`postgres_changes` UPDATE sur `matches`, publiée par la migration 0026 ; le cron `live-window` écrit scores et statuts), désormais partagé par la page compétition, la page Classement et la page Matchs. Avant, la page compétition et la page Classement ne recevaient aucune mise à jour : classement classique et groupes restaient figés jusqu'au rechargement. Chaque mise à jour (score, fin de match, correction) est **fusionnée** dans le match connu (un champ absent de l'événement, valeur TOAST inchangée, n'est jamais effacé ; la page Matchs remplaçait la ligne entière) ; un match d'une autre saison est ignoré, un match déplacé vers une autre saison est retiré ; les classements et groupes sont recalculés depuis ces données (mêmes données, même règle `isMatchOver` sur la page compétition, la page Classement et l'accueil). Page Classement : une erreur de chargement n'affiche plus le classement de la saison précédente sous le message.
- **Phase « Play-offs »** (libellé exact) : élimination directe dans une compétition `hybrid`. « Europe Play-offs » ou « Conference League Play-offs » (mini-championnats) ne sont pas concernées ; la déduction automatique du type d'une compétition non typée est inchangée.
- **Aucune saison publiée** (`loadSeasonMatches`, `publicSeasonState`, `seasonScopedMatches` ; pages compétition, Classement, Matchs et carrousel de l'accueil) : plus aucun match chargé ni mélange de campagnes ; message « Aucune saison publiée » (`lib/seasonNotice.js`, `components/football/SeasonNotice.js`). L'accueil mélangeait aussi les campagnes d'une compétition sans saison publiée et ignorait les groupes : corrigé (groupes dans la diapositive, même règle `isMatchOver`). Le repli « tous les matchs » ne vaut plus que pour une compétition sans aucune saison. Lecture seule de production du 13/10 (clé publique) : 59 compétitions ont des saisons sans aucune publiée, **une seule visible du public (U21 850)** ; parmi les masquées, seules « Friendlies Women » (1 211 matchs) et « UEFA U21 Championship » (38, 10 matchs) ont des matchs.
- **Saisons futures** : côté public, les saisons viennent uniquement des données (aucune année codée en dur) : toute saison créée puis publiée (`ready`, `active` ou `public_active`) apparaît dans les sélecteurs des pages compétition, Classement et Matchs et dans l'accueil ; un brouillon reste invisible. Saison par défaut inchangée : la saison `public_active`, sinon la plus récente des saisons publiées. Une saison publiée sans match affiche « Saison … à venir » ; dès ses premiers matchs, calendrier, classement et groupes de CETTE saison seulement.
- **Une saison par campagne** : `syncCompetition` range tous les matchs d'un import dans la saison demandée (`seasonLabel(saison API)`) ; testé : deux campagnes → deux saisons, un match joué deux ans plus tard reste dans sa campagne, le match rangé dans une saison artificielle est rattaché à sa vraie campagne, classements stockés par campagne sans écrasement. Aucune modification de la synchro.
- **Constats de production (lecture seule, 13/10)** : fiche 850 déclarée `competition_type = cup` (cause du tableau à élimination) ; aucun classement stocké ; aucune saison importée en entier ; toutes ses saisons `draft`. Convention API de la ligue 850 : **saison = année de la phase finale** — 2023-2024 (API 2023, matchs 06/2021 → 06/2022, « Group I »), 2025-2026 (API 2025, 09/2023 → 11/2024, « Group Stage » + 2 « Play-offs »), 2027-2028 (API 2027, 09/2025 → 10/2026, campagne en cours) ; 2024-2025 vide. Une saison par campagne, mais libellés trompeurs. Le plan d'import (`IMPORT_SEASONS`) n'autorise que 2024-2025 → 2026-2027 : la campagne en cours (2027-2028) n'est pas importable en l'état. Un match 2021 porte le tour « Ranking of second-placed teams - 20 ».
- **Fiches joueurs : compétitions cliquables** (`lib/competitionLinks.js`) : dans « Statistiques par compétition » (mobile et bureau) et l’en-tête des cartes « Prochains matchs », le nom de la compétition renvoie à sa page Belfoot, à partir de son identifiant (`competition_id`), jamais de son nom. Lien canonique (`competitionPath`) seulement si `resolveCompetitionRoute` le ramène à cette compétition ; sinon (homonymes sans slug : trois « Pro League », deux « Serie A », deux « Bundesliga » en production) ou si la vérification est indisponible, `/competitions/<id>`, résolu exactement par la même route. Aucun lien pour une compétition absente, sans identifiant ou masquée au public (62 des 70 compétitions de production, dont les compétitions importées pour les carrières). La carte de match reste entièrement cliquable vers le match (lien étiré, libellé accessible) ; aucun lien imbriqué.
- **Limites** :
  - tests simulés (fausse base, fusion des événements, analyse du JSX) : Supabase Realtime n'a pas été validé en production ;
  - seules les mises à jour (UPDATE) sont suivies, comme auparavant : un match **créé** pendant que la page est ouverte apparaît au rechargement ;
  - l'accueil n'a pas d'abonnement aux classements (inchangé ; le bandeau des scores en direct en a un) ;
  - le classement officiel stocké n'est rafraîchi que par une synchronisation complète : entre deux, un groupe dont un résultat est arrivé en direct est recalculé (points, différence de buts, buts marqués) sans les critères officiels de départage ;
  - côté administration, les saisons importables restent codées en dur (`IMPORT_SEASONS` 2024-2025 → 2026-2027, liste du panneau Jobs, estimations `importPlan`, indicateur « saisons 2026 » de l'état du système) : importer 2027-2028 ou les années suivantes demandera une modification du code, à décider avec les libellés des campagnes U21.
- **Opérations de production restant à autoriser** (chacune séparément, avec sauvegarde) : appels API de vérification de la ligue 850 ; type `hybrid` ; décision sur les libellés des campagnes et les saisons du plan d'import ; import complet ; publication des saisons ; suppression de la saison vide 2024-2025.

### PR 2 — pipelines abandonnés : protections (PR #10 fusionnée ; complément PR 2b)

- **Bail commun** (`lib/runLease.js`) : `LEASE_MS = (60 s de durée maximale d'une fonction + 60 s de marge) = 120 s`. Toutes les routes qui exécutent des jobs ou des pipelines déclarent `maxDuration = 60` (ajouté à `/api/jobs/[key]`) ; un test échoue si l'une dépasse la durée supposée. Au-delà du bail sans battement, l'exécution est morte (fonction coupée par Vercel), jamais seulement lente.
- **Expiration** (`expireAbandonedRuns`, au lancement de chaque job, à la création et à la reprise d'un pipeline) : jobs `running` → `timeout` ; pipelines `running` → `error` avec explication (« Pipeline abandonné : aucun battement depuis N s… Progression conservée, reprise possible »), `finished_at`, compteur réconcilié depuis `job_runs`. Mise à jour conditionnelle (toujours `running` et toujours sans battement récent) ; rien n'est supprimé.
- **Jeton de prise de possession** (`params.lease_token`, aucune migration) : chaque invocation de `run-pipeline` en génère un ; toute écriture de l'exécution (statut, progression, battement, compteurs, points de reprise, erreur, fin) est un seul `UPDATE … WHERE id AND status = 'running' AND params->>'lease_token' = jeton`. Une reprise fait tourner le jeton, conditionnée au statut et au jeton lus : deux reprises simultanées ne réussissent jamais toutes les deux. Une instance dépossédée reçoit `LeaseLostError` (HTTP 409) et n'écrit rien, pas même une erreur. Le battement des jobs (`persist`) est conditionné au statut du job et au jeton du pipeline : l'ancienne instance lève `LeaseLostError` avant son appel API suivant. **PR 2b** : cette erreur n'est plus avalée par les appels facultatifs de `syncCompetition` (clubs, infos de ligue, classements, auparavant transformés en avertissements), ni par le traitement joueur par joueur de `syncPlayerCareers`, ni par les appels parallèles de `syncLineups` (`isLeaseLost`, `lib/runLease.js`) : le job s'arrête AVANT toute nouvelle écriture métier, au lieu de poursuivre jusqu'à sa fin. La fin d'un job est conditionnée à `status = running` (un `timeout` n'est jamais réécrit).
- **Création** : refusée (409) si un pipeline `running` à bail valide ou `paused` existe pour la même cible ; message invitant à reprendre le pipeline existant. Aucune suppression, aucune action d'abandon.
- **Admin** : la liste des pipelines affiche « En cours », « Abandonné (bail expiré) », « En pause » ou « En erreur » avec la même règle de bail ; l'affichage n'autorise rien, la route reste seule juge.
- **Jeton jamais envoyé au navigateur** : le panneau lit `pipeline_runs` avec `PIPELINE_RUN_PUBLIC_COLUMNS` (`lib/runLease.js`), qui exclut `params` et donc `lease_token` ; les réponses de la route le retirent aussi (`publicRun`). Vérifié par des tests (lecture du code client, réponses de la route).
- **Réponse reçue après expiration** : le cycle réel du fournisseur API-Football (`apiFull` : `beforeRequest` → `fetch` → `afterResponse` → lecture) est testé avec un `fetch` simulé : si la réponse arrive après l'expiration du job, `afterResponse` échoue et la réponse n'est jamais exploitée (aucune écriture métier, statut `timeout` conservé).
- **Limite** : la fenêtre entre `afterResponse` et l'appel API suivant n'est pas protégée par le jeton : les écritures métier déjà engagées sur une réponse acceptée peuvent aller à leur terme ; elles sont idempotentes, et le cas suppose une fonction vivante au-delà de 120 s, impossible avec `maxDuration = 60`.
- **Portée des tests** : tests unitaires avec faux client Supabase, faux fournisseur ou `fetch` simulé. **Validation complémentaire du 13/10 sur un vrai PostgreSQL 17.10 et un vrai PostgREST (13.0.8 et 14.18), en local** (banc hors dépôt, binaires officiels vérifiés par SHA-256, toutes les migrations du dépôt, rôles et RLS façon Supabase), avec le vrai code et le même `postgrest-js` 2.116.0 que l'application : filtres `->>`, `.is(null)` et `.contains()` dans de vrais `PATCH` ; **concurrence réelle** (une requête PostgREST attend le verrou d'une autre transaction puis la condition est réévaluée : écriture refusée) ; expiration bloquée par un battement concurrent ; 20 reprises simultanées → une seule exécution ; RLS (le navigateur ne lit ni `params` ni le jeton, et ne peut pas écrire). 17/17 sur les deux versions. Limites : version exacte du PostgREST de production inconnue (non lisible avec la clé publique) ; PostgREST 16.x non testé (ne tourne pas en arrière-plan sous Windows) ; ce n'est pas la plateforme Supabase hébergée elle-même.

## Roadmap fiabilité des données — état au 10/10/2026 (Claude)

Ordre validé avec l'utilisateur (audit du 10/10) : P0-2 → P0-1 → P0-4 → P0-7 → résolveur de saison exact → P0-3/P0-8 → saisons `importing`/pointeur `ext.season`.

- **P0-2 — saison des matchs de sélection : FUSIONNÉ** (PR #1, `c5f9615`, production `Ready`). `syncNationalTeam` rattache chaque match à la saison `league.season` fournie par l'API (`nationalMatchSeasons.js`) au lieu de la saison imposée par le cron `national-refresh`. Saison absente/ambiguë : saison existante conservée, nouveau match inséré sans saison et signalé ; saison inhabituelle conservée et signalée ; matchs verrouillés ignorés et comptés à part. **Reste à vérifier en réel** : détail du prochain job « Synchroniser une sélection » (« saisons API : … ») et classement de groupe `/diables-rouges`. Seuls les 40+40 matchs récents par sélection sont réparés ; les saisons « 2026-2027 » parasites déjà créées restent (vides, non publiques).
- **P0-1 — correspondances tronquées à 1 000 lignes : FUSIONNÉ** (PR #2, merge `1fb1e54`, production Vercel `success` le 10/10). Supabase plafonne chaque réponse (« Max rows ») sans erreur : les correspondances `external_id → id` lues sur toute la table perdaient des clubs/joueurs (« — », `player_id` vides, joueur détaché de son club d'arrivée au mercato). Nouveaux utilitaires dans `modules/football/sync.js` : `loadByExternalIds`/`idMapByExternalIds` (lecture ciblée par paquets de 100) et `selectAllPages` (pagination complète, robuste à un plafond plus bas). Appliqués à `syncCompetition` (full + live + réparation des matchs sans club), `syncEvents`, `syncLineups` (+ liens `club_id`/`player_id` « collants » : jamais remis à `null`), `syncTransfers`, `syncTeamTest` et à l'audit des doublons de `/api/admin/data-maintenance` (comptage exact des matchs). Aucun SQL, aucun appel API.
- **P0-4 — nationalités, doubles nationalités, binationaux : FUSIONNÉ** (PR #3, merge `4ae3d06`, production Vercel `success`). Vérifié en production (lecture seule, clé publique) : la lecture `binational_watch:ext->binational_watch` répond (HTTP 200, 596 joueurs suivis) ; Bounida (« Belgium, Maroc », sélection Maroc verrouillée) et Mokio (« RD Congo, Belgium », sélection RD Congo verrouillée, auparavant exclu de l'annuaire) sont classés binationaux. Cause confirmée : pour la saison courante, `syncSquads` prend l'effectif `/players/squads` (sans nationalité ni date de naissance) et écrivait `nationality`/`birth_date` à `null` pour tout joueur absent des statistiques de saison (recrue, plafond de 3 pages) → le Belge sortait de l'annuaire. `discoverPlayers` réduisait aussi « Belgique, Maroc » à « Belgium » (seul le marqueur éditorial était vérifié) et `syncTeamTest` écrasait les deux champs sans contrôle.
  - Règle unique `lib/playerIdentity.js` (`providerIdentityPatch`) : une valeur API absente n'efface jamais la valeur connue ; une valeur éditoriale n'est jamais remplacée ; le reste se met à jour normalement. Branchée dans `syncSquads`, `discoverPlayers`, `syncTeamTest`. `syncNationalTeam` conservait déjà la nationalité existante et respecte `national_team_locked` (inchangé).
  - Marqueurs éditoriaux dans `players.ext` (aucune migration) : `editorial_nationality` (existant), `editorial_birth_date`, `binational_watch`. Aucune synchronisation n'écrit `players.ext`. Ils se posent depuis l'éditeur « Identité sportive » de la fiche joueur (admin), qui gagne une date de naissance et la case « Belge binational à suivre » (coche aussi `tracked`). ⚠️ Une nationalité **unique** modifiée dans l'admin générique (Football → Joueurs) n'est protégée que si elle contient plusieurs valeurs : utiliser l'éditeur de la fiche joueur.
  - Catégorie « Belges binationaux à suivre » (`belgianWatchStatus`) : nationalité belge + autre sélection représentée, ou plusieurs nationalités connues, ou classement manuel. Annuaire `/belges-a-l-etranger` : filtre « Profil » + badge « Binational · <sélection> ». Annuaire et accueil reconnaissent maintenant une nationalité belge non citée en premier (« Maroc, Belgique »).
  - Limite : la découverte automatique ne trouve que les joueurs dont l'API indique « Belgium » (une seule nationalité côté API) ; un binational listé « Morocco » doit être ajouté/classé manuellement. Les fiches de Rayane Bounida et Jorthy Mokio n'ont **pas** pu être vérifiées (aucun accès à la base).
- **P0-3 — instantané « club actuel » écrasé par les coupes / archives : FUSIONNÉ** (PR #4, merge `89025d1`, production Vercel `success` ; CI exécutant `npm test` verte). Constat en production : Bounida et Mokio (Ajax) avaient `country = "World"` et `competition = "Conférence League"`. Cause : `syncSquads` (lancé aussi par le cron `competition-refresh` sur les coupes d'Europe), `discoverPlayers` et `syncTeamTest` écrivaient `players.club_id/country/competition` depuis n'importe quelle compétition et saison ; `syncTransfers` déplaçait `club_id` pour un mercato d'archive ; `resolveNationalPlayerClubs` retenait la compétition la plus jouée (parfois une coupe d'Europe).
  - Règle unique `lib/playerSnapshot.js` (`playerSnapshotPatch`) : seul un **championnat national de la saison courante, pour l'équipe principale**, fait autorité sur l'instantané. Championnat national = pays réel (jamais « World »), ni coupe ni format hybride, portée ni `europe` ni `international` (la portée seule ne suffit pas : en production, Coupe du monde, Leagues Cup ou AFC Champions League portent `etranger`/`league`). Ailleurs : remplissage des valeurs manquantes uniquement, réparation d'un pays « World » par le pays du **club** quand c'est bien son club, retrait du nom de championnat écrit à tort par cette même compétition ; rien n'est inventé (le repli `"England"` de `syncTeamTest` est supprimé). `syncTransfers` ne déplace `players.club_id` que pour la saison courante ; l'historique (affectations, transferts) reste écrit pour toutes les saisons.
  - Affichage (`/belges-a-l-etranger`, accueil) : championnat = statistiques du club actuel dans un championnat national, sinon championnat connu du club, sinon instantané valide ; pays = pays du club d'abord. Les valeurs déjà polluées en base sont donc ignorées à l'affichage et se réparent au prochain passage normal des synchronisations (aucune modification manuelle de données).
  - Limite : `resolveNationalPlayerClubs` (manuel, préflight de coût) peut réinterroger un international dont aucun championnat national n'est identifiable.
- **P0-7 — `clubs.ext` remplacé au lieu d'être complété : CORRIGÉ LOCALEMENT** (branche `fix/clubs-ext-merge`). `upsertExternal` écrivait `ext = payload` à chaque mise à jour : les lignes minimales dérivées des matchs (`{external_id, name}`), les adversaires des sélections et le club résolu d'un international effaçaient `ext.country` (pays du club, utilisé par l'annuaire Belges, la mise en avant des clubs belges en Europe, la page Diables, l'entretien et P0-3). Nouvelle option `extMode` : `replace` (défaut, inchangé pour matchs/entraîneurs/saisons), `merge` (fiches provider : clés ajoutées/mises à jour, une valeur nulle n'efface rien, les clés absentes sont gardées) et `keep` (lignes minimales : `ext` existant intact, payload seulement à la création). Clubs : dérivés des matchs, live et adversaires → `keep` ; `fetchClubs`, fiche de la sélection, `syncTeamTest`, `resolveNationalPlayerClubs` → `merge`. Aucun pays n'est déduit du championnat (Monaco, clubs gallois…). Les pays déjà effacés se rétablissent au prochain `fetchClubs` réussi de leur compétition.
- **Fiche joueur — pays « World » et statistiques en double : CORRIGÉ LOCALEMENT** (branche `fix/player-page-stats`, empilée sur `fix/clubs-ext-merge`). Constat sur la fiche de Mokio : en-tête « World » (la fiche lisait `players.country` brut) et 19 matchs au lieu de 13. Cause du doublon : `player_season_stats.competition_id`/`season_id` sont en `on delete set null` ; la suppression (manuelle) d'une compétition en double a laissé une ligne orpheline « Non attribuée » identique à la ligne Conference League réimportée. `preferAssignedPlayerStats` (utilisé par toutes les pages) écarte désormais une orpheline seulement si une ligne du même joueur, club et saison porte exactement les mêmes chiffres ; une orpheline sans jumelle reste affichée et comptée. La fiche applique `resolvePlayerCountry` (pays du club, puis instantané valide, puis pays du championnat national). Nettoyage des orphelines en base : non fait (modification de données de production, à autoriser séparément).
- **P0-7 et fiche joueur : FUSIONNÉS** (PR #5 `1d0229e`, PR #6 `88551d3`, production Vercel `success`).
- **Audit doublons et orphelins (11/10, lecture seule, clé publique, tables lues en entier)** — volumes : 69 compétitions, 84 saisons, 1 696 clubs, 9 613 joueurs, 8 406 stats de saison, 16 027 affectations, 784 transferts, 4 480 matchs, 26 729 performances, 11 496 événements. Aucun doublon d'identité (joueurs, clubs, compétitions, saisons : clés provider uniques respectées). Constats :
  1. **Sélections nationales typées comme des clubs** : 249 des 283 équipes des compétitions de sélections ont `team_type = first_team`/`youth` (`fetchClubs` ne conserve pas `team.national`). Conséquences : 1 655 affectations `player_team_seasons` vers ces équipes (1 521 principales actives, surtout 2026, créées par `syncSquads` sur des compétitions de sélections), 1 515 joueurs dont `players.club_id` est une sélection, 751 des 953 cas « plusieurs clubs principaux actifs la même saison ».
  2. **Performances et événements non reliés** (héritage P0-1) : 24 750 / 26 729 `match_player_stats` sans `player_id` (23 624 réparables sans API par `source + player_external_id`) ; 10 454 / 11 496 `match_events` sans `player_id` (non réparables en SQL : l'identifiant provider du joueur n'est pas stocké).
  3. **Matchs sans club** : 951 (qualifications Euro U21 2025-26 et 2026-27, compétition non rafraîchie par les crons) ; les 1 311 côtés vides sont réparables sans API (identifiant stocké, club existant).
  4. **Transferts en double** : 209 mouvements présents deux fois à 1-2 jours d'écart (la clé `external_id` contient la date) ; « Return from loan » (94) classé en prêt par `/loan/i`.
  5. **Affectations en double de format** : 734 paires `2024` / `2024-2025` (jamais actives des deux côtés) ; 13 affectations `season = "-1"`.
  6. **Statistiques** : 4 orphelines sans compétition (2 jumelles exactes, déjà ignorées à l'affichage ; 2 sans jumelle) ; **1 189 lignes `season = 2025` rattachées à la saison 2024-2025** (707 Pro League, 482 Challenger) — défaut `includes()` du résolveur de saison, à traiter dans ce chantier ; 17 lignes avec compétition mais sans `season_id`.
  7. Cause structurelle des orphelines : `competition_id`/`season_id` en `on delete set null` ; supprimer une compétition rend aussi ses matchs orphelins et supprime en cascade ses compositions et performances.
  Aucune donnée modifiée ; corrections et nettoyage à valider séparément.
- **Constats 2-3 — reliaison sans API : OUTIL CODÉ LOCALEMENT** (branche `fix/relink-without-api`, non poussée au moment de cette note ; **rien n'a été appliqué en production**).
  - `modules/football/relinkWithoutApi.js` : `relinkMatchPlayerStats` (performances sans `player_id`, par `source + player_external_id`) et `relinkMatchClubs` (côtés de match vides d'une compétition, par `ext.home_ext/away_ext`). Aucun appel provider ; aperçu par défaut ; seulement les valeurs `null` (`.is(…, null)` à l'écriture, donc idempotent et sans écraser un lien posé entre-temps) ; jamais une ligne verrouillée ; un identifiant à 0 ou plusieurs fiches n'est pas relié ; lots de 1 000 au plus avec curseur `afterId` (les lignes non réparables ne bloquent pas la file).
  - Route `/api/admin/data-maintenance` : actions `relink-preview` (lecture seule) et `relink-apply` (confirmation « RELIER »). Pour chaque lot : aperçu → **journal d'abord** dans `audit_log` (`action = football.relink.match_player_stats | football.relink.match_clubs`, `meta.planned_links`) → application des seuls liens journalisés (`applyPlayerStatLinks` / `applyMatchClubLinks`). Si le journal échoue, rien n'est écrit. Panneau admin `RelinkPanel` dans Plan d'import → Entretien des données.
  - Aperçu exécuté le 11/10 avec ce code sur la production (clé publique, lecture seule) : performances 24 750 non reliées → **23 624 réparables**, 1 126 sans fiche, 0 ambiguë. Matchs : 951 matchs / 1 311 côtés vides réparables, **mais** la compétition « UEFA U21 Championship - Qualification » (id `3e49b1c0-…`) a `external_id = 666`, qui est la ligue API « Friendlies Women » : 1 211 de ses 1 239 matchs sont des amicaux féminins (les 951 sans club en font partie), seuls 28 viennent de la ligue U21 (850). **Ne pas relier ces matchs** avant d'avoir corrigé l'identité de la compétition (décision séparée).
  - Retour arrière : pour chaque entrée `audit_log` concernée, remettre à `null` la colonne reliée des lignes listées dans `meta.planned_links`, **uniquement si elles portent encore la valeur planifiée** (une ligne non reliée par l'outil n'est donc jamais touchée).
- **Constat 1 — sélections traitées comme des clubs : PRÉVENTION FUSIONNÉE** (PR #7, merge `c29f32e`, production Vercel `success`).
  - `fetchClubs` / `fetchClubById` conservent `team.national` (stocké aussi dans `clubs.ext.national`, mode `merge`).
  - `modules/football/nationalClassification.js` : `classifyNationalTeams` reclasse en `team_type = national` une équipe que l'API désigne comme sélection (jamais une ligne verrouillée ; catégorie et genre déduits du nom API — « U21 », « W » — seulement s'ils sont vides, une catégorie inconnue n'est pas inventée). Appelé après l'import des clubs (`syncCompetition`, `syncTeamTest`) et des carrières (`syncPlayerCareers`).
  - `isNationalTeam(club, competition)` : sélection si type/catégorie/indicateur API, ou si la compétition est une compétition de sélections (`competition_scope = international` ou importée par les sélections). `syncSquads` et `discoverPlayers` n'y écrivent **plus aucune affectation de club, aucune désactivation ni aucun « club actuel »** ; identité et statistiques (parcours international) restent écrites, et pour une sélection l'effectif de la saison et la convocation du moment sont réunis. `syncPlayerCareers` n'écrit plus d'affectation vers une équipe `national` selon l'API ; `resolveNationalPlayerClubs` ne retient jamais une autre sélection comme club. Convocations (`national_team_callups`, `national_match_callups`) inchangées.
  - Données existantes non modifiées. Méthode d'identification des 1 515 joueurs (lecture seule) : `players.club_id` ∈ {équipes ayant joué une compétition `international`} ∪ {`team_type = national`}. Club réel récupérable : 706 (affectation principale active non nationale de la saison courante), 20 (saison antérieure seulement), 789 (aucun club réel connu — surtout des joueurs étrangers connus par les effectifs de Nations League) ; 31 suivis Belfoot, 0 verrouillé, 19 dont le « club actuel » est leur sélection représentée. Reclassement des 249 sélections et nettoyage des 1 655 affectations : proposition séparée, à autoriser.
- **CI** : `quality.yml` exécute désormais `npm test` (Vitest) entre le lint et le build, sous **Node 22** (Vitest 5 exige `^22.12`). Vérifié localement : un test en échec fait sortir `npm test` avec le code 1.
- **Affectations historiques (cas Mokio, 2024 encore `active`)** : pas un bug. Dans le modèle, `active` signifie « dans l'effectif de **cette** saison » ; la fiche club filtre par saison, le suivi par `season_start_year`, la fiche joueur prend l'affectation active la plus récente. Aucune correction de données justifiée.
- **Non traité volontairement** : `linkKnownReserveTeams` lit encore tous les clubs (recherche par nom, effet limité au rattachement Club NXT/Jong Genk…).
- **Tests** : `npm test` (Vitest) — le faux client `tests/helpers/fakeSupabase.js` reproduit le plafond de 1 000 lignes. La CI GitHub (`quality.yml`) n'exécute pas encore `npm test`.
- **Preview Vercel** : échoue car `NEXT_PUBLIC_SUPABASE_URL`/`ANON_KEY` ne sont pas définies pour l'environnement Preview (1er déploiement Preview du projet ; reproduit localement). Sans lien avec le code. Ne pas connecter une Preview à la base de production sans accord.
- **À documenter** : les ~40 commits du 1er au 7 octobre (crons `competition-refresh`/`national-refresh`, carte des Belges, découverte « monde », taxonomie `etranger`) ne figurent pas dans le changelog ci-dessous. Deux migrations portent le numéro `0039` (`data_retention`, `competition_scope_etranger`).

## Chantier local en attente de push — conservation et purge contrôlée (29/09/2026)

- Nouvelle migration idempotente `football/0039_data_retention.sql` : table `club_season_coverage` et fonction admin `archive_secondary_club_data`.
- Trois niveaux sont configurables par club et par saison depuis `Plan d'import > Entretien des données` : `Suivi complet`, `Matchs détaillés`, `Résultats uniquement`.
- L'analyse propose un niveau selon le contexte : clubs avec Belge suivi toujours complets ; clubs belges en Europe complets ; adversaires internationaux en matchs détaillés ; petits participants européens en résultats uniquement. Toute suggestion doit être enregistrée par l'admin.
- Une purge exige successivement : analyse, enregistrement des niveaux, simulation chiffrée, recopie exacte du nom de la compétition et confirmation finale.
- La purge ne supprime jamais les clubs, joueurs, matchs, scores, événements, classements ou palmarès. Elle archive les affectations provider et retire seulement compositions, performances et statistiques provider des clubs en `Résultats uniquement`.
- Les joueurs suivis ainsi que toutes les lignes manuelles ou verrouillées sont exclus de la purge, même si leur club a été classé par erreur en `Résultats uniquement`.
- Le statut système contrôle maintenant la migration `0039_data_retention` et la disponibilité des niveaux de conservation.
- SQL à appliquer avant d'utiliser cette zone : contenu complet de `modules/football/migrations/0039_data_retention.sql`.

## Ajustements locaux en attente de push — joueurs et classement européen (29/09/2026)

- La vue d'ensemble des Coupes d'Europe affiche désormais uniquement les 24 qualifiés, en trois colonnes de huit : positions 1–8 en vert (qualification directe), 9–24 en jaune (barrages), 25–36 accessibles dans l'onglet Classement. Les clubs belges restent mis en évidence.
- Une fiche joueur affiche des outils supplémentaires aux administrateurs : édition de la nationalité principale, de la deuxième nationalité et de la sélection représentée.
- Une identité sportive corrigée depuis la fiche est marquée dans `players.ext.editorial_nationality`; les synchronisations d'effectifs et de découverte ne peuvent plus écraser cette nationalité. La sélection représentée utilise le verrou existant `national_team_locked`.
- Le bouton `Rafraîchir sa carrière` effectue un préflight, annonce le coût (un appel), demande confirmation puis lance `football.player-careers` uniquement pour le joueur affiché. Le job collectif continue de fonctionner comme avant.
- Aucun SQL n'est nécessaire pour ces ajustements.

## Lot poussé — rangement du Plan d'import et entretien (29/09/2026)

- Le Plan d'import est maintenant rangé en trois catégories repliables basées sur `competition_scope` : Belgique, Europe et International. Les sélections belges suivies apparaissent dans le bloc International.
- L'ordre et les groupes techniques existants sont conservés : ce rangement ne modifie pas les règles de whitelist ni l'ordre réel des pipelines.
- Une section `Entretien des données` permet de choisir une compétition/saison et de lancer un inventaire en lecture seule : matchs, clubs, affectations d'effectif, événements, compositions, statistiques individuelles et lignes protégées.
- Nouvelle route admin `POST /api/admin/data-maintenance`, authentifiée et limitée à l'action `analyze`. Elle ne lance aucun appel API-Football et ne modifie aucune donnée.
- L'archivage/purge reste volontairement verrouillé jusqu'à l'ajout des niveaux de couverture par club (`résultats`, `match détaillé`, `suivi complet`). Les clubs, résultats, historiques et données manuelles/verrouillées devront rester protégés.
- Aucun SQL n'est nécessaire pour ce premier lot.

## Correctif poussé — timeout des compositions Nations League (29/09/2026)

- Le job `football.lineups` traite désormais un seul match par invocation. Les trois endpoints restent parallèles, mais ce lot conserve une marge fiable sous la limite de 60 secondes de Vercel Hobby ; le pipeline `Compléter la saison` continue ensuite automatiquement avec le match suivant.
- La réparation des convocations historiques ne rescannne plus toutes les statistiques non reliées avant chaque lot. Elle est limitée à 20 lignes de sélections nationales par invocation, puis reprend au passage suivant.
- Aucun SQL ni appel API n'est nécessaire pour ce correctif.
- Après déploiement : reprendre le pipeline Nations League existant ou relancer `Compositions & statistiques`. Les marqueurs déjà acquis empêchent le retraitement des matchs terminés.

> But de ce fichier : permettre à un autre modèle (ou dev) de **reprendre immédiatement** Belfoot
> à partir du repo, sans perte de contexte. À lire en entier avant de coder.
>
> Principe produit central : **image = décor / contenu = dynamique et administrable**.
> Le provider externe remplit la **donnée sportive** ; il ne doit **jamais** écraser les
> **choix éditoriaux/admin** (logos manuels, bannières, ordre, zones, textes, fonds de tuiles,
> relations de clubs, visibilité de blocs).
>
> **Audit obligatoire avant reprise :** lire aussi `BELFOOT_AUDIT.md`. Les correctifs sécurité,
> l'upgrade Next/Tiptap et les policies Storage ont été codés ; les cinq policies finales ont été
> contrôlées sur Supabase. Les tests réels des rôles restent à effectuer.

---

## 1. Vue d'ensemble

**Belfoot** = site football belge. Cœur produit : le **suivi des joueurs belges** (surtout à
l'étranger), avec l'actualité **autour** de cette logique data. C'est le **3ᵉ fork** du « socle »
(moteur réutilisable) après VCH (fan-hub GTA VI) et Flo Potez (vitrine maçonnerie). Belfoot part
d'un fork du socle et ne doit **pas** modifier le socle : les évolutions généralisables sont
listées en fin de fichier (SOCLE_CANDIDATES) mais **pas** remontées pour l'instant.

Compétitions V1 : **Jupiler Pro League** (championnat) + **Croky Cup** (coupe). Suivi ciblé des
Belges à l'étranger + actu. Le reste vient plus tard.

---

## 2. Stack technique

- **Next.js 16.3.5** (App Router, `app/`), React 19.3, JavaScript (pas de TypeScript).
- **Tailwind CSS** avec des **tokens CSS** (thème clair/sombre) : couleurs `accent`, `bg`,
  `surface`, `surface2`, `content`, `muted`, `line` (voir `app/globals.css` + `tailwind.config.js`).
- **Supabase** (Postgres + Auth + Storage). Projet Supabase dédié « Joueurs Belge »
  (ref `pfyugigtqkqhgwxbzsdv`).
- **Vercel** (hébergement + déploiement auto sur push `main`).
- Dépendances notables : `@supabase/supabase-js`, `lucide-react`, `@tiptap/*` (éditeur riche des
  collections éditoriales).
- **Aucune librairie de drag&drop** (reorder = boutons ↑/↓ ou HTML5 natif). Pas de state manager
  externe (React state + hooks).

Workflow de dev habituel : l'assistant édite dans un sandbox → `npm run build` → commit →
l'utilisateur crée un **token GitHub classic usage-unique (scope `repo`)** → push sur `main` en
première action → Vercel redéploie. Les migrations SQL sont passées **à la main** dans le SQL
Editor de Supabase (⚠️ **migration d'abord, rechargement du site ensuite**).

---

## 3. Structure des dossiers

```
app/                     pages (App Router)
  page.js                accueil Belfoot (hero + matchs + Belges + JPL + actus, blocs configurables)
  layout.js              layout racine (ThemeModeProvider, Navbar, Footer, accent injecté)
  globals.css            tokens de thème + styles .rich (éditeur) + scope [data-force-dark] (admin)
  competitions/          liste + [slug] (LA page riche : header, onglets, stats…)
  matchs/                calendrier/liste phase-aware + [id] (fiche match + timeline)
  direct/                Match Center transversal (live, aujourd'hui, sept prochains jours)
  clubs/[id]/            fiche club (sections pliables + config admin)
  players/[id]/          fiche joueur (stats saison)
  classement/           classement global (sélecteur compétition + phase, calcul client)
  [collection]/          pages génériques des collections éditoriales (news…)
  recherche/            recherche unifiée
  login / reset / compte / auth/callback   auth (OAuth + email)
  admin/                 Admin V2 responsive + [key] (routeur de panneaux)
  api/jobs/[key]/        runner de jobs protégé par JOBS_SECRET (cron)
  api/admin/run-job/     runner de jobs déclenché depuis l'admin (auth = rôle admin via JWT)
config/
  site.js                identité, thème, locales, modules, flags, auth (providers OAuth)
  collections.js         collections éditoriales déclaratives (moteur socle)
  modules.js             modules métier activés (football, votw, forum, fm)
  football-admin.js      SPEC des entités football pour l'admin générique (EntityManager)
  admin.js               structure de l'admin (sections + panneaux) — Belfoot
lib/
  supabaseClient.js      client anon (browser + server components)
  supabaseAdmin.js       client service-role (SERVEUR uniquement, getAdmin(), lazy) — bypass RLS
  auth.js                useAuth() (session + rôle)
  entries.js             CRUD collections éditoriales (table entries) + soft delete
  standings.js           computeStandings(matches) — classement calculé client
  labels.js              useLabels() -> L(key, fallback), textes administrables
  tiles.js               useTiles() -> config visuelle des tuiles (fond/overlay/accent/enabled)
  clubSections.js        config des sections de fiche club (enable/ordre)
  homeSections.js        textes, visibilité et ordre des blocs de l'accueil
  competitionHub.js      bandeau et textes administrables du portail Compétitions
  jobs.js                registre des background jobs + runJob(key, ctx)
  modules.js             registre unifié (collections + modules) : adminPanels/navItems/capabilities
  media.js               abstraction upload (Supabase Storage bucket "media") + compression
  seo.js, flags.js, permissions.js, io.js, interactions.js, contributions.js, categories.js, slugify.js
components/
  Navbar/Footer/ThemeModeProvider/CategoryBadge/RichContent/CollapsibleSection
  auth/OAuthButtons.js
  football/  MatchRow, StandingsTable, CompetitionHeader, SeasonCalendar, Watermark
  admin/     EntityManager (CRUD générique paginé), CollectionManager (contenus éditoriaux),
             registry.js (clé de panneau -> composant), panels.js (Jobs/Profils/Signalements/
             Providers/Textes/Tuiles/FicheClub/SettingsInfo…), Dashboard, CategoriesManager,
             ContributionsQueue, FieldInput, SortableList, ui/{ImageField,GalleryField,SaveStatus}
modules/
  football/  manifest, providers.js (contrat), apifootball.js, thesportsdb.js (secondaire),
             syncCompetition.js, syncSquads.js, syncEvents.js, syncLineups.js, discoverPlayers.js,
             trackPlayers.js, jobs/{sync,liveSync,squads,events,lineups,discoverBelgians,trackPlayers}.js,
             admin/, migrations/
  votw/      "11 de la semaine" — design + schéma, désactivé
  forum/     forum optionnel — manifest + schéma, désactivé
  fm/        Football Manager (verticale future) — manifest stub, désactivé
supabase/
  schema.sql             socle : profiles, entries, site_settings, categories, contributions,
                         interactions (comments/votes/reports), schema_migrations, audit_log,
                         job_runs, RLS, trigger handle_new_user (auto-profil à l'inscription)
  migrations/0001_core.sql   copie du core
```

---

## 4. Variables d'environnement (⚠️ ne jamais committer les valeurs)

Sur Vercel (Production + Preview) :
- `NEXT_PUBLIC_SUPABASE_URL` — URL du projet Supabase (`https://pfyugigtqkqhgwxbzsdv.supabase.co`).
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — clé anon **public** (type **Config**, pas Secret : les
  `NEXT_PUBLIC_*` doivent être exposées au client au build).
- `NEXT_PUBLIC_ADMIN_EMAIL` — email admin (indicatif).
- `SUPABASE_SERVICE_ROLE_KEY` — **secret**, serveur uniquement (jobs, bypass RLS). SANS `NEXT_PUBLIC_`.
- `JOBS_SECRET` — protège l'endpoint `/api/jobs/[key]` (cron).
- `CRON_SECRET` — secret Bearer partagé avec le cron Supabase qui appelle le dispatcher live. Peut
  être distinct de `JOBS_SECRET`. La valeur est stockée dans Vercel et Supabase Vault, jamais dans Git.
- `APIFOOTBALL_KEY` — clé API-Football (provider principal).
- `THESPORTSDB_KEY` — provider secondaire/test (défaut `3`).

Piège vécu : mettre une `NEXT_PUBLIC_*` en type **Secret** sur Vercel → le client reçoit `undefined`
→ client Supabase cassé → 500. Toujours en **Config**. Et **redeploy sans cache** après un changement d'env.

---

## 5. Base Supabase — tables importantes

**Socle** (`supabase/schema.sql`) : `profiles` (id, username, role member|admin), `entries`
(contenus éditoriaux polymorphes : collection, title, slug, body, cover_url, images, category, seo,
published, **deleted_at** soft-delete, search tsvector `'simple'`), `site_settings` (id=1, `data`
jsonb — y vivent **labels/tiles/club_sections/home/competition_hub**), `categories`, `contributions`, `comments/votes/
reports` (interactions polymorphes target_type/target_id), `schema_migrations`, `audit_log`,
`job_runs`. RLS partout (lecture publique du publié, écriture admin via `is_admin()`).
Trigger `handle_new_user` : crée un `profiles` (role member) à chaque inscription.

**Football** (`modules/football/migrations/*`) :
- `competitions` : id, name, slug, provider ('apifootball'|'thesportsdb'), **external_id** (id ligue
  provider), logo_url, **banner_url** (décor), **zones** jsonb `[{label,color,from,to}]`, **position**
  (ordre, 0=premier), **rating_min** (seuil apparitions pour classement des notes),
  **competition_type** ('league'|'cup'), **public_visible** (permet de synchroniser une ligue
  étrangère sans l'afficher dans les sélecteurs publics), source/**locked**/synced_at/**ext** (jsonb : coverage,
  country, country_flag, providerName, season…). Depuis `0019`, le portail possède ses champs
  séparés : `portal_background_url`, `portal_border_color`, `portal_overlay`, `portal_title` et
  `portal_subtitle`, sans modifier le bandeau de la page détail. Depuis `0026`, `live_enabled`
  active explicitement le job direct pour cette compétition et `live_refresh_seconds` documente
  la cadence cible (30 à 900 secondes).
- `clubs` : name, short_name, city, logo_url, **team_type** (first_team|reserve|u23|women),
  **parent_club_id** (réserves/U23), source/external_id/locked/synced_at/ext. Depuis `0016` :
  nickname, founded_year, description, website_url, couleurs, informations du stade et honours jsonb.
- `players` : name, club_id, position (Goalkeeper/Defender/Midfielder/Attacker), number,
  nationality, **country** (pays du championnat), competition, age, birth_date, photo_url, active,
  **tracked**, source/external_id/
  locked/synced_at/ext.
- `coaches` : name, club_id, photo_url, source/external_id/locked/synced_at/ext. Les saisies manuelles
  verrouillées sont prioritaires ; le job ciblé `football.coaches` alimente les autres.
- `seasons` : competition_id, label, **zones_by_phase** jsonb (`{ "Regular Season": [...] }`) pour
  isoler les règles de classement par saison et phase.
- `matches` : competition_id, season_id, home_club_id, away_club_id, home_score, away_score,
  status (scheduled|live|finished|postponed), minute, kickoff, source/external_id/locked/synced_at,
  **round_raw** (libellé provider brut), **phase** (ex. "Regular Season"), **round_number**,
  matchday (= round_number), provider, ext.
- `match_events` : match_id, minute, type (goal|assist|yellow|red|sub), player_id, club_id,
  **player_name/assist_name/detail** (dénormalisés, timeline lisible), source.
- `match_lineups` : formation officielle par match et club, avec source/verrou/synchro. Une correction
  admin verrouillée n'est jamais remplacée par le provider.
- `match_player_stats` : composition et performance individuelle par match : titulaire/remplaçant,
  numéro, poste/grille, capitaine, minutes, note, buts, passes, arrêts, buts encaissés et cartons.
  Le lien `player_id` peut rester vide si l'effectif n'a pas encore été importé ; le nom provider est
  conservé pour que la composition reste lisible.
- `player_season_stats` : player_id, competition_id, season, appearances, lineups, minutes, goals,
  assists, yellow, red, rating, source/external_id/synced_at,
  **unique(player_id,competition_id,season)** depuis la migration `0012`.
- Vues dérivées : `standings`, `top_scorers`, `top_assists` (⚠️ **phase-blind** : on privilégie le
  **calcul client** `lib/standings.computeStandings` scoppé par phase, cf. pièges).

`votw`, `forum` = schémas définis mais **modules désactivés**.

---

## 6. Migrations (fichiers présents)

Socle : `supabase/schema.sql` (= `supabase/migrations/0001_core.sql`).
Football : `modules/football/migrations/0001_init` → `0020_match_lineups` (init, players_tracking,
competition_slug, player_stats, players_events, events_names, rounds_phases, competition_position,
banner_zones, rating_min, types_relations, statistiques joueur séparées par compétition, textes
éditoriaux des bandeaux de compétition, visibilité publique des compétitions, pays du joueur,
zones de classement par saison/phase).
Autres : `modules/votw/migrations/0001_init`, `modules/forum/migrations/0001_init`.

⚠️ **Migrations passées à la main** dans Supabase. Le code est tolérant (tri client, fill-if-empty)
mais certaines fonctions restent inactives tant que la colonne n'existe pas. **Vérifier que TOUTES
les migrations football 0001→0019 sont passées** sur le projet (surtout position/banner/zones/
rating_min/competition_type/parent_club_id/team_type et `0012` avant toute nouvelle synchro des
effectifs/stats, puis `0013` pour éditer les titres de bandeau). Une colonne manquante n'affiche plus de page
blanche (résilience ajoutée) mais désactive la feature liée.

---

## 7. API-Football & sync

**Provider principal = API-Football (`v3.football.api-sports.io`)** via `modules/football/apifootball.js`
(header `x-apisports-key`). TheSportsDB = secondaire (contrat identique, `thesportsdb.js`).

**IDs provider utilisés** : Jupiler Pro League `external_id = 144`, Challenger Pro League
`external_id = 145`, Croky Cup `external_id = 147`, provider `apifootball`.
**Saison de dev = 2024** (le plan **gratuit** ne donne accès qu'aux saisons
**2022→2024** ; 2026 = plan payant). Le champ Saison des jobs accepte `2024` ou `2024-2025` (on
extrait l'année).

**Contrat provider** (`providers.js`) : un provider expose `{ key, fetchLeagueInfo, fetchClubs,
fetchMatches, fetchLiveMatches, fetchSquadPlayers, fetchPlayerSeason, fetchEvents }`. Chaque
compétition choisit son provider (colonne `provider`) → **aucune logique JPL en dur**, multi-sources.

**Orchestrateurs** : `syncCompetition` (mode full = clubs dérivés des matchs + enrichis + tous les
matchs + coverage + logo/nom/pays/drapeau si vide ; mode live = journée courante, afin de conserver
aussi le passage du direct au statut terminé),
`syncSquads` (effectifs + `player_season_stats` scoppées par compétition/saison en même temps,
0 requête en plus — met `tracked=true`),
`syncEvents` (événements terminés incrémentaux ou événements live renouvelés, plafonné), `syncLineups` (formations +
performances individuelles, incrémental, matchs récents d'abord et **3 matchs/run par défaut**),
`discoverBelgians`/`trackPlayers`
(suivi belges à l'étranger : discovery limitée aux clubs de la compétition demandée + tracking
ciblé `tracked=true`, tous deux scoppables avec `competitionId`).

**Jobs** (`lib/jobs.js`) : `football.sync`, `football.live-sync`, `football.squads`,
`football.events`, `football.lineups`, `football.discover-belgians`, `football.track-belgians`.
Chaque job accepte un
`competitionId` (sinon : toutes) → **sync indépendante par compétition** (« Sync Pro League » vs
« Sync Croky Cup »). Déclenchement :
- Admin → **Données & sync → Jobs** : sélecteur de compétition + saison + boutons (route
  `/api/admin/run-job`, sécurisée par **rôle admin via JWT**, aucun secret côté client).
- `/api/jobs/[key]?season=&competitionId=` accepte POST avec `x-jobs-secret` et GET avec Bearer
  `CRON_SECRET`/`JOBS_SECRET`. Le GET est compatible Vercel Cron.
Les jobs écrivent via le client **service-role** (`getAdmin()`), seul moyen de contourner la RLS
côté serveur. Le rapport de job affiche le **nom réel de la ligue** (auto-vérification de l'id) +
compteurs. Traces dans `job_runs` + Dashboard.

**Coverage flags** : stockés dans `competitions.ext.coverage` (via `/leagues`). Gating : la sync
effectifs/events ne s'exécute que si la ligue expose la donnée.

**Rounds/phases (générique)** : `league.round` provider (ex. "Regular Season - 1", "8th Finals") est
parsé en `round_raw` + `phase` + `round_number`. Groupement/stats se font **par phase + tour** →
championnat (journées) ET coupe (tours) sans hardcode ; les barrages ne polluent pas les stats du
championnat principal.

---

## 8. Protection données manuelles vs provider (RÈGLE À NE PAS CASSER)

- Champs **owned by provider** (upsert par `(source, external_id)`) : name/logo/score/status… Ils
  sont écrasés à chaque sync **sauf** si la ligne est **`locked = true`** (verrou global, admin).
  `upsertExternal` **saute** toute ligne verrouillée.
- `competitions.logo_url` : rempli par la sync **seulement si vide** → **logo manuel prioritaire**.
- **Jamais touchés par la sync** (hors `source/external_id/ext/synced_at/owned`) : `banner_url`,
  `zones`, `position`, `competition_type`, `rating_min`, `parent_club_id`, `team_type`, et tout ce
  qui vit dans `site_settings.data` (**labels, tiles, club_sections**). C'est structurel : ces
  champs ne sont pas dans les `ownedFields` des upserts.
- `ext` (jsonb) = payload brut provider **isolé** des champs éditoriaux.

**À NE PAS FAIRE** : ajouter `logo_url`, `banner_url`, `zones`, etc. aux `ownedFields` d'un upsert ;
faire écrire la sync dans `site_settings.data` ; ré-injecter `data/images/seo` dans les entités
football (bug déjà corrigé dans EntityManager).

---

## 9. Systèmes administrables (image=décor / contenu=dynamique)

- **Textes** (`lib/labels.js` + admin Réglages → Textes) : `L(key, fallback)` partout. Surcharge
  dans `site_settings.data.labels`. Défauts inline dans le code (marche sans config).
- **Bannière compétition** : `competitions.banner_url` (décor, aucun texte intégré). Défaut
  `public/competition-banner.png`. Header = overlay HTML/CSS (`CompetitionHeader`). Son titre et son
  sous-titre sont modifiables par compétition avec `header_title`/`header_subtitle` ; les valeurs
  vides retombent automatiquement sur le nom puis sur « pays · saison ».
- **Logos** : compétition `logo_url` (auto si vide, sinon manuel prioritaire) ; clubs `logo_url`
  (auto, protégé par verrou).
- **Fonds de tuiles** (`lib/tiles.js` + admin Réglages → Tuiles) : par tuile (`topscorer`,
  `topassist`, `cleansheet`, `note`, `upcoming`) → `background_url`, `overlay`, `accent`, `enabled`.
  Stocké dans `site_settings.data.tiles`. Accents par défaut si non défini.
- **Ordre des compétitions** : `competitions.position` (0 = premier). Tri **côté client** partout
  (fallback nom) — `/competitions`, `/matchs`, `/classement`, sélecteurs.
- **Zones de classement** : `competitions.zones` = `[{label,color,from,to}]`, éditeur dédié en admin
  reste le fallback historique. La configuration active vit dans `seasons.zones_by_phase` et se
  modifie dans Admin → Football → Saisons. Rendu = rang coloré + légende (`StandingsTable`) +
  positions colorées dans le Top 5. Une phase absente n'hérite d'aucune autre phase.
- **Fiche club — sections** (`lib/clubSections.js` + admin Réglages → Fiche club) : activer/masquer/
  ordonner (Effectif, Équipes liées, Derniers matchs, Prochains matchs). Côté visiteur : sections
  **pliables/dépliables** (préférence mémorisée en `localStorage`). Masquer ≠ supprimer.

---

## 10. Pages publiques existantes

Accueil `/` (placeholder). `/belges-a-l-etranger` (première page cœur produit : joueurs belges
suivis hors Belgique, recherche, filtres pays/championnat/poste, cartes club + stats saison,
état vide exploitable). `/competitions` (liste, client, état chargement/erreur explicite, type
Championnat/Coupe) + `/competitions/[slug]` (header overlay, onglets Vue d'ensemble / Matchs /
Classement pour une ligue ou Tours pour une coupe / Clubs / Joueurs / Stats, sélecteur de saison,
fond global discret, poussoir direct entre les compétitions qui conserve l'onglet courant). Les
matchs, classements, clubs et chiffres de cette page sont scoppés par la saison sélectionnée.
`/matchs` (sélecteur compétition + saison + phase, vraie vue Calendrier avec navigation entre
journées/tours + ancienne vue Liste) + `/matchs/[id]` (fiche premium, composition responsive,
formations, performances et timeline lisible). `/classement`
(sélecteur compétition + saison + phase,
calcul client, zones). `/clubs/[id]` (entraîneur en tête + sections pliables). `/players/[id]` (stats
saison). `/recherche` (unifiée). Auth : `/login` (OAuth Google/Twitch/Discord + email + inscription +
mot de passe oublié), `/reset`, `/compte`, `/auth/callback` (redirige selon rôle). `/[collection]`
+ `/[collection]/[slug]` (contenus éditoriaux génériques, ex. `news` → `/actus`). `/proposer/[collection]`
(contribution membre).

**Vue d'ensemble compétition** : Top 5 (forme V/N/D + positions colorées par zone + légende),
Résultats (dernière journée complète, couleurs V/N/D, glow score), Prochains matchs (état vide propre
« Saison terminée »/« Aucun match à venir »), bloc **Leaders** (Meilleur buteur / Meilleur passeur /
**Clean sheets gardien**, cartes premium cliquables → ancres Stats `#buteurs/#passeurs/#cleansheets`),
bloc **Autres statistiques** (Club en forme, Meilleure attaque/défense), chiffres secondaires.
**Stats** : grille 3×2 (Buteurs, Passeurs, Clean sheets GK, Minutes, Titularisations, Meilleures
notes) avec leader mis en avant (or/argent/bronze) ; notes filtrées par `rating_min`.

**Comportement Coupe** : le type effectif est déterminé par `competition_type`, le type remonté par
le provider (`ext.providerType`) ou, pour les anciennes lignes, les libellés de tours. Une coupe ne
produit jamais de classement à points. Dans `/classement`, elle affiche une vue par tours/matchs ;
sur sa page, l'onglet « Classement » devient « Tours ». La Vue d'ensemble remplace le Top 5 et les
statistiques de championnat par le tour sélectionné et ses chiffres. Implémentation générique dans
`lib/competitionType.js` + `components/football/CupRounds.js` (aucun nom de compétition en dur).

**Routes compétition** : tous les liens passent par `lib/competitionRoutes.js`. L'URL publique est
normalisée (`Croky Cup` → `/competitions/croky-cup`) même si une ancienne ligne possède un slug avec
espaces/majuscules. La page détail résout aussi les anciens slugs, l'identifiant et le nom normalisé :
aucune correction de donnée ou migration n'est requise pour conserver les anciens accès.

---

## 11. Administration V2

Shell forcé sombre (`app/admin/layout.js`, `[data-force-dark]`), garde d'accès (rôle admin), menu
latéral desktop et tiroir mobile. La navigation possède une recherche, des catégories repliables,
un état actif et un fil d'Ariane. Sections (`config/admin.js`) : **Accueil** ; **Contenu** ;
**Compétitions** ; **Clubs & effectifs** ; **Match Center** ; **Synchronisation** ; **Apparence du
site** ; **Communauté** ; **Avancé**. Les affectations et carrières sont visuellement secondaires
sous Joueurs. L'ancien doublon visible Jobs/Historique sync est fusionné en **Jobs et historique**.
Les anciennes URLs restent compatibles.

Le tableau de bord montre les compteurs, les erreurs de jobs, les dernières synchronisations et les
accès rapides. `EntityManager` : CRUD générique piloté par spec (types de champ : text, number,
bool, image, select, relation recherchable, datetime, zones…), recherche et filtres. Les tables
volumineuses sont paginées côté Supabase par 40 lignes : joueurs, affectations, carrière, matchs,
événements, formations et performances. Joueurs propose en plus club, actif/inactif et suivi
Belfoot ; il ne déplie plus tous les clubs en une page.

Le panneau Portail compétitions édite son bandeau général, ses textes et son overlay ; les portes
individuelles restent dans Football → Compétitions. Le panneau Accueil édite
le hero, les appels à l'action, les titres/sous-titres, l'ordre et la visibilité des blocs sans
modifier le code.

---

## 12. Auth

OAuth Google/Twitch/Discord (repris de VCH, neutralisé, générique via `siteConfig.auth.providers`)
+ email/mot de passe + reset. Flux implicite (redirectTo `/auth/callback` qui redirige selon rôle :
admin→`/admin`, sinon→`/compte`). `handle_new_user` crée le profil. Promotion admin manuelle :
`update profiles set role='admin' where id=(select id from auth.users where email=...)`.
URLs à configurer côté providers : redirect URI = `https://<REF>.supabase.co/auth/v1/callback`.
Côté Supabase : Site URL = domaine + Redirect URLs (`/auth/callback`, `/reset`, localhost).

---

## 13. Bugs connus / pièges à NE PAS casser

- **Vues SQL `standings`/`top_scorers`/`top_assists` sont phase-blind** (mélangent championnat +
  barrages). Le front utilise le **calcul client par phase** (`computeStandings`) — ne pas revenir
  aux vues pour l'affichage compétition.
- **Meilleure attaque/défense** : filtrer sur un **nombre de matchs représentatif** (sinon un club à
  2-3 barrages ressort). Déjà fait (`eligible = played >= max(3, maxPlayed*0.5)`).
- **Clean sheets = gardien** : dès que `football.lineups` a traité les matchs, ils sont attribués au
  gardien réellement titulaire avec 0 but encaissé. Tant qu'aucune performance par match n'existe,
  le front garde l'ancien fallback (clean sheets du club attribués au GK n°1 par minutes).
- **Notes** : seuil d'apparitions `rating_min` obligatoire (sinon un joueur à faible temps de jeu
  ressort premier).
- **Stats joueur par compétition** : le front filtre toujours `player_season_stats` par
  `competition_id` + saison. Ne jamais revenir à une map par `player_id` seul. La migration `0012`
  doit être passée avant les jobs `football.squads`/`football.track-belgians`, puis il faut relancer
  ces jobs pour chaque compétition afin de reconstruire les lignes séparées. Les anciennes lignes
  sans `competition_id` restent visibles comme « Non attribuée » sur la fiche joueur, mais sont
  volontairement ignorées sur les pages compétition.
- **Classements multi-saisons** : ne jamais appliquer directement `competitions.zones` à toutes les
  phases. Utiliser `zonesForPhase(competition, season, phase, primaryPhase)`. Depuis `0015`, une
  phase absente de `seasons.zones_by_phase` n'affiche aucune couleur. Les pages compétition,
  `/classement` et `/matchs` filtrent aussi les matchs via `season_id`.
- **Ne pas trier en base par une colonne potentiellement absente** (ex. `order("position")`) → tri
  **client** avec fallback, sinon page vide si migration en retard.
- **`NEXT_PUBLIC_*` en Secret sur Vercel** = 500. Toujours Config + redeploy sans cache.
- **`getAdmin()`/service-role** : SERVEUR uniquement (jamais importé côté client). Les jobs échouent
  sans lui (RLS bloque les écritures anon).
- **EntityManager** : ne pas réintroduire l'injection `data/images/seo` (colonnes inexistantes sur
  les tables football → erreur « Could not find the 'data' column »).
- **Quota API-Football gratuit** : effectifs = 1 requête/club (paginé) → l'import des ~18 clubs peut
  taper la limite (100/jour). Étaler, ou sync par compétition. Saisons gratuites 2022→2024 seulement.
- **Compositions & performances** = jusqu'à 2 requêtes/match (`/fixtures/lineups` et
  `/fixtures/players`). Le job est séparé, exige une compétition et reste plafonné à 3 matchs par défaut
  (20 maximum). Ne jamais le remettre dans `football.sync` ni le lancer sans filtre avec un gros plafond.
- **Bannière** ~2 Mo (`public/competition-banner.png`) : à compresser/WebP un jour.

---

## 14. TODO ouverts (par priorité indicative)

> **Roadmap — décisions produit (2026-09-19, avec l'utilisateur).**
> - **Coupes d'Europe (C1 Champions League / C3 Europa / C4 Conference)** = football de CLUBS →
>   rejoignent l'**onglet « Compétitions » existant** (PAS un nouvel onglet, PAS sous Diables Rouges
>   qui est la sélection nationale). À synchroniser/suivre **plus tard** (appels API → mois Pro).
>   Angle éditorial : clubs belges en Europe + coefficient UEFA.
> - **Éviter d'empiler les onglets de nav** : privilégier le regroupement plutôt que d'en ajouter.
> - **Onglet « Communauté » avec les forums encore manquant** : le module `forum` est déjà scaffolé
>   dans le repo (comme `votw` l'était) → chantier à activer/brancher (nav, admin, pages).
> - **« Matchs » retiré de la nav** (redondant avec Compétitions ; page `/matchs` toujours joignable).
> - **votw pour les Diables / compétitions** : le moteur le supporte DÉJÀ (`votw_sessions.competition_id`).
>   Créer une session sur une compétition nationale = « 11 des Diables » sans nouveau code moteur. Reste
>   à décider l'affichage (un « Votez le 11 des Diables » sous `/diables-rouges` plutôt que dans `/onze`)
>   et la notion de « journée » pour un tournoi. Dépend de données nationales = mois Pro.

> **Chantier conçu (à venir) — Notes & Diable du match des Diables Rouges.** Même famille que votw
> (vote communautaire par membre, fenêtre, résultat figé). Décisions verrouillées avec l'utilisateur :
> **note /10**, **Belgique A uniquement**, **ouverture auto à la fin du match + fermeture ~3-4 jours
> après** (override admin). Modèle : `player_ratings` (match_id, player_id, member_id, rating ;
> `unique(match,member,player)`) + `motm_votes` (match_id, member_id, player_id ;
> `unique(match,member)`), **gel du résultat par match** à la fermeture (archive consultable, rien à
> recalculer). Puis **vue d'agrégation annuelle** (comme `votw_appearances`) pour le **bilan de
> décembre** : meilleure moyenne (avec **seuil mini de matchs notés**, réglable admin), meilleur
> buteur (`match_player_stats`), plus souvent élu Diable du match. UX : bloc sur `/diables-rouges` au
> coup de sifflet final (cartes joueurs notables = qui a joué côté Belgique) + archive par match.
> Communautaire = zéro API ; les buts/qui-a-joué = `match_player_stats` = API (mois Pro). À faire
> **après le votw sous-lot 3**. Candidat socle : « notation communautaire d'entités par événement ».

> **Data — `season_id` NULL sur d'anciens matchs (legacy, PAS un bug d'import).** Constaté sur la JPL
> 2024. **Vérifié** : `syncCompetition` (via `ensureSeason` + `season_id` dans les champs écrits) ET
> `syncNationalTeam` (seasonMap construit pour chaque compétition) posent bien `season_id` à l'import
> → un sync 2026 sera correct, pas de correction de code. Les NULL sont du **legacy** (import d'une
> version antérieure). Nettoyage : UPDATE ciblé passé pour la JPL 2024 ; backfill général sûr
> disponible (ne remplit que les compétitions à **une seule** saison). Filet en place côté
> `generateEligibles` (signale « matchs sans saison » au lieu d'un 0 muet).

1. **P0 sécurité issu de `BELFOOT_AUDIT.md`** : verrouiller le rôle des profils, assainir le HTML
   riche/contributions, versionner les policies Storage, puis mettre Next/Tiptap à niveau dans des
   lots séparés. Ne pas ouvrir davantage les inscriptions/contributions avant ces correctifs.
2. **P1 fiabilité data** : automatiser le suivi des migrations, rattacher les matchs provider à
   `season_id`, séparer effectif et `tracked`, harmoniser `locked`, faire remonter les erreurs DB et
   verrouiller les jobs pour protéger le quota API.
3. **Tests/CI/observabilité** : tests RLS + provider + Playwright, CI avant `main`, error boundaries
   et monitoring. Le build seul ne détecte pas toutes les erreurs runtime.
4. **Valider le nouvel accueil sur données réelles** et ajuster les sélections éditoriales. Le hero,
   les matchs, les Belges suivis, la JPL et les actus sont construits ; le bloc Europe existe mais
   reste masqué par défaut. Aucun appel provider n'est effectué par l'accueil.
5. **Suivi des Belges à l'étranger** (cœur produit) : exercer `discover-belgians` + `track-belgians`,
   page annuaire V1 construite ; prochaine étape = ajouter les compétitions étrangères masquées,
   exercer les jobs, puis construire le top/récap des Belges du week-end.
6. **Éditorial** : structurer Mercato (Vérifié/Rumeur/Démenti), En bref, analyses et scouting ;
   l'accueil consomme déjà automatiquement les actualités publiées.
7. **Récap des Belges du week-end** : exploiter `match_player_stats` maintenant disponible pour
   construire une sélection datée (buts, passes, notes, minutes), avec seuils/sélection éditables.
8. **Europe belge** : ajouter C1/C3/C4 comme compétitions synchronisées, mettre en avant tout match
   impliquant un club belge et créer un bloc/page coefficient UEFA (association + clubs). Prévoir
   une source coefficient vérifiable et une surcharge admin avant automatisation complète.
9. **Challenger Pro League / réserves** : migration `0018` prête (compétition 145 + saison
   2024-2025). Après application, lancer `football.sync` puis `football.squads` uniquement sur la
   Challenger. Club NXT, Jong Genk, RSCA Futures et Jong KAA Gent sont reliés automatiquement à
   leur parent sans perdre leurs propres matchs, classement et fiche ; vérifier ensuite les liens.
10. **Passer en plan payant** API-Football pour la saison courante (le code est prêt : changer `season`).
11. Régler les Zones JPL par saison/phase. Pour la Croky, renseigner idéalement Type = `cup` en admin ; le front est
   désormais résilient et la détecte aussi via le provider/les tours si cette valeur manque encore.

---

## 15. Dernières décisions produit / UI

- Header compétition : logo plus gros, drapeau pays, liseré tricolore belge subtil, style sombre/premium.
- Fond global discret sur la page compétition (profondeur, liant entre blocs).
- Tuiles leaders : contour d'accent gardé **même avec image de fond** ; filigranes teintés
  (ballon doré / chaussure rouge / gant cyan / étoile violette) ; **fonds administrables** (accent,
  overlay, image, on/off).
- Leaders = Meilleur buteur / Meilleur passeur / **Clean sheets gardien** (la note reste en Stats).
- « Voir tout » et cartes de la Vue d'ensemble **restent dans la compétition courante** (onglets +
  ancres), plus jamais de saut vers une autre compétition.
- Résultats/Prochains matchs en **mode compact**, blocs à **hauteur égale**.
- Sync **indépendante par compétition** ; aucune compétition « par défaut » dans le code.

---

## HOW_TO_RESUME

```bash
# 1. Installer
npm install

# 2. Env local (ne pas committer)
cp .env.local.example .env.local   # remplir avec les clés Supabase + APIFOOTBALL_KEY…

# 3. Lancer en dev
npm run dev                        # http://localhost:3000

# 4. Build (toujours vérifier avant de pousser)
npm run build

# 5. Migrations : SQL Editor de Supabase, dans l'ordre :
#    supabase/schema.sql (socle), puis modules/football/migrations/0001_init → 0020.
#    (⚠️ migration d'abord, rechargement du site ensuite)

# 6. Git : brancher, committer, pousser sur main -> Vercel redéploie
git add -A && git commit -m "..."
git push origin main
```

**Où sont les pièces clés** : provider API-Football = `modules/football/apifootball.js` ;
orchestrateurs = `modules/football/sync*.js` ; jobs = `modules/football/jobs/` + `lib/jobs.js` ;
runners = `app/api/jobs/[key]/route.js` (secret) + `app/api/admin/run-job/route.js` (rôle admin) ;
classement client = `lib/standings.js` ; header = `components/football/CompetitionHeader.js` ;
ligne de match = `components/football/MatchRow.js` ; classement UI = `components/football/StandingsTable.js` ;
compositions = `components/football/MatchLineups.js` + `modules/football/syncLineups.js` ;
admin générique = `components/admin/EntityManager.js` + `config/football-admin.js` ;
panneaux admin = `components/admin/panels.js` + `registry.js` ; page compétition (la plus riche) =
`app/competitions/[slug]/page.js` ; détection ligue/coupe = `lib/competitionType.js` ; vue tours de
coupe = `components/football/CupRounds.js` ; URL/résolution rétrocompatible des compétitions =
`lib/competitionRoutes.js`.

---

## CHANGELOG_DE_PASSATION

### 2026-09-17 — ChatGPT — compositions et performances individuelles par match

- Migration `0020_match_lineups.sql` : nouvelles tables publiques/admin `match_lineups` et
  `match_player_stats`, avec relations match/compétition/club/joueur, champs provider isolés,
  verrouillage manuel, index et RLS.
- API-Football expose maintenant les formations/titulaires/remplaçants via `/fixtures/lineups` et
  les minutes, notes, buts, passes, arrêts, buts encaissés et cartons via `/fixtures/players`.
- Nouveau job indépendant `football.lineups` : compétition obligatoire,
  matchs terminés/récents d'abord, import incrémental, 3 matchs par run par défaut et 20 maximum.
  Le plafond est éditable dans Admin → Jobs. Aucun appel n'est effectué depuis une page publique.
- La fiche match affiche les deux compositions côte à côte sur desktop et via un poussoir domicile/
  extérieur sur mobile, avec formation, banc et performances. Les intitulés passent par les Textes.
- La page compétition calcule désormais les clean sheets avec le gardien réellement titulaire dès
  que les performances existent, sinon elle garde le fallback historique. La fiche joueur affiche
  ses dernières performances et renvoie vers les matchs.
- Admin → Football permet de corriger/verrouiller formations et joueurs d'une composition.
- `0018_challenger_pro_league.sql` est rendu compatible avec une ancienne ligne possédant déjà
  `external_id=145` et ajoute son propre garde-fou `public_visible`.
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices + `git diff --check`.
  Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — personnalisation complète du portail et des Leaders

- Migration `0019_competition_portal_style.sql` : chaque compétition peut avoir un fond, un contour,
  un overlay, un titre et un texte spécifiques à sa porte du portail, indépendamment du bandeau et
  des textes de sa page détail. Vide = fallback automatique sur le bandeau existant.
- Admin → Football → Compétitions expose clairement les deux ensembles de champs. Cela permet par
  exemple d'avoir un bandeau Croky sur la page détail et une composition différente sur sa porte.
- Nouveau panneau Admin → Réglages → Portail compétitions : sur-titre, titre, introduction, image
  générale et assombrissement du bandeau de `/competitions`.
- Admin → Réglages → Tuiles sépare maintenant « Reflet / accent » et « Contour ». Le contour choisi
  reste appliqué même lorsqu'une image de fond est présente ; il n'est plus forcé en blanc.
- Aucune consommation API supplémentaire. Les anciennes configurations restent valides grâce aux
  fallbacks.

### 2026-09-17 — ChatGPT — préparation Challenger Pro League

- Migration `0018_challenger_pro_league.sql` : crée ou complète sans doublon la Challenger Pro
  League (`apifootball`, ID 145), visible dans le portail, position 10, format championnat, texte
  éditorial modifiable et saison `2024-2025` exploitable avec le quota gratuit.
- Aucune zone de classement n'est préremplie : le format et les couleurs restent à valider puis à
  saisir dans `seasons.zones_by_phase`, comme pour la JPL.
- Après chaque synchronisation complète, Club NXT, Jong Genk, RSCA Futures et Jong KAA Gent sont
  reliés au club parent connu et typés U23 si ces champs sont encore vides/génériques. Un club
  verrouillé ou une relation déjà saisie n'est jamais écrasé.
- Ordre après migration : lancer `football.sync` saison `2024`, compétition Challenger seulement,
  puis `football.squads` quand le quota le permet. Aucun appel API n'est ajouté au chargement public.

### 2026-09-17 — ChatGPT — portail Compétitions Belfoot

- `/competitions` n'est plus une simple grille de petites tuiles utilitaires : nouveau bandeau
  éditorial Belfoot et grandes « portes » visuelles utilisant logo, bannière et textes déjà
  administrables de chaque compétition.
- Les cartes différencient championnat et coupe et proposent des accès directs vers Vue d'ensemble,
  Matchs, Classement/Tours et Clubs. Elles ne recopient volontairement ni résultats, ni classement,
  ni statistiques : le portail oriente vers ces contenus sans faire doublon.
- Le titre, l'introduction et les textes génériques du portail passent par `useLabels`
  (`competitions.kicker`, `competitions.title`, `competitions.intro`, etc.).
- Aucune migration et aucun appel provider supplémentaire. Les futures compétitions publiques
  héritent automatiquement du même rendu.

### 2026-09-17 — ChatGPT — accueil Belfoot et fiche club mobile compacte

- La fiche club propose maintenant un retour contextualisé vers l'onglet Clubs de sa compétition.
- Sur mobile, la longue pile d'accordéons est remplacée par des pastilles horizontales et une seule
  rubrique visible à la fois. Le rendu desktop en accordéons reste inchangé ; le hero mobile est
  aussi légèrement compacté.
- L'ancien accueil placeholder est remplacé par une vraie home Belfoot fidèle à la maquette produit
  historique : hero « Les Belges. Partout dans le monde. » avec compteurs, grand bloc JPL en trois
  colonnes, Belges à suivre, En forme + Belge du moment, tour des championnats, actualités et En bref.
- Tous ces contenus réutilisent uniquement Supabase ; la page ne déclenche aucun appel API-Football.
  Les états vides restent présentables quand le quota empêche encore d'alimenter une donnée.
- Admin → Réglages → Page d'accueil permet d'éditer tous les textes du hero et des boutons, son grand
  visuel, ainsi que titre, sous-titre, lien, visibilité et ordre de chaque bloc. Le bloc Europe est
  prêt mais masqué par défaut.
- Nouvelle migration : **aucune** (`site_settings.data.home` est un jsonb existant).
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices + `git diff --check`.
  Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — stades automatisés et clarification Club NXT/D2

- Le panneau Réserves/U23 préparé localement a été retiré avant push : `team_type` et
  `parent_club_id` étaient déjà éditables dans Football → Clubs.
- Une équipe liée reste une entité sportive autonome. Exemple : Club NXT peut garder Club Brugge
  comme parent **et** jouer en Challenger Pro League ; ce sont les matchs/`competition_id` qui
  déterminent sa compétition, son classement et ses statistiques. Le vrai chantier est donc
  l'import D2, pas une deuxième interface de relation parent.
- L'import clubs récupère maintenant automatiquement, sans requête supplémentaire, l'année de
  fondation et les données de stade déjà renvoyées par API-Football/TheSportsDB : nom, capacité,
  adresse et image.
- Ces informations remplissent seulement les champs vides et ne remplacent jamais un club verrouillé
  ni une correction éditoriale. Elles nécessitent la migration `0016_club_profiles.sql`.
- Le classement d'une fiche club reste déjà automatique à partir des matchs de sa compétition/saison.
- Palmarès : pas de source équipe fiable dans le provider actuel ; conserver l'éditeur manuel en
  attendant un import historique contrôlé. Europe/coefficient UEFA ajoutés à la roadmap.
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices + `git diff --check`.
  Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — synchronisation protégée des entraîneurs

- Contrat provider étendu avec `fetchCurrentCoach`. API-Football interroge `/coachs?team=...` et
  privilégie la carrière courante (pas de date de fin) pour le club demandé.
- Nouveau synchroniseur `syncCoaches` et job `football.coaches`, exposé dans Admin → Jobs sous
  « Entraîneurs ». Il reste séparé de l'import complet : environ une requête API par club, avec
  sélection d'une compétition fortement recommandée pour le quota gratuit.
- Les entraîneurs verrouillés sont détectés **avant** l'appel provider et ne consomment donc aucune
  requête. Les anciens coachs provider ne sont pas supprimés : ils sont simplement détachés du club.
- Admin → Football → Entraîneurs expose la case « Protéger des synchronisations ». Sur la fiche club,
  un coach verrouillé ou manuel reste prioritaire s'il coexiste avec une ligne provider.
- Migration `0017_protect_manual_coaches.sql` : verrouille les entraîneurs déjà saisis manuellement.
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices + `git diff --check`.
  Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — Stats administrables, fiches clubs complètes et zones explicites

- `/matchs` garde les deux modes mais s'ouvre désormais sur **Liste** ; le bouton Liste passe aussi
  avant Calendrier, conformément à la priorité produit.
- L'éditeur des zones montre « Du rang » / « Au rang », un résumé immédiat (« rangs 5 à 16 » ou
  « uniquement le rang 16 »), la validation des bornes et un raccourci « Seulement le rang N ».
  Le cas observé venait d'une plage 5→16 restée enregistrée : changer seulement sa couleur colorait
  logiquement les douze rangs.
- Page Stats refondue : bandeau contextualisé saison/phase, KPI plus lisibles et classements joueurs
  en cartes premium. Nouveau panneau Admin → Réglages → Page Stats, **par compétition**, pour éditer
  titre, sous-titre, noms, accents, visibilité et ordre des sept blocs. Les données restent calculées.
- Fiches clubs enrichies : hero aux couleurs du club, Identité, Classement du club, Statistiques,
  Stade et Palmarès, en plus de l'effectif, équipes liées et matchs. Le classement/stats sont calculés
  sur le couple compétition/saison le plus représenté, afin qu'un seul match de coupe ne remplace pas
  le championnat.
- Admin → Football → Clubs expose tous les contenus éditoriaux ; Admin → Réglages → Fiche club permet
  aussi d'éditer le nom, l'ordre et la visibilité de chaque section.
- Migration `0016_club_profiles.sql` : surnom, fondation, présentation, site, couleurs, informations
  du stade et palmarès jsonb. À appliquer avant d'enregistrer ces champs dans l'admin.
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices de compilation +
  `git diff --check` réussi. Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — vraie vue calendrier

- `/matchs` propose une vue Calendrier, avec une bascule vers la vue Liste historique (la Liste est
  redevenue la vue par défaut dans le lot suivant).
- Bandeau de journées/tours horizontal et responsive : vert = terminé, jaune = à venir, rouge =
  direct. La première journée non terminée est sélectionnée automatiquement ; si tout est terminé,
  la dernière journée s'ouvre.
- Carte centrale avec précédent/suivant, plage de dates, compteur de rencontres terminées/directes,
  date et heure de chaque match. Le composant est générique et reste compatible avec les phases de
  championnat et de coupe.
- Filtres compétition, saison et phase conservés ; chaque changement réinitialise proprement la
  journée sélectionnée. Aucune migration supplémentaire.
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices de compilation +
  `git diff --check` réussi. Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — zones de classement par saison et phase

- Correction du bug où les couleurs de la saison régulière restaient actives dans les Champions,
  Europe et Relegation Play-offs. La cause était `competitions.zones`, unique pour toute l'histoire
  et toutes les phases de la compétition.
- Migration `0015_season_phase_zones.sql` : ajout de `seasons.zones_by_phase`. Transition des zones
  existantes vers `Regular Season` pour les saisons antérieures à 2026 ; aucune règle 16 clubs
  n'est copiée vers 2026-2027.
- Nouvel éditeur Admin → Football → Saisons → Zones par phase. Les noms correspondent exactement
  aux phases provider ; une phase non configurée n'affiche aucune zone ni légende.
- Les pages compétition, `/classement` et `/matchs` filtrent désormais réellement les rencontres
  avec `season_id`. Les sélecteurs choisissent la saison la plus récente et réinitialisent phase/tour.
- Préparation du format JPL 2026-2027 : 18 clubs, 34 journées, aucun playoff ; les zones pourront
  être définies uniquement sur `Regular Season` (Europe 1-4, relégation 17-18 selon la règle
  officielle), sans toucher aux anciennes saisons.
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices de compilation +
  `git diff --check` réussi. Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — annuaire des Belges à l'étranger V1

- Nouvelle page `/belges-a-l-etranger`, accessible par « Belges » dans la navigation : joueurs
  belges suivis hors Belgique uniquement, recherche, filtres pays/championnat/poste, regroupement
  de leurs statistiques de la saison la plus récente et état vide explicite avant import.
- Migration `0014_belgians_abroad.sql` : ajout de `players.country` et de
  `competitions.public_visible` (vrai par défaut), avec index de lecture du suivi.
- Une compétition étrangère peut désormais rester disponible dans l'admin et les jobs tout en étant
  masquée du hub Compétitions, du poussoir, de Matchs et de Classement.
- La découverte des Belges est maintenant réellement scoppée : seulement les clubs de la
  compétition choisie, `leagueId` transmis au provider et `competitionId` respecté par le job. Cela
  évite de brûler le quota sur tous les clubs partageant le même provider.
- Correction visuelle mobile du classement : les positions sans zone utilisent un gris ardoise
  lisible ; elles ne ressemblent plus à la zone noire « Relégable ». Navigation rendue défilable
  horizontalement pour accueillir « Belges » sur petit écran.
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices de compilation +
  `git diff --check` réussi. Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — navigation et finition des pages compétition

- Ajout sous le bandeau d'un poussoir visuel avec logo pour passer directement de la Pro League à
  la Croky Cup (et aux futures compétitions), dans l'ordre administrable `position`. L'onglet courant
  est conservé ; « Classement » devient naturellement « Tours » pour une coupe.
- Migration `0013_competition_header_texts.sql` : `header_title` et `header_subtitle` sont éditables
  dans Admin → Football → Compétitions. Ils ne sont pas possédés par le provider et ne sont donc
  jamais écrasés par une synchronisation. Valeurs vides = fallback nom puis pays/saison.
- Correction visuelle des zones : une position sans zone reçoit maintenant un état neutre lisible,
  au lieu d'une pastille noire pouvant faire croire que la 5e place était relégable. Les bornes
  `from`/`to` sont converties et validées explicitement.
- La tuile Top 5 occupe désormais toute sa hauteur sans afficher artificiellement les 16 équipes.
  Le classement complet et les lignes de résultats ont reçu une finition légère : rangs, points,
  contraste du vainqueur, score central, survol et comportement horizontal mobile.
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices de compilation +
  `git diff --check` réussi. La validation finale sur données réelles reste à faire après déploiement.
- Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — statistiques séparées par compétition

- Reproduction visuelle sur la page Croky : les cartes Leaders reprenaient les chiffres Pro League
  (ex. 21 buts/12 passes), car les stats étaient chargées par joueur sans filtre compétition.
- La page compétition filtre désormais les stats par `competition_id` et par année de saison ; une
  donnée absente produit `—` au lieu d'afficher une statistique provenant d'une autre compétition.
- Migration `0012_stats_by_competition.sql` : remplacement de l'unicité `(player_id, season)` par
  `(player_id, competition_id, season)` + index compétition/saison.
- `syncSquads` et `trackPlayers` utilisent la nouvelle clé d'upsert et remontent les erreurs SQL au
  lieu d'annoncer silencieusement un succès. Le tracking peut être scoppé par compétition et filtre
  la réponse API-Football sur l'ID de la ligue/coupe.
- La fiche joueur affiche maintenant la compétition de chaque ligne statistique ; les anciennes
  lignes non scoppées sont libellées « Non attribuée ».
- **Ordre de mise en production obligatoire** : appliquer `0012`, puis lancer `football.squads`
  avec saison `2024` séparément pour Pro League et Croky Cup. Les anciennes lignes ayant pu être
  écrasées, les deux synchronisations sont nécessaires.
- Vérification : `npm run build` réussi sous Next.js 14.2.35 + `git diff --check` réussi.
- Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — accès canonique aux pages de compétition

- Reproduction sur le site public : la carte Croky Cup existait, mais pointait vers
  `/competitions/Croky Cup` et finissait sur « Compétition introuvable ».
- Centralisation des liens compétition avec une URL normalisée (`/competitions/croky-cup`).
- Résolution rétrocompatible par slug exact, identifiant, slug normalisé ou nom normalisé ; le
  correctif fonctionne pour les futures compétitions sans nom codé en dur.
- Liens corrigés dans `/competitions` et dans l'appel à la page complète depuis `/classement`.
- Comportement coupe conservé et vérifié : sélection par tours, finale par défaut, aucun classement
  à points, onglet « Tours », matchs et clubs reliés à la compétition.
- Nouvelle migration : **aucune**.
- Vérification : `npm run build` réussi sous Next.js 14.2.35 + `git diff --check` réussi.
- Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — cohérence championnat/coupe

- Reproduction sur le site public : Croky Cup visible dans `/competitions`, mais `/classement`
  fabriquait un faux classement du 1er tour (140 clubs, victoire = 3 points).
- Ajout d'une détection générique du format (`competition_type` → type provider → analyse des tours).
- API-Football conserve maintenant `league.type` dans `competitions.ext.providerType`, sans écraser
  `competition_type` ni aucun choix admin.
- `/classement` affiche les matchs tour par tour pour une coupe, jamais `J/G/N/P/Pts`.
- Page compétition : onglet « Tours », tour le plus récent par défaut, Vue d'ensemble adaptée aux
  éliminations directes, suppression des blocs Top 5/meilleure attaque/défense pour les coupes.
- `/competitions` : chargement et erreurs explicites + libellé Championnat/Coupe.
- Nouvelle migration : **aucune**.
- Vérification : `npm run build` réussi sous Next.js 14.2.35.
- Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — hiérarchie visuelle du portail Compétitions

- La première compétition selon l'ordre administrable `position` devient la porte principale du
  portail et occupe toute la largeur sur desktop ; les suivantes restent en grille de deux. Aucune
  compétition ni aucun nom n'est codé en dur : changer l'ordre dans l'admin change aussi la mise en
  avant.
- Bandeau global compacté pour laisser davantage de place aux portes, sans retirer ses textes,
  son image ou son overlay administrables.
- Cartes rééquilibrées : logo principal agrandi, accent du badge et halo dérivés de la couleur de
  contour administrable, filet supérieur coloré, contraste du sous-titre renforcé et navigation
  basse plus légère avec effet de verre.
- Le mobile conserve une pile uniforme : la carte principale ne devient large et plus éditoriale
  qu'à partir du breakpoint desktop.
- Nouvelle migration : **aucune**. Vérification : build Next.js 14.2.35 réussi avec variables
  Supabase factices de compilation + `git diff --check` réussi. Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — Belges à l'étranger V2 administrable

- La base existante de `/belges-a-l-etranger` est conservée : bandeau, compteurs, filtres et cartes
  joueurs. La page devient un vrai hub avec cinq modules ordonnables : prochains matchs, forme,
  championnats, dernières performances et annuaire complet.
- Les cartes de championnat servent de filtre et amènent directement à l'annuaire. Les prochains
  matchs sont détectés via les clubs des joueurs suivis, sans requête API depuis le public.
- Le bloc Forme utilise en priorité les cinq dernières lignes `match_player_stats` et retombe sur
  les statistiques de saison tant que les performances par match ne sont pas alimentées. Le récap
  reste dans un état d'attente propre si la migration `0020` n'est pas encore passée.
- Nouveau panneau Admin → Réglages → Belges à l'étranger : textes et image du bandeau, overlay,
  joueur mis en avant manuellement ou automatiquement, visibilité/ordre/textes/couleur de chaque
  module. Stockage dans `site_settings.data.belgians_abroad`, donc aucune migration supplémentaire.
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices de compilation +
  `git diff --check` réussi. Socle : **aucune modification**.

### 2026-09-17 — ChatGPT — import ciblé d'une équipe étrangère (test Burnley)

- Nouveau job `football.team-test` : exige une compétition et un ID équipe API-Football, puis
  importe uniquement le profil du club, ses matchs dans la compétition choisie, les adversaires
  nécessaires à l'affichage et les joueurs belges du club avec leurs statistiques de saison.
- Le provider API-Football expose désormais `fetchClubById` et `fetchTeamMatches`. Le filtre sur
  l'ID de ligue empêche d'importer les matchs de coupe ou d'une autre compétition du même club.
- Admin → Jobs reçoit un champ « ID équipe API » (Burnley `44` par défaut) et le bouton
  « Importer l'équipe test ». Le job reste générique pour tester ensuite n'importe quel club.
- Migration `0021_burnley_test.sql` : ajoute/normalise l'EFL Championship (`external_id=40`) comme
  compétition étrangère masquée, saison `2024-2025`. Elle n'apparaît donc pas dans le portail des
  compétitions mais alimente la page Belges à l'étranger.
- Sur la page Belges, le module Annuaire retrouve la première position sous le bandeau par défaut,
  afin de préserver la base initiale et ses listes déroulantes sur desktop comme sur mobile.
- Correction après validation visuelle : l'annuaire n'est plus présenté comme un module titré et
  ordonnable. Sa barre de recherche, ses listes déroulantes et ses cartes sont épinglées directement
  sous le bandeau, exactement comme dans la base initiale ; les nouveaux modules commencent après.
- Deuxième correction après test mobile avec base vide : les filtres restent désormais visibles
  même lorsqu'aucun joueur étranger n'est encore importé. L'état « suivi international prêt » se
  place sous les listes au lieu de remplacer l'annuaire ; Burnley remplira ensuite cette grille.
- Coût estimé du test : une requête ligue, une équipe, une liste de matchs et la pagination de
  l'effectif ; aucun import des autres effectifs du Championship.
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices de compilation +
  `git diff --check` réussi. Socle : **aucune modification**.

### 2026-09-18 — ChatGPT — navigation et page Matchs réellement responsives

- La navigation globale n'est plus une longue rangée horizontale coupée sur mobile/tablette : logo,
  recherche et bouton menu restent visibles, puis le menu s'ouvre en grille avec navigation,
  connexion/compte, admin et thème. La barre desktop est conservée à partir de `lg`.
- `/matchs` démarre automatiquement en vue Calendrier sur mobile, tout en gardant Liste par défaut
  sur desktop. L'ordre visuel du poussoir suit aussi le support : Calendrier d'abord sur mobile,
  Liste d'abord sur desktop. Le choix manuel de l'utilisateur reste prioritaire.
- Les compétitions deviennent un rail horizontal sans scrollbar sur mobile. Les phases passent dans
  une liste déroulante ; en vue Liste, les 30 boutons de journées sont remplacés par un seul
  sélecteur. Les puces complètes restent inchangées sur desktop.
- Le rail des journées du calendrier reste balayable au doigt mais sa scrollbar native est masquée.
- Nouvelle migration : **aucune**. Vérification : build Next.js 14.2.35 réussi avec variables
  Supabase factices de compilation + `git diff --check` réussi. Socle : **aucune modification**.

### 2026-09-18 — ChatGPT — plafond de pagination API-Football Free

- Le premier import ciblé Burnley a atteint l'effectif puis échoué avec `Free plans are limited to
  a maximum value of 3 for the Page parameter` : `fetchSquadPlayers` autorisait encore 15 pages.
- Toutes les récupérations d'effectifs API-Football sont désormais plafonnées à 3 pages, avec un
  `playerPageCap` optionnel qui ne peut jamais dépasser cette limite. Relancer le job est sans
  danger : clubs et matchs utilisent des upserts et ne seront pas dupliqués.
- Nouvelle migration : **aucune**. Le test Burnley doit être relancé après déploiement du correctif.

### 2026-09-18 — ChatGPT — calendrier dans la fiche compétition + réparation `players.country`

- La première passe responsive avait corrigé `/matchs`, mais la capture utilisateur concernait
  `/competitions/[slug]?tab=matchs`. Cet onglet dispose maintenant lui aussi de Calendrier/Liste :
  Calendrier est placé en premier et sélectionné par défaut sur mobile, Liste reste première sur
  desktop, et les journées deviennent un select sur mobile en mode Liste.
- Les phases sont compactées dans un select mobile. Les onglets Vue d'ensemble/Matchs/Classement/
  Clubs/Joueurs/Stats restent sur un rail horizontal balayable au lieu de former trois lignes ; le
  sélecteur de saison passe sous ce rail sur mobile. Le poussoir de compétitions masque également sa
  scrollbar native.
- Le second test Burnley a révélé `Could not find the 'country' column of 'players' in the schema
  cache` : la migration `0014` n'était pas entièrement appliquée sur la base réelle.
- Migration de réparation `0022_ensure_player_country.sql` : ajoute la colonne et l'index de suivi
  s'ils manquent, puis exécute `notify pgrst, 'reload schema'`. Après application, attendre quelques
  secondes puis relancer l'import Burnley.
- Vérification : build Next.js 14.2.35 réussi avec variables Supabase factices de compilation +
  `git diff --check` réussi. Socle : **aucune modification**.

### 2026-09-18 — ChatGPT — consolidation du parcours Belges / fiche joueur

- Le test Burnley ayant validé l'import ciblé, la fiche `/players/[id]` devient une vraie page de
  suivi : retour vers l'annuaire des Belges, identité/club/pays/poste, quatre chiffres de saison,
  minutes et moyenne, trois prochains matchs du club, performances match par match et tableau par
  compétition. Le rendu est en cartes sur mobile et en deux colonnes sur grand écran.
- Les performances ne sont plus ordonnées par leur date de synchronisation : elles sont reliées aux
  matchs puis triées par `matches.kickoff`. La fiche récupère aussi les anciens matchs nécessaires
  si une performance n'appartient plus aux 100 matchs récents du club.
- Aucun appel API n'est fait depuis une page publique. Pour enrichir Burnley sans brûler le quota :
  choisir le Championship dans Jobs, mettre `Max matchs` à 1–3, puis lancer **Compositions &
  performances**. L'aide du panneau admin explique désormais cette séquence.
- Correction de fiabilité : une fiche joueur `locked` conserve bien ses champs éditoriaux, mais
  l'import équipe ciblée continue de mettre à jour sa ligne `player_season_stats` séparée. Avant,
  le `continue` sautait également les statistiques.
- L'annuaire demande les performances les plus récemment synchronisées en premier. L'admin accepte
  maintenant les postes longs renvoyés par API-Football (`Goalkeeper`, `Defender`, `Midfielder`,
  `Attacker`) en plus des abréviations.
- Nouvelle migration : **aucune**. Vérification : build Next.js 14.2.35 réussi avec variables
  Supabase factices de compilation + `git diff --check` réussi. Socle : **aucune modification**.

### 2026-09-18 — ChatGPT — correctif runtime fiches joueur et match

- Après déploiement de la nouvelle fiche joueur, le navigateur affichait `Application error` :
  `useLabels()` renvoie directement la fonction `L`, mais les fiches joueur et match tentaient de la
  déstructurer avec `{ L }`. La compilation ne détectait pas cette erreur JavaScript côté client.
- Les deux pages utilisent maintenant `const L = useLabels()`. Cela répare la fiche ouverte depuis
  `/belges-a-l-etranger` et évite la même erreur latente dès qu'une composition serait visible sur
  `/matchs/[id]`.
- Nouvelle migration : **aucune**. Vérification : build Next.js 14.2.35 + `git diff --check`.

### 2026-09-18 — ChatGPT — audit complet de passation

- Nouveau document racine `BELFOOT_AUDIT.md` : audit sécurité, RLS, dépendances, Storage,
  contributions, migrations, providers/quota, modèle saison, performance Supabase, tests/CI,
  observabilité, responsive admin, accessibilité, SEO et roadmap priorisée.
- P0 identifié avant toute nouvelle feature : empêcher un membre de modifier `profiles.role`,
  assainir le HTML éditorial/contributions, versionner les policies Storage et mettre à niveau
  Next/Tiptap dans des lots testables séparément.
- `npm audit --package-lock-only` : 27 vulnérabilités rapportées (`1 critical`, `1 high`,
  `25 moderate`). Aucun PAT GitHub ou secret serveur trouvé dans les fichiers/l'historique inspecté ;
  le remote Git ne contient pas de credential.
- Risques data prioritaires documentés : imports sans `season_id`, `syncSquads` qui met tous les
  joueurs en `tracked`, erreurs d'upsert parfois ignorées, pas de lock/budget de job, migrations
  manuelles non suivies et requêtes publiques qui atteindront le plafond de 1 000 lignes.
- Ce lot est volontairement **documentation seulement** : aucun correctif sensible n'a été mêlé à
  l'audit sans validation de l'utilisateur.

### 2026-09-18 — ChatGPT — durcissement rôles et contenu éditorial

- Nouvelle migration core `0002_profile_role_hardening.sql` : suppression de l'insertion directe
  de profil, UPDATE client limité à `username`, promotion/rétrogradation via RPC admin auditée et
  protection du dernier administrateur. Le panneau Profils utilise cette RPC et affiche les erreurs.
- Le HTML riche est assaini côté serveur au rendu avec `sanitize-html` et une allowlist compatible
  avec l'éditeur (pas de scripts, handlers, styles, iframe ni URL `javascript:`).
- Nouvelle route admin `/api/admin/contributions/review` : JWT + rôle revérifiés, contribution relue
  en base, collection/type/cible/payload validés, richtext assaini et décision journalisée.
- La file de modération expose tous les champs en texte échappé. Une création acceptée devient un
  brouillon ; une correction conserve l'état de publication existant après relecture explicite.
- Vérifications : payload hostile nettoyé, build Next.js de production et `git diff --check` réussis.

### 2026-09-18 — ChatGPT — upgrade Next.js / React / Tiptap

- Next.js passe de `14.2.35` à `16.3.5`, avec React et React DOM `19.3.0`.
- Tiptap passe de `2.27.3` à `3.31.3`, avec `@floating-ui/dom` ajouté pour les extensions v3.
- Les pages serveur et le job dynamique utilisent `await params`, conformément à Next 16.
- `next lint` a été remplacé par ESLint flat config (`eslint.config.mjs`) ; le lint passe sans erreur
  et conserve uniquement 69 avertissements historiques, principalement sur les balises `<img>`.
- La configuration `images.remotePatterns: hostname "**"` a été retirée : Belfoot utilise ses images
  externes via `<img>` et n'ouvre plus inutilement l'optimiseur Next à toutes les destinations HTTPS.
- `AGENTS.md` documente désormais la version Next 16 à lire par Claude et les futurs agents.
- Vérifications : build Next 16/Turbopack réussi, ESLint réussi et `git diff --check` réussi.
  Le contrôle final `npm audit --package-lock-only --omit=dev` retourne 0 vulnérabilité.

### 2026-09-18 — ChatGPT — Storage médias et en-têtes de sécurité

- Nouvelle migration core `0003_media_storage_hardening.sql` : bucket public `media` limité à 5 Mo,
  MIME JPG/PNG/WebP et policies versionnées. Les admins écrivent dans `admin/<uid>/...`, les membres
  dans `contributions/<uid>/...`; les suppressions suivent la même séparation.
- L'inspection de l'instance a révélé trois anciennes policies permissives (`media_insert`,
  `media_update`, `media_delete`) ; la migration les supprime explicitement. Après une première
  exécution de `0003`, exécuter également les trois `drop policy` ajoutés dans sa version finale.
- `lib/media.js` exige une session, refuse les sources non JPG/PNG/WebP ou supérieures à 15 Mo,
  compresse en WebP, contrôle le résultat à 5 Mo et utilise un UUID sous le dossier de l'utilisateur.
  L'ancien upload arbitraire de fichiers non-image, inutilisé, est supprimé.
- `ContributeForm` envoie explicitement les médias dans le scope `contributions`; tous les champs
  d'administration conservent le scope `admin`.
- `next.config.js` ajoute les headers HSTS, nosniff, anti-frame, referrer et permissions. La CSP est
  volontairement en `Report-Only` jusqu'au smoke test Vercel.
- Vérifications : ESLint sans erreur, build Next 16/Turbopack propre et smoke test HTTP réussis ;
  tous les headers attendus sont présents. `npm audit --package-lock-only --omit=dev` retourne
  0 vulnérabilité. Le premier build a rencontré un cache Turbopack corrompu ; `.next` a été mis de
  côté dans `/tmp`, puis le build neuf a réussi.

### 2026-09-18 — ChatGPT — fiabilisation des synchronisations et préparation 2026/2027

- Décision produit corrigée : conserver les données synchronisées 2024/2025 comme base de
  développement. Le passage à 2026/2027 aura lieu plus tard, compétition par compétition, après
  souscription à une offre API-Football ; ne pas consommer le quota gratuit pour l'anticiper.
- Nouvelle migration core `0004_job_execution_guardrails.sql` : verrou unique par job/cible,
  heartbeat, expiration des exécutions interrompues, budget/compteur d'appels et quota restant.
- Nouvelle migration football `0023_season_safe_sync.sql` : une seule saison par
  `(competition_id, label)`. Les imports complet, live et équipe test créent/résolvent désormais la
  saison et écrivent systématiquement `matches.season_id`.
- La saison choisie dans l'admin est désormais prioritaire sur `competition.ext.season`; la valeur
  par défaut reste `2024-2025` pour le développement et la compétition mémorise l'année/étiquette
  retenue. Il suffira de choisir `2026-2027` au moment de la vraie bascule.
- L'admin affiche le coût estimé, impose une confirmation et transmet un budget API strict (10 par
  défaut, 100 maximum). Deux jobs identiques sur la même cible ne peuvent plus tourner ensemble.
- API-Football : timeout 12 s, une seule seconde tentative sur timeout/5xx, aucun retry 429,
  validation HTTP/JSON, `no-store`, comptage des tentatives et lecture du quota restant.
- `syncSquads` ne met plus tous les joueurs en `tracked=true`; les nouvelles fiches restent non
  suivies jusqu'à une sélection éditoriale. Une fiche verrouillée conserve ses champs, mais ses
  statistiques de saison peuvent continuer à être synchronisées.
- `upsertExternal` lève désormais les erreurs DB et les enrichissements provider facultatifs sont
  remontés comme avertissements au lieu de disparaître silencieusement.
- Vérifications : ESLint sans erreur (`69` avertissements historiques) et build Next 16 réussis.

### 2026-09-18 — ChatGPT — effectifs multi-équipes et carrière par saison

- Nouvelle migration football `0024_player_team_seasons.sql`. La table `player_team_seasons`
  devient la relation canonique entre une personne, une équipe et une saison. Elle porte le groupe
  (`first_team`, `u23`, `reserve`, etc.), le type d'affectation (permanent, prêt, jeunes), le numéro,
  le poste, les dates, la priorité et le verrou manuel.
- `players.club_id` est conservé comme instantané de compatibilité. Une synchro U23/réserve ne peut
  plus écraser le club principal déjà connu. Une même personne peut être liée à l'équipe première et
  à son U23 durant la même saison sans fusionner les effectifs.
- `player_season_stats` mémorise maintenant `club_id` et `season_id`; son unicité devient
  `(player_id, club_id, competition_id, season)`. Cela autorise un transfert en cours de saison et
  empêche les statistiques de Club NXT d'être affichées comme celles du Club Brugge.
- Backfill prudent : seules les lignes de statistiques existantes créent une affectation historique.
  Aucun faux historique n'est inventé pour les joueurs sans saison connue.
- Relations automatiques si les fiches existent : Club NXT/Club Brugge, RSCA Futures/Anderlecht,
  Jong Genk/Genk, Jong KAA Gent/Gent et SL16/Standard. Le modèle et l'admin restent génériques pour
  toutes les autres équipes liées.
- API-Football : `/players?team=` exige désormais une statistique correspondant simultanément au
  championnat et à l'équipe demandés; l'ancien fallback vers la première statistique, responsable
  de mélanges U23, est supprimé. La route `/players/squads?team=` est préparée séparément pour le
  futur import d'effectif actuel, mais aucun appel provider n'a été effectué dans ce lot.
- Les imports effectifs, découverte des Belges, test d'équipe et tracking écrivent le club dans les
  stats et entretiennent les affectations saisonnières. Les erreurs SQL sont remontées.
- Pages publiques : la compétition utilise les joueurs ayant réellement une ligne de stats dans la
  compétition/saison; la fiche club choisit son effectif par saison; la fiche joueur affiche le
  parcours en club et le club de chaque ligne statistique.
- Administration : nouveaux panneaux `Affectations joueurs` et `Stats carrière`. Club parent,
  type d'équipe, rôle, prêt, saison, visibilité et verrou restent modifiables manuellement.
- Compatibilité de déploiement : les pages publiques retombent sur `players.club_id` si `0024` n'est
  pas encore passée. Les jobs de synchronisation, eux, exigent `0024` avant leur prochaine exécution.
- Vérifications : ESLint sans erreur (`69` avertissements historiques), build Next 16 et
  `git diff --check` réussis sans appel API-Football.

### 2026-09-18 — ChatGPT — réparation du backfill historique des effectifs

- Le contrôle post-`0024` a révélé 569 affectations et deux héritages incorrects : relation inversée
  Club Brugge → Club NXT et anciennes stats Challenger attribuées au club actuel du joueur faute de
  club historique stocké avant `0024`.
- Nouvelle migration `0025_membership_backfill_repair.sql`, transactionnelle : rattache les stats à
  leur saison Belfoot, conserve toutes les valeurs statistiques, retire seulement le `club_id` quand
  le club n'a disputé aucun match dans cette compétition/saison, supprime les affectations générées
  devenues sans preuve et répare les relations parent/U23 connues.
- Les jobs effectifs, découverte et tracking sélectionnent désormais les clubs depuis les matchs de
  la saison demandée, et non plus depuis toutes les saisons de la compétition.
- Une future resynchronisation stricte remplace proprement une ancienne ligne statistique sans club ;
  les lignes manuelles verrouillées restent protégées.
- La page compétition n'attribue plus au club actuel une ligne historique dont le club est inconnu et
  affiche seulement les joueurs ayant une apparition dans la compétition sélectionnée. La fiche club
  affiche les joueurs utilisés dans la saison ; les autres restent administrables.
- Aucune statistique historique n'est supprimée par `0025`, aucun appel API n'a été effectué.
- Vérifications : ESLint sans erreur (`69` avertissements historiques), build Next 16 et
  `git diff --check` réussis.

### 2026-09-18 — ChatGPT — Administration V2 et passage à l'échelle

- Navigation réorganisée par tâches, sections repliables et recherchables, repère actif, fil
  d'Ariane desktop et tiroir mobile.
- Les panneaux secondaires et avancés ne saturent plus le menu principal. Jobs et historique ne
  sont plus affichés comme deux destinations identiques.
- Tableau de bord enrichi : raccourcis, incidents récents, compteurs et dernières synchronisations.
- Pagination Supabase par 40 sur toutes les grosses entités. Joueurs devient une liste compacte avec
  recherche serveur et filtres club/statut/suivi, prête à accueillir les effectifs 2026.
- Aucun changement SQL et aucun appel API-Football. ESLint : zéro erreur (`68` avertissements
  historiques). Build Next 16 et `git diff --check` réussis.

### 2026-09-18 — ChatGPT — espace joueur consolidé dans l'admin

- L'édition d'un joueur affiche désormais, sous son identité, ses affectations saisonnières et ses
  lignes de carrière avec club, compétition, matchs, buts et passes.
- Les vues complètes Affectations et Carrières acceptent `?player_id=<uuid>` : elles sont filtrées
  côté Supabase et une nouvelle ligne reprend automatiquement le joueur ciblé.
- La fiche publique reste accessible depuis cet espace. Aucun SQL et aucun appel provider.
- Vérifications : ESLint sans erreur (`68` avertissements historiques), build Next 16 réussi.

### 2026-09-18 — ChatGPT — fondations du Match Center Live

- `/matchs` devient un Match Center avec trois vues transversales : En direct, Aujourd'hui et les
  sept prochains jours, avant le calendrier complet déjà présent.
- Les cartes indiquent la compétition, le statut détaillé (mi-temps, prolongation, tirs au but,
  terminé/reporté), le score et la présence d'un club comprenant un Belge suivi.
- La fiche match, les timelines et la pastille live de la navigation écoutent les écritures
  Supabase Realtime. Un polling base de secours (30 à 60 secondes) ne contacte jamais le provider.
- `football.live-sync` demande la journée courante par compétition (un appel), puis les événements
  des seuls matchs live dans la limite `matchCap`. Il effectue aussi une dernière collecte au passage
  live → terminé. Sans compétition explicite, seules celles avec `live_enabled=true` sont traitées.
- Migration `0026_match_center_live.sql` : activation explicite par compétition, cadence indicative,
  index live et publication Realtime pour `matches`/`match_events`. Tous les directs sont désactivés
  par défaut et aucun cron n'est installé avant le forfait API 2026.
- `/api/jobs/[key]` accepte désormais le GET sécurisé Bearer attendu par Vercel Cron tout en gardant
  le POST historique. ESLint sans erreur, build Next 16 réussi, aucun appel API effectué.

### 2026-09-18 — ChatGPT — séparation Direct / calendrier et bandeau d'accueil

- Le Match Center transversal quitte `/matchs` pour une page dédiée `/direct`. `/matchs` redevient
  une page lisible centrée sur le calendrier et la liste, avec un bouton clair vers le direct.
- L'accueil reçoit un bandeau horizontal `Scores en direct` sous le hero. Sa hauteur ne change pas
  avec le nombre de rencontres : cartes glissables sur mobile, flèches sur desktop, plafond
  administrable et tuile `+N` au-delà. Les clubs comportant un Belge suivi passent en priorité.
- Sans direct, l'admin peut afficher les prochains matchs ou masquer le bandeau. Le titre,
  sous-titre, texte du lien, position, visibilité, nombre maximum, fond et contour sont éditables
  dans Apparence > Page d'accueil. La configuration reste dans `site_settings`, donc aucun SQL.
- Le Match Center dédié conserve ses cartes premium et passe à quatre colonnes sur grand écran afin
  d'absorber huit matchs simultanés sans alourdir la page calendrier. Realtime et polling base sont
  conservés ; aucun appel provider supplémentaire n'est réalisé côté public.
- Vérifications : ESLint sans erreur (`74` avertissements, principalement les `<img>` historiques),
  build Next 16 réussi. Aucun appel API-Football effectué.

### 2026-09-18 — ChatGPT — contrôle de préparation 2026 et CI

- Nouveau panneau admin `Synchronisation > Préparation 2026`. Il contrôle en lecture seule les
  variables Vercel indispensables, les migrations récentes enregistrées, les capacités réellement
  présentes dans le schéma et quelques compteurs utiles (saisons 2026, compétitions live, joueurs
  suivis). Il ne lance aucun job et n'appelle jamais API-Football.
- La route serveur `/api/admin/system-status` exige une session admin et utilise la service-role sans
  jamais exposer ses valeurs. Les anciennes migrations, historiquement non enregistrées dans
  `schema_migrations`, sont vérifiées par des probes de colonnes/tables plutôt que déclarées absentes.
- Workflow GitHub Actions `.github/workflows/quality.yml` : installation reproductible, détection
  d'un PAT GitHub commité, ESLint et build Next avec variables publiques factices sur chaque push et
  pull request vers `main`.
- Le prochain chantier produit envisagé est la contribution Belfoot : un point d'entrée public
  `Proposer`, puis des formulaires contextuels pour actualité, rumeur mercato, joueur/scouting et
  correction de fiche, réunis dans la file de modération existante. Ne pas encombrer la navigation
  avec quatre entrées distinctes.
- Vérifications locales : ESLint sans erreur (`74` avertissements historiques) et build Next 16
  réussi. Aucun SQL ni appel provider.

### 2026-09-19 — ChatGPT — verticale Sélections belges / Diables Rouges

- Nouvelle page publique `/diables-rouges`, construite dans l'identité Belfoot sans embarquer les
  widgets API-Sports : grand prochain match, écussons/drapeaux, compétition, stade, calendrier
  horizontal sur mobile, derniers résultats, bilan et effectif appelé. Les sélecteurs A/U21/U19/
  U17/Red Flames n'apparaissent que lorsque la sélection correspondante a été synchronisée.
- Le bandeau, ses textes, son image, son assombrissement, ses couleurs et contours ainsi que les
  titres/couleurs/ordre/visibilité des modules sont administrables dans
  `Sélections belges > Page Diables Rouges` (`site_settings.data.national_teams`).
- Migration `0027_national_teams.sql` : les sélections réutilisent `clubs` avec
  `team_type='national'`, `national_category` et `national_gender`. La nouvelle table
  `national_team_callups` relie un joueur à une sélection et une saison sans jamais écraser son
  club courant ni polluer `player_team_seasons`.
- Nouveau job `football.national-team` : trois appels ciblés (fiche sélection, tous ses matchs de la
  saison, effectif actuel). Il découvre les compétitions internationales rencontrées, les garde
  invisibles du portail Compétitions par défaut, crée leurs saisons et alimente les matchs. Le job
  `football.find-national-teams` recherche les IDs belges en un seul appel et les écrit dans le
  résultat du job.
- Dans `Synchronisation > Jobs`, les imports ciblés sont désormais regroupés dans un encart séparé
  afin de ne pas alourdir les actions générales. Procédure : rechercher les sélections, recopier
  l'ID, choisir A/U21/U19/U17/Red Flames, puis synchroniser la sélection.
- La page est tolérante avant migration : elle affiche un état de préparation au lieu d'une erreur.
  `Préparation 2026` vérifie désormais la migration et la table des convocations.
- Limite connue : l'effectif vient de `/players/squads` et représente l'effectif courant du
  provider, alors que les matchs respectent la saison choisie. Les compositions historiques exactes
  restent alimentées match par match via le job existant de compositions.
- Vérifications : ESLint sans erreur (avertissements `<img>` historiques), build Next 16 réussi avec
  variables Supabase factices, `git diff --check` réussi. Aucun appel API-Football effectué.

### 2026-09-19 — ChatGPT — correction des sélections suivies et clubs des internationaux

- La première synchronisation révélait tous les adversaires comme onglets « Diables Rouges » : ils
  étaient correctement enregistrés comme équipes nationales pour les matchs, mais il manquait la
  distinction éditoriale entre une sélection belge suivie et un adversaire.
- Migration `0028_followed_national_teams.sql` : ajout de `clubs.national_followed`, réparation des
  lignes existantes (`Belgium*` suivi, adversaires non suivis) et index dédié. La page publique ne
  propose désormais que les sélections explicitement suivies ; une prochaine synchronisation
  entretient automatiquement ce marqueur.
- La synchronisation par équipe récupère déjà toutes les compétitions de la saison via
  `/fixtures?team=…&season=…`, **amicaux compris**. Les compétitions découvertes restent masquées du
  portail général par défaut mais sont créées dans l'admin et leur liste apparaît dans le résultat
  du job.
- Les internationaux déjà connus avec un club/pays deviennent automatiquement `tracked`. Pour les
  nouveaux joueurs issus uniquement de l'effectif national, le provider ne donne pas leur club dans
  `/players/squads` : nouveau job optionnel `football.resolve-national-clubs`, plafonné par
  `matchCap`, qui consomme un appel par joueur incomplet, choisit son club principal de la saison,
  crée son affectation et l'intègre au suivi des Belges à l'étranger si son pays n'est pas la Belgique.
- Ne jamais attribuer la sélection à `players.club_id` : la relation nationale reste exclusivement
  dans `national_team_callups`.

### 2026-09-19 — Claude — point d'entrée « Proposer » (contributions multi-types)
- Point d'entrée public unique `/proposer` (`app/proposer/page.js`) qui liste automatiquement les
  collections ouvertes à la contribution (`contribute:true`) ; entrée « Proposer » ajoutée à la nav
  (`config/site.js`). Aucune liste en dur.
- Nouvelles collections déclaratives (`config/collections.js`, zéro migration — tout dans `entries`) :
  `mercato` (rumeur : joueur/clubs + statut Rumeur/Vérifié/Démenti), `scouting` (joueur à suivre) et
  `correction` (rapport de correction, `public:false`, sans page publique) ; `news` ouverte à la
  contribution. Chaque type expose automatiquement son formulaire (`/proposer/<key>`), sa page
  publique générique (sauf `correction`) et son admin.
- Tout transite par la file de modération existante (`contributions` + route serveur d'approbation,
  **inchangée**). Rien n'est public tant que l'admin n'a pas accepté puis publié (`published=false`).
- Correction de fiche = version rapport : le membre décrit la fiche foot + le correctif → file →
  l'admin applique à la main. Les fiches foot vivent dans des tables dédiées, donc pas d'auto-apply
  par la route (qui ne s'applique qu'aux `entries`). La correction directe d'un contenu éditorial
  (`kind:edit` + prefill) est déjà gérée côté serveur : à brancher côté UI plus tard.
- Administrable : nouveau panneau **Contenu → Page Proposer** (`ProposePanel`,
  `site_settings.data.propose`) = textes du bandeau + libellé/ordre/visibilité de chaque type. Le
  registry admin résout désormais **toute** collection déclarée vers `CollectionManager` (plus
  seulement `news`) → mercato/scouting/correction gérables comme les actus. Ajouter un 5ᵉ type =
  déclarer une collection `contribute:true`.
- Vérifs : `npm ci` OK, ESLint 0 erreur, build Next 16 vert (route `/proposer` générée). Zéro appel API.

### 2026-09-19 — Claude — page Diables Rouges : genre H/F, postes, classement FIFA
- **Différenciation Hommes/Femmes** : la page groupe désormais les sélections par `national_gender`
  (déjà rempli par le sync : women→women, reste→men). Sélecteur Hommes/Femmes affiché uniquement si
  les deux genres existent ; les onglets de catégorie sont filtrés par genre ; changer de genre
  sélectionne la 1ʳᵉ sélection de ce genre. Aucun SQL, aucun appel API.
- **Sélection groupée par poste** : nouveau helper `lib/positions.js` (`groupByPosition`, tolérant
  aux libellés anglais complets ET abrégés GK/DEF/MID/FWD, repli « Autres »). La sélection s'affiche
  en sections Gardiens / Défenseurs / Milieux / Attaquants. Aucun SQL, aucun appel API.
- **Classement FIFA sous les drapeaux (match mis en avant)** : migration `0029_national_fifa_ranking.sql`
  (ajoute `clubs.fifa_ranking`, `fifa_ranking_source`, `fifa_ranking_at`). Champ admin sur les clubs
  (`config/football-admin.js`). Affiché sous le nom dans le match mis en avant quand renseigné. Le
  ranking est lu par une **requête séparée tolérante** : si `0029` n'est pas appliquée, la page
  fonctionne sans, et éditer un club ne casse rien tant qu'on ne saisit pas de valeur.
- **Long terme / automatisation** : API-Football (même Pro) n'expose PAS le classement FIFA — il
  viendra d'une source dédiée (Sportradar / BALLDONTLIE / Zyla / Sportmonks, certaines gratuites) via
  un futur job `football.sync-fifa-rankings`. Contrat prévu : ne mettre à jour que les lignes
  `fifa_ranking is null` OU `fifa_ranking_source = 'auto'`, poser `source='auto'` ; une saisie admin
  (valeur + source nulle) n'est jamais écrasée. Schéma et admin déjà prêts, seul l'import reste à faire.
- Vérifs : ESLint 0 erreur, build Next 16 vert. Zéro appel API.

### 2026-09-19 — Claude — Onze de la semaine (module `votw`) — sous-lot 1/3 : fondation + admin
- **Module `votw` activé** (`modules/votw/manifest.js` `enabled:true`) → **nav publique `/onze`** +
  panneau admin. La page `/onze` est une coquille « bientôt » en attendant le terrain (sous-lot 2).
  Tables déjà définies dans `votw/migrations/0001_init.sql` (sessions/candidates/votes/results
  + vue `votw_appearances` + RLS). **Nouvelle migration `votw/0002_session_competition.sql`** : ajoute
  `competition_id` + `season_id` à `votw_sessions` (choisir JPL + saison). **Appliquer `votw 0001` puis
  `votw 0002`.**
- **Décision d'archi** : on NE crée PAS les tables `weekly_xi_*` proposées — on branche sur `votw`. Slots
  visuels : `votw_votes.position` = **slot** (GK, LB, CB1, CB2, RB, CM1..RW) ; `votw_candidates.position`
  = **catégorie** (GK/DEF/MID/FWD) qui filtre quels joueurs vont dans quel slot. `unique(session,member,
  position)` = 1 choix par emplacement.
- **`lib/votw.js`** : formation 4-3-3 (11 slots + coords terrain), `categoryOf()` (réutilise
  `lib/positions.js`), `generateEligibles(session)` — construit les candidats depuis `match_player_stats`
  (joueurs avec minutes>0 de la journée), **zéro appel API**, n'écrase pas les ajouts/corrections manuels.
- **Admin Communauté → Onze de la semaine** (`VotwSessionsPanel`) : créer une session (compétition,
  saison, journée, formation, ouverture/fermeture, statut), générer/compléter les éligibles, corriger la
  catégorie, ajouter/retirer un joueur, voir le nb de votes, changer le statut (open/closed/published).
- **`/onze`** : coquille publique tolérante (état vide si tables non migrées). Le **terrain de vote**
  (sous-lot 2) et la **publication du résultat + Onze Belfoot** (sous-lot 3) restent à faire.
- Testable **maintenant sur données 2024** : créer une session JPL, générer les éligibles depuis les
  matchs déjà en base. La population réelle des journées 2026 = territoire mois Pro (jobs lineups).
- Vérifs : ESLint 0 erreur, build Next 16 vert (`/onze` générée). Zéro appel API.

### 2026-09-19 — Claude — Onze de la semaine — sous-lot 2/3 : terrain + vote
- **`/onze` réécrite** : terrain 4-3-3 (11 slots positionnés), clic sur un slot → panneau/drawer
  (bas sur mobile, modal centré desktop) listant les joueurs éligibles **filtrés par la catégorie du
  slot**, avec photo, nom, club+logo, poste et stats de la journée (minutes, buts, passes, cartons,
  note) tirées de `match_player_stats`. Recherche par nom, tri par note/minutes.
- **Vote** : membre connecté obligatoire ; 1 XI par membre, **auto-enregistré par slot** (`upsert`
  sur `votw_votes` `onConflict session_id,member_id,position`) ; modifiable tant que
  `status='open'` et avant `closes_at` ; un joueur ne peut occuper qu'un slot (exclu des autres) ;
  indicateur n/11 ; retrait d'un joueur d'un slot possible.
- Hors fenêtre de vote (fermé/publié) ou non connecté : terrain en lecture, message adapté. Le
  **calcul + publication du résultat** (Onze des lecteurs figé) et l'**Onze Belfoot manuel** =
  sous-lot 3. Nav publique `/onze` réaffichée (demande utilisateur).
- **Style du terrain regroupé** dans une constante `PITCH` en tête de `app/onze/page.js` (fond, lignes,
  cartes joueur) → re-style facile quand le design collera au site, sans toucher la logique.
- Vérifs : ESLint 0 erreur, build Next 16 vert. Zéro appel API.

---

## CURRENT_GIT_STATE

> **Lot Claude #4** : (1) **lisibilité cartes « Les leaders »** (page compétition) — texte blanc +
> ombre + voile dégradé quand fond image (`LeaderCard`). (2) **Noms des sélections en français** :
> `lib/frenchNations.js` (map anglais→fr + `frenchNationName`) branché dans `syncNationalTeam.js`
> (sélection suivie + adverses nommées FR à la sync → durable, **sans verrou**). Pour les clubs DÉJÀ
> importés : un UPDATE one-shot (sans lock) renomme l'existant ; la sync les garde en FR ensuite.
> Mains libres confirmées par Max (Codex ne bossait pas dessus).
>

> **Lot Claude #3 (fichiers neufs, zéro collision)** : **Transferts par championnat**.
> `components/football/CompetitionTransfers.js` (composant autonome : arrivées/départs des clubs du
> championnat, filtre Tous/Arrivées/Départs, sélecteur de saison, badge Prêt/Définitif) + route dédiée
> `app/competitions/[slug]/transferts/page.js`. Data = `player_transfers` (aucun appel API). **Codex peut
> glisser `<CompetitionTransfers competition={comp} />` dans un onglet de la page compétition** quand
> l'habillage est posé (ou laisser la route dédiée telle quelle). Rappel du brief EXILÉS en attente :
> discover scopé `competition_scope ≠ Belgique` + exclure Pro League de la page Belges + suivi individuel
> des Belges connus (API-Football n'a PAS de recherche par nationalité → scan ligue par ligue).
>

> **Lot Claude #2 (avant-lancement, fichiers neufs)** : pages légales **`/cgu`**, **`/confidentialite`**
> (RGPD/APD belge), **`/mentions-legales`** (avec `[À COMPLÉTER]` pour éditeur/contact/juridiction) ;
> **`app/sitemap.js`** dynamique (routes + articles publiés + compétitions + clubs + joueurs + sujets forum,
> tolérant) ; **`app/robots.js`** ; liens légaux ajoutés dans `components/Footer.js`. Base URL = `siteConfig.domain`
> (`a-definir.be` → se remplit avec le vrai domaine). Zéro collision (que des fichiers neufs + footer additif).
>
> **Lot Claude (non poussé au moment de cette note)** : fix pipeline **« Découvrir les Belges »**
> (`football.discover-belgians`) — mêmes mécaniques que le fix transferts de Codex : un club par lot +
> `saveClubCheckpoint`, nouveau pipeline `discover` avec `drainJobs`, bouton brut masqué. Codex n'a donc
> **pas** à repousser sa version (éviter le doublon). Fichiers : `discoverPlayers.js`, `jobs/discoverBelgians.js`,
> `lib/jobCatalog.js`, `components/admin/panels.js`.

- **Branche** : `main` · **HEAD** : `fcbff48` (« Fiabilise mercato et details internationaux »).
- **État** : gros travail Codex/ChatGPT mergé depuis `632766e` (~60 commits). Détail = CHANGELOG ci-dessous
  (entrées 2026-09-28 / 2026-09-29). Résumé :
  - **Diables Rouges** : grille desktop 8/4 + mobile, classement FIFA (drapeaux images), **binationaux /
    sélection représentée** (`players.national_team_id`), **onze des Diables avant-match** (votw étendu).
  - **Saisons / bascule 2026** : plan d'import **v4 par saison**, activation progressive, choix rapide des
    saisons, complétion auto, `competition_scope` (belges vs internationales).
  - **Pipelines / Pro** : **runs persistants** (`pipeline_runs`), preflight, reprise réelle (Vercel Hobby),
    lineups robustes (timeout 20 s, lots de 2, relance partielle par endpoint).
  - **Match Center / direct** : refonte + **cron live** (Supabase Cron, opérationnel).
  - **Mercato** : `player_transfers` + pipeline `football.transfers` (1 appel/club, lots de 3).
  - **Europe** (coupes) + **Nations League** (groupes/classements) + **accueil « temps forts »**.

- **MIGRATIONS : TOUTES APPLIQUÉES** (confirmé par l'utilisateur le 2026-09-29 via requête de vérification —
  football jusqu'à `0038`, `votw/0004`, `pipeline_runs`, `player_transfers`, `players.national_team_id`,
  `votw_sessions.match_id` tous présents). Rien à appliquer côté base. Pour mémoire, le set post-`0031` :
  - football : `0032_season_rollout`, `0033_history_foundations`, `0034_match_sync_state`,
    `0035_match_team_stats`, `0036_competition_scope`, `0037_player_transfers`, `0038_player_national_team`
  - votw : `0004_pre_match_lineups` · supabase : `0005_persistent_pipeline_runs`
  - **opérationnel (pas une migration data)** : `supabase/live_cron_setup.sql` → active le direct
    (nécessite `CRON_SECRET` dans Vercel + Supabase Cron).

- **À CONCEVOIR (note utilisateur)** : les appelés Belgique A changent à chaque rassemblement → garder une
  trace de la sélection **par match** (et des non-rappelés). Les notes portent aujourd'hui sur l'effectif
  courant. À traiter avec les compos réelles (mois Pro) + le sous-lot 2 des Notes.

- **Où on en est** : **préparation du mois Pro en place** (plan d'import + pipelines durables + bascule
  2026 + Diables/Europe/Nations League prêts). Prochaine grande étape = **le mois Pro** (alimenter les
  données réelles dans l'ordre Pro League → Challenger → Croky → sélections → étrangères avec Belges).
  Avant ouverture publique : sécurité P0 (rôles RLS), CGU/vie privée, SEO minimal.

### RÉCAP SESSION 2026-09-24 (pour revue roadmap)
**Livré côté Belfoot (poussé sur `main`)** :
- Point d'entrée **Proposer** (contributions multi-types) + admin.
- **Diables Rouges** : différenciation Hommes/Femmes, sélection groupée par poste, classement FIFA
  administrable par match.
- **Onze de la semaine** (`votw`) COMPLET : session → éligibles (repli effectifs si pas de stats) →
  terrain 4-3-3 + vote + filtre club → résultat lecteurs figé → Onze Belfoot manuel → feuille de compo.
- **Nettoyage saisons** : migration `0030` (générique/idempotente) + réconciliation legacy (Croky Cup,
  doublon tiret/slash Pro League). Import déjà correct pour 2026.
- **Le Noyau** (forum) : fondation → structure « 4 portes » → signalement → connexions
  match/joueur/club/article (`DiscussButton`).
- **Syncs réorganisés** : groupes + dépendances + pipelines 1 clic + garde-fou migrations + quota affiché.
- **Classements Belgique** manuels (FIFA ±2 + coef UEFA) — pas d'API pour ces données.
- Nav : « Matchs » retiré (redondant avec Compétitions).

**Livré côté socle (`Max7800/Socle`, poussé)** : capacité **Proposer** (hub + admin) ; **build-out forum**
générique (pages + admin + `DiscussButton` + migration de finition). Additif, forks non impactés.

**SQL à appliquer côté Supabase (état RÉEL à confirmer via la requête de vérification ci-dessous)** :
- Probablement appliqués : `votw/0001`+`0002`, `0030` (backfill saisons). `0029` (FIFA colonnes) = **à
  confirmer** (contradiction du doc levée : la requête tranche).
- **À appliquer** : `forum/0001_init.sql` + `forum/0002_noyau_structure.sql` (Le Noyau) ; puis le **lot
  sécurité** `votw/0003_vote_integrity.sql` + `forum/0003_community_guardrails.sql` (après forum 0001/0002).

**Reste / pistes (voir §14)** : bande communauté légère sur l'accueil (en attente, à faire léger) ;
polish Noyau (pagination, badges) ; remonter au socle les briques syncs (garde-fou, pipelines) + votw ;
et tout le volet **mois Pro** (Notes & Diable du match, Belges à l'étranger, Europe, bascule 2026) ;
avant lancement : SEO minimal (sitemap/robots/metadata), CGU/vie privée, sécurité P0 (RLS rôles).
- **Commits importants récents** :
  - `2c71e35` documentation clubs liés / Europe
  - `69578a5` automatisation des stades + simplification des équipes liées
  - `251c4ab` documentation de la synchronisation des entraîneurs
  - `0642506` calendrier responsive + navigation + bascule liste
  - `819ba40` migration `0015` + zones saison/phase + filtres saison sur Compétition/Classement/Matchs
  - `39c6522` page Belges + migration `0014` + visibilité publique + discovery économe
  - `0f75661` navigation directe Pro League/Croky + migration `0013` + finition des cartes
  - `14cd294` migration `0012` + stats compétition/saison + tracking scoppé + fiche joueur enrichie
  - `fa4aaf9` liens compétition centralisés + résolution des anciens slugs/IDs/noms
  - `47be978` distinction générique ligue/coupe + vue tours Croky + erreurs de chargement explicites
  - `df59dfa` header/identité + fond global + tuiles (accent/enabled) + dates journées
  - `a0512b2` fix Croky Cup (/competitions en client) + relation recherchable + clean sheets GK +
    tuiles premium + Vue d'ensemble premium
  - `64c60d9` sync indépendante par compétition + tuiles/fonds admin + logo manuel prioritaire +
    competition_type + fondation équipes liées + entraîneur
  - `8a665d8` fiche club en sections pliables + config admin (activer/ordre)
  - `5d57095` cartes cliquables → ancres Stats + note fiabilisée (seuil) + clean sheets
  - `a6213f5` rounds/phases génériques (fin du mélange journées/barrages)
  - `39267e2`/`150db4d` couche compétition (effectifs+stats, événements, journées, fiches)
- **Migrations encore à passer** (si le projet Supabase n'est pas à jour) : `0002` et `0003` sont
  indiquées comme appliquées par l'utilisateur ; les anciennes policies Storage permissives ont été
  supprimées et la liste finale des cinq policies restrictives a été vérifiée. Appliquer/vérifier ensuite
  `supabase/migrations/0004_job_execution_guardrails.sql`. Pour le football, `0012` est indiquée comme
  appliquée ; vérifier `0013_competition_header_texts.sql`, puis appliquer
  `0014_belgians_abroad.sql`, `0015_season_phase_zones.sql`, `0016_club_profiles.sql`, puis
  `0017_protect_manual_coaches.sql`, `0018_challenger_pro_league.sql`, puis
  `0019_competition_portal_style.sql`, `0020_match_lineups.sql`, `0021_burnley_test.sql`, puis
  `0022_ensure_player_country.sql`, `0023_season_safe_sync.sql`, puis
  `0024_player_team_seasons.sql`, puis `0025_membership_backfill_repair.sql` (appliquée et contrôlée),
  puis `0026_match_center_live.sql` (**appliquée et confirmée par l'utilisateur**), puis
  `0027_national_teams.sql`, puis `0028_followed_national_teams.sql` (**indiquées appliquées par
  l'utilisateur** — la page Diables reste tolérante si ce n'est pas le cas), puis
  `0029_national_fifa_ranking.sql` (**état à confirmer par la requête de vérification — voir recap
  session** ; la page reste tolérante sans), et vérifier que `modules/football/migrations/0001→0028` sont
  **toutes** passées (surtout `0008` position, `0009` banner_url/zones, `0010` rating_min,
  `0011` competition_type/parent_club_id/team_type, `0012` unicité des stats par compétition et
  `0013` textes des bandeaux, `0014` visibilité/pays du suivi international, `0015` zones par
  saison/phase, `0016` contenu éditorial des fiches clubs, `0017` protection des coachs manuels et
  `0018` création Challenger Pro League, `0019` style séparé des portes du portail et `0024`
  séparation personne/équipe/saison, `0025` réparation du backfill historique, `0026` fondations
  Realtime/activation explicite du direct, `0027` sélections/convocations séparées des clubs et
  `0028` distinction sélection suivie/adversaires).
  Le code est tolérant mais ces features restent inactives sinon.

---

## RÉCAP SESSION 2026-09-26 — Diables + préparation Pro sous-lot B

**État Git : changements locaux uniquement, ne rien pousser sans l'accord explicite de l'utilisateur.**

- Correctif Diables validé et commité localement (`fd2a40f`) : bannière mobile recadrée vers le logo
  fédéral ; aperçu limité à 4 matchs et 4 joueurs sur mobile ; suppression du lien ambigu vers le
  calendrier Pro League ; pages dédiées `/diables-rouges/matchs` et `/diables-rouges/selection` avec
  filtre de sélection et mention de la compétition sur chaque match. L'effectif desktop paraît encore
  un peu vide à l'utilisateur, mais ce polish est volontairement reporté.
- Préparation 2026 sous-lot B codée localement : migration idempotente
  `football/0032_season_rollout.sql`, états `draft/importing/ready/active/error`, saison publique par
  défaut unique par compétition et RPC admin `activate_competition_season`. Les saisons existantes hors
  2026 restent disponibles ; une saison 2026 en cours d'import n'est pas proposée dans les pages
  publiques et ne devient jamais la valeur par défaut automatiquement.
- Nouveau panneau admin **Synchronisation → Plan d'import 2026** : whitelist, ordre explicite Pro League
  → Challenger → Croky Cup → sélections belges → compétitions étrangères, puis passage manuel
  « prête » et activation publique compétition par compétition. Enregistrer ce plan ne lance aucun
  appel provider.
- Garde-fou serveur : les jobs lourds exigent une compétition ou une sélection explicite ; les imports
  globaux sont refusés avant tout appel API. Pour 2026, la cible doit aussi être autorisée dans la
  whitelist. Le direct reste le seul job qui peut traiter plusieurs compétitions, limité à celles avec
  `live_enabled`.
- Chaque job vérifie désormais le couple `(module, version)` de toutes ses migrations requises, y
  compris `core/0004`; les jobs 2026 exigent `football/0032`. Le panneau Diagnostic connaît les
  migrations football `0029` à `0032` et sonde l'état de bascule.
- Sous-lot C codé localement : route admin `/api/admin/job-preflight` et `lib/jobPreflight.js`. Le
  préflight compte côté serveur les cibles réellement présentes (clubs, matchs, joueurs suivis ou
  appelés), renvoie un coût numérique min/max par étape, le total, le budget strict, le dernier quota
  connu, les migrations et tous les blocages. Tous les jobs repassent aussi par ce préflight dans
  `runJob`, donc un appel direct ne contourne pas l'admin. Cette opération ne contacte jamais le
  provider.
- Sous-lot D codé localement : migration idempotente `core/0005_persistent_pipeline_runs`, route
  `/api/admin/run-pipeline` et reprise depuis le panneau Jobs. Pipeline, cible, paramètres, étape
  suivante, budget, consommation, quota et heartbeat sont persistés. Une erreur reprend exactement à
  l'étape enregistrée ; après une coupure franche, la reprise est déverrouillée après 20 minutes sans
  battement afin d'éviter deux exécutions concurrentes.
- Sous-lot E/F/G préparé localement : migration `football/0033_history_foundations`, file d'état des
  carrières sur les joueurs et job `football.player-careers` par lots de 1 à 25 joueurs. Le provider
  prépare `/players/teams` (un appel par joueur) et remplit `player_team_seasons` sans toucher aux
  affectations verrouillées. Les noms U23/réserve/jeunes sont classés séparément dès l'import ; les
  relations `parent_club_id` restent éditoriales et ne sont jamais inventées.
- Le direct dispose d'un panneau **Stratégie du direct** (fréquence repos/jour de match/live/après-match,
  plafond global de matchs simultanés et budget réservé). Le job live applique maintenant le plafond
  de matchs globalement sur toutes les compétitions activées, et le préflight affiche le coût réel
  `compétitions + matchs live`. Enregistrer la stratégie ne programme pas le cron Vercel.
- `national_match_callups` historise la sélection propre à chaque match. Le job compositions alimente
  cette table depuis les titulaires/remplaçants réels et respecte `locked`. Le bloc de notes Diables
  n'utilise plus l'effectif courant pour un ancien match : il ne s'affiche que si l'effectif de ce match
  est historisé. L'admin peut contrôler/corriger ces lignes via **Convocations par match**.
- Les pages Accueil, Compétition, Matchs et Classement donnent priorité à `public_active` et masquent
  les saisons encore `draft/importing/error`, tout en conservant les saisons historiques prêtes dans
  les sélecteurs.
- Aucun appel API-Football effectué. Build Next complet validé avec variables factices ; ESLint ciblé :
  0 erreur (avertissements historiques `<img>`/hooks uniquement).

**Avant déploiement de ce sous-lot :** appliquer, dans cet ordre,
`modules/football/migrations/0032_season_rollout.sql` puis
`supabase/migrations/0005_persistent_pipeline_runs.sql`, puis
`modules/football/migrations/0033_history_foundations.sql` dans Supabase avant de recharger l'admin.
La whitelist doit ensuite être enregistrée explicitement ; sans elle, les imports 2026 restent bloqués
par conception. Le job carrière et le job compositions sont volontairement bloqués tant que `0033`
n'est pas enregistrée.

**Suite prévue :** revue visuelle de l'admin sur la vraie base après migrations, puis réglage des budgets
et fréquences avec le quota Pro réel. Aucun appel provider n'a encore été effectué.

### 2026-09-26 — ChatGPT — point 4, plan historique sur trois saisons

- Le plan d'import admin passe en version multi-saisons et conserve séparément `2024-2025`,
  `2025-2026` et `2026-2027` (le libellé demandé « 2026/2026 » est interprété comme `2026-2027`).
  Chaque couple saison-compétition/sélection possède son propre interrupteur et son niveau
  `Calendrier`, `+ Effectifs` ou `Complet`.
- Les trois saisons sont proposées en import complet par défaut pour les cibles autorisées. Les
  compétitions étrangères restent désactivées par défaut et doivent être ajoutées explicitement :
  aucun balayage automatique de tous les championnats n'est possible.
- Le quota Pro de 7 500 appels est traité comme un **quota quotidien**, avec deux réserves quotidiennes
  distinctes pour les carrières et le direct. L'admin affiche le volume historique total, la capacité
  restante par jour et répartit automatiquement les cibles, dans l'ordre de la whitelist, sur Jour 1,
  Jour 2, etc.
- Une cible dont l'estimation dépasse à elle seule la capacité quotidienne, ou des réserves qui
  consomment tout le quota, bloque l'enregistrement. Le préflight serveur continue de recalculer le
  coût réel avant chaque pipeline et le contrôle de whitelist serveur vérifie maintenant le couple
  exact saison-cible ainsi que le niveau d'import autorisé.
- La lecture de l'ancien plan à saison unique reste compatible jusqu'au premier enregistrement
  volontaire du plan version 2. Le plan est stocké dans `site_settings.data.football_import_plan` :
  aucune migration supplémentaire n'est nécessaire pour ce lot.
- Enregistrer ou modifier ce plan ne lance aucun appel API-Football et n'active aucune saison sur le
  site public.

**À faire avant les imports réels :** enregistrer et relire le plan sur la vraie base, ajuster les
estimations clubs/matchs si les formats 2026 changent, puis lancer chaque pipeline depuis son
préflight. Le calendrier admin est une répartition prévisionnelle ; la consommation réelle et le
quota retourné par le provider restent les garde-fous d'exécution.

### 2026-09-26 — ChatGPT — fiabilisation match par match avant le mois Pro

- Nouvelle migration idempotente `football/0034_match_sync_state.sql`. Elle ajoute sur chaque match
  les dates de synchronisation des événements, compositions et performances, avec backfill des
  données provider déjà présentes et index partiels pour les files restantes.
- Une réponse vide pour un match terminé est désormais un résultat traité : le job ne consomme plus
  le même endpoint à chaque passage. Un match encore live reste réinterrogé ; il n'est marqué complet
  qu'une fois terminé.
- Les événements provider sont remplacés par la RPC transactionnelle
  `replace_provider_match_events`. Si l'insertion échoue, la suppression est annulée et les anciens
  événements restent présents. Les événements manuels ou d'une autre source ne sont jamais touchés.
- Les jobs événements et compositions filtrent maintenant réellement par `season_id`. Le préflight
  le faisait déjà, mais l'exécution pouvait auparavant choisir un match d'une autre saison de la même
  compétition — risque devenu critique avec trois saisons conservées simultanément. La collecte des
  matchs live précédents applique le même filtre.
- Le préflight des compositions compte les endpoints encore manquants au lieu d'appliquer
  systématiquement deux appels par match. Le diagnostic admin vérifie la migration et les nouveaux
  marqueurs. Aucun appel API-Football n'a été effectué.

**Avant d'utiliser à nouveau Événements ou Compositions :** appliquer
`modules/football/migrations/0034_match_sync_state.sql`. Les deux jobs sont bloqués par leur préflight
tant que la migration n'est pas enregistrée.

### 2026-09-26 — ChatGPT — compactage mobile Diables et portail Compétitions

- Sur l'accueil `/diables-rouges`, la sélection mobile n'affiche plus quatre grandes cartes avec
  portraits : elle présente tous les noms dans quatre lignes compactes par poste. Le lien « Voir tous
  les joueurs » ouvre toujours `/diables-rouges/selection`.
- La page de sélection complète dispose désormais de filtres horizontaux `Tous`, `Gardiens`,
  `Défenseurs`, `Milieux`, `Attaquants`. Sur mobile, chaque joueur devient une ligne compacte avec un
  portrait de 56 px ; le rendu en grandes cartes est conservé à partir de la tablette.
- La page `/diables-rouges/matchs` génère ses filtres depuis les compétitions réellement importées
  (qualifications, Nations League, amicaux, Euro, etc.). Le filtre s'applique ensemble aux prochains
  matchs et aux résultats, sans codage en dur des noms provider.
- Les portes de `/competitions` n'imposent plus une grande hauteur minimale sur mobile. Le contenu
  remonte sous le badge de type, les logos/titres sont réduits et les raccourcis sont légèrement plus
  compacts. Les hauteurs et tailles desktop restent inchangées.
- Aucun SQL et aucun appel API-Football pour ce lot.

### 2026-09-26 — ChatGPT — accueil compact et carrousel éditorial

- Le bloc `En forme` affiche désormais le `Belge du moment` en premier dans une ligne compacte,
  puis exactement quatre autres joueurs dans une grille compacte. Le joueur mis en avant n'est plus
  répété dans la liste et les portraits sont nettement plus petits sur mobile.
- L'ancien encart fixe Pro League devient un carrousel de compétitions. Chaque vue conserve le top 5
  lorsqu'un classement est disponible, les derniers résultats et les prochains matchs. Les boutons
  horizontaux et les flèches permettent de changer de compétition sans quitter l'accueil.
- Dans `Administration → Page d'accueil`, l'admin choisit les compétitions proposées et celle ouverte
  en premier pour la semaine. Une compétition internationale masquée du portail général peut être
  mise en avant ici sans modifier sa visibilité globale.
- Une vue spéciale `Matchs des Belges suivis` peut également être ajoutée ou mise en avant. Elle
  réutilise les joueurs et matchs déjà présents dans Belfoot et ne déclenche aucun appel provider.
- La configuration est enregistrée dans `site_settings.data.home.competition_carousel`. Aucune
  migration SQL n'est nécessaire. Sans sélection explicite, le carrousel reprend les compétitions
  publiques existantes afin de préserver le comportement actuel.
- Lint validé sans erreur (92 avertissements historiques) et build de production validé avec des
  variables Supabase factices, l'environnement local ne contenant pas les variables publiques.
- Aucun appel API-Football n'a été effectué.

### 2026-09-26 — ChatGPT — contrôle du déploiement du carrousel

- Le déploiement Vercel de `c7e83bf` a été contrôlé sur l'accueil, `/diables-rouges` et
  `/competitions`. Le carrousel change correctement de compétition et le nouveau bloc `En forme`
  affiche bien le joueur mis en avant suivi de quatre joueurs sans répétition.
- Le contrôle réel a révélé un défaut fonctionnel : la Croky Cup héritait d'un faux top 5 calculé à
  partir des résultats d'un tour. Les compétitions à élimination directe sont maintenant détectées
  et affichent une explication de leur format à la place du classement.
- Pour une coupe, les derniers résultats et prochains matchs sont désormais recherchés sur tous les
  tours, plutôt que dans la phase comptant le plus de rencontres. Aucun SQL et aucun appel provider.
- Le classement résumé de l'accueil applique maintenant exactement la même règle de saison que la
  fiche compétition : dès que les matchs sont rattachés à une saison, les anciennes lignes sans
  `season_id` ne sont plus mélangées au calcul. Les points du top 5 restent donc cohérents entre
  l'accueil et la page Pro League.
- Sur mobile, le bouton d'accès à la compétition est remonté dans l'en-tête du carrousel sous le nom
  et la saison, avec un fond contrasté. L'ancien lien placé après les prochains matchs est supprimé.

### 2026-09-26 — ChatGPT — tableau final de la Croky Cup

- L'onglet `Tours` des compétitions à élimination directe devient `Tableau`. Pour la Croky Cup, un
  bracket relie désormais les `Round of 32`, `Round of 16`, quarts, demi-finales et finale.
- Les matchs du tour précédent sont réordonnés à partir des clubs réellement présents au tour
  suivant. Les branches restent ainsi cohérentes même si le provider renvoie les rencontres dans un
  ordre différent.
- Sur desktop, le tableau commence aux seizièmes de finale. Sur mobile, il commence aux huitièmes et
  se parcourt horizontalement afin d'éviter une colonne initiale trop longue. Chaque affiche ouvre le
  Match Center correspondant.
- La liste historique par tour reste disponible sous le bracket avec les filtres existants, afin de
  conserver l'accès aux six premiers tours de qualification.
- Aucun SQL et aucun appel API-Football : le tableau est construit depuis `matches.phase` et les clubs
  déjà enregistrés.

### 2026-09-27 — ChatGPT — contrôle de préparation avant activation d’une saison

- L’administration ne peut plus déclarer une saison « prête » sur la seule base d’un clic. La route
  serveur `/api/admin/season-readiness` audite chaque saison et refuse la validation tant qu’un
  contrôle obligatoire échoue. Elle exige une session administrateur et effectue la validation avec
  le client serveur ; aucune écriture directe depuis le navigateur ne peut contourner l’audit.
- Le contrôle vérifie la whitelist enregistrée pour le couple compétition/saison et son niveau
  (`Calendrier`, `+ Effectifs` ou `Complet`), les migrations nécessaires, le volume de matchs et de
  clubs par rapport aux estimations du plan, ainsi que les affectations joueur-équipe-saison lorsque
  les effectifs sont demandés.
- Pour un import complet, les marqueurs de `football/0034_match_sync_state` sont contrôlés sur tous les
  matchs terminés possédant un identifiant provider. Les événements, compositions et performances ne
  bloquent que si la couverture déclarée de la compétition prend réellement en charge l’endpoint.
  Une réponse provider vide déjà marquée comme traitée est donc correctement considérée comme
  complète.
- Le panneau **Plan historique 2024 → 2027** affiche, pour chaque saison, le pourcentage des contrôles,
  les volumes constatés/attendus et le détail des blocages. Les boutons « Marquer prête » et
  « Utiliser par défaut » restent désactivés tant que le contrôle est incomplet. L’activation refait
  toujours l’audit côté serveur juste avant la RPC de bascule afin d’éviter une décision fondée sur un
  écran devenu obsolète.
- Les saisons déjà publiques ne sont jamais désactivées automatiquement : leur état est seulement
  diagnostiqué. Les nombres attendus de clubs et de matchs restent éditables dans le plan si le format
  officiel 2026 change, mais il faut enregistrer le plan avant que le contrôle serveur les utilise.
- Aucun SQL supplémentaire et aucun appel API-Football pour ce lot. Il s’appuie sur les migrations
  existantes `core/0004` et `football/0023`, `0024`, `0032`, `0033`, `0034` selon le niveau choisi.
- État Git à la fin du lot : commit local uniquement ; ne pas pousser sans autorisation explicite.

### 2026-09-27 — ChatGPT — cohérence du carrousel et confrontations aller-retour

- Le Top 5 de l’accueil était faux malgré le bon filtrage de saison : la requête globale était limitée
  aux 500 matchs les plus récents de toute la base. Elle ne contenait plus les premières journées de
  Pro League et de Challenger (par exemple Genk apparaissait à 46 points sur l’accueil contre 68 sur
  la page compétition). L’accueil complète maintenant cet échantillon avec la saison entière de
  chaque compétition réellement présente dans le carrousel, puis déduplique les matchs par ID.
- Ce complément reste ciblé : il ne charge pas automatiquement toutes les saisons ni tous les
  championnats. Une requête au maximum est faite pour chaque compétition configurée dans le carrousel,
  sur sa saison publique courante uniquement. Aucun appel API-Football n’est effectué.
- Les quatre lignes API des demi-finales 2024-2025 de Croky Cup sont correctes : deux affiches se sont
  jouées en aller-retour. Le bracket regroupe désormais les matchs partageant la même paire de clubs,
  affiche deux demi-finales et calcule le score cumulé, avec un badge « 2 manches ». La liste « Tous
  les tours » conserve bien les quatre matchs individuels et leurs Match Centers.
- Sur mobile, « Voir la compétition » n’occupe plus toute la largeur de la carte d’accueil : il devient
  un lien secondaire compact et discret, tout en restant placé sous le titre de la compétition.
- Aucun SQL et aucun appel provider pour ces corrections.

### 2026-09-27 — ChatGPT — ajustements desktop des pages éditoriales

- La page Diables Rouges ne force plus chaque module dans une même grille à deux colonnes. Le match
  principal et ses indicateurs restent groupés, le classement FIFA et les modules secondaires forment
  une vraie colonne latérale, tandis que les résultats et la sélection utilisent toute la largeur.
  Le bloc des prochains matchs n’est plus affiché lorsqu’il est vide. Sur mobile, l’ordre reste
  match principal, résultats, sélection, puis informations secondaires.
- Le terrain du Onze de la semaine passe de 380 à 520 px maximum sur desktop et utilise un ratio plus
  adapté à cette largeur. La liste de composition occupe l’autre colonne et défile dans sa carte ; un
  récapitulatif sous le terrain indique le nombre de joueurs choisis et l’enregistrement automatique.
  Le rendu mobile du terrain reste inchangé.
- L’annuaire des Belges à l’étranger passe à quatre cartes par ligne sur desktop, avec portraits,
  typographie et statistiques plus compacts. Les dimensions mobiles des portraits sont conservées.
- Le « Belge du moment » de l’accueil peut être choisi parmi les joueurs suivis depuis le panneau
  Accueil. Une courte mention éditoriale facultative peut compléter la tuile, qui affiche désormais
  matchs, buts, passes et note sur desktop. Sans choix administratif, le premier joueur du classement
  de forme reste utilisé automatiquement ; le joueur mis en avant est exclu des quatre cartes suivantes.
- Ces réglages utilisent `site_settings.data.home.form_spotlight` : aucune migration SQL et aucun appel
  API-Football ne sont nécessaires.
- État Git à la fin du lot : commit local uniquement ; ne pas pousser sans autorisation explicite.

### 2026-09-27 — ChatGPT — drapeaux du classement FIFA

- Le classement FIFA de la page Diables Rouges affiche désormais le drapeau devant chaque nation.
  Les principaux noms français et anglais sont reconnus, avec un globe neutre en repli si une nation
  saisie manuellement n’est pas encore connue.
- Aucun changement du bloc Sélection dans ce micro-lot, afin d’abord d’évaluer son équilibre une fois
  davantage de nations ajoutées au classement FIFA.
- Aucun SQL et aucun appel API-Football.

### 2026-09-27 — ChatGPT — passage à l’échelle public sur trois saisons

- Nouvelle couche `lib/publicFootballData.js` : sélections de colonnes publiques, chargement d’une
  saison de matchs à la fois, résolution des clubs et requêtes découpées par lots pour éviter les URL
  Supabase trop longues. Le repli vers les anciens matchs sans `season_id` n’est autorisé que si une
  compétition ne possède encore aucun match correctement rattaché à une saison.
- Les pages Compétition, Matchs et Classement ne téléchargent plus toutes les saisons d’une
  compétition. Le changement de saison recharge uniquement ses matchs, clubs et statistiques ; les
  réponses devenues obsolètes sont ignorées et l’interface affiche chargement ou erreur explicite.
- La page Compétition limite également les statistiques de joueurs à la saison affichée et ne charge
  les performances individuelles que pour les matchs visibles de cette saison.
- L’accueil ne lit plus toutes les statistiques de tous les joueurs : seules celles des joueurs
  belges suivis sont récupérées par lots. Son échantillon transversal de matchs est réduit à 250 ; le
  carrousel conserve séparément la saison publique complète des seules compétitions configurées.
- La page Belges à l’étranger ne charge plus 700 matchs arbitraires. Elle récupère seulement les
  prochains matchs des clubs concernés et les matchs référencés par les performances récentes.
- Aucun SQL et aucun appel API-Football. Ce lot prépare l’affichage simultané de `2024-2025`,
  `2025-2026` et `2026-2027` sans mélanger les classements ni multiplier le volume côté navigateur.
- État Git à la fin du lot : commit local uniquement ; ne pas pousser sans autorisation explicite.

### 2026-09-27 — ChatGPT — densification et lisibilité du Noyau

- La page d’entrée du Noyau passe à une largeur éditoriale plus généreuse, affiche les volumes de la
  communauté, différencie visuellement les quatre espaces et ajoute une colonne des six discussions
  les plus actives ainsi qu’un rappel de conduite compact.
- Les listes de sujets reprennent une lecture de forum classique sur desktop : discussion/auteur,
  nombre de messages et dernière activité. Les lignes restent compactes sur mobile, les sujets
  épinglés/verrouillés restent identifiables et la création bénéficie de compteurs et limites visibles.
- Une discussion sépare désormais clairement l’auteur du contenu sur desktop, avec avatar initiales,
  numéro d’ancre `#N`, date, actions regroupées et fil d’Ariane vers la catégorie. Sur mobile, ces
  informations repassent en bandeau horizontal pour ne pas réduire la largeur du message.
- Nouveau composant `ForumPostBody` : les anciennes citations commençant par `>` et les nouvelles
  citations sont rendues dans un vrai encart bleu avec icône et liseré. « Répondre en citant » prépare
  une citation courte au-dessus du formulaire, place directement le curseur dans la réponse et évite
  d’imbriquer indéfiniment les anciennes citations.
- Le formulaire de réponse affiche une erreur de publication, une limite préventive de 9 500
  caractères et un bouton d’envoi plus explicite. Aucun schéma supplémentaire n’est requis : les
  citations restent compatibles avec les messages texte déjà stockés.
- Aucun SQL et aucun appel API-Football. État Git : second commit local séparé, sans push avant accord.

### 2026-09-27 — ChatGPT — Match Center comparatif et statistiques collectives

- Le détail `/matchs/[id]` devient un Match Center responsive inspiré de la lisibilité d’API-Sports,
  sans copie graphique : score et écussons renforcés, navigation horizontale `Résumé / Événements /
  Compos / Stats / Joueurs`, synthèse des temps forts et comparatif symétrique rouge–bleu.
- Deux composants dédiés isolent le rendu : `MatchTeamStats` pour la possession, les tirs, les xG,
  les passes et les données disciplinaires ; `MatchPlayerRatings` pour les minutes, notes et actions
  décisives. Les états vides restent explicites tant que le provider n’a pas été appelé.
- Pour un match des Diables A, les notes communautaires sont maintenant proposées dans ce Match
  Center à partir de `national_match_callups` pour ce match précis. Un ancien match ne reprend donc
  jamais l’effectif actuel. Les cartes de `/diables-rouges/matchs` pointaient déjà vers ce détail.
- Nouvelle migration idempotente `football/0035_match_team_stats` : table
  `match_team_stats`, marqueur `matches.team_stats_synced_at`, file de reprise, RLS publique en
  lecture/admin en écriture et RPC transactionnelle. Les lignes manuelles ou verrouillées ne sont
  jamais écrasées par une synchronisation.
- Le job plafonné `football.lineups` récupère désormais aussi `/fixtures/statistics`. Le préflight
  calcule chaque endpoint encore nécessaire (maximum trois appels par match), bloque si `0035`
  manque et conserve séparément les marqueurs compositions, joueurs et statistiques collectives.
  `Promise.allSettled` permet de conserver et marquer les endpoints réussis avant de remonter une
  erreur : la relance ne refait que les parties incomplètes.
- Le contrôle de préparation d’une saison complète inclut les statistiques collectives et le panneau
  système vérifie la migration, la table et le nouveau marqueur. Aucun appel API-Football n’a été
  effectué pendant ce lot.
- Vérifications : `npm run lint` termine sans erreur (avertissements historiques sur les images) ;
  `npm run build` passe avec les variables Supabase factices recommandées par l’audit.
- État Git à la fin du lot : commit local uniquement ; ne pas pousser sans autorisation explicite.

### 2026-09-28 — ChatGPT — finition classement FIFA et aperçu de la sélection

- Le classement FIFA de la page Diables Rouges n’utilise plus les émojis de drapeaux, qui étaient
  rendus comme des codes pays (`ES`, `AR`, `FR`...) sous Windows. Un composant affiche désormais de
  vrais SVG FlagCDN avec un globe neutre si la nation saisie dans l’administration est inconnue.
- Le Top 10 est présenté dans un tableau visuel compact avec séparateurs, podium coloré, ligne belge
  renforcée et points mieux hiérarchisés. La hauteur réduite de chaque ligne aligne le bas du panneau
  avec les quatre indicateurs situés sous le match principal et supprime le vide constaté.
- Sur desktop, l’aperçu de la sélection abandonne les grandes cartes isolées : une colonne compacte
  par poste occupe toute la largeur, avec trois joueurs maximum, petit portrait, club et lien vers la
  fiche. Tous les groupes partent de l’effectif complet afin que les attaquants ne disparaissent plus
  à cause d’une coupe arbitraire sur les dix premiers joueurs.
- Sur mobile, la liste textuelle complète par poste est conservée pour éviter les portraits trop grands.
  La page dédiée reste accessible par « Voir tous les joueurs ».
- Aucun SQL et aucun appel API-Football. Lint sans erreur et build de production validé avec variables
  Supabase factices. État Git : commit local uniquement, sans push avant autorisation explicite.

### 2026-09-28 — ChatGPT — portail international et formats UEFA

- `/competitions` propose désormais deux entrées principales, `Belgique` et `International`.
  L’espace international sépare les coupes européennes de clubs des compétitions de sélections.
  La Champions League, l’Europa League et la Conference League sont des compétitions européennes
  complètes : l’import standard reste scoppé sur l’identifiant de la compétition et récupère tous
  ses participants, jamais uniquement les clubs belges.
- Nouvelle portée administrable `competition_scope` : `national` pour les compétitions belges de
  clubs, `europe` pour les compétitions UEFA de clubs et `international` pour les sélections. Les
  compétitions créées par le job des sélections sont automatiquement classées dans ce dernier groupe.
- Le nouveau type éditorial `hybrid` couvre le format UEFA moderne. La phase de ligue affiche son
  classement ; les barrages et tours suivants utilisent ensuite le tableau à élimination directe.
  Le tableau reconnaît aussi les `Knockout Round Play-offs` et continue à regrouper les confrontations
  aller-retour en un seul duel cumulé.
- Les clubs européens ne sont pas filtrés par nationalité. Quand la fiche provider d’un club indique
  `Belgium`, sa carte reçoit seulement un repère visuel belge dans l’onglet Clubs.
- Le plan d’import ajoute un groupe ordonné `Coupes d’Europe`. Toute nouvelle compétition européenne
  reste désactivée par défaut jusqu’à son ajout volontaire à la whitelist. L’estimation conservatrice
  initiale est de 36 clubs et 189 matchs par saison, modifiable dans l’administration avant lancement.
- Nouvelle migration idempotente `football/0036_competition_scope`. Elle conserve toutes les
  compétitions existantes dans le portail belge par défaut, reclasse uniquement les compétitions déjà
  créées pour les sélections et ajoute le contrôle système correspondant. Aucun appel API-Football
  n’a été effectué pendant ce lot.
- Finition visuelle après contrôle du premier écran Champions League : les compétitions européennes
  n’affichent plus de drapeau national ni le soulignement noir-jaune-rouge du championnat belge. Elles
  utilisent un accent bleu UEFA. L’affichage corrige aussi automatiquement la graphie erronée
  `Champion's League` en `Champions League` dans le bandeau, le portail et le sélecteur rapide, sans
  modifier les autres titres éditoriaux.
- Finition du classement FIFA desktop : les dix lignes gagnent de la hauteur pour aligner le panneau
  sur l’ensemble `match principal + indicateurs`, tandis que la colonne des points possède désormais
  une largeur fixe. La résolution des drapeaux normalise accents, espaces et caractères parasites,
  ce qui corrige notamment le Brésil sans multiplier les cas particuliers.

### 2026-09-28 — ChatGPT — chantier « Ton 11 des Diables » et garde-fou international

- Le moteur existant du Onze de la semaine accepte désormais des sessions `kind = pre_match`, liées
  à un match et à une sélection précise. Quatre tactiques sont disponibles : `4-3-3`, `4-4-2`,
  `3-4-3` et `3-5-2`. Le membre peut changer de tactique (avec remise à zéro explicite de son XI),
  enregistrer ses titulaires puis partager une URL qui fige sa composition.
- La génération des joueurs éligibles reste sans appel API. Elle prend d’abord les convocations
  historisées de `national_match_callups` pour le match exact ; si elles ne sont pas encore remplies,
  elle replie explicitement sur le noyau actif et le signale à l’administrateur afin d’éviter de faire
  passer la sélection actuelle pour une sélection historique.
- Le panneau `Communauté > Onze & avant-match` permet de choisir la sélection, le match, la tactique,
  les dates d’ouverture/fermeture et de générer ou corriger les candidats. Sur la page Diables, le CTA
  « Compose ton 11 » n’apparaît que pour le match principal si une session réellement ouverte existe.
- Nouvelle migration additive et idempotente `votw/0004_pre_match_lineups` : relations match/sélection,
  tactique conservée sur chaque bulletin et prise en charge des nouveaux identifiants de poste. Elle ne
  modifie aucune ancienne migration et doit être appliquée avant de tester ce nouveau module.
- Une compétition créée par l’import ciblé d’une sélection (`ext.imported_for = national-teams`) est
  maintenant reconnue comme partielle tant qu’un import complet n’a pas abouti. Le public peut voir
  les matchs belges connus, mais le faux classement/tableau incomplet est masqué avec une explication.
  `syncCompetition` ne marque la saison dans `ext.full_competition_seasons` qu’à la fin d’un job de
  base réussi (et conserve aussi la date globale du dernier import complet).
- Aucun appel API-Football n’a été exécuté pendant ce chantier. Les données existantes ne sont ni
  supprimées ni remplacées. `npm run lint` passe sans erreur (97 avertissements historiques) et le
  build de production passe à froid avec les variables Supabase factices. État Git : commit local
  uniquement ; aucun push sans autorisation.

### 2026-09-28 — ChatGPT — univers visuels des tuiles et abonnement Pro actif

- Le panneau `Apparence du site > Tuiles et couleurs` sépare désormais trois univers : `Belgique`
  (Pro League, Challenger, Croky Cup), `Europe` (Champions League, Europa League, Conference League)
  et `International` (Euro, Coupe du monde, Nations League). Chaque univers possède ses propres fonds,
  overlays, accents et contours pour les cinq cartes statistiques.
- La page compétition sélectionne automatiquement l’univers selon `competition_scope`, avec détection
  de secours des coupes européennes. Les anciens réglages restent le repli commun et donc l’apparence
  belge actuelle n’est pas perdue. Aucun SQL n’est nécessaire et les synchronisations ne modifient pas
  ces choix éditoriaux.
- Le plan d’import possède aussi un groupe explicite `Compétitions internationales`, afin que Nations
  League, Euro et Coupe du monde ne soient plus classés avec les championnats étrangers de clubs.
- Maximilien confirme avoir activé l’abonnement API-Football Pro. Aucun appel n’a encore été exécuté
  par ChatGPT. Premier essai recommandé : Nations League `2024-2025`, compétition seule, job
  `football.sync` uniquement, budget strict de 5 appels. Le préflight doit annoncer environ 3 appels.
  Contrôler ensuite participants, matchs/phases, absence de doublons et disparition de l’état partiel.
- Après validation de ce test minimal, importer uniquement les bases (`football.sync`) des autres
  compétitions 2024-2025 avant tout pipeline d’effectifs ou de détails de match. L’ordre reste :
  Pro League, Challenger, Croky Cup, sélections belges, puis coupes d’Europe. Les jobs coûteux seront
  lancés ensuite par petits lots et jamais en même temps qu’un import global non contrôlé.

### ROADMAP CLAUDE — relais de soirée (ordre conseillé)

### 2026-09-28 — ChatGPT — correctif urgent des fiches compétition après déploiement

- Le premier import Pro contrôlé de la Nations League 2024-2025 a réussi : 54 équipes, 188 matchs,
  3 appels sur un budget de 5, quota provider remonté à 7 497. L'abonnement Pro est donc bien actif.
- Le crash de toutes les routes `/competitions/[slug]` observé juste après n'était pas provoqué par les
  nouvelles données. Le commit des tuiles par univers calculait `tileScope` à partir de `comp` avant la
  déclaration de l'état React correspondant, provoquant une `ReferenceError` au premier rendu.
- L'état `comp` est désormais déclaré avant le calcul de l'univers visuel. Aucun appel API et aucun SQL
  ne sont nécessaires pour ce correctif.

### 2026-09-28 — ChatGPT — classement adapté à la Nations League

- La Nations League n'utilise plus un faux Top 5 agrégeant plusieurs groupes. Sa vue d'ensemble
  propose les Ligues A/B/C/D et affiche le leader de chaque groupe ; l'onglet classement présente les
  tableaux complets groupe par groupe, puis conserve séparément la phase finale et les barrages.
- Tant que les données officielles de classement ne sont pas encore enregistrées, Belfoot reconstitue
  prudemment les groupes depuis les confrontations et les marque comme « détectés ».
- Le provider possède maintenant un endpoint `fetchStandings`. `football.sync` consomme donc au plus
  4 appels au lieu de 3 et enregistre les groupes officiels par saison dans
  `competitions.ext.standings_by_season`, sans nouvelle table ni migration. Les estimations du plan,
  du catalogue et du préflight ont été ajustées en conséquence.
- Dans une compétition internationale, l'interface emploie désormais « Sélections » au lieu de
  « Clubs ». Un texte explique que les noms et chiffres des leaders seront alimentés par l'import des
  effectifs/statistiques, plutôt que de présenter l'absence de données comme une panne.
- Les trois cartes de leaders restent rendues même avant l'import des statistiques afin que
  les fonds configurés dans l'univers International soient immédiatement visibles. La détection de la
  Nations League force aussi cet univers en repli si sa portée en base a été mal renseignée.
- Le panneau admin des tuiles applique maintenant le nouveau fond immédiatement en aperçu et affiche
  explicitement `Enregistrement…`, `Enregistré ✓` ou l'erreur Supabase au lieu d'échouer silencieusement.
- L'écriture des fonds passe par `/api/admin/site-settings`, qui revérifie le rôle administrateur puis
  enregistre via le client serveur. Cela évite les mises à jour silencieusement ignorées par la RLS ;
  l'API exige qu'une ligne ait réellement été modifiée et journalise l'action. Aucun SQL n'est requis.
- Les changements de fonds sont envoyés champ par champ et mis en file côté admin. Plusieurs uploads
  rapprochés ne peuvent donc plus partir avec une copie périmée de la configuration et s'écraser entre eux.
- Correctif de portée : une compétition `hybrid` n'est plus automatiquement considérée comme une coupe
  européenne de clubs. La Nations League lit maintenant réellement les fonds `international`, tandis que
  Champions/Europa/Conference restent dans `europe`.
- Les sélecteurs Ligue A/B/C/D ne sont plus réinitialisés par la phase API principale. Le choix reste actif
  dans la vue d'ensemble et le classement, et le résumé précise le nombre de groupes de la ligue affichée.
- Dans la vue d'ensemble Nations League, le résumé est désormais un carrousel compact : choix de la division,
  classement du groupe courant, flèches précédent/suivant et indicateurs de groupe. Le classement complet
  reste disponible dans son onglet dédié.
- Prochaine validation conseillée pour la saison `2026-2027` : lancer uniquement `football.sync` avec un
  budget strict de 5 appels, contrôler matchs/sélections/groupes, puis tester manuellement `football.live-sync`
  avec un `matchCap` de 3. Le tick met à jour les statuts avant de sélectionner les événements, donc un seul
  passage suffit normalement. Ne pas lancer encore `football.squads` sur les 54 sélections : charger d'abord
  la Belgique de façon ciblée, puis les compositions d'un match avec un cap réduit.
- Correctif direct Nations League 2026-2027 : le mode live renseigne désormais aussi la compétition, les
  équipes, l'horaire et le round lors de la création d'un match absent du calendrier. Avant ce correctif,
  huit matchs du 28 septembre avaient été créés sans `competition_id` ni `kickoff` et restaient invisibles.
  Une nouvelle exécution de `football.live-sync` après déploiement les répare par upsert, sans SQL. Le job
  sélectionne ensuite les matchs live après la mise à jour et peut charger leurs événements dès le même tick.
  Le préflight réserve volontairement `1 + matchCap` appels pour une compétition, puisque le nombre de matchs
  réellement live n'est connu qu'après l'appel de journée.
- Le portail `/competitions` mémorise son univers dans `?univers=national|international`. Un retour
  navigateur depuis la Champions League ou une compétition de sélections revient donc sur l'onglet
  International ; chaque fiche propose également un lien de retour explicite vers le bon univers.
- Après déploiement, relancer une seule fois `football.sync` sur la Nations League 2024-2025 avec un
  budget strict de 5 pour récupérer les libellés officiels des groupes. Aucun SQL n'est nécessaire.

### Chantier direct — présentation et automatisation bornée (28 septembre 2026, local non poussé)

- L'accueil ne présente plus cinq grosses cartes identiques : le match de la Belgique est prioritaire
  dans une carte principale, les autres directs restent compacts et défilables sur mobile. Les équipes
  sont affichées sur deux lignes afin de ne plus tronquer les noms autour du score. La carte principale
  montre jusqu'à trois temps forts ; à défaut, elle affiche un état explicite plutôt qu'un grand vide.
- `/direct` est limité à trois colonnes desktop, regroupe les matchs par compétition et met en évidence
  la Belgique. L'accueil et le Match Center lisent aussi le dernier `match_event` de chaque match et
  s'abonnent aux changements Realtime de `matches` **et** `match_events`.
- Le flux d'un tick reste : un appel fixtures/journée pour la compétition, upsert des scores/statuts,
  relecture des matchs réellement live, puis un appel événements pour chacun dans le plafond global.
  Les événements apparaissent donc au même cycle que le score, sans second lancement manuel.
- Le nouveau endpoint protégé `GET /api/cron/live-window` prépare l'automatisation. Il regarde d'abord
  les matchs `scheduled|live` déjà connus en base entre J-15 minutes et coup d'envoi +180 minutes
  (valeurs administrables), limite le nombre de matchs simultanés et estime `compétitions + matchs`
  avant de lancer `football.live-sync`. Hors fenêtre, il retourne immédiatement avec zéro appel API.
  `?dryRun=1` expose le plan et son coût sans contacter le provider.
- Le panneau admin « Stratégie du direct » affiche le coût estimé de la fenêtre courante, le plafond
  par cycle et le plafond horaire. **Aucun cron Vercel n'est installé par ce commit** : l'endpoint est
  prêt, mais son activation doit rester une décision explicite après un dernier contrôle en production.
- Ce lot ne nécessite aucune migration SQL et ne modifie aucune donnée football.
- Le projet étant sur Vercel Hobby, le runner est plafonné à 60 secondes et le cron fréquent doit être
  porté par Supabase. `supabase/live_cron_setup.sql` contient l'installation idempotente toutes les trois
  minutes. Il exige deux secrets créés au préalable dans Vault (`belfoot_site_url` et
  `belfoot_cron_secret`) et ne contient aucune valeur secrète. Hors fenêtre de match, les appels au
  provider restent à zéro ; désactiver `cron.job.active` coupe immédiatement l'automatisation.
- Le cron Supabase `belfoot-live-window` a été installé et contrôlé le 28/09/2026 : réponse HTTP 200 du
  dispatcher. Le direct automatique est donc actif uniquement dans la fenêtre calculée autour des matchs.

### 2026-09-28 — reprise réelle des pipelines sur Vercel Hobby

- Le premier pipeline Pro League 2024-2025 a terminé `football.sync`, puis Vercel a interrompu
  `football.squads` (`FUNCTION_INVOCATION_TIMEOUT`). Cette situation a révélé deux défauts : verrou de
  reprise conservé vingt minutes et absence de curseur par club.
- Le runner conserve désormais le coût global du pipeline à chaque appel API, réconcilie les compteurs
  des tentatives après interruption et autorise une reprise après deux minutes sans battement.
- `football.squads` et `football.coaches` enregistrent un checkpoint après chaque club. Une reprise
  repart du prochain club au lieu de rappeler indéfiniment les premiers. Aucun SQL supplémentaire :
  l'état est stocké dans le JSON `pipeline_runs.params` déjà présent.
- Les entraîneurs sont maintenant limités à la saison demandée, comme les effectifs. Les entrées
  manuelles verrouillées restent ignorées. Après déploiement, reprendre le pipeline existant depuis
  l'admin ; ne pas en créer un second et ne pas relancer l'import de base.
- L'âge affiché publiquement est recalculé depuis `players.birth_date` avec repli sur le champ `age`.
  Le champ numérique du provider peut rester figé sur l'âge observé lors d'un ancien import et ne doit
  plus être utilisé directement dans les fiches joueur, club ou compétition.
- Le préflight des étapes reprenables (`football.squads`, `football.coaches`) estime uniquement les
  clubs restant après le checkpoint. Sans cela, un pipeline partiellement consommé pouvait être bloqué
  parce que le coût complet de l'étape était comparé au budget restant.
- Lors de la reprise d'un pipeline, le champ `Budget API / reprise` représente désormais l'enveloppe
  encore autorisée. Le serveur conserve le compteur et les checkpoints, puis étend le plafond total au
  minimum nécessaire pour rendre cette enveloppe disponible. Cela permet de finir un ancien pipeline
  ayant consommé des appels avant l'arrivée des checkpoints, sans le recréer ni perdre son avancement.
- Le champ de budget accepte une valeur vide pendant la saisie et sélectionne sa valeur au focus. Sur
  mobile, effacer `1` ne le réinsère donc plus avant que l'admin puisse saisir `50`.
- Les étapes longues de mise en place sont maintenant fractionnées sans migration : un club par lot
  pour les effectifs et trois pour les entraîneurs. Chaque lot écrit son checkpoint, passe brièvement le
  pipeline en `paused`, puis l'administration lance automatiquement le lot suivant tant que la page
  reste ouverte. Fermer la page est sans danger : le bouton `Reprendre` repart du dernier club validé.
- Une continuation automatique ne rallonge jamais le budget. Seule une reprise manuelle confirmée peut
  garantir une nouvelle enveloppe disponible, ce qui conserve le garde-fou de coût global.
- La carte d'un pipeline actif distingue désormais les appels `consommés` des appels `disponibles`, au
  lieu d'afficher un ratio ambigu lorsque le plafond total a été étendu lors d'une reprise.
- Correctif du 29/09/2026 : les étapes internes rattachées à un `pipelineRunId` héritent réellement du
  budget restant du pipeline, jusqu'au plafond global de 500. Auparavant, le préflight et le compteur
  du job replafonnaient silencieusement chaque étape à 100 : l'admin pouvait donc afficher 250 appels
  disponibles tout en bloquant une Nations League estimée à 162. Les jobs lancés isolément restent
  volontairement plafonnés à 100. Aucun SQL nécessaire.
- L'écriture d'un effectif charge les joueurs existants du club en une seule lecture, dédoublonne le
  payload provider et traite les écritures avec une concurrence bornée à huit joueurs. Les statistiques
  et l'affectation saisonnière d'un même joueur avancent ensuite en parallèle. Le but est de rester sous
  les 60 secondes de Vercel Hobby sans ajouter de migration ni relâcher les verrous éditoriaux.
- Stratégie validée : `2026-2027` est la saison complète (direct, événements, compositions et stats de
  match). `2024-2025` et `2025-2026` deviennent des archives enrichies (résultats, classements, effectifs,
  entraîneurs et stats de saison), sans obligation d'importer les événements historiques. Le plan
  d'import passe en version 3 et propose automatiquement ces périmètres au premier enregistrement.
- Les totaux publics ignorent désormais une ligne legacy de `player_season_stats` sans club lorsqu'une
  ligne attribuée existe pour le même joueur, la même compétition et la même saison. Cela empêche les
  doubles additions comme le `39` affiché pour Bertaccini tout en conservant l'addition de deux clubs
  réellement représentés lors d'un transfert.
- La liste des clubs renvoyée par le provider est désormais mémorisée par saison dans `competitions.ext`.
  Les effectifs et entraîneurs utilisent cette référence en plus des clubs dérivés des matchs : une
  simulation Pro League 2026/2027 estime donc bien 18 clubs même si seulement 17 sont encore visibles
  avant l'étape de base. Si la synchronisation ne ramène toujours pas les 18 clubs, les étapes suivantes
  sont bloquées afin d'éviter de valider silencieusement une saison incomplète.
- L'import de base ne fait plus une lecture puis une écriture Supabase séquentielle pour chacun des
  quelque 306 matchs : les existants sont chargés par groupes, les nouvelles lignes sont insérées par
  lots et les mises à jour utilisent une concurrence bornée. L'enrichissement des stades est également
  groupé. Cela vise directement les `FUNCTION_INVOCATION_TIMEOUT` de `football.sync` sur Vercel Hobby ;
  une coupure brutale ne peut pas déclencher la continuation automatique côté navigateur.
- Le contrôle de préparation compte les affectations via `season_start_year` : les effectifs enregistrés
  sous la valeur technique `2026` sont correctement rattachés au libellé public `2026-2027`, sans nouvel
  import.
- Le pipeline admin `✅ Compléter la saison` draine uniquement les matchs terminés dont un marqueur manque :
  événements par lots de 15, puis compositions, statistiques joueurs et statistiques collectives par lots
  de 3. L'admin enchaîne les lots automatiquement ; progression, coût et étape survivent à un rechargement.
  Un timeout laisse les marqueurs déjà écrits intacts, et une reprise repart des seuls endpoints manquants.
  Si l'enveloppe explicite (maximum 500 appels par lancement/reprise) est atteinte, le pipeline se met en
  pause sans erreur et demande une nouvelle enveloppe. Les pipelines hebdomadaires restent plafonnés et ne
  drainent pas accidentellement tout l'historique. Aucun SQL supplémentaire n'est nécessaire.
- Le choix de saison dans `Jobs & historique` est une liste déroulante : elle propose les saisons déjà
  présentes pour la compétition et conserve toujours les trois cibles 2024-2025, 2025-2026 et 2026-2027.
- Les attentes clubs/matchs du plan d'import sont désormais définies **par saison** (plan version 4),
  car les formats changent réellement. Valeurs Challenger intégrées : 16/240 en 2024-2025, 17/272 en
  2025-2026 et 15/210 en 2026-2027. Le vieux plan version 3 est interprété correctement côté serveur
  avant même son réenregistrement ; l'admin propose ensuite d'enregistrer les nouvelles valeurs. Les
  15 clubs Challenger déjà importés en 2026-2027 sont donc valides et ne doivent pas être resynchronisés.
- Lorsqu'un nombre de participants est réellement inférieur à l'attente, le préflight liste désormais
  les clubs détectés. Dans `Jobs & historique`, une seule reprise est affichée par pipeline/cible afin
  de ne plus présenter plusieurs anciennes tentatives identiques. Aucun SQL n'est nécessaire.

#### État à récupérer avant toute modification

1. Faire `git status`, `git log -5 --oneline`, puis lire ce bloc et le dernier commit local. Ne pas
   écraser les changements présents et ne pousser qu’avec une nouvelle autorisation explicite.
2. Vérifier dans `Préparation 2026` quelles migrations sont réellement appliquées. La nouvelle
   `modules/votw/migrations/0004_pre_match_lineups.sql` est nécessaire au 11 avant-match. Les migrations
   football `0035` et `0036` restent à confirmer depuis l’admin au lieu de le déduire des captures.
3. Ne lancer aucun appel API-Football sans accord explicite. Une clé Pro disponible ne constitue pas
   une autorisation de consommer le quota.

#### Lot A — contrôle après déploiement (prioritaire, petit et réversible)

1. Après application de `votw/0004`, créer dans l’admin une session avant-match sur un match futur de
   la Belgique, générer les éligibles et vérifier le message de source : `convocations exactes` est le
   cas normal ; `noyau actuel` nécessite une vérification éditoriale avant ouverture.
2. Tester `/diables-rouges` puis `/onze?match=<uuid>` sur mobile et desktop : CTA conditionnel,
   quatre tactiques, onze joueurs uniques, changement de tactique, reconnexion et lien partagé.
3. Tester une Nations League actuellement alimentée seulement par l’import Belgique : matchs visibles,
   avertissement partiel visible, classement masqué. Ne retirer ce garde-fou sous aucun prétexte en
   remplissant artificiellement le tableau.
4. Amélioration suivante déjà identifiée : pour le résultat communautaire multi-tactiques, choisir une
   règle claire (tactique majoritaire puis XI de cette tactique, ou résultat séparé par tactique) avant
   d’étendre `computeResult`. Ne pas agréger silencieusement des postes incompatibles.

#### Lot B — premier remplissage Pro contrôlé (uniquement après accord API)

1. Commencer par les imports de base, peu coûteux, d’une compétition à la fois. Pour corriger la
   Nations League incomplète : lancer le pipeline de base de sa saison 2024-2025 (environ trois appels :
   matchs, équipes, informations), vérifier le préflight, puis contrôler le marqueur
   `full_competition_seasons[\"2024-2025\"]`, le nombre de participants et le classement.
2. Enchaîner seulement après validation : Pro League, Challenger Pro League, Croky Cup, puis Champions
   League/Europa League/Conference League. Les coupes européennes doivent importer tous les clubs de
   la compétition, pas seulement les clubs belges. Chaque compétition reste whitelistée séparément.
3. Remplir d’abord `2024-2025` de bout en bout pour valider les identifiants, phases et reprises ; faire
   ensuite `2025-2026`, puis préparer `2026-2027` sans l’activer publiquement avant contrôle. Ne jamais
   remplacer la saison 2024 : les trois saisons doivent cohabiter avec leur `season_id`.
4. Après chaque pipeline : comparer coût estimé/réel, vérifier erreurs et curseur de reprise, compter
   matchs/clubs, contrôler phases et doublons, puis seulement passer à la compétition suivante.

#### Lot C — enrichissements après les bases

1. Lancer les détails de match par lots bornés : événements, compositions, statistiques joueurs et
   statistiques collectives. Les jobs doivent reprendre seulement les endpoints dont le marqueur est
   absent ; conserver `Promise.allSettled` et les saisies manuelles/verrouillées.
2. Historiser les convocations belges match par match avant d’ouvrir votes et notes. Un ancien match ne
   doit jamais retomber silencieusement sur le noyau courant côté public.
3. Importer les carrières des joueurs suivis par petits lots avec estimation, plafond, progression et
   reprise. Priorité aux Diables et Belges suivis, pas à tous les joueurs de tous les championnats.
4. Contrôler les liens équipe première/U23/jeunes. Les correspondances connues peuvent être proposées,
   mais une liaison manuelle ou verrouillée ne doit jamais être écrasée par la synchronisation.

#### Lot D — direct, seulement quand les données de base sont fiables

1. Activer le live compétition par compétition. Hors match : aucune interrogation fréquente. Fenêtre
   proche du coup d’envoi : fréquence modérée ; match en direct : fréquence configurable dans l’admin.
2. Un tick doit regrouper tous les matchs simultanés couverts par l’endpoint live, pas multiplier un
   appel par match. Afficher dans l’admin coût projeté par heure, nombre de matchs suivis et quota restant.
3. Prévoir arrêt automatique après statut final, heartbeat, verrou anti-double runner et reprise après
   interruption. Tester d’abord sur une seule compétition et un créneau court.

#### À ne pas mélanger avec la préparation API

- Les finitions purement visuelles (densité de la sélection, forum, page Belges, etc.) peuvent faire
  l’objet de commits séparés, mais ne doivent ni déclencher un import ni masquer un défaut de données.
- Le prochain chantier produit naturel après le contrôle est le résultat communautaire multi-tactiques
  et une carte de partage plus visuelle pour le 11 des Diables. Aucun SQL supplémentaire n’est nécessaire
  tant que la règle éditoriale d'agrégation n'est pas décidée.

#### Correctif en cours — contexte saison des fiches club

- Les liens depuis une compétition transmettent désormais `?season=YYYY-YYYY` vers la fiche club.
- La fiche club utilise ce contexte pour sélectionner les matchs, l'effectif et les statistiques de la
  saison choisie, au lieu de retomber implicitement sur la saison dominante (souvent 2024-2025).
- Les affectations `player_team_seasons` restent la source de vérité par saison ; aucune donnée 2024-2025
  n'est supprimée ni remplacée. Les entraîneurs restent séparés et les entrées manuelles verrouillées
  restent prioritaires.
- Vérifications locales passées : `git diff --check`, lint (0 erreur, avertissements existants) et build
  de production avec variables Supabase factices. Correctif poussé dans `6b3b03c`.

#### Effectifs de la saison courante

- Cause du roster incomplet identifiée : `/players?team=...&season=...` fournit surtout les joueurs ayant
  déjà une ligne statistique dans la compétition. Un nouvel arrivant sans apparition pouvait donc manquer.
- Pour la saison courante uniquement, `football.squads` prend désormais `/players/squads` comme liste
  officielle, puis l'enrichit avec les statistiques de la saison. Les archives continuent à utiliser les
  données saisonnières afin de ne jamais leur injecter l'effectif actuel.
- Les affectations provider absentes de l'effectif actuel sont désactivées pour ce club et cette saison ;
  les lignes verrouillées restent protégées. La fiche club affiche tout l'effectif actif, y compris les
  joueurs à zéro apparition. Le préflight compte l'appel supplémentaire par club. Aucun SQL nécessaire.

#### Accueil Nations League et fiches joueurs

- L'accueil ne calcule plus un faux Top 5 en mélangeant les groupes de Nations League. Il réutilise le
  composant officiel compact avec sélecteur Ligue A/B/C/D et tourniquet entre les groupes.
- Les fiches joueurs acceptent plusieurs nationalités dans le champ existant (`Belgique, Maroc` ou
  `Belgo-marocain`) et affichent un badge/drapeau par nationalité. Une valeur binationale saisie
  manuellement est préservée par la synchronisation des effectifs.
- Les prochains matchs des joueurs utilisent une vraie carte domicile/extérieur avec les deux équipes,
  la compétition, la date et l'heure. Les notes suivent partout sur la fiche le code couleur demandé :
  vert à partir de 7,0, jaune de 6,0 à 6,9, rouge sous 6,0. Aucun SQL nécessaire.
- La note du bandeau joueur est celle de sa compétition principale de la saison (celle où il compte le
  plus d'apparitions), avec le nom de la compétition affiché. Elle utilise en priorité la moyenne des
  performances match par match de cette seule compétition ; le repli est sa note de saison pondérée.
  Pro League, coupe, Europe et sélection ne sont donc plus mélangées. L'ancien calcul pouvait afficher
  `5,3` malgré des notes de championnat récentes autour de `7,3`.

### 2026-09-29 — cohérence des effectifs et mercato saisonnier

- L'onglet `Joueurs` d'une compétition ne se limite plus aux lignes statistiques avec apparition : il
  charge les affectations actives de `player_team_seasons` pour la saison sélectionnée. La Pro League
  affiche donc le même effectif saisonnier que la fiche club, y compris les joueurs à zéro minute.
- Les drapeaux des nationalités utilisent désormais de petites images plutôt que les emoji système,
  absents sur certaines versions de Windows. Plusieurs nationalités séparées par une virgule restent
  affichées ensemble ; l'API-Football ne fournissant qu'une nationalité, la deuxième reste une donnée
  éditoriale à saisir dans le champ admin protégé (ex. `Belgique, Maroc`).
- Migration idempotente `football/0037_player_transfers` : table publique `player_transfers`, index par
  saison/club, RLS lecture publique et écriture admin. Ne jamais modifier les migrations précédentes.
- Nouveau pipeline indépendant `🔁 Mettre à jour le mercato` (`football.transfers`) : un appel par club,
  lots reprenables de trois clubs, sans modifier les pipelines de mise en place déjà en cours. Il stocke
  les mouvements de la saison, désactive l'affectation de départ non verrouillée, crée/réactive
  l'affectation d'arrivée quand le club est connu et préserve tous les joueurs/transferts verrouillés.
- La vue d'ensemble d'une compétition affiche les cinq mouvements les plus récents de la saison après
  ce pipeline. L'administration expose aussi la table dans `Clubs & effectifs > Transferts`.
- Ordre de déploiement : appliquer `0037_player_transfers.sql`, déployer le code, choisir la compétition
  et la saison dans `Jobs et historique`, simuler puis lancer uniquement `Mettre à jour le mercato`.
  Aucun appel API-Football n'a été effectué pendant le développement.

### 2026-09-29 — grille desktop des Diables Rouges

- Le grand vide visible sous le match principal venait de la grille CSS : les résultats et la sélection
  démarraient sur une nouvelle ligne pleine largeur seulement après la fin de la colonne FIFA, plus haute.
- Le contenu éditorial est désormais empilé dans la colonne principale (match, statistiques, avant-match,
  résultats, sélection), tandis que le classement FIFA, les notes et les prochains matchs restent dans une
  colonne latérale indépendante. Les modules de gauche ne sont donc plus repoussés vers le bas sur desktop.
- Les résultats et les groupes de joueurs utilisent deux colonnes dans cette largeur utile. Le rendu mobile
  conserve ses cartes compactes et sa liste de sélection par poste. Aucun SQL nécessaire.

### 2026-09-29 — binationaux et sélection représentée

- La nationalité civile et la sélection sportive sont désormais deux informations distinctes. La migration
  idempotente `football/0038_player_national_team` ajoute `players.national_team_id`, relié à une sélection
  dans `clubs`, et reprend seulement les convocations seniors déjà connues lorsque le champ est vide.
- Dans l'administration d'un joueur, `Nationalité(s)` peut donc rester `Belgique, Grèce`, tandis que
  `Sélection représentée` pointe vers `Greece`. Le verrou dédié `national_team_locked` protège ce choix
  éditorial. Les synchronisations seniors alimentent uniquement un lien non verrouillé, sans écraser la
  nationalité existante ; les catégories de jeunes ne fixent pas ce choix.
- La fiche joueur sépare visuellement les nationalités de la sélection représentée et ajoute les prochains
  matchs de cette sélection à ceux de son club.
- Sur `Belges à l'étranger`, les matchs internationaux utilisent `national_team_id`. Les cartes montrent au
  maximum trois visages, deux noms et un compteur, au lieu d'empiler tout l'effectif dans un texte jaune.
- Ordre de déploiement : appliquer `0038_player_national_team.sql`, puis déployer le code. Pour un binational
  absent des convocations déjà synchronisées, choisir sa sélection manuellement dans la fiche joueur admin.
  Aucun appel API-Football n'a été effectué.

### 2026-09-29 — correctifs mercato et détails Nations League

- `football.transfers` trie désormais les mouvements chronologiquement. Une arrivée/réactivation remet
  explicitement `left_at` à `null`, et une sortie ne modifie que l'affectation dont `joined_at` est antérieur
  ou égal au transfert. Cela évite `player_team_seasons_dates_check` lors de plusieurs passages dans le
  même club pendant une saison, sans relâcher la contrainte SQL.
- `football.lineups` utilise pour ses endpoints lourds un délai de 20 secondes et une seule tentative par
  lot, au lieu de deux tentatives coupées à 12 secondes. Le lot est plafonné à deux matchs et le pipeline
  `Compléter la saison` enchaîne automatiquement les suivants. La route de job déclare 60 secondes, limite
  compatible avec Vercel Hobby.
- Les succès partiels restent enregistrés endpoint par endpoint : une relance ne redemande que les données
  encore incomplètes. Aucun SQL supplémentaire et aucun appel API-Football pendant ce correctif.

---

## SOCLE_CANDIDATES  (documenter seulement — NE PAS remonter au socle maintenant)

Fonctionnalités Belfoot qui seraient de bons candidats à généraliser dans le socle plus tard :

1. **Textes administrables** (`lib/labels.js` + panneau Textes) — `L(key, fallback)` + surcharge
   `site_settings.data.labels`. Très générique.
2. **Ordre d'affichage administrable** (`position` + tri client fallback nom) — pattern réutilisable
   pour toute liste d'entités.
3. **image = décor / contenu = dynamique** (CompetitionHeader overlay, bannière décorative) — modèle
   d'en-tête réutilisable pour n'importe quel type de page.
4. **Blocs activables/désactivables + ordonnables + pliables** (`clubSections` + `CollapsibleSection`)
   — moteur de « page à sections configurables » utile pour fiches produit/joueur/club/article.
5. **Fonds visuels administrables par tuile** (`lib/tiles.js` + panneau Tuiles : bg/overlay/accent/
   enabled) — système de « KPI/leader cards » thématisables.
6. **Priorité des overrides manuels sur les données externes** (verrou `locked`, `logo_url`
   fill-if-empty, `ext` isolé, champs admin hors `ownedFields`) — règle d'or de tout module à sync.
7. **Navigation contextualisée** (« Voir tout » / cartes qui restent dans l'entité courante via
   onglets + ancres, pas de « première compétition » par défaut).
8. **Composants génériques** : `EntityManager` (CRUD table + spec + relation recherchable +
   regroupement), cartes **Leader/KPI** avec accent + filigrane + fond admin, `StandingsTable` avec
   zones, `MatchRow`.
9. **Contrat de provider + sync par entité + jobs scoppés** (`competitionId` explicite, service-role,
   runner sécurisé par rôle admin, coverage gating, upsert par `(source, external_id)`).
10. **Rounds/phases génériques** (parsing `round_raw`/`phase`/`round_number`) — modèle pour toute
    donnée à phases (championnat/coupe, saisons, sous-périodes).
11. **Point d'entrée de contribution public** (`/proposer` + `lib/propose.js` + `ProposePanel`) —
    hub unique qui liste automatiquement les collections `contribute:true`, avec surcouche
    administrable (textes du bandeau + libellé/ordre/visibilité par type) dans
    `site_settings.data.propose`. Capacité moteur pure, branchée sur la capacité
    contributions/modération existante.
12. **Résolution admin générique d'une collection** (registry : toute collection déclarée →
    `CollectionManager`, au lieu d'un câblage par clé) — supprime le besoin d'ajouter un cas admin
    à chaque nouveau type de contenu.
13. **Regroupement par poste** (`lib/positions.js` — `groupByPosition`, tolérant EN/abrégé, repli
    « Autres ») — utile pour tout effectif/roster ; `POS` est encore dupliqué dans la fiche club et
    `EntityManager`, à faire converger vers ce helper.

> Rappel : ne pas modifier le socle pour l'instant. Ceci est une **liste de candidats** à valider
> une fois éprouvés par l'usage sur Belfoot.
### 2026-09-29 — ChatGPT — compétitions européennes et enveloppes Pro

- Le portail `/competitions` propose désormais trois entrées distinctes : `Belgique`, `Europe` et
  `International`. Les retours depuis une compétition européenne conservent l'univers `europe` au
  lieu de renvoyer vers le mélange Europe/sélections.
- Sur la vue d'ensemble des compétitions européennes de clubs, la tuile de classement n'est plus
  limitée à un Top 5. Elle affiche le classement complet dans une zone compacte défilable, sans les
  grands espaces artificiels observés avec cinq lignes étirées.
- Le plafond serveur historique de 100 appels pour un job isolé a été supprimé. Jobs et pipelines
  acceptent maintenant une enveloppe explicite jusqu'à 5 000 appels. Les protections restent en
  place : cible obligatoire, whitelist du plan d'import, estimation préalable, comparaison au quota
  connu et confirmation administrateur. Aucun appel API-Football n'a été exécuté pendant ce travail.
- Les leaders d'une compétition utilisent toujours en priorité `player_season_stats`. Si certains
  agrégats ne sont pas encore disponibles, les statistiques par match déjà importées servent
  maintenant de repli pour les buts, passes, minutes et notes. La mise en place de saison alimente
  les effectifs et agrégats ; `Compléter la saison` enrichit progressivement le repli match par match.
- Aucun SQL ni nouvelle migration n'est nécessaire pour ce lot.

### 2026-09-29 — ChatGPT — recentrage du suivi des Belges

- `/belges-a-l-etranger` et les blocs Belges de l'accueil se basent maintenant en priorité sur le
  pays réel du club courant (`clubs.ext.country`), et non sur la dernière compétition synchronisée.
  Un Belge de Pro League engagé en Champions League ne peut donc plus être pris pour un expatrié
  simplement parce que sa dernière synchronisation provenait d'une compétition européenne.
- Les clubs belges et les sélections nationales sont exclus de cet annuaire. La nationalité belge
  du joueur reste requise, ainsi que le choix éditorial `tracked=true` : l'import d'un championnat
  complet ne publie donc pas automatiquement tous ses joueurs sur la page cœur produit.
- Le libellé de l'annuaire explicite désormais qu'il contient uniquement les joueurs évoluant hors
  de Belgique. Aucun SQL ni appel API n'est nécessaire.

### 2026-09-29 — ChatGPT — notation et prochains rendez-vous des Diables

- La colonne « Prochains rendez-vous » utilise maintenant une carte compacte propre à la sidebar,
  sans largeur minimale héritée des cartes de résultats. Les noms, logos, date et heure restent
  lisibles sans débordement ni fragments de bordure.
- Le bloc de notation montre six joueurs avant le bouton « Voir tous les joueurs », puis permet bien
  d'ouvrir toute la liste historique du match.
- La cause des listes historiques incomplètes était plus profonde : API-Football pouvait fournir une
  composition avant que certains internationaux n'existent dans `players`. `syncLineups` matérialise
  désormais une fiche minimale depuis les données de match déjà stockées, relie
  `match_player_stats`, puis crée la ligne `national_match_callups` du match concerné. Cette réparation
  ne remplace jamais une sélection historique par l'effectif actuel et ignore les lignes verrouillées.
- Après déploiement, relancer `Compositions & statistiques` sur la compétition internationale et la
  saison concernées suffit à réparer les joueurs déjà stockés, même si le match est marqué complet ;
  aucun appel API supplémentaire n'est nécessaire pour cette phase de réparation.
- Aucun SQL ni nouvelle migration n'est nécessaire.

### 2026-09-29 — ChatGPT — classement européen lisible

- La première version du classement européen complet restait enfermée dans l'ancienne colonne du
  Top 5 et laissait un grand vide sous sa zone scrollable. Sur la vue d'ensemble, le classement
  occupe maintenant toute la largeur et répartit toutes les équipes sur une, deux ou trois colonnes
  selon l'écran. Les cartes Résultats et Prochaine journée passent en dessous sur desktop.
- Les clubs dont `clubs.ext.country = Belgium` sont mis en évidence par une ligne rouge/ambre, un
  liseré et un drapeau belge. Cette distinction est strictement visuelle et n'altère pas le calcul du
  classement. Aucun SQL ni appel API n'est nécessaire.

### 2026-09-30 — ChatGPT — carrière complète et catalogue des sélections

- Le rafraîchissement ciblé depuis une fiche joueur conserve l'historique des clubs et récupère
  désormais, avec un second appel explicitement estimé, toutes les lignes statistiques de la saison :
  championnat, coupes nationales et compétitions continentales, même lorsque Belfoot ne synchronise
  pas ces compétitions comme portails complets.
- Les clubs, compétitions et saisons nécessaires à l'affichage sont créés comme références techniques.
  Les compétitions découvertes par ce biais restent `public_visible=false` : aucun calendrier, effectif
  global ou championnat étranger complet n'est aspiré. Les statistiques verrouillées restent prioritaires.
- L'éditeur de la fiche joueur ne dépend plus uniquement des sélections déjà importées. Il propose un
  catalogue de plus de 120 nations couvrant largement le top 75 FIFA et les doubles nationalités les
  plus courantes en Belgique, dont RD Congo et Congo. Une sélection absente est créée comme référence
  éditoriale minimale seulement au moment où elle est choisie.
- Le préflight du bouton annonce deux appels et son budget strict est fixé à deux. Aucun appel
  API-Football n'a été effectué et aucune migration SQL supplémentaire n'est nécessaire.

### 2026-09-30 — ChatGPT — parcours international et rafraîchissement par club

- Les sélections nationales déjà présentes dans `player_team_seasons` restent conservées pour ne pas
  supprimer de données, mais elles sont exclues du bloc public « Parcours en club ». Les futurs imports
  de carrière ne créent plus d'affectation de club pour une équipe détectée comme sélection.
- La fiche joueur possède un bloc « Parcours international » séparé. Il additionne les apparitions
  effectivement enregistrées dans `player_season_stats` pour la sélection A, les U21 et, si nécessaire,
  les autres catégories de jeunes. Le libellé précise qu'il ne s'agit que des saisons synchronisées.
- Les totaux principaux de la fiche (matchs, buts, passes et note) excluent désormais les lignes de
  sélection afin de ne pas mélanger performances en club et internationales.
- La fiche club propose aux administrateurs « Actualiser les joueurs du club ». Le navigateur traite
  l'effectif joueur par joueur, avec préflight et enveloppe stricte de deux appels par joueur, afin de ne
  pas dépasser la durée Vercel Hobby. Chaque succès marque la saison dans `players.ext.career_stats_seasons` :
  une relance ignore les joueurs déjà terminés et reprend uniquement les autres.
- Aucun nouvel SQL et aucun appel API-Football n'ont été nécessaires pour développer ce lot.

### 2026-09-30 — ChatGPT — centre éditorial des Belges à l’étranger

- La page `/belges-a-l-etranger` ne commence plus par un long annuaire. Elle présente désormais le
  **Belge du moment** en priorité, puis quatre joueurs en forme, les prochains rendez-vous, les
  championnats représentés et enfin le répertoire filtrable.
- Le Belge du moment respecte le choix administrateur `featured_player_id` déjà existant. Sans choix,
  le premier joueur du classement de forme prend ce rôle automatiquement. La présentation reste
  compacte sur mobile : quatre cartes, deux colonnes, et des indicateurs de notes récents.
- Les notes des cartes suivent la convention Belfoot : vert à partir de 7, jaune de 6 à 6,99, rouge
  sous 6. Les drapeaux de pays passent par le catalogue commun de nationalités, plus complet que
  l'ancienne liste locale de quelques pays.
- Les statistiques et le classement de forme de cette page écartent les lignes d’équipe nationale :
  cette vue reste un suivi en club à l’étranger, tandis que le parcours international est traité sur
  la fiche joueur.
- Aucun SQL, aucune migration et aucun appel API-Football ne sont nécessaires. La page exploite
  uniquement les données déjà présentes dans Supabase.

### 2026-09-30 — ChatGPT — correctifs navigation et sélections

- Le lien « Voir tous les matchs » du bloc d’accueil *Les Belges à suivre aujourd’hui* ouvre
  désormais `/direct` au lieu du calendrier nécessitant une compétition. Le même raccourci de la
  page Belges à l'étranger est aligné.
- `/diables-rouges` ne dépend plus uniquement de `national_followed=true` pour afficher les équipes
  belges. Toute sélection belge déjà importée est proposée ; l'équipe A repasse avant les Red Flames
  grâce à l'ordre explicite des catégories. Ceci répare le cas où seule l'équipe féminine apparaissait
  après un changement de drapeau dans les données.
- Le Plan d'import et la liste de synchronisation masquent les doublons partageant le même couple
  `provider + external_id` (ex. « Europa League » / « UEFA Europa League », « Pro League » /
  « Jupiler Pro League »). Les données, saisons et historiques ne sont ni fusionnés ni supprimés :
  c'est une protection d'interface en attendant une consolidation contrôlée ultérieure.
- Aucun SQL, aucune migration et aucun appel API-Football ne sont nécessaires pour ces correctifs.

### 2026-09-30 — ChatGPT — audit des sélections et compactage des fiches

- Le Plan d'import ajoute un audit **en lecture seule** des doublons provider. Il affiche les
  compétitions ayant le même couple `provider + external_id`, leurs saisons, leur nombre de matchs
  et les sélections belges réellement stockées (`A`, `U21`, Red Flames, etc.). Il ne fusionne, ne
  supprime et ne relance absolument rien : la consolidation viendra seulement après validation du
  rapport par l'administrateur.
- La détection de la Belgique sur `/diables-rouges` est tolérante aux variantes réellement renvoyées
  par les imports (`Belgium U21`, pays dans `ext`, « Diables », Red Flames). Si A ou U21 ne ressortent
  toujours pas, l'audit montrera qu'elles ne sont plus présentes dans `clubs` et il faudra les relier
  par la synchronisation ciblée, plutôt que de créer de fausses équipes côté interface.
- Le visuel « Belge du moment » garde maintenant un monogramme sous la photo : une URL de portrait
  expirée ne peut plus laisser une image cassée ou déstructurer la carte.
- La fiche joueur est moins étirée sur desktop : colonnes plus resserrées et total des sélections A /
  U21 placé directement sous l'identité. Le bloc latéral redondant est retiré ; les parcours club et
  international restent séparés.
- Aucun SQL, aucune migration et aucun appel API-Football ne sont nécessaires pour ce lot.

### 2026-09-30 — ChatGPT — liens de recherche football

- Les résultats de recherche football n’ouvraient pas leur fiche et redirigeaient tous vers le
  calendrier `/matchs`. Un joueur (ex. Mokio) ouvre désormais `/players/:id` et un club ouvre
  `/clubs/:id`.
- Aucun SQL, aucune migration et aucun appel API-Football ne sont nécessaires.

### 2026-09-30 — ChatGPT — effectif de la saison active en fiche club

- Le contexte par défaut d’une fiche club privilégie maintenant la saison ayant le match le plus
  récent, puis le volume de matchs. Auparavant, une archive 2024/25 complète était choisie avant
  une 2026/27 en cours : elle affichait un ancien effectif et faisait paraître les transferts
  inactifs. Une saison reste sélectionnable explicitement via `?season=2024` si nécessaire.
- Le job de mercato reste utile pour inscrire les mouvements dans l’historique et corriger les
  appartenances ; cette correction n’envoie aucun appel API et ne modifie aucune donnée.

### 2026-09-30 — ChatGPT — contrôle Nations League réaliste

- Le contrôle de préparation utilisait le repli générique international `20 clubs / 380 matchs`
  pour l’UEFA Nations League. Avec les 156 matchs réellement fournis pour 2026/27, la saison restait
  artificiellement bloquée même après les synchronisations. Le format reconnu utilise maintenant
  `54 clubs / 156 matchs` et remplace aussi automatiquement l’ancien couple générique déjà stocké.
- Les compteurs restants restent distincts : les 8 matchs signalés nécessitent encore leurs détails
  (événements, compositions, performances et statistiques collectives). Le pipeline **Compléter la
  saison** doit être utilisé plutôt que les boutons individuels : il poursuit les lots sans rejouer les
  matchs déjà marqués comme traités.
- Aucun SQL, aucune migration et aucun appel API-Football ne sont nécessaires pour ce correctif.

### 2026-09-30 — ChatGPT — mercato compatible Vercel Hobby

- Diagnostic confirmé par l’historique : `football.transfers` expirait avec
  `FUNCTION_INVOCATION_TIMEOUT`. Il essayait plusieurs clubs successivement dans une invocation,
  alors qu’un appel `/transfers` peut être lent.
- Le pipeline **« Mettre à jour le mercato »** traite désormais exactement un club par lot, stocke le
  checkpoint puis déclenche la suite automatiquement. Les mouvements déjà enregistrés restent
  idempotents. Le bouton de job brut est retiré de l’administration pour empêcher de relancer le
  chemin qui expire.
- Aucun SQL ni migration ne sont nécessaires. Les prochains lots consommeront un appel API par club ;
  aucun appel n’a été lancé pendant ce correctif.

### 2026-09-30 — ChatGPT — réparation du chaînage sélections et plan

- Diagnostic de production : la page Diables affichait une fiche « Diables Rouges » sans matchs,
  sélection ni notes. Aucun historique n'a été supprimé. Le mécanisme pouvait choisir une nouvelle
  fiche provider vide à la place d'une ancienne fiche Belgique encore reliée aux matchs et convocations.
  La page considère désormais les anciennes fiches portant Belgique/Diables/Flames et choisit, pour
  chaque catégorie A/U21/F, celle qui possède réellement le plus de matchs ou convocations. Elle ne
  crée ni ne modifie aucune donnée.
- Le contrôle du Plan d'import pouvait échouer sur `expected_clubs` lorsqu'une saison appartenait à
  une ligne doublon masquée de l'interface. Cette absence de configuration est maintenant tolérée :
  le contrôle utilise l'estimation de secours et reste accessible, pour permettre l'audit en lecture
  seule avant toute consolidation.
- Les statistiques par compétition sont remontées juste sous l'en-tête d'une fiche joueur. Sur mobile,
  elles passent en cartes compactes (matchs, titularisations, minutes, buts, passes, note) sans tableau
  horizontal à faire défiler ; le tableau détaillé reste réservé au desktop.
- Aucun SQL, aucune migration et aucun appel API-Football ne sont nécessaires pour ce correctif.

### 2026-09-30 — ChatGPT — lecture rapide des joueurs et coupes d’Europe

- La fiche joueur affiche désormais la saison en cours immédiatement avant les statistiques : minutes,
  moyenne de minutes et date d’actualisation ne sont plus enfouies après l’historique.
- Le parcours club est condensé par club (plage de saisons et nombre de saisons), avec les quatre
  dernières étapes visibles et un bouton pour déplier le reste. Cela évite de répéter Club Brugge
  plusieurs fois en hauteur tout en conservant les données d’origine accessibles.
- Dans les coupes européennes, le résumé « Course au Top 8 » garde huit lignes au lieu d’un classement
  massif, mais ajoute un repère dédié aux clubs belges engagés : rang, points et couleur de zone
  (Top 8, barrage 9–24, hors course). Le classement complet reste dans son onglet.
- Pour le problème de compétitions en double : après déploiement, lancer uniquement l’**Audit des
  doublons provider** du Plan d’import. Il est en lecture seule ; aucun import, appel API ou fusion
  ne doit être lancé avant lecture de son rapport.
- Aucun SQL, aucune migration et aucun appel API-Football ne sont nécessaires pour ce lot.

# Suivi des compétitions internationales — 21 novembre 2026

- Les classements récupèrent les fiches manquantes référencées seulement par les performances de match, sans appel API-Football. Les données dépendent de la couverture du fournisseur et des identifiants résolus.
- Les checkpoints du cron des détails sont associés à la saison publique : un ancien passage ne bloque plus le traitement d'une nouvelle saison. Les anciens checkpoints sont revérifiés une fois sans supprimer les marqueurs de matchs synchronisés.
- Vérifier séparément en production la couverture et l'exécution du cron pour la Coupe du monde U17 : aucune synchronisation de production n'a été lancée depuis cette branche. Les compteurs ne prouvent pas que le fournisseur retourne des statistiques complètes.
