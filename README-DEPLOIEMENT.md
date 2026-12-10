# Mettre le portfolio en ligne avec l'espace Administration

## À comprendre d'abord
GitHub Pages n'exécute aucun programme : il ne peut ni vérifier un mot de passe, ni cacher un fichier côté serveur. Pour que l'espace Administration fonctionne vraiment après la mise en ligne, le portfolio doit être hébergé sur un service qui exécute Node.js **et** garde les fichiers (disque persistant). Ce projet est prêt pour cela : un seul dossier, une partie publique (`public/`) et une partie privée (`/admin/`), servies par `server.js`.

- Sans serveur (par exemple GitHub Pages), le portfolio s'affiche normalement mais aucun document n'apparaît et `/admin/` ne marche pas.
- Je n'ai pas pu le mettre en ligne moi-même (il faut ton compte chez l'hébergeur). Le code a été testé en local avec le même serveur que celui de la production.

## Option recommandée : Fly.io
Fly.io lance le projet tel quel (fichier `Dockerfile` fourni) et propose un volume pour garder tes PDF. Il demande un compte, en général avec une carte bancaire, et les tarifs changent : vérifie-les sur fly.io avant de commencer.

1. Crée un compte sur fly.io et installe l'outil `flyctl` (instructions sur fly.io/docs/flyctl/install).
2. Ouvre un terminal dans ce dossier, puis : `fly auth login`
3. Dans `fly.toml`, remplace `mon-portfolio-camara` par un nom unique (minuscules, chiffres, tirets).
4. Crée l'application : `fly launch --no-deploy --copy-config`
   (réponds « non » si on te propose une base de données ou de modifier le fichier).
5. Crée le volume qui garde tes documents : `fly volumes create data --size 1 --region cdg`
6. Choisis tes identifiants. Le mot de passe doit faire **12 caractères minimum** (une phrase est idéale) :
   `fly secrets set ADMIN_USER="ton-identifiant" ADMIN_PASSWORD="ta phrase de passe très longue 2026"`
   Les secrets sont stockés chiffrés chez l'hébergeur, jamais dans ton code ni sur GitHub.
   Option plus stricte (le mot de passe n'apparaît jamais en clair, même chez l'hébergeur) :
   `node scripts/hash-password.js "ta phrase de passe très longue 2026"` puis
   `fly secrets set ADMIN_PASSWORD_HASH='LA_LIGNE_AFFICHÉE'` (guillemets simples).
7. Déploie : `fly deploy`
8. Un seul serveur doit tourner (le volume est lié à un seul serveur) : `fly scale count 1`
9. Ton portfolio est en ligne sur `https://TON-NOM.fly.dev`, l'administration sur `https://TON-NOM.fly.dev/admin/`.

## Autres hébergeurs (Render, Railway, un petit serveur VPS)
Il faut : Node.js 20 ou plus, la commande de démarrage `node server.js`, un **disque persistant** monté sur un dossier (par exemple `/data`), puis les variables `DATA_DIR=/data`, `TRUST_PROXY=1`, `ADMIN_USER` et `ADMIN_PASSWORD` (ou `ADMIN_PASSWORD_HASH`). Les offres gratuites sans disque persistant effaceront tes PDF à chaque redémarrage : ne les utilise pas pour les documents.

## Utilisation au quotidien
1. Va sur `/admin/` (le lien « Administration » est aussi en bas du portfolio) et connecte-toi.
2. « Ajouter un document » : titre, nature, année, rubrique, PDF. Il est **invisible** par défaut.
3. Dans la liste, l'interrupteur « Visibilité » le rend visible ou invisible : l'effet est immédiat sur le site public, sans modifier le code ni republier.
4. Boutons : Consulter, Télécharger, Modifier (titre, description…), Remplacer le PDF, Supprimer.
5. Avant de rendre un document visible, masque dans le PDF le numéro INE, le numéro étudiant, la date de naissance, l'adresse et la signature.

## Comment les documents sont protégés
- Les PDF sont dans le dossier `storage/` (volume `/data`), **hors** du dossier public. Aucune adresse ne mène directement à ce dossier.
- Le serveur vérifie la visibilité **à chaque demande** : un document invisible répond « introuvable », même si quelqu'un connaît son adresse. Les adresses contiennent un code aléatoire de 128 bits (impossible à deviner), et remplacer un PDF change son adresse.
- Connexion : mot de passe vérifié côté serveur (scrypt), blocage après 5 essais ratés en 15 minutes, session par cookie HttpOnly + SameSite=Strict (+ Secure en HTTPS), jeton anti-CSRF et contrôle de l'origine sur chaque modification.
- Entêtes de sécurité et politique CSP sur toutes les pages. Le serveur n'a aucune dépendance externe.

## Limites à connaître
- Un seul administrateur, pas de double authentification.
- Les connexions ouvertes sont oubliées au redémarrage du serveur : il suffit de se reconnecter.
- Un document **visible** est public : toute personne qui possède son lien peut le lire. Pour les documents sensibles, laisse « invisible » ou masque les données personnelles.
- Garde une copie de tes PDF originaux sur ton ordinateur : le volume de l'hébergeur n'est pas une sauvegarde.
- Si tu perds le mot de passe : change le secret chez l'hébergeur (`fly secrets set ...`).

## Tester sur ton ordinateur (Node.js 20 ou plus installé)
PowerShell (Windows) :
```
$env:ADMIN_USER="moi"; $env:ADMIN_PASSWORD="une phrase de passe de test"; node server.js
```
Mac / Linux :
```
ADMIN_USER=moi ADMIN_PASSWORD="une phrase de passe de test" node server.js
```
Puis ouvre http://localhost:3000 et http://localhost:3000/admin/ . Les documents de test sont dans le dossier `storage/` (ne les publie pas).
