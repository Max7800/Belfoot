# Confirmation d'inscription

Proposition de sujet : `Confirme ton adresse e-mail — Belfoot`.
Le fichier `confirm_signup.html` conserve la variable officielle `{{ .ConfirmationURL }}` de Supabase Auth.

Ce fichier seul ne modifie pas le modèle utilisé par le projet hébergé. Avant application : vérifier les réglages Auth, les URL de redirection et le fournisseur d'envoi ; tester sur un environnement isolé puis sur un compte autorisé. Le nom et l'adresse de l'expéditeur dépendent de la configuration SMTP, pas du contenu du modèle. La délivrabilité et l'inscription d'utilisateurs extérieurs ne sont pas prouvées par un seul test d'inscription.
