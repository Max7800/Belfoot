# Belfoot · Audit mobile et médias externes

## Médias externes

Le consentement est mémorisé par fournisseur dans le navigateur, pour 180 jours maximum. Getty Images, YouTube, X et Instagram ont chacun leur réglage. Le pied de page donne accès aux préférences et permet de retirer une autorisation à tout moment. Le retrait enlève les lecteurs concernés des articles ouverts, y compris dans les autres onglets de la même origine.

Les iframes autorisées se chargent à l’approche du contenu. Getty conserve le lecteur officiel, son format, ses crédits et ses liens. Le choix reste local au navigateur et à l’origine du site. Une application qui isole ses données de navigation peut demander une première autorisation séparée.

Le 20 décembre 2026, une requête directe vers le lecteur Getty de la première photo du récapitulatif Pro League a répondu avec un en-tête `Set-Cookie` pour `vis` sur `gettyimages.com`. Le HTML du lecteur référence également `spectrum.gettyimages.com/v3/signals`. L’observation porte sur cette réponse HTTP. L’acceptation effective du cookie et les requêtes secondaires varient selon le navigateur et les règles de stockage tiers. Belfoot garde les lecteurs désactivés tant que le visiteur n’a pas donné son accord.

- [Conditions d’utilisation du lecteur Getty Images](https://www.gettyimages.com/company/terms)
- [Politique de confidentialité Getty Images](https://www.gettyimages.com/company/privacy-policy)
- [Cookies et autres traceurs selon l’Autorité de protection des données belge](https://www.dataprotectionauthority.be/professionnel/themes/internet/cookies)

## Corrections mobile

| Écran | Comportement |
|---|---|
| Fiche de match | Les cinq onglets restent visibles. Les événements utilisent toute la largeur sur mobile. Les noms et les passes reviennent à la ligne. |
| Compositions | Un sélecteur d’équipe affiche un terrain compact et l’effectif correspondant. Le terrain côte à côte reste disponible sur grand écran. |
| Fiche de compétition | Les sections se répartissent sur plusieurs lignes. Une liste permet de changer de compétition sur mobile. |
| Classement | Rang, club, matchs joués, différence et points tiennent dans la largeur. Un bouton affiche les victoires, nuls et défaites sous les noms. |
| Fiches de club et de joueur | Les sections principales et les sous-sections de club passent à la ligne. |
| Le Noyau | La grille s’adapte à la largeur du téléphone, même avec un titre de discussion long. |

## Vérifications

- Une quarantaine de parcours publics et variantes contrôlés sous Chromium à 320, 390 et 768 px selon les pages. Le relevé inclut l’accueil, les articles, le direct, les matchs, les compétitions et leurs classements, les Diables, les Belges à l’étranger, les espoirs et les principales pages du Noyau. Les espaces réservés aux comptes connectés demandent une vérification authentifiée séparée.
- Parcours de référence à 320 px sur Cercle Bruges–Zulte Waregem, le classement de Pro League et les quatre sections de la fiche de Noah Fernandez. Chaque onglet est visible, le changement d’équipe affiche l’autre composition et le détail des victoires, nuls et défaites tient dans la page.
- Test de consentement avec les deux lecteurs Getty du récapitulatif Pro League. Aucun appel Getty avant autorisation. Les deux lecteurs apparaissent après une seule autorisation, le choix est repris dans un nouvel onglet et le retrait masque les lecteurs ouverts.
- Les tests Chromium utilisent un profil PC, Android et des chaînes d’identification X et Facebook simulées. Les WebViews des applications installées restent à tester sur téléphone. Le relevé HTTP Getty a été réalisé séparément avec le lecteur officiel.

## Application web progressive

Belfoot ne déclare actuellement ni manifeste web ni service worker. Un raccourci installable aurait surtout de la valeur pour les lecteurs qui reviennent aux directs et aux classements. Un fonctionnement hors connexion impliquerait de distinguer clairement les résultats conservés des scores en direct.

La priorité actuelle est la lecture mobile depuis les liens partagés. Certains navigateurs intégrés, dont celui de Facebook, limitent l’installation depuis l’application. Une PWA peut être réévaluée après stabilisation du rendu et des données, avec un périmètre initial limité au raccourci et à l’ouverture plein écran.

- [Installation et limites des PWA selon web.dev](https://web.dev/learn/pwa/progressive-web-apps)
