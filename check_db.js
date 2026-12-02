/*
  Database connection checker.   Run it in the VS Code terminal:   npm run check-db
  It reads DATABASE_URL from your .env file (or from the environment), tells you in plain words what is wrong,
  and then tries a real connection to Neon. The password is never printed.
*/
try { require('dotenv').config(); } catch (e) { /* dotenv is optional here */ }

const raw = process.env.DATABASE_URL;
const say = (ok, msg) => console.log((ok ? '  OK   ' : '  FIX  ') + msg);
console.log('\nChecking DATABASE_URL ...\n');

if (!raw || !raw.trim()) {
  say(false, 'DATABASE_URL is empty. Create a file named .env next to server.js with one line:  DATABASE_URL=postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require');
  process.exit(1);
}

let s = raw.trim();
if (/^psql\s+/i.test(s)) say(false, 'The value starts with "psql". Paste only the part that starts with postgresql:// (the server forgives this, but remove it anyway).');
if (/^['"`]|['"`]$/.test(s.replace(/^psql\s+/i, ''))) say(false, 'The value has quote marks around it. Remove the quotes.');
if (raw !== raw.trim()) say(false, 'The value has spaces or a line break at the start or end.');
s = s.replace(/^psql\s+/i, '').trim().replace(/^['"`]+|['"`]+$/g, '').trim();
const m = s.match(/postgres(?:ql)?:\/\/[^\s'"`]+/i);
if (!m) { say(false, 'The value does not contain a postgresql://... address. In Neon click Connect, copy the connection string, and paste it as the value.'); process.exit(1); }
s = m[0];

const authority = s.replace(/^postgres(?:ql)?:\/\//i, '').split('/')[0];
if ((authority.match(/@/g) || []).length > 1 || /#/.test(s)) {
  say(false, 'The password contains a symbol (@ or #) that breaks the address. Either URL-encode it (@ becomes %40, # becomes %23) or, easier, reset the password in Neon until it has only letters and numbers.');
}
let u;
try { u = new URL(s); } catch (e) {
  say(false, 'The address cannot be read. This usually means the password contains a symbol such as @ # / % ? : that must be URL-encoded (for example @ becomes %40). Easiest: in Neon reset the password again until it has only letters and numbers, then copy the connection string again.');
  process.exit(1);
}
say(true, `Address read:  host=${u.hostname}   database=${decodeURIComponent(u.pathname.slice(1)) || '(none!)'}   user=${decodeURIComponent(u.username) || '(none!)'}   password=${u.password ? u.password.length + ' characters' : '(none!)'}`);
if (!u.password) say(false, 'There is no password in the address. Copy the connection string again from Neon with "Show password" switched on.');
if (/\*{3,}|\.{3,}|<.*>|YOUR|PASSWORD/i.test(u.password)) say(false, 'The password looks like a placeholder (stars, dots or the word PASSWORD). In Neon switch on "Show password" before copying.');
if (!/neon\.tech$/i.test(u.hostname)) say(false, 'The host does not end with neon.tech. Are you sure this is the Neon connection string?');
if (!/sslmode=/i.test(u.search)) say(false, 'The address has no ?sslmode=require at the end. Neon needs it. Copy the string again from Neon.');
if (!u.pathname || u.pathname === '/') say(false, 'The address has no database name after the host (for example /neondb).');

let Pool;
try { ({ Pool } = require('pg')); } catch (e) { say(false, 'The "pg" package is not installed here. Run:  npm install   and then try again.'); process.exit(1); }

console.log('\nTrying to connect (Neon can need up to 10 seconds to wake up) ...\n');
const pool = new Pool({ connectionString: s, ssl: { rejectUnauthorized: false }, max: 1, connectionTimeoutMillis: 15000 });
pool.query('SELECT current_database() AS db, current_user AS usr, version() AS v').then(r => {
  const row = r.rows[0];
  say(true, `CONNECTED to database "${row.db}" as "${row.usr}". This DATABASE_URL works.`);
  console.log('\nNow put exactly the same value in Render > Environment > DATABASE_URL and save.\n');
  return pool.end();
}).catch(err => {
  const code = err && err.code, msg = String((err && err.message) || '');
  if (code === '28P01' || /password authentication failed/i.test(msg)) say(false, 'Neon rejected the user/password. The password in this address is not the current password of this user. In Neon open your project > Roles, reset the password of the user shown above, then click Connect and copy the NEW string (switch on "Show password").');
  else if (code === '3D000') say(false, 'That database name does not exist in this Neon project. Copy the connection string again from the Connect button.');
  else if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') say(false, 'The host name could not be found. The address is wrong or from a deleted project. Copy it again from Neon.');
  else if (code === 'ETIMEDOUT' || /timeout/i.test(msg)) say(false, 'No answer from Neon in time. Check your internet, and that the Neon project is not deleted or suspended (open the Neon dashboard).');
  else say(false, `Connection failed: ${msg || code}`);
  pool.end().catch(() => {});
  process.exitCode = 1;
});
