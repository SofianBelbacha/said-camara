/* ==========================================================================
   Serveur du portfolio de Mohamed Saïd CAMARA : un seul projet, deux parties.
   - Partie publique : le portfolio (dossier public/) et les documents que tu as rendus visibles.
   - Partie privée   : l'espace Administration (/admin/), protégé par identifiant + mot de passe.

   Aucune dépendance externe : seulement Node.js (version 20 ou plus).
   Les documents sont stockés HORS du dossier public (dossier storage/). Un document
   invisible n'est jamais servi : le contrôle est fait par le serveur à chaque requête.
   ========================================================================== */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');

/* ---------- Configuration (variables d'environnement) ---------- */
const PORT = Number(process.env.PORT) || 3000;
// En local, le serveur n'écoute que sur ton ordinateur (127.0.0.1) : pas de fenêtre du pare-feu Windows.
// En ligne (NODE_ENV=production, Dockerfile), il écoute sur toutes les interfaces.
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'storage'));
const FILES_DIR = path.join(DATA_DIR, 'files');
const DB_FILE = path.join(DATA_DIR, 'documents.json');
const MAX_PDF = (Number(process.env.MAX_PDF_MB) || 10) * 1024 * 1024;
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const SESSION_HOURS = Number(process.env.SESSION_HOURS) || 8;
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const SECTIONS = ['formation', 'certifications', 'projets', 'experiences'];

/* ---------- Mot de passe administrateur ---------- */
// Format du hash : scrypt$N$r$p$sel$hash (voir scripts/hash-password.js)
function hashPassword(password, saltB64) {
  const salt = saltB64 ? Buffer.from(saltB64, 'base64url') : crypto.randomBytes(16);
  const N = 16384, r = 8, p = 1;
  const hash = crypto.scryptSync(password, salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}
function verifyAgainst(stored, password) {
  try {
    const [algo, N, r, p, salt, hash] = String(stored).split('$');
    if (algo !== 'scrypt') return false;
    const expected = Buffer.from(hash, 'base64url');
    const got = crypto.scryptSync(password, Buffer.from(salt, 'base64url'), expected.length,
      { N: Number(N), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 });
    return got.length === expected.length && crypto.timingSafeEqual(got, expected);
  } catch (e) {
    return false;
  }
}
let PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || '';
if (!PASSWORD_HASH && process.env.ADMIN_PASSWORD) {
  if (process.env.ADMIN_PASSWORD.length < 12) {
    console.error('ADMIN_PASSWORD trop court (12 caractères minimum) : l\'espace Administration est désactivé.');
  } else {
    PASSWORD_HASH = hashPassword(process.env.ADMIN_PASSWORD);
  }
}
const DUMMY_HASH = hashPassword('mot-de-passe-factice-pour-egaliser-le-temps');

function sameString(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/* ---------- Sessions et limitation des tentatives ---------- */
const sessions = new Map(); // sid -> { csrf, exp }
const failures = new Map(); // ip -> { count, first }
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;

function clientIp(req) {
  if (TRUST_PROXY) {
    const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xf) return xf;
  }
  return req.socket.remoteAddress || 'inconnue';
}
function isHttps(req) {
  return Boolean(req.socket.encrypted) || (TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https');
}
function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  });
  return out;
}
function getSession(req) {
  const sid = parseCookies(req).sid;
  if (!sid || !/^[a-f0-9]{64}$/.test(sid)) return null;
  const s = sessions.get(sid);
  if (!s) return null;
  if (s.exp < Date.now()) { sessions.delete(sid); return null; }
  return { sid, csrf: s.csrf };
}
function cookie(req, value, maxAgeSec) {
  return `sid=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}` + (isHttps(req) ? '; Secure' : '');
}
setInterval(() => {
  const now = Date.now();
  sessions.forEach((s, k) => { if (s.exp < now) sessions.delete(k); });
  failures.forEach((f, k) => { if (now - f.first > WINDOW_MS) failures.delete(k); });
}, 60 * 1000).unref();

/* ---------- Stockage des documents ---------- */
let docs = [];
let writing = Promise.resolve();

function loadDb() {
  fs.mkdirSync(FILES_DIR, { recursive: true, mode: 0o700 });
  try {
    const data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    docs = Array.isArray(data) ? data : [];
  } catch (e) {
    docs = [];
  }
}
function saveDb() {
  writing = writing.then(async () => {
    const tmp = DB_FILE + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(docs, null, 2), { mode: 0o600 });
    await fsp.rename(tmp, DB_FILE);
  });
  return writing;
}
function newId() { return crypto.randomBytes(16).toString('hex'); }
function findDoc(id) { return docs.find((d) => d.id === id); }

function clean(value, max) {
  if (value === undefined || value === null) return '';
  return String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}
function applyFields(doc, body) {
  const limits = { titre: 120, titre_en: 120, nature: 80, nature_en: 80, description: 200, description_en: 200 };
  Object.keys(limits).forEach((k) => {
    if (body[k] !== undefined) doc[k] = clean(body[k], limits[k]);
  });
  if (body.annee !== undefined) {
    const a = clean(body.annee, 9);
    doc.annee = /^[0-9]{4}([–-][0-9]{4})?$/.test(a) ? a : '';
  }
  if (body.section !== undefined && SECTIONS.includes(body.section)) doc.section = body.section;
}
function adminView(d) {
  return {
    id: d.id, titre: d.titre, titre_en: d.titre_en, nature: d.nature, nature_en: d.nature_en, annee: d.annee,
    section: d.section, description: d.description, description_en: d.description_en, visible: d.visible,
    hasFile: Boolean(d.fileId), taille: d.taille || 0, publicUrl: d.visible && d.fileId ? 'files/' + d.fileId : null,
    updatedAt: d.updatedAt
  };
}
function publicView(d) {
  return {
    id: d.id, section: d.section, titre: d.titre, titre_en: d.titre_en, nature: d.nature, nature_en: d.nature_en,
    annee: d.annee, description: d.description, description_en: d.description_en, url: 'files/' + d.fileId
  };
}

/* ---------- Réponses HTTP ---------- */
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
  "base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'none'";

function baseHeaders(req, extra) {
  const h = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
  };
  if (isHttps(req)) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  return Object.assign(h, extra || {});
}
function sendJson(req, res, status, data, extra) {
  const body = JSON.stringify(data);
  res.writeHead(status, baseHeaders(req, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex',
    'Content-Security-Policy': CSP
  }, extra)));
  res.end(req.method === 'HEAD' ? undefined : body);
}
function sendError(req, res, status, message, extra) { sendJson(req, res, status, { error: message }, extra); }

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('trop gros'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const type = String(req.headers['content-type'] || '');
  if (!type.startsWith('application/json')) throw Object.assign(new Error('type'), { status: 415 });
  const buf = await readBody(req, 32 * 1024);
  try { return JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { throw Object.assign(new Error('json'), { status: 400 }); }
}

/* ---------- Fichiers statiques du site public ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8'
};
async function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { return sendError(req, res, 400, 'Adresse invalide.'); }
  if (rel.includes('\0') || rel.includes('\\')) return sendError(req, res, 400, 'Adresse invalide.');
  const parts = rel.split('/').filter(Boolean);
  if (parts.some((p) => p === '..' || p.startsWith('.'))) return sendError(req, res, 404, 'Introuvable.');
  let file = path.join(PUBLIC_DIR, ...parts);
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) return sendError(req, res, 404, 'Introuvable.');
  try {
    let st = await fsp.stat(file);
    if (st.isDirectory()) {
      if (!rel.endsWith('/')) { res.writeHead(301, baseHeaders(req, { Location: rel + '/' })); return res.end(); }
      file = path.join(file, 'index.html');
      st = await fsp.stat(file);
    }
    const ext = path.extname(file).toLowerCase();
    if (!MIME[ext]) return sendError(req, res, 404, 'Introuvable.');
    const headers = baseHeaders(req, {
      'Content-Type': MIME[ext],
      'Content-Length': st.size,
      'Cache-Control': /^\.(jpg|jpeg|png|webp)$/.test(ext) ? 'public, max-age=86400' : 'no-cache'
    });
    if (ext === '.html') headers['Content-Security-Policy'] = CSP;
    if (parts[0] === 'admin') headers['X-Robots-Tag'] = 'noindex';
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    sendError(req, res, 404, 'Introuvable.');
  }
}

/* ---------- Envoi d'un PDF ---------- */
function filenameFor(d) {
  const base = (d.titre || 'document').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'document';
  return base + '.pdf';
}
async function sendPdf(req, res, d, url) {
  const file = path.join(FILES_DIR, d.fileId + '.pdf');
  try {
    const st = await fsp.stat(file);
    const attachment = url.searchParams.get('download') === '1';
    res.writeHead(200, baseHeaders(req, {
      'Content-Type': 'application/pdf',
      'Content-Length': st.size,
      'Content-Disposition': `${attachment ? 'attachment' : 'inline'}; filename="${filenameFor(d)}"`,
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex'
    }));
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    sendError(req, res, 404, 'Introuvable.');
  }
}

/* ---------- API ---------- */
function checkOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch (e) { return false; }
}

async function handleApi(req, res, url) {
  const route = url.pathname;
  const method = req.method;
  const mutating = !['GET', 'HEAD'].includes(method);
  if (mutating && !checkOrigin(req)) return sendError(req, res, 403, 'Origine refusée.');

  /* --- public --- */
  if (route === '/api/documents' && (method === 'GET' || method === 'HEAD')) {
    return sendJson(req, res, 200, docs.filter((d) => d.visible && d.fileId).map(publicView));
  }

  /* --- session --- */
  if (route === '/api/session' && method === 'GET') {
    const s = getSession(req);
    return sendJson(req, res, 200, { authenticated: Boolean(s), csrf: s ? s.csrf : null, configured: Boolean(PASSWORD_HASH) });
  }
  if (route === '/api/login' && method === 'POST') {
    if (!PASSWORD_HASH) return sendError(req, res, 503, 'L\'espace Administration n\'est pas configuré sur le serveur.');
    const ip = clientIp(req);
    const f = failures.get(ip);
    if (f && Date.now() - f.first <= WINDOW_MS && f.count >= MAX_FAILS) {
      const wait = Math.ceil((WINDOW_MS - (Date.now() - f.first)) / 1000);
      return sendError(req, res, 429, 'Trop de tentatives. Réessaie plus tard.', { 'Retry-After': String(wait) });
    }
    const body = await readJson(req);
    const userOk = sameString(clean(body.username, 100), ADMIN_USER);
    const passOk = verifyAgainst(userOk ? PASSWORD_HASH : DUMMY_HASH, String(body.password || '').slice(0, 200));
    if (!(userOk && passOk)) {
      const cur = f && Date.now() - f.first <= WINDOW_MS ? f : { count: 0, first: Date.now() };
      cur.count += 1;
      failures.set(ip, cur);
      await new Promise((r) => setTimeout(r, 400));
      return sendError(req, res, 401, 'Identifiants incorrects.');
    }
    failures.delete(ip);
    const sid = crypto.randomBytes(32).toString('hex');
    const csrf = crypto.randomBytes(24).toString('hex');
    sessions.set(sid, { csrf, exp: Date.now() + SESSION_HOURS * 3600 * 1000 });
    return sendJson(req, res, 200, { authenticated: true, csrf }, { 'Set-Cookie': cookie(req, sid, SESSION_HOURS * 3600) });
  }
  if (route === '/api/logout' && method === 'POST') {
    const s = getSession(req);
    if (s) sessions.delete(s.sid);
    return sendJson(req, res, 200, { ok: true }, { 'Set-Cookie': cookie(req, '', 0) });
  }

  /* --- administration (connexion obligatoire) --- */
  if (route.startsWith('/api/admin/')) {
    const s = getSession(req);
    if (!s) return sendError(req, res, 401, 'Connexion requise.');
    if (mutating && !sameString(req.headers['x-csrf-token'] || '', s.csrf)) return sendError(req, res, 403, 'Jeton de sécurité invalide.');

    if (route === '/api/admin/documents' && method === 'GET') {
      return sendJson(req, res, 200, docs.map(adminView));
    }
    if (route === '/api/admin/documents' && method === 'POST') {
      const body = await readJson(req);
      const doc = { id: newId(), fileId: null, titre: '', titre_en: '', nature: '', nature_en: '', annee: '', section: 'formation',
        description: '', description_en: '', visible: false, taille: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      applyFields(doc, body);
      if (!doc.titre) return sendError(req, res, 400, 'Le titre est obligatoire.');
      doc.visible = false; // invisible par défaut, quoi qu'il arrive
      docs.push(doc);
      await saveDb();
      return sendJson(req, res, 201, adminView(doc));
    }
    const m = route.match(/^\/api\/admin\/documents\/([a-f0-9]{32})(\/file)?$/);
    if (m) {
      const doc = findDoc(m[1]);
      if (!doc) return sendError(req, res, 404, 'Document introuvable.');
      if (m[2]) {
        if (method === 'GET' || method === 'HEAD') {
          if (!doc.fileId) return sendError(req, res, 404, 'Aucun fichier.');
          return sendPdf(req, res, doc, url);
        }
        if (method === 'PUT') {
          const buf = await readBody(req, MAX_PDF);
          if (buf.length < 8 || buf.subarray(0, 5).toString('latin1') !== '%PDF-') return sendError(req, res, 400, 'Ce fichier n\'est pas un PDF valide.');
          const fileId = newId(); // nouveau nom : l'ancienne adresse cesse de fonctionner
          await fsp.writeFile(path.join(FILES_DIR, fileId + '.pdf'), buf, { flag: 'wx', mode: 0o600 });
          const old = doc.fileId;
          doc.fileId = fileId;
          doc.taille = buf.length;
          doc.updatedAt = new Date().toISOString();
          await saveDb();
          if (old) fsp.unlink(path.join(FILES_DIR, old + '.pdf')).catch(() => {});
          return sendJson(req, res, 200, adminView(doc));
        }
        return sendError(req, res, 405, 'Méthode non autorisée.');
      }
      if (method === 'PATCH') {
        const body = await readJson(req);
        applyFields(doc, body);
        if (!doc.titre) return sendError(req, res, 400, 'Le titre est obligatoire.');
        if (body.visible !== undefined) {
          if (body.visible === true && !doc.fileId) return sendError(req, res, 400, 'Ajoute d\'abord le fichier PDF.');
          doc.visible = body.visible === true;
        }
        doc.updatedAt = new Date().toISOString();
        await saveDb();
        return sendJson(req, res, 200, adminView(doc));
      }
      if (method === 'DELETE') {
        docs = docs.filter((d) => d.id !== doc.id);
        await saveDb();
        if (doc.fileId) fsp.unlink(path.join(FILES_DIR, doc.fileId + '.pdf')).catch(() => {});
        return sendJson(req, res, 200, { ok: true });
      }
    }
    return sendError(req, res, 404, 'Introuvable.');
  }
  return sendError(req, res, 404, 'Introuvable.');
}

/* ---------- Serveur ---------- */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) return await handleApi(req, res, url);

    if (!['GET', 'HEAD'].includes(req.method)) return sendError(req, res, 405, 'Méthode non autorisée.', { Allow: 'GET, HEAD' });

    // Documents publics : le serveur vérifie la visibilité À CHAQUE requête.
    const f = pathname.match(/^\/files\/([a-f0-9]{32})$/);
    if (f) {
      const doc = docs.find((d) => d.fileId === f[1]);
      if (!doc || !doc.visible) return sendError(req, res, 404, 'Introuvable.');
      return await sendPdf(req, res, doc, url);
    }

    return await serveStatic(req, res, pathname);
  } catch (e) {
    const status = e && e.status ? e.status : 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) sendError(req, res, status, status === 413 ? 'Fichier trop volumineux.' : status === 500 ? 'Erreur du serveur.' : 'Requête invalide.');
    else res.end();
  }
});
server.requestTimeout = 60 * 1000;
server.headersTimeout = 20 * 1000;

if (require.main === module) {
  loadDb();
  server.listen(PORT, HOST, () => {
    console.log(`Portfolio prêt : http://localhost:${PORT}  (administration : http://localhost:${PORT}/admin/)`);
    console.log(`Stockage des documents : ${DATA_DIR}`);
    if (!PASSWORD_HASH) console.warn('ATTENTION : aucun mot de passe administrateur configuré (ADMIN_PASSWORD_HASH). L\'espace Administration est désactivé.');
  });
}
module.exports = { server, loadDb, hashPassword };
