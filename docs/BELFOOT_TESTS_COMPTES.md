# Vérification des comptes — plan de test

Les tests automatisés locaux utilisent des réponses simulées. Ils ne prouvent pas que les fournisseurs de connexion, l'envoi d'e-mails ou les réglages de production fonctionnent.

Avant toute mise en ligne, utiliser une application et une base Supabase isolées, avec les mêmes politiques et réglages que ceux à contrôler. Utiliser une boîte de test ou un service de capture d'e-mails réservé au test et des fournisseurs OAuth configurés pour cet environnement. Ne pas utiliser de compte réel ni modifier la production sans accord.

1. Créer un compte par e-mail, vérifier le message affiché, recevoir le lien et confirmer l'adresse. Vérifier la connexion et l'arrivée sur le compte. Refaire le test avec confirmation désactivée sur l'environnement isolé.
2. Essayer une adresse déjà utilisée, une adresse invalide et un mot de passe refusé ; vérifier que le message ne promet pas une création ou un e-mail qui n'a pas eu lieu et reste compréhensible.
3. Tester la connexion, la déconnexion, le mot de passe oublié et le lien de réinitialisation, y compris les liens expirés ou déjà utilisés.
4. Tester chaque fournisseur OAuth activé, ainsi qu'un fournisseur indisponible ou refusé. Vérifier l'URL de retour autorisée et le message d'erreur.
5. Modifier le pseudo, recharger la page et vérifier sa persistance ; simuler une erreur de droits et un profil absent pour vérifier qu'aucune réussite n'est affichée à tort.
6. Contrôler les restrictions d'accès avec deux comptes de test distincts et un compte administrateur de test. Conserver les résultats, puis nettoyer les comptes et données uniquement dans l'environnement isolé.

Vérifier également la configuration réelle des domaines d'envoi, des URL autorisées et des fournisseurs avant d'en conclure que les inscriptions en production sont opérationnelles.
