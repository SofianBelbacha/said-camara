/* Projets et travaux pratiques affichés dans l'onglet Projets.
   Vide pour l'instant : n'ajoute que des travaux réellement réalisés.

   POUR AJOUTER UN PROJET, copie ce modèle entre les crochets, puis remplis-le :

   {
     id: "tp-vlan",                       // identifiant unique, sans espaces
     type: "TP",                          // "TP", "SAÉ" ou "PRJ" (étiquette de la carte)
     contexte: "formation",               // "formation" ou "personnel"
     annee: "2026",
     fr: {
       titre: "Titre du TP ou du projet",
       description: "Courte description.",
       objectifs: ["Objectif 1", "Objectif 2"],
       technologies: ["Cisco", "VLAN"],
       manipulations: ["Ce que j'ai réellement fait"]
     },
     en: {                                // traduction anglaise (même structure)
       titre: "Title", description: "Short description.",
       objectifs: ["Objective 1"], technologies: ["Cisco", "VLAN"], manipulations: ["What I actually did"]
     },
     captures: [                          // facultatif : images dans le dossier images/projets/
       { fichier: "images/projets/schema-vlan.png", alt_fr: "Schéma du réseau", alt_en: "Network diagram" }
     ]
     // Pour joindre un compte rendu PDF : ajoute-le dans Administration, rubrique « Projets ».
   }
*/
"use strict";
window.PORTFOLIO_DATA = window.PORTFOLIO_DATA || {};
window.PORTFOLIO_DATA.projets = [];
