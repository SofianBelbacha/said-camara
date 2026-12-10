/* ==========================================================================
   Portfolio BUT R&T – comportements de la page
   Ce fichier est chargé depuis le site lui-même (aucun script externe),
   ce qui respecte la politique de sécurité définie dans index.html.
   ========================================================================== */
'use strict';

(function () {
  // Indique au CSS que JavaScript fonctionne (active les onglets)
  document.documentElement.classList.add('js');

  /* ---------- Année du pied de page ---------- */
  var annee = document.getElementById('annee');
  if (annee) {
    annee.textContent = String(new Date().getFullYear());
  }

  /* ---------- Onglets : une seule section affichée à la fois ----------
     Les liens du menu (#apropos, #formation...) servent d'onglets.
     Sans JavaScript, toutes les sections restent visibles : rien n'est perdu. */
  var nav = document.getElementById('nav');
  var sections = Array.prototype.slice.call(document.querySelectorAll('main > section.section'));
  var liens = nav ? Array.prototype.slice.call(nav.querySelectorAll('a[href^="#"]')) : [];

  function afficher(id, deplacerFocus) {
    var cible = sections.filter(function (s) { return s.id === id; })[0] || sections[0];
    if (!cible) {
      return;
    }

    sections.forEach(function (s) {
      s.hidden = s !== cible;
    });

    var actif = null;
    liens.forEach(function (a) {
      if (a.getAttribute('href') === '#' + cible.id) {
        a.setAttribute('aria-current', 'true');
        actif = a;
      } else {
        a.removeAttribute('aria-current');
      }
    });

    // Sur petit écran, la barre défile : on centre l'onglet choisi
    if (actif && actif.scrollIntoView) {
      actif.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
    window.scrollTo(0, 0);

    if (deplacerFocus) {
      var titre = cible.querySelector('h1, h2');
      if (titre) {
        titre.setAttribute('tabindex', '-1');
        titre.focus({ preventScroll: true });
      }
    }
  }

  window.addEventListener('hashchange', function () {
    afficher(location.hash.slice(1), true);
  });
  afficher(location.hash.slice(1), false);

  /* ---------- Photo absente : on affiche les initiales ---------- */
  var cadre = document.querySelector('.portrait');
  var photo = cadre ? cadre.querySelector('img') : null;
  if (cadre && photo) {
    var photoManquante = function () {
      cadre.classList.add('no-photo');
    };
    photo.addEventListener('error', photoManquante);
    if (photo.complete && photo.naturalWidth === 0) {
      photoManquante();
    }
  }

  /* ---------- E-mail : assemblé au chargement (jamais écrit en entier dans le HTML) ---------- */
  var lienMail = document.getElementById('mail-link');
  if (lienMail) {
    var user = lienMail.dataset.user || '';
    var domaine = lienMail.dataset.domain || '';
    if (/^[A-Za-z0-9._+-]+$/.test(user) && /^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(domaine)) {
      lienMail.href = 'mailto:' + user + '@' + domaine;
      lienMail.textContent = user + '@' + domaine;
    }
  }

  /* ---------- Téléphone protégé : affiché seulement au clic ---------- */
  var boutonTel = document.getElementById('reveal-tel');
  if (boutonTel) {
    boutonTel.addEventListener('click', function () {
      var a = boutonTel.dataset.a || '';
      var b = boutonTel.dataset.b || '';
      if (!/^[0-9 ]+$/.test(a) || !/^[0-9 ]+$/.test(b)) {
        return;
      }
      var numero = a + ' ' + b;
      var lien = document.createElement('a');
      lien.href = 'tel:+33' + numero.replace(/ /g, '').slice(1);
      lien.textContent = numero;
      lien.className = 'mail-link';
      boutonTel.replaceWith(lien);
      lien.focus();
    });
  }

  /* ---------- Documents justificatifs et projets ----------
     Les données viennent de data/documents.js et data/projets.js. Rien n'est affiché
     si ces listes sont vides. Les chemins sont vérifiés : seuls des PDF du dossier documents/
     et des images du dossier images/ sont acceptés. */
  var DONNEES = window.PORTFOLIO_DATA || {};
  var cheminPdf = /^files\/[a-f0-9]{32}$/;
  var cheminImage = /^images\/[A-Za-z0-9._\/-]+\.(jpg|jpeg|png|webp)$/;
  var langueCourante = 'fr';
  var documentsPublics = [];

  /* Les documents publics viennent du serveur (api/documents) : seuls ceux que tu as rendus
     visibles dans l'espace Administration sont renvoyés. Sans serveur, rien ne s'affiche. */
  function chargerDocuments() {
    if (!window.fetch) { return; }
    window.fetch('api/documents', { headers: { 'Accept': 'application/json' }, cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (liste) {
        documentsPublics = Array.isArray(liste) ? liste : [];
        rendreDocuments();
      })
      .catch(function () { /* serveur absent : aucun document affiché */ });
  }

  function el(nom, classe, texte) {
    var n = document.createElement(nom);
    if (classe) { n.className = classe; }
    if (texte !== undefined) { n.textContent = texte; }
    return n;
  }
  function ui(texte) { return traduire(texte, langueCourante); }
  function champ(obj, nom, langue) {
    if (langue !== 'fr' && obj[nom + '_' + langue]) { return obj[nom + '_' + langue]; }
    return obj[nom] || '';
  }
  function boutonPdf(chemin, libelle, telecharger) {
    var a = el('a', telecharger ? 'btn btn-ghost btn-sm' : 'btn btn-sm', libelle);
    a.href = chemin;
    if (telecharger) {
      a.setAttribute('download', '');
    } else {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.title = ui('Ouvre le PDF dans un nouvel onglet');
    }
    return a;
  }

  function rendreDocuments() {
    var docs = documentsPublics;
    Array.prototype.forEach.call(document.querySelectorAll('[data-docs]'), function (zone) {
      zone.textContent = '';
      var rubrique = zone.getAttribute('data-docs');
      var liste = docs.filter(function (d) {
        return d && d.section === rubrique && cheminPdf.test(String(d.url));
      });
      if (!liste.length) { return; }
      zone.appendChild(el('h3', 'group', ui('Justificatifs')));
      var ul = el('ul', 'doclist');
      liste.forEach(function (d) {
        var li = el('li', 'doc');
        var texte = el('div', 'doc-text');
        texte.appendChild(el('strong', '', champ(d, 'titre', langueCourante)));
        var meta = [champ(d, 'nature', langueCourante), d.annee].filter(Boolean).join(' · ');
        if (meta) { texte.appendChild(el('span', 'doc-meta', meta)); }
        if (champ(d, 'description', langueCourante)) { texte.appendChild(el('span', 'doc-meta', champ(d, 'description', langueCourante))); }
        var actions = el('div', 'doc-actions');
        actions.appendChild(boutonPdf(d.url, ui('Consulter le document'), false));
        actions.appendChild(boutonPdf(d.url + '?download=1', ui('Télécharger'), true));
        li.appendChild(texte);
        li.appendChild(actions);
        ul.appendChild(li);
      });
      zone.appendChild(ul);
    });
  }

  function listeTexte(titre, items) {
    var bloc = el('div', 'proj-bloc');
    bloc.appendChild(el('h4', '', ui(titre)));
    var ul = el('ul', 'checks');
    items.forEach(function (t) { ul.appendChild(el('li', '', t)); });
    bloc.appendChild(ul);
    return bloc;
  }

  function rendreProjets() {
    var zone = document.getElementById('projets-liste');
    var vide = document.getElementById('projets-vide');
    if (!zone) { return; }
    zone.textContent = '';
    var projets = Array.isArray(DONNEES.projets) ? DONNEES.projets : [];
    if (vide) { vide.hidden = projets.length > 0; }
    projets.forEach(function (p) {
      var t = (langueCourante !== 'fr' && p[langueCourante]) ? p[langueCourante] : (p.fr || {});
      var carte = el('details', 'card');
      var resume = el('summary');
      var chip = el('span', 'chip', String(p.type || 'TP').slice(0, 4));
      chip.setAttribute('aria-hidden', 'true');
      var titre = el('span', 'card-title');
      titre.appendChild(el('span', 't-main', t.titre || ''));
      titre.appendChild(el('small', '', ui(p.contexte === 'personnel' ? 'Projet personnel' : 'Projet réalisé dans le cadre de la formation') + (p.annee ? ' · ' + p.annee : '')));
      var fleche = el('span', 'arrow');
      fleche.setAttribute('aria-hidden', 'true');
      resume.appendChild(chip); resume.appendChild(titre); resume.appendChild(fleche);
      var corps = el('div', 'card-body');
      if (t.description) { corps.appendChild(el('p', '', t.description)); }
      if (t.objectifs && t.objectifs.length) { corps.appendChild(listeTexte('Objectifs', t.objectifs)); }
      if (t.technologies && t.technologies.length) {
        var bt = el('div', 'proj-bloc');
        bt.appendChild(el('h4', '', ui('Technologies utilisées')));
        var tags = el('ul', 'tags');
        t.technologies.forEach(function (x) { tags.appendChild(el('li', '', x)); });
        bt.appendChild(tags);
        corps.appendChild(bt);
      }
      if (t.manipulations && t.manipulations.length) { corps.appendChild(listeTexte('Manipulations réalisées', t.manipulations)); }
      var caps = (p.captures || []).filter(function (c) { return cheminImage.test(String(c.fichier)); });
      if (caps.length) {
        var bc = el('div', 'proj-bloc');
        bc.appendChild(el('h4', '', ui('Captures d\'écran et schémas')));
        caps.forEach(function (c) {
          var img = el('img', 'proof');
          img.src = c.fichier;
          img.loading = 'lazy';
          img.alt = (langueCourante !== 'fr' && c.alt_en) ? c.alt_en : (c.alt_fr || '');
          bc.appendChild(img);
        });
        corps.appendChild(bc);
      }
      if (p.compteRendu && cheminPdf.test(String(p.compteRendu))) {
        var act = el('p', 'actions');
        act.appendChild(boutonPdf(p.compteRendu, ui('Compte rendu (PDF)'), false));
        corps.appendChild(act);
      }
      carte.appendChild(resume); carte.appendChild(corps);
      zone.appendChild(carte);
    });
  }

  /* ---------- Langues (FR par défaut, EN disponible) ----------
     Les traductions sont écrites à la main dans js/i18n.js (aucune traduction automatique).
     Le choix est mémorisé dans le navigateur. */
  var TR = window.PORTFOLIO_I18N || {};
  var normaliser = function (t) { return t.replace(/\s+/g, ' ').trim(); };
  var titreFr = document.title;
  var metaDesc = document.querySelector('meta[name="description"]');
  var descFr = metaDesc ? metaDesc.getAttribute('content') : '';
  var noeuds = Array.prototype.slice.call(document.querySelectorAll('[data-t]'));
  var attributs = Array.prototype.slice.call(document.querySelectorAll('[data-ta]'));
  noeuds.forEach(function (n) { n.setAttribute('data-fr', n.textContent); });
  attributs.forEach(function (n) {
    var a = n.getAttribute('data-ta');
    n.setAttribute('data-fr-attr', n.getAttribute(a));
  });
  var boutonsLangue = Array.prototype.slice.call(document.querySelectorAll('[data-lang]'));
  var TR_PRET = true;

  function traduire(texte, langue) {
    if (langue === 'fr' || !TR[langue]) {
      return texte;
    }
    var t = TR[langue][normaliser(texte)];
    return t === undefined ? texte : t;
  }

  function appliquerLangue(langue) {
    if (langue !== 'fr' && !TR[langue]) {
      langue = 'fr';
    }
    noeuds.forEach(function (n) {
      n.textContent = traduire(n.getAttribute('data-fr'), langue);
    });
    attributs.forEach(function (n) {
      var a = n.getAttribute('data-ta');
      n.setAttribute(a, traduire(n.getAttribute('data-fr-attr'), langue));
    });
    document.title = traduire(titreFr, langue);
    if (metaDesc) {
      metaDesc.setAttribute('content', traduire(descFr, langue));
    }
    langueCourante = langue;
    rendreDocuments();
    rendreProjets();
    document.documentElement.lang = langue;
    boutonsLangue.forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-lang') === langue ? 'true' : 'false');
    });
    return langue;
  }

  var langueInitiale = 'fr';
  try {
    var memorisee = window.localStorage.getItem('langue');
    if (memorisee && (memorisee === 'fr' || TR[memorisee])) {
      langueInitiale = memorisee;
    }
  } catch (e) { /* stockage indisponible : on reste en français */ }
  appliquerLangue(langueInitiale);
  chargerDocuments();
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) { chargerDocuments(); } });

  boutonsLangue.forEach(function (b) {
    b.addEventListener('click', function () {
      var l = appliquerLangue(b.getAttribute('data-lang'));
      try { window.localStorage.setItem('langue', l); } catch (e) { /* ignoré */ }
    });
  });
})();
