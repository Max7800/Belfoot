# Suivi du 11 décembre 2026 — direct, automatisation et labo rédaction

## Consigne
Travail à conserver sur la branche `codex/fiabilite-direct-uefa-dec12`. Pas de fusion ni publication en production avant le 12 décembre. Une branche de sauvegarde GitHub est autorisée ; les déploiements de cette branche sont désactivés dans vercel.json. Les constats ci-dessous ne constituent pas une correction déployée.

## Diagnostic initial du direct
- `lib/importPlan.js` expose `liveReserve` (500 par défaut) dans le calcul du plan. `app/api/cron/live-window/route.js` déclare `reserved_daily_calls` (300 par défaut), mais sa valeur ne bloque pas les autres jobs.
- `lib/jobPreflight.js` compare l'estimation au dernier quota connu sans réserver une part réellement protégée ; `lib/jobs.js` limite individuellement les appels, sans réservation atomique inter-jobs. `modules/football/apifootball.js` attend `beforeRequest` avant chaque appel API-Football passé par ce client.
- À concevoir et tester : budget quotidien partagé, opérations atomiques concurrentes, protection de la réserve pour le direct et résultats, reprise des travaux secondaires, distinction quota à la minute et journalier, reset et observation périmée, échecs et appels déjà en vol. Recenser les éventuelles voies d'accès au fournisseur hors `runJob`. Ne pas annoncer une réserve effective avant test concurrent et vérification après déploiement.
- En lecture seule le 11 décembre, un job qualifs U19 terminé à 15 h 00 heure belge rapportait 7 077 appels quotidiens restants. C'est une observation historique, pas le quota actuel ni une mesure Vercel CPU.
- Le suivi conditionnel Euro 2028 a enregistré 12 groupes sans erreur le 11 décembre à 17 h 00 belge. Le maintien du direct U17 était configuré jusqu'au 13 décembre 23 h 59 belge ; à recontrôler le jour du match.

## Banc d'essai éditorial
Le labo actuel compare deux identifiants `:free`, vérifie avant appel que tous les prix annoncés sont à zéro et n'enregistre ni ne publie les résultats. Les liens ne sont pas lus automatiquement et ne constituent pas une vérification factuelle. Une clé OpenRouter est configurée sur Vercel, mais une connexion administrateur est requise pour lancer l'outil ; les sorties n'ont pas encore été générées.

### Dossier 1 figé : tirage Euro U21
- Sujet : Les adversaires de la Belgique à l'Euro U21 2027 et son premier match.
- Source : https://www.uefa.com/under21/fixtures-results/
- Faits enregistrés sur Belfoot le 11 décembre 2026 : Belgique, Allemagne, Pays-Bas et Norvège composent le groupe D du tirage officiel. Le calendrier officiel relevé le 11 décembre affiche Norvège – Belgique le 17 juin 2027 à 18 h, heure belge.
- Précautions : le groupe est issu d'un tirage, ce n'est pas un classement joué ; ne pas inventer de déclarations, pronostics, scores ni statistiques. Les faits restent à confronter à la source originale avant publication.
- Candidats au 11 décembre : `google/gemma-4-31b-it:free` et `qwen/qwen3.8-27b:free`, sous réserve de disponibilité et vérification de prix par le labo.
- Consigne identique aux deux modèles : titre, chapô, article court (environ 200 mots), ton Belfoot, uniquement à partir des faits, sources clairement citées.
- Comparaison : anonymiser A/B si possible ; noter plume 30 %, identité 25 %, exactitude 25 %, naturel/originalité 15 %, titre 5 %. Une invention factuelle importante élimine le texte ; garder les réponses brutes, identifiant exact, date, durée et erreurs pour un résultat reproductible. Évaluer une relecture par le second modèle séparément.
- Ne pas déclarer un modèle gagnant sans ses vraies sorties ni remplacer une sortie absente par une rédaction de l'assistant.

## Reprise
1. Construire les protections de quota et leurs tests, sans activation production.
2. Examiner l'automatisation des éditions et phases internationales et les limites des sources (issues #200 et #162), puis documenter les cas couverts et ceux encore manquants.
3. Lancer les deux modèles depuis une session administrateur autorisée ; conserver les résultats hors production, comparer les textes et décider des dossiers suivants (rumeur attribuée, portrait, bilan).
4. Vérifier CPU Vercel avec une métrique réellement accessible : le 11 décembre la tentative de métrique n'a pas abouti ; aucune économie ni consommation attribuable au suivi ne peut être quantifiée.
5. Le 12 décembre seulement, vérifier les tests et demander la validation nécessaire aux éventuelles migrations en base, puis publier les parties prêtes selon l'autorisation de Max.
