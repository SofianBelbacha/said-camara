# Guide du projet

```
server.js                    serveur (site public + espace Administration + protection des documents)
public/                      le portfolio
  index.html                 textes en français
  css/style.css, admin.css   design (le même pour le public et l'administration)
  js/script.js               onglets, FR/EN, affichage des documents et projets
  js/i18n.js                 traductions anglaises
  data/projets.js            tes projets et TP (vide pour l'instant)
  admin/                     espace Administration (privé : connexion obligatoire pour toute action)
  images/photo.jpg, cv/cv.pdf
storage/                     documents PDF et liste (jamais publié)
scripts/hash-password.js     outil pour chiffrer ton mot de passe
README-DEPLOIEMENT.md        mise en ligne pas à pas
Dockerfile, fly.toml         fichiers pour l'hébergeur
```

## Documents
Tout se gère dans `/admin/` (voir README-DEPLOIEMENT.md). Pas besoin de modifier le code.

## Ajouter un projet ou un TP
Ouvre `public/data/projets.js` : le modèle est en commentaire (titre, description, objectifs, technologies, manipulations, captures, version anglaise). Pour joindre un compte rendu PDF : ajoute-le dans Administration, rubrique « Projets ». N'ajoute que des travaux réellement réalisés.

## Modifier un texte
Les textes français sont dans `public/index.html`. L'anglais est dans `public/js/i18n.js` : la clé (à gauche) est exactement le texte français. Si tu changes un texte français, change aussi la clé.

## Ajouter une langue
Dans `public/js/i18n.js`, copie le bloc `"en"`, renomme-le (par exemple `"es"`), traduis-le, puis ajoute un bouton `<button type="button" data-lang="es">ES</button>` à côté de FR et EN dans `public/index.html`.

## Avant de publier
1. Vérifie les dates, le nom de l'IUT, la mission STEF.
2. Attends l'accord de M. Pujol.
3. Supprime la ligne `<meta name="robots" content="noindex, nofollow">` dans `public/index.html` pour que Google puisse trouver la page.
