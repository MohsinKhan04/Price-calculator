// server.js - Node.js Express server with Dual Persistence (Instant RAM + Neon PostgreSQL), Real-Time SSE & No-Cache Multi-Device Sync
const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const authLib = require('./auth');
require('dotenv').config();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Render sits behind one proxy; this makes req.ip the real visitor address

// [SECURITY] Optional site-wide password. Set SITE_PASSWORD in Render > Environment to turn it on.
// The browser shows its normal username/password box once, then sends the password automatically with every
// page, API call and live-sync connection. Nothing inside the page needs to change. /health stays open for Render.
// SITE_USER is optional: leave it empty to accept any user name and check the password only.
const SITE_PASSWORD = process.env.SITE_PASSWORD || '';
const SITE_USER = process.env.SITE_USER || '';
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(sha(a), sha(b)); // constant-time compare

// The in-memory attempt counters are trimmed once they get large, so a stream of different addresses cannot grow
// them without bound (each entry is short-lived anyway).
function pruneMap(map, keepMs = 15 * 60 * 1000, max = 5000) {
  if (map.size < max) return;
  const now = Date.now();
  for (const [k, v] of map) {
    if (!v || (v.until && v.until < now) || now - (v.first || 0) > keepMs) map.delete(k);
  }
}
const gateFailures = new Map(); // ip -> { n, first, until }

// [SECURITY] Basic browser protections on every response, including the refusals below
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'SAMEORIGIN');
  res.set('Referrer-Policy', 'no-referrer');
  res.set('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
});

app.use((req, res, next) => {
  if (!publicBase && req.get('host')) publicBase = `${req.protocol}://${req.get('host')}`;
  // the company logo is shown inside signatures, so email programs must be able to load it without a password
  // the home-screen icon and app manifest are fetched by the phone without the password prompt
  if (!SITE_PASSWORD || req.path === '/health' || req.path === '/api/health' || req.path === '/brand-logo' || req.path === '/manifest.webmanifest' || req.path === '/sw.js' || req.path.startsWith('/icons/') || req.path === '/.well-known/assetlinks.json') return next();
  const ip = req.ip || 'unknown';
  const rec = gateFailures.get(ip);
  if (rec && rec.until > Date.now()) return res.status(429).send('Too many wrong passwords. Try again in a few minutes.');
  const header = req.headers.authorization || '';
  if (header.startsWith('Basic ')) {
    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
    const i = decoded.indexOf(':');
    const user = i >= 0 ? decoded.slice(0, i) : decoded;
    const pass = i >= 0 ? decoded.slice(i + 1) : '';
    if (safeEqual(pass, SITE_PASSWORD) && (!SITE_USER || safeEqual(user, SITE_USER))) {
      gateFailures.delete(ip);
      return next();
    }
    const now = Date.now();
    const r = rec && now - rec.first < 15 * 60 * 1000 ? rec : { n: 0, first: now, until: 0 };
    r.n += 1;
    if (r.n >= 10) r.until = now + 15 * 60 * 1000;
    pruneMap(gateFailures);
      gateFailures.set(ip, r);
  }
  res.set('WWW-Authenticate', 'Basic realm="GEPL Price Intelligence", charset="UTF-8"');
  return res.status(401).send('Login required');
});

// CORS: same-origin only unless CORS_ORIGINS lists the addresses that may call this API from a browser, e.g.
// CORS_ORIGINS=https://refinecalc.onrender.com (several addresses separated by commas). Without it no other website
// can read this API with a visitor's browser. The page itself always works: it calls the server it was served from.
const corsOrigins = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
if (corsOrigins.length) app.use(cors({ origin: corsOrigins, credentials: true }));
app.use(express.json({ limit: process.env.BODY_LIMIT || '15mb' })); // was 50mb

// Prevent browser/proxy caching on all API routes and HTML entrypoints
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

// Serve root index.html BEFORE public/ with strict no-cache headers so Render never serves stale HTML
app.get(['/', '/index.html', '/refinery_price_calculator.html'], (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  const rootIndex = path.join(__dirname, 'index.html');
  const rootCalc = path.join(__dirname, 'refinery_price_calculator.html');
  const pubIndex = path.join(__dirname, 'public', 'index.html');
  if (fs.existsSync(rootIndex)) return res.sendFile(rootIndex);
  if (fs.existsSync(rootCalc)) return res.sendFile(rootCalc);
  if (fs.existsSync(pubIndex)) return res.sendFile(pubIndex);
  next();
});

// Android app (APK made with PWABuilder / Bubblewrap): Android checks this file to open the app full screen, without the
// browser bar. Put the assetlinks.json that PWABuilder gives you in the project folder (next to server.js), or paste its
// content into the ASSETLINKS_JSON environment variable on Render. Without it the APK still works, with a thin URL bar.
app.get('/.well-known/assetlinks.json', (req, res) => {
  const fromEnv = (process.env.ASSETLINKS_JSON || '').trim();
  const file = path.join(__dirname, 'assetlinks.json');
  res.type('application/json');
  if (fromEnv) { try { return res.send(JSON.stringify(JSON.parse(fromEnv))); } catch (e) { return res.status(500).send('[]'); } }
  if (fs.existsSync(file)) return res.sendFile(file);
  return res.status(404).send('[]');
});

// [SECURITY] Only the public/ folder is served as plain files. The project root is NOT served any more, so
// server.js, package.json, schema.sql, README.md and the sample CSV can no longer be downloaded by URL.
// (The page itself is still served by the explicit route above.)
app.use(express.static(path.join(__dirname, 'public'), { etag: false, lastModified: false, maxAge: 0 }));

// Authoritative in-memory store backed by Neon PostgreSQL (ensures 0ms read consistency across all devices on Render)
const memoryStore = Object.create(null); // no prototype, so a key such as "__proto__" cannot corrupt it
let latestServerMs = 0;
let dbReady = false;
// Why the database is not ready, in plain words (no passwords, no connection string). Shown by /health and by the page.
let dbHint = '';
function describeDbProblem(err) {
  const msg = String((err && err.message) || '');
  const code = String((err && err.code) || '');
  if (code === '28P01' || /password authentication failed|authentication failed/i.test(msg)) return 'Neon rejected the database password. In Neon click Connect, copy a fresh connection string, paste it into Render > Environment > DATABASE_URL and save.';
  if (code === 'ERR_INVALID_URL' || /invalid url|invalid connection string/i.test(msg)) return 'DATABASE_URL is not a valid connection string. Copy it again from Neon (Connect button) and paste only the postgresql://... part. If the password has symbols such as @ # / % ? they must be URL-encoded.';
  if (code === '3D000' || /database .* does not exist/i.test(msg)) return 'The database name in DATABASE_URL does not exist in Neon. Copy the connection string again from Neon (Connect button).';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || /getaddrinfo/i.test(msg)) return 'The database address in DATABASE_URL could not be found. Copy the connection string again from Neon (Connect button).';
  if (code === 'ETIMEDOUT' || code === 'ECONNREFUSED' || /timeout|timed out/i.test(msg)) return 'The server could not reach Neon in time. Check that the Neon project exists and is not paused, and that DATABASE_URL is correct.';
  if (/ssl|certificate/i.test(msg)) return 'The secure connection to the database failed. A hosted database (Neon) needs ?sslmode=require in DATABASE_URL. A local database with a self-signed certificate needs DB_SSL_STRICT=false.';
  return 'The database connection failed' + (code ? ' (' + code + ')' : '') + '. See the Render Logs tab for details.';
}

// Only these storage keys are accepted. They are exactly the keys the page saves.
// To let a future version of the page save another key, add it here or list it in the EXTRA_STORAGE_KEYS variable.
const ALLOWED_KEYS = new Set([
  'catalog', 'routes', 'transporters', 'settings', 'template', 'cycles', 'quotes', 'quoteSeq',
  'users', 'authSettings', 'brand_settings', 'workspaceState', 'quoteLogs', 'mlMappings',
  ...(process.env.EXTRA_STORAGE_KEYS || '').split(',').map(s => s.trim()).filter(Boolean)
]);
const isValidKey = k => typeof k === 'string' && ALLOWED_KEYS.has(k);

// A client clock that is far in the future must not be able to push the sync revision forward for everyone
const MAX_REV_AHEAD_MS = 10 * 60 * 1000;
function safeRev(v) {
  const n = Number(v);
  const now = Date.now();
  if (!Number.isFinite(n) || n <= 0) return now;
  return Math.min(n, now + MAX_REV_AHEAD_MS);
}

// Neon Postgres Connection Pool
// The certificate is verified by default (Neon, Render and every managed Postgres present a valid one). Only a local
// database with a self-signed certificate needs DB_SSL_STRICT=false — never use that against a hosted database.
// Typical copy-paste slips are forgiven: spaces, quotes around the value, or the "psql '...'" command Neon shows
function cleanDatabaseUrl(v) {
  let s = String(v || '').trim().replace(/^psql\s+/i, '').trim().replace(/^['"`]+|['"`]+$/g, '').trim();
  const m = s.match(/postgres(?:ql)?:\/\/[^\s'"`]+/i);
  return m ? m[0] : s;
}
const DATABASE_URL = cleanDatabaseUrl(process.env.DATABASE_URL);
if (DATABASE_URL) {
  try { const u = new URL(DATABASE_URL); console.log(`Database target: host=${u.hostname} db=${decodeURIComponent(u.pathname.slice(1))} user=${decodeURIComponent(u.username)} (password hidden)`); }
  catch (e) { console.error('DATABASE_URL is not a valid address. It should look like postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require (if the password contains symbols such as @ # / % ? it must be URL-encoded).'); dbHint = 'DATABASE_URL on Render is not a valid connection string. Copy it again from Neon (Connect button) and paste only the postgresql://... part.'; }
}
const pool = DATABASE_URL
  ? new Pool({
      connectionString: DATABASE_URL,
      ssl: process.env.DB_SSL_STRICT === 'false' ? { rejectUnauthorized: false } : true,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000 // do not wait forever while Neon wakes up
    })
  : null;
// Neon closes idle connections; without this handler that event can crash the whole server
if (pool) pool.on('error', err => console.error('Idle database connection error (ignored):', err.message));

// Customer Master, quotation records, email sending and the activity log live in their own tables (crm_*) and their own
// file (crm.js). They never touch app_kv_store, so the existing save/sync code above and below is unchanged.
// Sign-in tickets. SESSION_SECRET is optional: without it the secret is derived from the database address (which is secret and
// stays the same across restarts), so nobody has to set anything. Changing the secret simply asks everybody to sign in again.
const SESSION_SECRET = (process.env.SESSION_SECRET || '').trim()
  || (DATABASE_URL || SITE_PASSWORD ? crypto.createHash('sha256').update('refinecalc-session|' + (DATABASE_URL || SITE_PASSWORD)).digest('hex') : crypto.randomBytes(32).toString('hex'));
const auth = authLib.makeAuth({ secret: SESSION_SECRET });
// who is calling? null when the ticket is missing, forged, expired, or the account was removed / switched off
const meOf = req => authLib.identify(auth, req.headers['x-session-token'], memoryStore.users);

// Settings -> Email & Images (Admin only): the company's sending Gmail (address + Google App Password) and Cloudinary
// account. Stored in the database under 'mailConfig', with the App Password and the Cloudinary secret encrypted
// (AES-256-GCM, key derived from SESSION_SECRET). It is never part of /api/storage, and no browser ever receives a secret:
// the screen only learns which fields are saved. Used for invite / password emails, emailed quotations and quotation images.
// Without it the server's GMAIL_* / EMAIL_* / CLOUDINARY_* environment variables are used, as before.
const integrationsLib = require('./integrations');
const mailCreds = () => integrationsLib.creds(memoryStore.mailConfig, SESSION_SECRET);

const crmLib = require('./crm');
// Email signatures (Settings -> My email signature). Stored under the key 'signatures' ({ default, byUser: { <id>: sig } }),
// never part of /api/storage: each person reads and saves only their own through /api/me/signature.
const sigLib = require('./signature');
let publicBase = (process.env.PUBLIC_URL || '').trim().replace(/\/+$/, ''); // learnt from the first request when not set
const brandLogo = () => {
  const m = /^data:(image\/(?:png|jpeg|jpg|gif|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(String(((memoryStore.brand_settings || {}).logoDataUrl) || ''));
  if (m) return { type: m[1], buf: Buffer.from(m[2].replace(/\s+/g, ''), 'base64') };
  // No logo saved in Logo & brand yet: the page's built-in Goverdhan logo (shipped as brand-logo-default.png)
  try { return { type: 'image/png', buf: fs.readFileSync(path.join(__dirname, 'brand-logo-default.png')) }; } catch (_) { return null; }
};
const logoUrl = () => {
  const l = brandLogo(); if (!l || !publicBase) return '';
  return `${publicBase}/brand-logo?v=${crypto.createHash('sha256').update(l.buf).digest('hex').slice(0, 10)}`;
};
const userById = id => (Array.isArray(memoryStore.users) ? memoryStore.users : []).find(u => u && String(u.id) === String(id));
function getSignature(userId) {
  const sig = sigLib.effectiveSig(memoryStore.signatures, userById(userId) || { id: userId });
  if (!sig) return null;
  return { sig, html: sigLib.sigHtml(sig, { logoUrl: logoUrl() }), text: sigLib.sigText(sig) };
}
const crm = crmLib.createCrm({ pool, siteProtected: !!SITE_PASSWORD, authenticate: meOf, getUsers: () => memoryStore.users, getIntegrations: () => mailCreds(), getSignature });
// CRM: Leads -> Quotation -> Won/Lost -> Purchase order -> Delivery (see crmflow.js and the CRM SOP)
const crmFlow = require('./crmflow').createCrmFlow({ pool, authenticate: meOf, getUsers: () => memoryStore.users,
  sendNotice: o => crmLib.sendPlainNotice({ ...o, credentials: mailCreds() }), publicUrl: () => publicBase });
let crmFlowTimer = null;
function startCrmFlow() {
  if (!pool) return;
  crmFlow.init().then(() => {
    if (!crmFlowTimer) { crmFlowTimer = setInterval(() => crmFlow.tick(), 15 * 60000); if (crmFlowTimer.unref) crmFlowTimer.unref(); setTimeout(() => crmFlow.tick(), 60000).unref(); }
  }).catch(err => {
    console.error('CRM lead module setup failed, retrying in 15 seconds:', err.message);
    setTimeout(startCrmFlow, 15000);
  });
}
let crmInitTimer = null;
function startCrm() {
  if (!pool) return;
  crm.init().then(() => startCrmFlow()).catch(err => {
    // a problem here must never take the rest of the app down: the quote desk keeps working, this module retries
    console.error('Customer module setup failed, retrying in 15 seconds:', err.message);
    clearTimeout(crmInitTimer);
    crmInitTimer = setTimeout(startCrm, 15000);
  });
}
process.on('unhandledRejection', err => console.error('Unhandled rejection (ignored):', err && err.message ? err.message : err));

// While the database is still waking up (or unreachable), the API answers 503 instead of an empty store,
// so no browser can mistake "not loaded yet" for "empty" and re-seed over real data.
function requireDb(req, res, next) {
  if (pool && !dbReady) return res.status(503).json({ error: 'Database not ready, please retry', dbReady: false });
  next();
}

// [SECURITY] Nobody who is not signed in receives app data. An anonymous visitor may only send a sign-up request or a
// password-reset request, which is a write to the 'users' key and (see resolveWrite) can add nothing but a pending account.
function requireUser(req, res, next) {
  const me = meOf(req);
  if (!me) return res.status(401).json({ success: false, code: 'auth_required', error: 'Please sign in to continue.' });
  req.me = me;
  next();
}

// Saves are queued one after another so memory and the database always see the same order
let writeChain = Promise.resolve();
function serialize(fn) {
  const run = writeChain.then(fn, fn);
  writeChain = run.catch(() => {});
  return run;
}

const UPSERT_SQL = `INSERT INTO app_kv_store (key, value, updated_at)
             VALUES ($1, $2::jsonb, CURRENT_TIMESTAMP)
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`;
const UPSERT_META_SQL = `INSERT INTO app_kv_store (key, value, updated_at)
             VALUES ('_meta', $1::jsonb, CURRENT_TIMESTAMP)
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`;
// Writes the given [key, value] pairs plus _meta in one transaction. Throws if anything fails.
async function persistToDb(pairs, metaObj) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [k, v] of pairs) {
      await client.query(UPSERT_SQL, [k, JSON.stringify(v)]);
    }
    await client.query(UPSERT_META_SQL, [JSON.stringify(metaObj)]);
    await client.query('COMMIT');
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw e;
  } finally {
    client.release();
  }
}

// Non-destructive server-side user list merger so pending sign-ups & password resets are never clobbered by another browser's stale save
function mergeServerUsers(existingUsers, incomingUsers, authSettings) {
  if (!Array.isArray(incomingUsers)) return existingUsers || [];
  if (!Array.isArray(existingUsers) || !existingUsers.length) return incomingUsers;
  const deletedKeys = new Set(((authSettings && authSettings.deletedUserKeys) || []).map(k => String(k).toLowerCase()));
  const getKey = u => String((u && (u.email || u.username || u.id)) || '').trim().toLowerCase();
  // An account is the same account when its id matches, even if the Admin has just corrected its Gmail, username or name.
  // (Matching on the Gmail alone made a corrected address look like a brand-new person and brought the old, wrong one back.)
  const tokens = u => [u && u.id ? 'id:' + u.id : null, getKey(u) ? 'k:' + getKey(u) : null].filter(Boolean);
  const out = [];
  const at = new Map();
  const find = u => { for (const t of tokens(u)) if (at.has(t)) return at.get(t); return -1; };
  const put = (u, i) => tokens(u).forEach(t => at.set(t, i));

  const known = new Set(); existingUsers.forEach(o => tokens(o).forEach(t => known.add(t)));
  for (let u of incomingUsers) {
    if (!u || !tokens(u).length) continue;
    // A brand-new account arriving in a storage save gets no password: accounts are created with "Add a person"
    // (/api/auth/users/invite), which emails or shows a temporary password. This stops an old cached page (which added a
    // built-in "dmegepl / admin123" admin) or a tampered browser from planting a working login.
    if (!tokens(u).some(t => known.has(t)) && u.status !== 'pending' && (u.password || u.requestedNewPassword)) {
      const { password, requestedNewPassword, ...rest } = u; u = rest;
    }
    const i = find(u);
    if (i >= 0) { out[i] = u; put(u, i); } else { out.push(u); put(u, out.length - 1); }
  }
  for (const oldU of existingUsers) {
    const k = getKey(oldU);
    if (!k) continue;
    const i = find(oldU);
    if (i < 0) {
      // Preserve pending sign-up requests or active accounts that a stale client didn't know about yet
      if (!deletedKeys.has(k)) { out.push(oldU); put(oldU, out.length - 1); }
      continue;
    }
    const inc = out[i];
    // Passwords only change through the sign-in endpoints (/api/auth/...), never through a storage save. A stale or
    // tampered browser copy (the old page even added a built-in admin with a known password) can no longer replace one.
    for (const f of ['password', 'requestedNewPassword', 'sessionsValidAfter']) {
      if (oldU[f] !== undefined) inc[f] = oldU[f]; else delete inc[f];
    }
    const oldTs = Number(oldU.updatedAtMs) || 0;
    const incTs = Number(inc.updatedAtMs) || 0;
    if (oldTs > incTs) {
      out[i] = oldU; put(oldU, i);
    } else if (oldU.resetRequested && !inc.resetRequested && oldTs >= incTs) {
      inc.resetRequested = true;
      inc.resetRequestedAt = oldU.resetRequestedAt;
    }
  }
  return out;
}

// Connected Server-Sent Events (SSE) clients for instant multi-device push
const sseClients = new Set();
function broadcastSyncEvent(meta = {}) {
  const payload = `data: ${JSON.stringify({ type: 'sync', ts: Date.now(), ...meta })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch (e) {
      sseClients.delete(client);
    }
  }
}

// Auto-initialize tables and hydrate memoryStore from Neon PostgreSQL on startup
async function initDatabase() {
  if (!pool) {
    console.warn('No DATABASE_URL configured; using in-memory multi-device store.');
    return;
  }
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_kv_store (
        key VARCHAR(128) PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS app_storage (
        key VARCHAR(128) PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);
    const result = await pool.query('SELECT key, value, EXTRACT(EPOCH FROM updated_at) * 1000 AS updated_ms FROM app_kv_store');
    result.rows.forEach(r => {
      memoryStore[r.key] = r.value;
      const ms = Number(r.updated_ms) || 0;
      if (ms > latestServerMs) latestServerMs = ms;
    });
    // If app_kv_store was empty, check legacy app_storage table
    if (result.rows.length === 0) {
      const legacy = await pool.query('SELECT key, value FROM app_storage');
      for (const r of legacy.rows) {
        memoryStore[r.key] = r.value;
        await pool.query(
          `INSERT INTO app_kv_store (key, value, updated_at)
           VALUES ($1, $2::jsonb, CURRENT_TIMESTAMP)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
          [r.key, JSON.stringify(r.value ?? null)]
        );
      }
    }
    dbReady = true;
    dbHint = '';
    console.log('Neon PostgreSQL hydrated and ready. Keys loaded:', Object.keys(memoryStore).length);
    startCrm();
  } catch (err) {
    // The API answers 503 until this succeeds (see requireDb), so keep trying instead of serving an empty store
    dbHint = describeDbProblem(err);
    console.error('Database initialization failed, retrying in 5 seconds:', err.message);
    setTimeout(initDatabase, 5000);
  }
}
initDatabase();

// Health check (kept short: it is public even when SITE_PASSWORD is set, and the only route that is).
// It reports "degraded" with a 503 while the database is unreachable, so a monitor or load balancer cannot mistake a
// server that cannot save anything for a healthy one. Without a database the app runs in memory, which is healthy.
app.get(['/health', '/api/health'], (req, res) => {
  const ready = dbReady || !pool;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ok' : 'degraded',
    service: 'RefineCalc Quote Desk',
    dbReady: !!dbReady,
    ...(ready ? {} : { dbHint: dbHint || 'The database is still connecting.' })
  });
});

// Real-Time Server-Sent Events (SSE) stream so all open devices update within milliseconds of any save
const MAX_SSE_CLIENTS = 200;
app.get('/api/events', (req, res) => {
  if (sseClients.size >= MAX_SSE_CLIENTS) return res.status(503).json({ error: 'Too many live connections' });
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now(), stateRev: memoryStore._meta?.stateRev || latestServerMs })}\n\n`);
  sseClients.add(res);
  const keepAlive = setInterval(() => {
    try { res.write(': keep-alive\n\n'); } catch (e) { clearInterval(keepAlive); sseClients.delete(res); }
  }, 20000);
  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

// What a save may change depends on who is saving (rules in auth.js). Signed-in admins can do everything they could before.
// Everybody else can still send a sign-up or a password-reset request, and can save/delete THEIR OWN quotes and quote log
// entries, but cannot change accounts, roles, passwords or other people's quotes. SKIP = nothing to store.
const SKIP = Symbol('skip');
const MASTER_DATA_KEYS = new Set(['catalog', 'routes', 'transporters', 'settings', 'template', 'cycles', 'mlMappings']);
function resolveWrite(key, value, me, authSettingsForMerge) {
  const admin = !!(me && me.isAdmin);
  if (key === 'workspaceState') return me ? authLib.withDraft(memoryStore.workspaceState, me, value ?? null) : SKIP; // the calculator draft is private to each person
  if (key === 'users') {
    // Every password and pending reset in the list is stored as a salted hash, whichever path it came in through
    if (admin) return authLib.hashUserSecrets(mergeServerUsers(memoryStore.users, value, authSettingsForMerge));
    const merged = authLib.restrictedUsersMerge(memoryStore.users, value);
    return JSON.stringify(merged) === JSON.stringify(memoryStore.users) ? SKIP : authLib.hashUserSecrets(merged);
  }
  if (admin) return value ?? null;
  // A user the Admin has given "edit master files" may change prices, refineries, transport rates and the quotation setup.
  // Accounts, passwords, roles, sign-in settings and branding stay with the Admin only (handled above and below).
  if (me && me.canEditMaster && MASTER_DATA_KEYS.has(key)) return value ?? null;
  if (key === 'authSettings') return (!Array.isArray(memoryStore.users) || !memoryStore.users.length) ? (value ?? null) : SKIP; // only while the database is brand new
  if (key === 'quotes' || key === 'quoteLogs') {
    if (!me || !me.canQuote) return SKIP; // a view-only account cannot save quotations
    const own = key === 'quotes' ? authLib.ownsQuote : authLib.ownsLog;
    return authLib.mergeOwnEntries(memoryStore[key], value, me, own, key === 'quotes' ? 'createdAt' : 'ts', key === 'quotes' ? 5000 : 3000);
  }
  // A sales user may create quotations, so the quote counter is theirs too (a whole number only, never a jump backwards)
  if (key === 'quoteSeq' && me && me.canQuote) {
    // The app stores one counter per financial year, e.g. { "26-27": 12 }; each counter only moves forward
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const cur = (memoryStore.quoteSeq && typeof memoryStore.quoteSeq === 'object') ? memoryStore.quoteSeq : {};
      const out = { ...cur };
      for (const k of Object.keys(value)) {
        const n = Math.floor(Number(value[k]));
        if (/^\d{2}-\d{2}$/.test(k) && Number.isFinite(n) && n > 0) out[k] = Math.max(n, Math.floor(Number(cur[k])) || 0);
      }
      return out;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return SKIP;
    // The counter only moves forward, so two people quoting at once can never reuse a quotation number
    return Math.max(Math.floor(n), Number(memoryStore.quoteSeq) || 0);
  }
  // Everything else is master data (prices, refineries, settings, branding) and belongs to the Admin only
  return SKIP;
}

// 1. Unified Multi-Device Storage Sync GET (merges Neon PostgreSQL + instant memoryStore)
app.get('/api/storage', requireDb, requireUser, async (req, res) => {
  try {
    if (pool) {
      // Runs in the same queue as saves, so an old database read can never overwrite a save that just finished
      await serialize(async () => {
        try {
          const result = await pool.query('SELECT key, value, EXTRACT(EPOCH FROM updated_at) * 1000 AS updated_ms FROM app_kv_store');
          result.rows.forEach(r => {
            memoryStore[r.key] = r.value;
            const ms = Number(r.updated_ms) || 0;
            if (ms > latestServerMs) latestServerMs = ms;
          });
        } catch (dbErr) {
          console.warn('GET /api/storage DB read warning (serving from memoryStore):', dbErr.message);
        }
      });
    }
    // Everybody gets the shared price data; passwords and other people's quotes are only sent to the people they belong to
    res.json({ synced: true, latestMs: Math.round(latestServerMs), data: authLib.scopeStore(memoryStore, meOf(req)) });
  } catch (err) {
    console.error('Error in GET /api/storage:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// 2. Unified Multi-Device Storage Sync POST (single key auto-save)
// The database is written FIRST. Memory and the other devices are only updated after Neon confirms the save.
// If Neon fails, the page gets an error (so it can warn the user and retry) instead of a false "success".
app.post('/api/storage/:key', requireDb, async (req, res) => {
  try {
    const { key } = req.params;
    if (!isValidKey(key)) return res.status(400).json({ error: 'Unknown storage key' });
    const body = req.body || {};
    // A request with no "value" at all used to silently overwrite the key with null; refuse it instead
    if (!Object.prototype.hasOwnProperty.call(body, 'value')) return res.status(400).json({ error: 'value is required' });
    const { value, stateRev } = body;
    const rev = safeRev(stateRev);
    const metaObj = { stateRev: rev, updatedAt: new Date().toISOString(), lastKey: key };

    const me = meOf(req);
    // Signing up and asking for a password reset are the only things a visitor may send before signing in
    if (!me && key !== 'users') return res.status(401).json({ success: false, code: 'auth_required', error: 'Please sign in to save.' });
    const usersBefore = memoryStore.users;
    await serialize(async () => {
      // Non-destructive merge for users, then persist, then update memory
      const finalValue = resolveWrite(key, value, me, memoryStore.authSettings);
      if (finalValue === SKIP) return; // nothing this caller may change: answer "saved" without touching the stored copy
      if (pool) await persistToDb([[key, finalValue]], metaObj);
      memoryStore[key] = finalValue;
      memoryStore._meta = metaObj;
      latestServerMs = Math.max(latestServerMs, rev, Date.now());
    });

    // Broadcast to all connected devices only after the save is safe
    broadcastSyncEvent({ key, stateRev: rev });
    if (key === 'users' && me && me.isAdmin && memoryStore.users !== usersBefore) notifyApprovals(usersBefore, memoryStore.users, req, me.id);

    res.json({ success: true, key, stateRev: rev });
  } catch (err) {
    console.error('Error in POST /api/storage/:key:', err.message);
    res.status(500).json({ success: false, error: 'Save failed, please retry' });
  }
});

// 3. Bulk Multi-Device Storage Sync POST (atomic full-state auto-save)
// "replaceAll" (delete everything first) is no longer honoured: it was the one-request way to wipe the database,
// and writing every key in "entries" gives the same result for the data the page actually uses.
app.post('/api/storage', requireDb, async (req, res) => {
  try {
    const { entries, stateRev } = req.body || {};
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
      return res.status(400).json({ error: 'entries object is required' });
    }
    const keys = Object.keys(entries);
    if (!keys.length || keys.some(k => !isValidKey(k))) {
      return res.status(400).json({ error: 'Unknown storage key' });
    }
    const rev = safeRev(stateRev);
    const metaObj = { stateRev: rev, updatedAt: new Date().toISOString(), lastKey: 'bulk' };

    const me = meOf(req);
    if (!me && keys.some(k => k !== 'users')) return res.status(401).json({ success: false, code: 'auth_required', error: 'Please sign in to save.' });
    const usersBefore = memoryStore.users;
    await serialize(async () => {
      // Preserve pending sign-up requests in users
      const prevAuthSettings = entries.authSettings || memoryStore.authSettings;
      const finalPairs = keys.map(k => [k, resolveWrite(k, entries[k], me, prevAuthSettings)]).filter(([, v]) => v !== SKIP);
      if (!finalPairs.length) return;
      if (pool) await persistToDb(finalPairs, metaObj);
      for (const [k, v] of finalPairs) memoryStore[k] = v;
      memoryStore._meta = metaObj;
      latestServerMs = Math.max(latestServerMs, rev, Date.now());
    });

    broadcastSyncEvent({ key: 'bulk', stateRev: rev });
    if (me && me.isAdmin && keys.includes('users') && memoryStore.users !== usersBefore) notifyApprovals(usersBefore, memoryStore.users, req, me.id);

    res.json({ success: true, count: keys.length, stateRev: rev });
  } catch (err) {
    console.error('Error in bulk POST /api/storage:', err.message);
    res.status(500).json({ success: false, error: 'Save failed, please retry' });
  }
});

// 4. User & Admin Authentication Endpoint
// (The page does not call this yet. It is hardened for when it does: no empty logins, no pending/rejected
// accounts, constant-time password compare, and a lock-out after 10 wrong tries in 15 minutes per address.)
const loginFailures = new Map(); // ip -> { n, first, until }
app.post('/api/auth/login', requireDb, async (req, res) => {
  try {
    const ip = req.ip || 'unknown';
    const rec = loginFailures.get(ip);
    if (rec && rec.until > Date.now()) {
      return res.status(429).json({ success: false, error: 'Too many attempts. Please try again later.' });
    }
    const body = req.body || {};
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    let users = memoryStore.users;
    if (!Array.isArray(users) && pool) {
      const result = await pool.query("SELECT value FROM app_kv_store WHERE key = 'users'");
      users = result.rows[0]?.value || [];
    }
    const candidate = (!username || !password) ? null : (users || []).find(u =>
      u.active !== false &&
      u.status !== 'pending' && u.status !== 'rejected' &&
      String(u.password || '') !== '' &&
      (String(u.username || '').toLowerCase() === username ||
       String(u.email || '').toLowerCase() === username)
    );
    // The stored value is a salted hash (or an older plain password, which verifyPassword still accepts)
    const found = candidate && authLib.verifyPassword(candidate.password, password) ? candidate : null;
    if (!found && username && password) {
      // the right password for a sign-up that is still waiting: say so (only someone who knows the password learns it)
      const waiting = (users || []).find(u => u.status === 'pending' && String(u.password || '') !== '' &&
        (String(u.username || '').toLowerCase() === username || String(u.email || '').toLowerCase() === username));
      if (waiting && authLib.verifyPassword(waiting.password, password)) return res.status(403).json({ success: false, status: 'pending', code: 'pending', error: 'Your account is waiting for the Admin to approve it. You get an email as soon as it is approved.' });
    }
    if (!found) {
      const now = Date.now();
      const r = rec && now - rec.first < 15 * 60 * 1000 ? rec : { n: 0, first: now, until: 0 };
      r.n += 1;
      if (r.n >= 10) r.until = now + 15 * 60 * 1000;
      pruneMap(loginFailures);
      loginFailures.set(ip, r);
      return res.status(401).json({ success: false, error: 'Invalid username or password' });
    }
    loginFailures.delete(ip);
    // An account created before passwords were hashed is upgraded here, on its first successful sign-in: the typed
    // password is replaced by its salted hash, so the plain value is never stored again. Nothing changes for the person.
    if (!authLib.isPasswordHash(found.password)) {
      try {
        if (!Array.isArray(memoryStore.users)) memoryStore.users = users || [];
        await serialize(async () => {
          const list = memoryStore.users.map(u => (u && String(u.id) === String(found.id)) ? { ...u, password: authLib.hashPassword(password) } : u);
          const metaObj = { stateRev: Date.now(), updatedAt: new Date().toISOString(), lastKey: 'users' };
          if (pool) await persistToDb([['users', list]], metaObj);
          memoryStore.users = list;
          memoryStore._meta = metaObj;
          latestServerMs = Math.max(latestServerMs, Date.now());
        });
        broadcastSyncEvent({ key: 'users' });
      } catch (e) {
        console.error('Could not upgrade the stored password to a hash:', e.message);
      }
    }
    const { password: _, requestedNewPassword: __, ...safeUser } = found;
    // the token is the person's proof of identity for every later request (see auth.js)
    res.json({ success: true, user: safeUser, token: auth.sign(found.id) });
  } catch (err) {
    console.error('Error in POST /api/auth/login:', err.message);
    res.status(500).json({ success: false, error: 'Server error' });
  }
});

// Is my sign-in ticket still good? (the page asks once after it opens)
const serverEmailReady = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) || ['brevo', 'resend'].includes((process.env.EMAIL_PROVIDER || '').toLowerCase());
const serverImagesReady = () => !!(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
const requireAdmin = (req, res, next) => {
  const me = meOf(req);
  if (!me) return res.status(401).json({ success: false, code: 'auth_required', error: 'Please sign in to continue.' });
  if (!me.isAdmin) return res.status(403).json({ success: false, error: 'Only an Admin can see or change the email and image setup.' });
  req.me = me; next();
};
const maskTail = v => { const t = String(v || ''); return t ? '•'.repeat(Math.max(4, t.length - 4)) + t.slice(-4) : ''; };
const mailSettingsView = () => ({
  success: true,
  settings: (v => ({ ...v, cloudinaryApiKey: maskTail(v.cloudinaryApiKey) }))(integrationsLib.publicView(memoryStore.mailConfig)),
  server: { email: serverEmailReady(), images: serverImagesReady() }
});
app.get('/api/admin/mail-settings', requireDb, requireAdmin, (req, res) => res.json(mailSettingsView()));
// Admin only: which Neon database this server writes to, and the tables in it with their row counts, so it can be compared
// with what the Neon console shows (a different project, branch or database name there shows "no tables").
app.get('/api/admin/db-info', requireDb, requireAdmin, async (req, res) => {
  try {
    const u = new URL(DATABASE_URL);
    const t = await pool.query(`SELECT table_schema, table_name FROM information_schema.tables
      WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY table_schema, table_name`);
    const tables = [];
    for (const r of t.rows) {
      const q = `SELECT COUNT(*)::int AS n FROM "${String(r.table_schema).replace(/"/g, '""')}"."${String(r.table_name).replace(/"/g, '""')}"`;
      const n = (await pool.query(q)).rows[0].n;
      tables.push({ schema: r.table_schema, name: r.table_name, rows: n });
    }
    const keys = (await pool.query('SELECT key, pg_column_size(value)::int AS bytes, updated_at FROM app_kv_store ORDER BY key')).rows;
    const branch = (/^ep-[a-z0-9-]+/.exec(u.hostname) || [''])[0];
    res.json({ success: true, host: u.hostname, endpoint: branch, database: decodeURIComponent(u.pathname.slice(1)), user: decodeURIComponent(u.username), tables, keys });
  } catch (e) { res.status(500).json({ success: false, error: 'Could not read the database: ' + (e.message || e) }); }
});
app.post('/api/admin/mail-settings', requireDb, requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const typedGmail = String(body.gmailUser || '').trim().toLowerCase();
    if (body.clear !== true && typedGmail && !integrationsLib.isEmail(typedGmail)) {
      return res.status(400).json({ success: false, error: 'That Gmail address does not look right. Check it and try again.' });
    }
    const typedUrl = String(body.scriptUrl || '').trim();
    if (body.clear !== true && typedUrl && !integrationsLib.isScriptUrl(typedUrl)) {
      return res.status(400).json({ success: false, error: 'That Google Script address does not look right. Copy the "Web app" URL from Deploy → Manage deployments; it starts with https://script.google.com/ and ends with /exec.' });
    }
    await serialize(async () => {
      let rec = null;
      if (body.clear !== true) {
        // The API key is shown masked: an empty or masked value keeps the saved key
        const key = String(body.cloudinaryApiKey || '').trim();
        const input = { ...body, cloudinaryApiKey: (!key || key.includes('•')) ? ((memoryStore.mailConfig || {}).cloudinaryApiKey || '') : key };
        rec = integrationsLib.fromInput(input, memoryStore.mailConfig, SESSION_SECRET);
        rec.updatedBy = req.me.name;
        if (integrationsLib.isEmpty(rec)) rec = null;
      }
      const metaObj = { stateRev: Date.now(), updatedAt: new Date().toISOString(), lastKey: 'mailConfig' };
      if (pool) {
        if (rec) await persistToDb([['mailConfig', rec]], metaObj);
        else await pool.query("DELETE FROM app_kv_store WHERE key = 'mailConfig'");
      }
      if (rec) memoryStore.mailConfig = rec; else delete memoryStore.mailConfig;
    });
    res.json(mailSettingsView());
  } catch (err) {
    console.error('Error in POST /api/admin/mail-settings:', err.message);
    res.status(500).json({ success: false, error: 'Could not save the email setup. Please retry.' });
  }
});
app.post('/api/admin/mail-settings/test', requireDb, requireAdmin, async (req, res) => {
  const rec = (Array.isArray(memoryStore.users) ? memoryStore.users : []).find(u => u && String(u.id) === req.me.id) || {};
  const to = String(rec.email || '').trim();
  if (!integrationsLib.isEmail(to)) return res.status(400).json({ success: false, error: 'Your account has no valid Gmail address to send the test to.' });
  const r = await crmLib.sendTestEmail({ toEmail: to, toName: req.me.name, companyName: (memoryStore.settings || {}).companyName, credentials: mailCreds(), signature: getSignature(req.me.id) });
  res.status(r.ok ? 200 : 502).json({ success: !!r.ok, sentTo: to, from: r.from || '', error: r.error || '' });
});

app.get('/api/auth/me', requireDb, (req, res) => {
  const me = meOf(req);
  if (!me) return res.status(401).json({ success: false, code: 'auth_required', error: 'Please sign in again.' });
  // `profile` is the saved account without its password, so the page can pick up where it was after a reload
  const rec = (memoryStore.users || []).find(u => u && String(u.id) === me.id);
  res.json({ success: true, user: me, profile: rec ? authLib.stripSecrets(rec) : null });
});

// An Admin invites a team member by Gmail. The password is generated here, once: its salted hash is stored in Neon and the
// password itself is emailed to the person. Re-inviting an existing account never replaces the password it already has, so
// a deploy or any other change to the app cannot make anybody set a new password again.
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const generatedPassword = () => Array.from(crypto.randomBytes(10), b => PASSWORD_ALPHABET[b % PASSWORD_ALPHABET.length]).join('');
const looksLikeEmail = v => /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]{2,}$/.test(String(v || ''));

app.post('/api/auth/users/invite', requireDb, async (req, res) => {
  try {
    const me = meOf(req);
    if (!me || !me.isAdmin) return res.status(403).json({ success: false, error: 'Only an Admin can add team accounts.' });
    const body = req.body || {};
    const email = String(body.email || '').trim().toLowerCase().slice(0, 200);
    const name = String(body.name || '').trim().slice(0, 120);
    const role = body.role === 'admin' ? 'admin' : (body.role === 'viewer' ? 'viewer' : 'user');
    if (!name) return res.status(400).json({ success: false, error: 'Please enter the full name.' });
    if (!looksLikeEmail(email)) return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
    // Optional temporary password typed (or generated on screen) by the Admin. Empty = the server makes one.
    const typedTemp = String(body.tempPassword || '').trim().slice(0, 200);
    if (typedTemp && typedTemp.length < 6) return res.status(400).json({ success: false, error: 'The temporary password must be at least 6 characters.' });

    let generated = ''; // the plain password exists only while this request sends it by email
    let saved = null, before = null;
    await serialize(async () => {
      const list = Array.isArray(memoryStore.users) ? memoryStore.users.map(u => ({ ...u })) : [];
      before = memoryStore.users;
      const now = Date.now();
      let u = list.find(x => String(x.email || '').toLowerCase() === email || String(x.username || '').toLowerCase() === email);
      if (!u) {
        u = { id: 'u_' + crypto.randomUUID(), username: email.split('@')[0], email, name, role, canEditMaster: role === 'admin' ? true : (body.canEditMaster === undefined ? role !== 'viewer' : !!body.canEditMaster), canQuote: true, active: true, status: 'approved', createdAt: new Date().toISOString(), updatedAtMs: now };
        list.push(u);
      } else {
        u.name = name; u.email = email; u.role = role;
        u.canEditMaster = role === 'admin' ? true : (body.canEditMaster === undefined ? u.canEditMaster !== false : !!body.canEditMaster);
        u.canQuote = role === 'admin' ? true : (body.canQuote === undefined ? u.canQuote !== false : !!body.canQuote);
        u.active = true; u.status = 'approved'; u.updatedAtMs = now;
        delete u.resetRequested; delete u.requestedNewPassword; delete u.resetRequestedAt;
      }
      // A password is generated only when the account has none yet. An existing one is never replaced here.
      if (!u.password) { generated = typedTemp || generatedPassword(); u.password = authLib.hashPassword(generated); }
      const metaObj = { stateRev: Date.now(), updatedAt: new Date().toISOString(), lastKey: 'users' };
      if (pool) await persistToDb([['users', list]], metaObj);
      memoryStore.users = list; memoryStore._meta = metaObj;
      latestServerMs = Math.max(latestServerMs, Date.now());
      saved = u;
    });
    broadcastSyncEvent({ key: 'users' });

    let emailed = false, emailError = '';
    if (!generated) notifyApprovals(before, memoryStore.users, req, me.id); // an approved sign-up keeps the password the person chose
    if (generated) {
      const settings = memoryStore.settings || {};
      const r = await crmLib.sendAccountEmail({
        toEmail: email, toName: name, companyName: settings.companyName,
        loginUrl: `${req.protocol}://${req.get('host')}/`, username: saved.username, password: generated,
        credentials: mailCreds(), // Settings -> Email & Images, when the Admin has saved it
        signature: getSignature(me.id)
      });
      emailed = !!r.ok; emailError = r.error || '';
    }
    const { password: _p, requestedNewPassword: _r, ...safe } = saved;
    // When the email could not go out, the Admin gets the temporary password once, to hand over another way.
    // It is never stored in plain text and is not sent again.
    res.json({ success: true, passwordCreated: !!generated, passwordEmailed: emailed, emailError, user: safe, ...(generated && !emailed ? { tempPassword: generated } : {}) });
  } catch (err) {
    console.error('Error in POST /api/auth/users/invite:', err.message);
    res.status(500).json({ success: false, error: 'Server error, please retry.' });
  }
});

// Anybody who is signed in can change their OWN password. They must type the current one first, so a borrowed, unlocked screen
// cannot be used to take over the account. Only the salted hash is stored; the sign-in ticket stays valid (nobody is signed out).
const pwChangeFailures = new Map(); // user id -> { n, first, until }
app.post('/api/auth/password/change', requireDb, async (req, res) => {
  try {
    const me = meOf(req);
    if (!me) return res.status(401).json({ success: false, error: 'Please sign in again.' });
    const rec = pwChangeFailures.get(me.id);
    if (rec && rec.until > Date.now()) return res.status(429).json({ success: false, error: 'Too many wrong passwords. Please try again in a few minutes.' });
    const cur = String((req.body || {}).currentPassword || '');
    const next = String((req.body || {}).newPassword || '').trim();
    if (next.length < 4) return res.status(400).json({ success: false, error: 'New password must be at least 4 characters.' });
    if (next === cur) return res.status(400).json({ success: false, error: 'Choose a password different from the current one.' });
    let result = 'missing';
    await serialize(async () => {
      const list = Array.isArray(memoryStore.users) ? memoryStore.users.map(u => ({ ...u })) : [];
      const u = list.find(x => x && String(x.id) === String(me.id));
      if (!u) return;
      if (!authLib.verifyPassword(u.password, cur)) { result = 'wrong'; return; }
      u.password = authLib.hashPassword(next);
      u.updatedAtMs = Date.now(); u.sessionsValidAfter = u.updatedAtMs;
      delete u.resetRequested; delete u.requestedNewPassword; delete u.resetRequestedAt;
      const metaObj = { stateRev: Date.now(), updatedAt: new Date().toISOString(), lastKey: 'users' };
      if (pool) await persistToDb([['users', list]], metaObj);
      memoryStore.users = list; memoryStore._meta = metaObj;
      latestServerMs = Math.max(latestServerMs, Date.now());
      result = 'ok';
    });
    if (result === 'wrong') {
      const now = Date.now();
      const r = rec && now - rec.first < 15 * 60 * 1000 ? rec : { n: 0, first: now, until: 0 };
      r.n += 1; if (r.n >= 8) r.until = now + 15 * 60 * 1000;
      pruneMap(pwChangeFailures); pwChangeFailures.set(me.id, r);
      return res.status(401).json({ success: false, error: 'The current password is not correct.' });
    }
    if (result !== 'ok') return res.status(404).json({ success: false, error: 'Your account was not found. Please sign in again.' });
    pwChangeFailures.delete(me.id);
    broadcastSyncEvent({ key: 'users' });
    // every other device signed in as this person is signed out; this one carries on with a fresh ticket
    res.json({ success: true, token: auth.sign(me.id) });
  } catch (err) {
    console.error('Error in POST /api/auth/password/change:', err.message);
    res.status(500).json({ success: false, error: 'Server error, please retry.' });
  }
});

// An Admin sets a new password for any account, their own included. The Admin either types the password or leaves it empty,
// in which case one is generated and emailed to the account's Gmail. Only the salted hash is stored, exactly as on invite.
// Sign-in tickets are not touched, so nobody (the Admin included) is signed out by this.
app.post('/api/auth/users/password', requireDb, async (req, res) => {
  try {
    const me = meOf(req);
    if (!me || !me.isAdmin) return res.status(403).json({ success: false, error: 'Only an Admin can change passwords.' });
    const body = req.body || {};
    const id = String(body.userId || '').trim();
    const ident = String(body.identifier || '').trim().toLowerCase();
    const typed = String(body.password || '').trim();
    if (!id && !ident) return res.status(400).json({ success: false, error: 'Choose the account first.' });
    if (typed && typed.length < 4) return res.status(400).json({ success: false, error: 'New password must be at least 4 characters.' });

    let saved = null;
    let generated = ''; // the plain password exists only while this request sends it by email
    await serialize(async () => {
      const list = Array.isArray(memoryStore.users) ? memoryStore.users.map(u => ({ ...u })) : [];
      const u = list.find(x => x && (String(x.id) === id || (ident && (String(x.email || '').toLowerCase() === ident || String(x.username || '').toLowerCase() === ident))));
      if (!u) return;
      generated = typed ? '' : generatedPassword();
      u.password = authLib.hashPassword(typed || generated);
      u.active = true; u.status = 'approved'; u.updatedAtMs = Date.now(); u.sessionsValidAfter = u.updatedAtMs;
      delete u.resetRequested; delete u.requestedNewPassword; delete u.resetRequestedAt;
      const metaObj = { stateRev: Date.now(), updatedAt: new Date().toISOString(), lastKey: 'users' };
      if (pool) await persistToDb([['users', list]], metaObj);
      memoryStore.users = list; memoryStore._meta = metaObj;
      latestServerMs = Math.max(latestServerMs, Date.now());
      saved = u;
    });
    if (!saved) return res.status(404).json({ success: false, error: 'That account no longer exists. Refresh the list and retry.' });
    broadcastSyncEvent({ key: 'users' });

    let emailed = false, emailError = '';
    if (generated) {
      const settings = memoryStore.settings || {};
      const r = await crmLib.sendAccountEmail({
        toEmail: saved.email, toName: saved.name, companyName: settings.companyName,
        loginUrl: `${req.protocol}://${req.get('host')}/`, username: saved.username || saved.email, password: generated,
        credentials: mailCreds(), // Settings -> Email & Images, when the Admin has saved it
        signature: getSignature(me.id)
      });
      emailed = !!r.ok; emailError = r.error || '';
    }
    const { password: _p, requestedNewPassword: _r, ...safe } = saved;
    res.json({ success: true, generated: !!generated, passwordEmailed: emailed, emailError, user: safe, ...(generated && !emailed ? { tempPassword: generated } : {}), ...(String(saved.id) === me.id ? { token: auth.sign(me.id) } : {}) });
  } catch (err) {
    console.error('Error in POST /api/auth/users/password:', err.message);
    res.status(500).json({ success: false, error: 'Server error, please retry.' });
  }
});

// Forgot password with the Master Recovery Key. The key is checked here on the server (it used to be checked inside the page,
// where anybody could read it). RECOVERY_PIN in Render > Environment replaces the built-in keys. A wrong key is answered with
// 403 bad_pin so the page can fall back to "ask the Admin to approve the new password", exactly as before.
const recoverFailures = new Map(); // ip -> { n, first, until }
app.post('/api/auth/recover', requireDb, async (req, res) => {
  try {
    const ip = req.ip || 'unknown';
    const rec = recoverFailures.get(ip);
    if (rec && rec.until > Date.now()) return res.status(429).json({ success: false, error: 'Too many attempts. Please try again later.' });
    const body = req.body || {};
    const ident = String(body.identifier || '').trim().toLowerCase();
    const newPassword = String(body.newPassword || '').trim();
    if (!ident) return res.status(400).json({ success: false, error: 'Please enter your Gmail address or username.' });
    if (newPassword.length < 4) return res.status(400).json({ success: false, error: 'New password must be at least 4 characters.' });
    const okPin = authLib.pinMatches(body.pin, { envPin: process.env.RECOVERY_PIN, storedPin: memoryStore.authSettings && memoryStore.authSettings.recoveryPin });
    if (!okPin) {
      const now = Date.now();
      const r = rec && now - rec.first < 15 * 60 * 1000 ? rec : { n: 0, first: now, until: 0 };
      r.n += 1; if (r.n >= 10) r.until = now + 15 * 60 * 1000;
      pruneMap(recoverFailures);
      recoverFailures.set(ip, r);
      return res.status(403).json({ success: false, code: 'bad_pin', error: 'The recovery key is not correct.' });
    }
    let result = null;
    await serialize(async () => {
      const list = Array.isArray(memoryStore.users) ? memoryStore.users.map(u => ({ ...u })) : [];
      // Only an account that already exists can be reset. No account is ever created here: a recovery key must never be
      // a way to bring a new Admin account into being.
      const u = list.find(x => String(x.email || '').toLowerCase() === ident || String(x.username || '').toLowerCase() === ident);
      if (!u) { result = { status: 404, body: { success: false, error: "No account found with that Gmail/username. Use the 'Sign Up' tab to request a new account." } }; return; }
      u.password = authLib.hashPassword(newPassword); u.active = true; u.status = 'approved'; u.updatedAtMs = Date.now(); u.sessionsValidAfter = u.updatedAtMs;
      delete u.resetRequested; delete u.requestedNewPassword; delete u.resetRequestedAt;
      const metaObj = { stateRev: Date.now(), updatedAt: new Date().toISOString(), lastKey: 'users' };
      if (pool) await persistToDb([['users', list]], metaObj);
      memoryStore.users = list; memoryStore._meta = metaObj;
      latestServerMs = Math.max(latestServerMs, Date.now());
      const { password: _p, requestedNewPassword: _r, ...safe } = u;
      result = { status: 200, body: { success: true, user: safe, token: auth.sign(u.id) } };
    });
    if (result.status === 200) broadcastSyncEvent({ key: 'users' });
    res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Error in POST /api/auth/recover:', err.message);
    res.status(500).json({ success: false, error: 'Server error, please retry.' });
  }
});

// ---------- Self sign-up with an emailed code, and "forgot password" by emailed code ----------
// Codes are 6 digits, single use, valid 15 minutes, 5 tries. Only a keyed hash of a code is kept (in memory), never the code.
// The answers never say whether an account exists, so the forms cannot be used to find out who has an account.
const CODE_MINUTES = 15;
const signupCodes = new Map(); // email -> { hash, exp, tries, name, note, pwHash, first }
const resetCodes = new Map();  // user id -> { hash, exp, tries, first, sent: [times] }
const codeIpHits = new Map();  // ip -> { n, first, until }
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const codeHash = (purpose, who, code) => crypto.createHmac('sha256', SESSION_SECRET).update(`${purpose}|${who}|${code}`).digest('hex');
const isMail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 160;
function ipTooBusy(req, limit) {
  const ip = req.ip || 'unknown', now = Date.now();
  const r = codeIpHits.get(ip);
  const cur = r && now - r.first < 15 * 60 * 1000 ? r : { n: 0, first: now };
  cur.n += 1; pruneMap(codeIpHits); codeIpHits.set(ip, cur);
  return cur.n > limit;
}
function sendTimesOk(rec) { // at most one email a minute and five an hour for the same address / account
  const now = Date.now(); rec.sent = (rec.sent || []).filter(t => now - t < 60 * 60 * 1000);
  if (rec.sent.length && now - rec.sent[rec.sent.length - 1] < 60 * 1000) return false;
  if (rec.sent.length >= 5) return false;
  rec.sent.push(now); return true;
}
const companyNameNow = () => (memoryStore.settings || {}).companyName || (memoryStore.template || {}).companyName;
async function saveUsers(list) {
  const metaObj = { stateRev: Date.now(), updatedAt: new Date().toISOString(), lastKey: 'users' };
  if (pool) await persistToDb([['users', list]], metaObj);
  memoryStore.users = list; memoryStore._meta = metaObj;
  latestServerMs = Math.max(latestServerMs, Date.now());
}

app.post('/api/auth/signup/start', requireDb, async (req, res) => {
  try {
    if (ipTooBusy(req, 15)) return res.status(429).json({ success: false, error: 'Too many attempts. Please try again in 15 minutes.' });
    const b = req.body || {};
    const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');
    const note = String(b.note || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!name || !isMail(email)) return res.status(400).json({ success: false, error: 'Please enter your full name and a valid Gmail address.' });
    if (password.trim().length < 6) return res.status(400).json({ success: false, error: 'Please choose a password of at least 6 characters.' });
    if (!crmLib.emailReady(mailCreds())) return res.status(503).json({ success: false, error: 'Sign-up by email is not set up yet. Ask your Admin to add you.' });
    const generic = { success: true, message: `If this Gmail can sign up, a 6-digit code is on its way to it. It is valid for ${CODE_MINUTES} minutes.` };
    const users = Array.isArray(memoryStore.users) ? memoryStore.users : [];
    const existing = users.find(u => String(u.email || '').toLowerCase() === email || String(u.username || '').toLowerCase() === email);
    if (existing && existing.status !== 'rejected') return res.json(generic); // already has an account or a request: same answer, no email
    const prev = signupCodes.get(email) || {};
    if (!sendTimesOk(prev)) return res.json(generic);
    const code = newCode();
    signupCodes.set(email, { ...prev, hash: codeHash('signup', email, code), exp: Date.now() + CODE_MINUTES * 60000, tries: 0, name, note, pwHash: authLib.hashPassword(password.trim()), first: prev.first || Date.now() });
    pruneMap(signupCodes, 60 * 60 * 1000);
    const r = await crmLib.sendCodeEmail({ toEmail: email, toName: name, companyName: companyNameNow(), purpose: 'signup', code, minutes: CODE_MINUTES, credentials: mailCreds() });
    if (!r.ok) { console.error('Sign-up code email failed:', r.error); return res.status(502).json({ success: false, error: 'The confirmation email could not be sent. Please try again in a minute, or ask your Admin to add you.' }); }
    res.json(generic);
  } catch (err) {
    console.error('Error in POST /api/auth/signup/start:', err.message);
    res.status(500).json({ success: false, error: 'Server error, please retry.' });
  }
});

app.post('/api/auth/signup/verify', requireDb, async (req, res) => {
  try {
    if (ipTooBusy(req, 30)) return res.status(429).json({ success: false, error: 'Too many attempts. Please try again in 15 minutes.' });
    const b = req.body || {};
    const email = String(b.email || '').trim().toLowerCase();
    const code = String(b.code || '').replace(/\D/g, '');
    const rec = signupCodes.get(email);
    const bad = () => res.status(400).json({ success: false, error: 'The code is wrong or has expired. Check the email, or press "Send a new code".' });
    if (!rec || !rec.hash || rec.exp < Date.now() || rec.tries >= 5) return bad();
    rec.tries += 1;
    if (!safeEqual(rec.hash, codeHash('signup', email, code))) return bad();
    signupCodes.delete(email);
    await serialize(async () => {
      const list = Array.isArray(memoryStore.users) ? memoryStore.users.map(u => ({ ...u })) : [];
      const i = list.findIndex(u => String(u.email || '').toLowerCase() === email || String(u.username || '').toLowerCase() === email);
      if (i >= 0 && list[i].status !== 'rejected') return; // an account appeared meanwhile: leave it as it is
      const u = { id: i >= 0 ? list[i].id : 'u_' + crypto.randomUUID(), username: email.split('@')[0], email, name: rec.name, role: 'user', canEditMaster: false, canQuote: true,
        active: false, status: 'pending', emailVerified: true, requestNote: rec.note, password: rec.pwHash, createdAt: new Date().toISOString(), updatedAtMs: Date.now() };
      if (i >= 0) list[i] = u; else list.push(u);
      // a Gmail that was removed before may ask again
      const as = memoryStore.authSettings;
      if (as && Array.isArray(as.deletedUserKeys) && as.deletedUserKeys.some(k => String(k).toLowerCase() === email)) {
        const nas = { ...as, deletedUserKeys: as.deletedUserKeys.filter(k => String(k).toLowerCase() !== email) };
        if (pool) await persistToDb([['authSettings', nas]], { stateRev: Date.now(), updatedAt: new Date().toISOString(), lastKey: 'authSettings' });
        memoryStore.authSettings = nas;
      }
      await saveUsers(list);
    });
    broadcastSyncEvent({ key: 'users' });
    res.json({ success: true, message: 'Your Gmail is confirmed. Your account now waits for the Admin to approve it; you get an email when it is approved.' });
  } catch (err) {
    console.error('Error in POST /api/auth/signup/verify:', err.message);
    res.status(500).json({ success: false, error: 'Server error, please retry.' });
  }
});

app.post('/api/auth/forgot/start', requireDb, async (req, res) => {
  try {
    if (ipTooBusy(req, 15)) return res.status(429).json({ success: false, error: 'Too many attempts. Please try again in 15 minutes.' });
    const ident = String((req.body || {}).identifier || '').trim().toLowerCase();
    if (!ident) return res.status(400).json({ success: false, error: 'Please enter your Gmail address.' });
    if (!crmLib.emailReady(mailCreds())) return res.status(503).json({ success: false, code: 'no_email', error: 'Reset by email is not set up yet. Use "Ask the Admin" below.' });
    const generic = { success: true, message: `If an approved account uses this Gmail, a 6-digit reset code is on its way to it. It is valid for ${CODE_MINUTES} minutes.` };
    const u = (Array.isArray(memoryStore.users) ? memoryStore.users : []).find(x => String(x.email || '').toLowerCase() === ident || String(x.username || '').toLowerCase() === ident);
    if (!u || u.active === false || u.status === 'pending' || u.status === 'rejected' || !isMail(String(u.email || '').toLowerCase())) return res.json(generic);
    const prev = resetCodes.get(u.id) || {};
    if (!sendTimesOk(prev)) return res.json(generic);
    const code = newCode();
    resetCodes.set(u.id, { ...prev, hash: codeHash('reset', u.id, code), exp: Date.now() + CODE_MINUTES * 60000, tries: 0, first: prev.first || Date.now() });
    pruneMap(resetCodes, 60 * 60 * 1000);
    const r = await crmLib.sendCodeEmail({ toEmail: u.email, toName: u.name, companyName: companyNameNow(), purpose: 'reset', code, minutes: CODE_MINUTES, credentials: mailCreds() });
    if (!r.ok) console.error('Reset code email failed:', r.error);
    res.json(generic);
  } catch (err) {
    console.error('Error in POST /api/auth/forgot/start:', err.message);
    res.status(500).json({ success: false, error: 'Server error, please retry.' });
  }
});

app.post('/api/auth/forgot/finish', requireDb, async (req, res) => {
  try {
    if (ipTooBusy(req, 30)) return res.status(429).json({ success: false, error: 'Too many attempts. Please try again in 15 minutes.' });
    const b = req.body || {};
    const ident = String(b.identifier || '').trim().toLowerCase();
    const code = String(b.code || '').replace(/\D/g, '');
    const pw = String(b.newPassword || '').trim();
    if (pw.length < 6) return res.status(400).json({ success: false, error: 'The new password must be at least 6 characters.' });
    const bad = () => res.status(400).json({ success: false, error: 'The code is wrong or has expired. Press "Send code" for a new one.' });
    const u0 = (Array.isArray(memoryStore.users) ? memoryStore.users : []).find(x => String(x.email || '').toLowerCase() === ident || String(x.username || '').toLowerCase() === ident);
    const rec = u0 && resetCodes.get(u0.id);
    if (!rec || !rec.hash || rec.exp < Date.now() || rec.tries >= 5) return bad();
    rec.tries += 1;
    if (!safeEqual(rec.hash, codeHash('reset', u0.id, code))) return bad();
    rec.hash = ''; // single use
    let result = null;
    await serialize(async () => {
      const list = Array.isArray(memoryStore.users) ? memoryStore.users.map(u => ({ ...u })) : [];
      const u = list.find(x => String(x.id) === String(u0.id));
      if (!u || u.active === false || u.status === 'pending' || u.status === 'rejected') { result = null; return; }
      u.password = authLib.hashPassword(pw); u.updatedAtMs = Date.now(); u.sessionsValidAfter = u.updatedAtMs;
      delete u.resetRequested; delete u.requestedNewPassword; delete u.resetRequestedAt;
      await saveUsers(list);
      const { password: _p, requestedNewPassword: _r, ...safe } = u;
      result = { success: true, user: safe, token: auth.sign(u.id) };
    });
    if (!result) return bad();
    broadcastSyncEvent({ key: 'users' });
    res.json(result);
  } catch (err) {
    console.error('Error in POST /api/auth/forgot/finish:', err.message);
    res.status(500).json({ success: false, error: 'Server error, please retry.' });
  }
});

// When an Admin approves a pending sign-up (in the Users screen, which saves the account list), the person gets an email.
function notifyApprovals(before, after, req, adminId) {
  const was = new Map((Array.isArray(before) ? before : []).map(u => [String(u.id), u.status]));
  (Array.isArray(after) ? after : []).forEach(u => {
    if (!u || was.get(String(u.id)) !== 'pending' || u.status !== 'approved' || u.active === false || !isMail(String(u.email || '').toLowerCase())) return;
    crmLib.sendApprovalEmail({ toEmail: u.email, toName: u.name, companyName: companyNameNow(), loginUrl: `${req.protocol}://${req.get('host')}/`, role: u.role, credentials: mailCreds(), signature: adminId ? getSignature(adminId) : null })
      .then(r => { if (!r.ok) console.error('Approval email failed:', r.error); }).catch(() => {});
  });
}

// A forgotten password without the recovery key is queued for the Admin to approve. It is handled here so the page
// never needs the account list (which now needs a sign-in) and so the new password is hashed the moment it arrives:
// the server stores a hash, never the typed password, and the Admin only sees "hidden".
app.post('/api/auth/reset-request', requireDb, async (req, res) => {
  try {
    const ip = req.ip || 'unknown';
    const rec = recoverFailures.get(ip);
    if (rec && rec.until > Date.now()) return res.status(429).json({ success: false, error: 'Too many attempts. Please try again later.' });
    const body = req.body || {};
    const ident = String(body.identifier || '').trim().toLowerCase();
    if (!ident) return res.status(400).json({ success: false, error: 'Please enter your Gmail address or username.' });
    // A request is only a flag: the new password is chosen by the Admin when approving, never by the visitor who asked.
    // Otherwise anybody could queue a reset on another person's account with a password of their choosing.
    const rec2 = recoverFailures.get(ip);
    const attempt = rec2 && Date.now() - rec2.first < 15 * 60 * 1000 ? rec2 : { n: 0, first: Date.now(), until: 0 };
    attempt.n += 1;
    if (attempt.n > 20) attempt.until = Date.now() + 15 * 60 * 1000;
    recoverFailures.set(ip, attempt);
    if (attempt.n > 20) return res.status(429).json({ success: false, error: 'Too many attempts. Please try again later.' });
    let result = null;
    await serialize(async () => {
      const list = Array.isArray(memoryStore.users) ? memoryStore.users.map(u => ({ ...u })) : [];
      const u = list.find(x => String(x.email || '').toLowerCase() === ident || String(x.username || '').toLowerCase() === ident);
      if (!u) { result = { status: 404, body: { success: false, error: "No account found with that Gmail/username. Use the 'Sign Up' tab to request a new account." } }; return; }
      u.resetRequested = true;
      delete u.requestedNewPassword;
      u.resetRequestedAt = new Date().toISOString();
      const metaObj = { stateRev: Date.now(), updatedAt: new Date().toISOString(), lastKey: 'users' };
      if (pool) await persistToDb([['users', list]], metaObj);
      memoryStore.users = list; memoryStore._meta = metaObj;
      latestServerMs = Math.max(latestServerMs, Date.now());
      result = { status: 200, body: { success: true } };
    });
    if (result.status === 200) broadcastSyncEvent({ key: 'users' });
    res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Error in POST /api/auth/reset-request:', err.message);
    res.status(500).json({ success: false, error: 'Server error, please retry.' });
  }
});

// Company logo for email signatures (public: an email program loads it like any picture in an email)
app.get('/brand-logo', (req, res) => {
  const l = brandLogo();
  if (!l) return res.status(404).end();
  res.set('Content-Type', l.type); res.set('Cache-Control', 'public, max-age=86400');
  res.send(l.buf);
});

// "Email quotation" from the quotation drawer (any user who may quote). Sent through Settings -> Email & images, with the
// sender's signature and logo, the PDF attached, and Reply-To set to the sender so the customer's answer reaches them.
const quoteMailCount = new Map(); // user id -> { n, first }
app.post('/api/mail/quotation', requireDb, requireUser, async (req, res) => {
  try {
    if (!req.me.canQuote) return res.status(403).json({ success: false, error: 'Your account is view-only.' });
    const b = req.body || {};
    const to = String(b.toEmail || '').trim().toLowerCase();
    if (!integrationsLib.isEmail(to)) return res.status(400).json({ success: false, error: "Type the customer's email address first." });
    const pdf = String(b.pdfBase64 || '');
    if (pdf && (pdf.length > 8 * 1024 * 1024 || !/^[A-Za-z0-9+/=]+$/.test(pdf))) return res.status(400).json({ success: false, error: 'The PDF is too large to email.' });
    const now = Date.now(); const c = quoteMailCount.get(req.me.id);
    const rec = c && now - c.first < 3600000 ? c : { n: 0, first: now };
    if (rec.n >= 60) return res.status(429).json({ success: false, error: 'Too many emails this hour. Please wait a little.' });
    rec.n += 1; quoteMailCount.set(req.me.id, rec);
    const company = (memoryStore.template && memoryStore.template.companyName) || (memoryStore.settings || {}).companyName || '';
    const fname = String(b.fileName || 'Quotation.pdf').replace(/[^\w .()-]+/g, '_').slice(0, 120) || 'Quotation.pdf';
    const u = userById(req.me.id) || {};
    const r = await crmLib.sendQuotationMail({
      toEmail: to, toName: String(b.toName || '').slice(0, 120), subject: String(b.subject || 'Quotation').slice(0, 300), bodyText: String(b.bodyText || '').slice(0, 20000),
      attachment: pdf ? { filename: fname.endsWith('.pdf') ? fname : fname + '.pdf', contentBase64: pdf, mime: 'application/pdf' } : null,
      credentials: mailCreds(), signature: getSignature(req.me.id), replyTo: u.email || req.me.email,
      fromName: company ? `${req.me.name} - ${company}`.slice(0, 80) : req.me.name, companyName: company
    });
    res.status(r.ok ? 200 : 502).json({ success: !!r.ok, error: r.error || '', sentTo: to });
  } catch (err) {
    console.error('Error in POST /api/mail/quotation:', err.message);
    res.status(500).json({ success: false, error: 'Could not send the email. Please retry.' });
  }
});

// My email signature. Each person reads and saves only their own; the Admin also sets the company default.
async function saveSignatures(next) {
  await serialize(async () => {
    const metaObj = { stateRev: Date.now(), updatedAt: new Date().toISOString(), lastKey: 'signatures' };
    if (pool) await persistToDb([['signatures', next]], metaObj);
    memoryStore.signatures = next;
  });
}
const sigView = me => {
  const st = memoryStore.signatures || {};
  const u = userById(me.id) || {};
  const eff = sigLib.effectiveSig(st, u);
  return {
    success: true,
    mine: (st.byUser || {})[me.id] || null,
    companyDefault: st.default || null,
    effective: eff, source: eff ? eff.source : '',
    previewHtml: eff ? sigLib.sigHtml(eff, { logoUrl: logoUrl() }) : '', previewText: eff ? sigLib.sigText(eff) : '',
    hasLogo: !!brandLogo(), isAdmin: !!me.isAdmin, you: { name: u.name || me.name, email: u.email || me.email }
  };
};
app.get('/api/me/signature', requireDb, requireUser, (req, res) => res.json(sigView(req.me)));
app.post('/api/me/signature', requireDb, requireUser, async (req, res) => {
  try {
    const body = req.body || {};
    const st = memoryStore.signatures && typeof memoryStore.signatures === 'object' ? memoryStore.signatures : {};
    const byUser = { ...(st.byUser || {}) };
    if (body.clear === true) delete byUser[req.me.id]; else byUser[req.me.id] = sigLib.cleanSig(body.signature);
    await saveSignatures({ ...st, byUser });
    res.json(sigView(req.me));
  } catch (err) {
    console.error('Error in POST /api/me/signature:', err.message);
    res.status(500).json({ success: false, error: 'Could not save the signature. Please retry.' });
  }
});
app.post('/api/admin/signature-default', requireDb, requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const st = memoryStore.signatures && typeof memoryStore.signatures === 'object' ? memoryStore.signatures : {};
    const next = { ...st };
    if (body.clear === true) delete next.default; else next.default = sigLib.cleanSig(body.signature);
    await saveSignatures(next);
    res.json(sigView(req.me));
  } catch (err) {
    console.error('Error in POST /api/admin/signature-default:', err.message);
    res.status(500).json({ success: false, error: 'Could not save the company signature. Please retry.' });
  }
});
// A preview of unsaved fields, rendered exactly as an email will show it
app.post('/api/me/signature/preview', requireDb, requireUser, (req, res) => {
  const sig = sigLib.cleanSig((req.body || {}).signature);
  const u = userById(req.me.id) || {};
  const eff = (req.body || {}).asDefault ? sigLib.effectiveSig({ default: sig }, u) : (sigLib.hasContent(sig) ? sigLib.effectiveSig({ byUser: { [req.me.id]: sig } }, { ...u, id: req.me.id }) : null);
  res.json({ success: true, html: eff ? sigLib.sigHtml(eff, { logoUrl: logoUrl() }) : '', text: eff ? sigLib.sigText(eff) : '' });
});

// 5. Customer Master / Quotation history / Email / Activity log API (see crm.js)
crm.register(app);
crmFlow.register(app);

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
  console.log(`GEPL Price Intelligence backend listening on port ${PORT}`);
  if (!SITE_PASSWORD) console.warn('NOTE: SITE_PASSWORD is not set. Data still needs a sign-in, but the sign-in page itself is reachable by anyone who knows the address.');
});

// Render sends SIGTERM on every deploy/restart: finish cleanly instead of cutting connections mid-save
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down...');
  for (const client of sseClients) { try { client.end(); } catch (e) {} }
  const done = () => process.exit(0);
  server.close(() => { Promise.resolve().then(() => pool && pool.end()).then(done, done); });
  setTimeout(done, 8000).unref();
});
