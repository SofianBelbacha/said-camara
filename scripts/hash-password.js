/* Génère le hash de ton mot de passe administrateur.
   Utilisation :  node scripts/hash-password.js "ton mot de passe de 12 caractères ou plus"
   Copie ensuite la ligne affichée dans la variable ADMIN_PASSWORD_HASH de ton hébergeur.
   Ne mets jamais ton mot de passe en clair dans le code ou sur GitHub. */
'use strict';
const crypto = require('node:crypto');
const password = process.argv[2];
if (!password || password.length < 12) {
  console.error('Donne un mot de passe de 12 caractères minimum, entre guillemets.\nExemple : node scripts/hash-password.js "mon mot de passe très long 2026"');
  process.exit(1);
}
const salt = crypto.randomBytes(16);
const N = 16384, r = 8, p = 1;
const hash = crypto.scryptSync(password, salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 });
console.log(`scrypt$${N}$${r}$${p}$${salt.toString('base64url')}$${hash.toString('base64url')}`);
