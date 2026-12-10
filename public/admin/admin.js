/* Espace Administration du portfolio (partie privée, même projet que le site public).
   Toutes les actions passent par l'API du serveur : le serveur vérifie ta connexion à chaque requête.
   Rien n'est protégé par le navigateur seul. */
'use strict';
(function () {
  var API = '../api/';
  var SECTIONS = { formation: 'Formation', certifications: 'Certifications', projets: 'Projets', experiences: 'Expériences' };
  var csrf = null;
  var docs = [];

  function $(id) { return document.getElementById(id); }
  function el(nom, classe, texte) {
    var n = document.createElement(nom);
    if (classe) { n.className = classe; }
    if (texte !== undefined) { n.textContent = texte; }
    return n;
  }
  function msg(id, texte, erreur) {
    var m = $(id);
    m.textContent = texte || '';
    m.classList.toggle('err', Boolean(erreur));
  }

  function appel(methode, chemin, corps, brut) {
    var h = { 'Accept': 'application/json' };
    if (csrf) { h['X-CSRF-Token'] = csrf; }
    var opts = { method: methode, headers: h, credentials: 'same-origin', cache: 'no-store' };
    if (brut) { h['Content-Type'] = 'application/pdf'; opts.body = corps; }
    else if (corps !== undefined) { h['Content-Type'] = 'application/json'; opts.body = JSON.stringify(corps); }
    return fetch(API + chemin, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (r.status === 401 && chemin !== 'login') { afficherConnexion(); }
        if (!r.ok) { var e = new Error(data.error || 'Erreur'); e.status = r.status; throw e; }
        return data;
      });
    });
  }

  function afficherConnexion() {
    csrf = null;
    $('app').hidden = true;
    $('btn-logout').hidden = true;
    $('login-box').hidden = false;
  }
  function afficherApp() {
    $('login-box').hidden = true;
    $('app').hidden = false;
    $('btn-logout').hidden = false;
    charger();
  }

  function charger() {
    appel('GET', 'admin/documents').then(function (liste) { docs = liste; dessiner(); })
      .catch(function (e) { msg('f-msg', e.message, true); });
  }

  function dessiner() {
    var corps = $('liste');
    corps.textContent = '';
    $('vide').hidden = docs.length > 0;
    docs.forEach(function (d) {
      var tr = el('tr');
      var c1 = el('td');
      c1.appendChild(el('strong', '', d.titre));
      c1.appendChild(el('span', 'small', (d.nature || 'Document') + (d.description ? ' · ' + d.description : '')));
      c1.appendChild(el('span', 'small', d.hasFile ? 'PDF : ' + Math.max(1, Math.round(d.taille / 1024)) + ' Ko' : 'Aucun PDF : ajoute-le avec « Remplacer le PDF »'));
      tr.appendChild(c1);
      tr.appendChild(el('td', '', SECTIONS[d.section] || d.section));
      tr.appendChild(el('td', '', d.annee || ''));

      var c4 = el('td');
      var lab = el('label', 'switch');
      var cb = el('input');
      cb.type = 'checkbox';
      cb.checked = d.visible;
      cb.disabled = !d.hasFile;
      cb.setAttribute('aria-label', 'Visible sur le portfolio public : ' + d.titre);
      var piste = el('span', 'track');
      piste.setAttribute('aria-hidden', 'true');
      var etat = el('span', d.visible ? 'state-on' : 'state-off', d.visible ? 'Visible' : 'Invisible');
      cb.addEventListener('change', function () { changerVisibilite(d, cb); });
      lab.appendChild(cb); lab.appendChild(piste); lab.appendChild(etat);
      c4.appendChild(lab);
      tr.appendChild(c4);

      var c5 = el('td');
      var act = el('div', 'actions');
      if (d.hasFile) {
        var a = el('a', 'btn btn-ghost btn-sm', 'Consulter');
        a.href = API + 'admin/documents/' + d.id + '/file';
        a.target = '_blank'; a.rel = 'noopener noreferrer';
        act.appendChild(a);
        var t = el('a', 'btn btn-ghost btn-sm', 'Télécharger');
        t.href = API + 'admin/documents/' + d.id + '/file?download=1';
        act.appendChild(t);
      }
      act.appendChild(bouton('Modifier', 'btn btn-ghost btn-sm', function () { modifier(d); }));
      act.appendChild(remplacerPdf(d));
      act.appendChild(bouton('Supprimer', 'btn btn-danger btn-sm', function () { supprimer(d); }));
      c5.appendChild(act);
      tr.appendChild(c5);
      corps.appendChild(tr);
    });
  }
  function bouton(texte, classe, fn) {
    var b = el('button', classe, texte);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function remplacerPdf(d) {
    var l = el('label', 'btn btn-ghost btn-sm', d.hasFile ? 'Remplacer le PDF' : 'Ajouter le PDF');
    l.style.cursor = 'pointer';
    l.style.display = 'inline-block';
    var inp = el('input');
    inp.type = 'file'; inp.accept = 'application/pdf'; inp.style.display = 'none';
    inp.setAttribute('aria-label', 'Choisir le PDF pour ' + d.titre);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) { return; }
      envoyerPdf(d.id, f).then(function () { msg('f-msg', 'Le PDF de « ' + d.titre + ' » a été mis à jour.'); });
    });
    l.appendChild(inp);
    return l;
  }
  function envoyerPdf(id, fichier) {
    if (fichier.size > 10 * 1024 * 1024) { msg('f-msg', 'Ce PDF dépasse 10 Mo : compresse-le.', true); return Promise.reject(new Error('taille')); }
    return appel('PUT', 'admin/documents/' + id + '/file', fichier, true)
      .then(function () { charger(); })
      .catch(function (e) { if (e.message !== 'taille') { msg('f-msg', e.message, true); } throw e; });
  }

  function changerVisibilite(d, cb) {
    var voulu = cb.checked;
    if (voulu && !window.confirm('Rendre « ' + d.titre + ' » visible sur le portfolio public ?\n\nAs-tu masqué dans le PDF le numéro INE, le numéro étudiant, la date de naissance, l\'adresse et la signature ?\nToute personne qui visite le portfolio pourra le lire.')) {
      cb.checked = false;
      return;
    }
    appel('PATCH', 'admin/documents/' + d.id, { visible: voulu })
      .then(function () { msg('f-msg', voulu ? 'Document visible sur le portfolio public.' : 'Document retiré du portfolio public.'); charger(); })
      .catch(function (e) { cb.checked = !voulu; msg('f-msg', e.message, true); });
  }
  function supprimer(d) {
    if (!window.confirm('Supprimer définitivement « ' + d.titre + ' » et son PDF ?')) { return; }
    appel('DELETE', 'admin/documents/' + d.id).then(function () { msg('f-msg', 'Document supprimé.'); charger(); })
      .catch(function (e) { msg('f-msg', e.message, true); });
  }
  function modifier(d) {
    $('f-id').value = d.id;
    $('f-titre').value = d.titre; $('f-titre-en').value = d.titre_en || '';
    $('f-nature').value = d.nature || ''; $('f-nature-en').value = d.nature_en || '';
    $('f-annee').value = d.annee || ''; $('f-section').value = d.section;
    $('f-desc').value = d.description || '';
    $('l-fichier').hidden = true;
    $('t-form').textContent = 'Modifier un document';
    $('btn-cancel').hidden = false;
    $('f-titre').focus();
    window.scrollTo(0, 0);
  }
  function reinitialiser() {
    $('form').reset();
    $('f-id').value = '';
    $('l-fichier').hidden = false;
    $('t-form').textContent = 'Ajouter un document';
    $('btn-cancel').hidden = true;
  }
  $('btn-cancel').addEventListener('click', function () { reinitialiser(); msg('f-msg', ''); });

  $('form').addEventListener('submit', function (e) {
    e.preventDefault();
    var champs = {
      titre: $('f-titre').value, titre_en: $('f-titre-en').value, nature: $('f-nature').value, nature_en: $('f-nature-en').value,
      annee: $('f-annee').value, section: $('f-section').value, description: $('f-desc').value
    };
    var id = $('f-id').value;
    msg('f-msg', 'Enregistrement…');
    if (id) {
      appel('PATCH', 'admin/documents/' + id, champs)
        .then(function () { reinitialiser(); msg('f-msg', 'Modifications enregistrées.'); charger(); })
        .catch(function (err) { msg('f-msg', err.message, true); });
      return;
    }
    var f = $('f-fichier').files && $('f-fichier').files[0];
    if (!f) { msg('f-msg', 'Choisis le fichier PDF.', true); return; }
    if (f.size > 10 * 1024 * 1024) { msg('f-msg', 'Ce PDF dépasse 10 Mo : compresse-le.', true); return; }
    appel('POST', 'admin/documents', champs).then(function (doc) {
      return appel('PUT', 'admin/documents/' + doc.id + '/file', f, true).catch(function (err) {
        return appel('DELETE', 'admin/documents/' + doc.id).then(function () { throw err; });
      });
    }).then(function () {
      reinitialiser();
      msg('f-msg', 'Document ajouté. Il est invisible tant que tu ne le rends pas visible dans la liste.');
      charger();
    }).catch(function (err) { msg('f-msg', err.message, true); });
  });

  $('login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    msg('l-msg', 'Connexion…');
    appel('POST', 'login', { username: $('l-user').value, password: $('l-pass').value })
      .then(function (r) { csrf = r.csrf; $('l-pass').value = ''; msg('l-msg', ''); afficherApp(); })
      .catch(function (err) { msg('l-msg', err.message, true); });
  });
  $('btn-logout').addEventListener('click', function (e) {
    e.preventDefault();
    appel('POST', 'logout', {}).then(afficherConnexion, afficherConnexion);
  });

  appel('GET', 'session').then(function (s) {
    if (s.authenticated) { csrf = s.csrf; afficherApp(); }
    else {
      $('login-box').hidden = false;
      if (!s.configured) { msg('l-msg', 'L\'espace Administration n\'est pas encore configuré sur le serveur (mot de passe manquant).', true); }
    }
  }).catch(function () {
    $('login-box').hidden = false;
    msg('l-msg', 'Le serveur est injoignable. Cette page ne fonctionne que sur le site publié avec le serveur.', true);
  });
})();
