// End-to-end tests of the server boundary: sign-in required for data, password hashing and migration, and the
// permission rules for master data. Runs against a throwaway database.
//   TEST_DATABASE_URL=postgresql://... node --test --test-force-exit test/api.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Client } = require('pg');

const PORT = Number(process.env.TEST_PORT || 3100);
const DB = process.env.TEST_DATABASE_URL
  || (process.env.DATABASE_URL || '').replace(/\/([^/?]+)(\?|$)/, '/refinecalc_test$2'); // same server, separate database
if (!DB) {
  console.error('TEST_DATABASE_URL is required (a separate, throwaway database).');
  process.exit(1);
}
process.env.PORT = String(PORT);
process.env.DATABASE_URL = DB;
process.env.SESSION_SECRET = 'test-session-secret-0123456789';
delete process.env.SITE_PASSWORD;
delete process.env.CORS_ORIGINS;
delete process.env.RECOVERY_PIN;

require('../server');

const base = `http://127.0.0.1:${PORT}`;
const ADMIN = { email: 'owner@example.com', username: 'owner', password: 'OwnerPass123', name: 'Owner' };
const SALES = { email: 'sales@example.com', username: 'sales', password: 'SalesPass123', name: 'Sales' };
let adminToken = '';
let salesToken = '';

async function db() {
  const c = new Client({ connectionString: DB, ssl: process.env.DB_SSL_STRICT === 'false' ? { rejectUnauthorized: false } : true });
  await c.connect();
  return c;
}
async function call(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['X-Session-Token'] = token;
  const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await r.json(); } catch (_) {}
  return { status: r.status, json, headers: r.headers };
}

test.before(async () => {
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(base + '/health'); if (r.ok) return; } catch (_) {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('server did not become ready');
});

test('health reports the database honestly and stays public', async () => {
  const r = await call('/health');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.status, 'ok');
  assert.strictEqual(r.json.dbReady, true);
});

test('a signed-out visitor receives no application data', async () => {
  const r = await call('/api/storage');
  assert.strictEqual(r.status, 401);
  assert.strictEqual(r.json.code, 'auth_required');
  assert.strictEqual(r.json.data, undefined);
});

test('a signed-out visitor cannot write master data', async () => {
  const r = await call('/api/storage/catalog', { method: 'POST', body: { value: { products: ['pwned'] }, stateRev: Date.now() } });
  assert.strictEqual(r.status, 401);
});

test('no cross-origin access is granted unless CORS_ORIGINS is configured', async () => {
  const r = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ username: 'nobody', password: 'x' })
  });
  assert.strictEqual(r.headers.get('access-control-allow-origin'), null);
});

test('the first account of a new installation becomes the Admin, with a hashed password', async () => {
  const r = await call('/api/storage/users', { method: 'POST', body: { value: [{ ...ADMIN, role: 'admin', active: true, status: 'approved' }], stateRev: Date.now() } });
  assert.strictEqual(r.status, 200);
  const c = await db();
  try {
    const { rows } = await c.query("SELECT value FROM app_kv_store WHERE key = 'users'");
    const owner = rows[0].value.find(u => u.email === ADMIN.email);
    assert.ok(owner, 'the account was stored');
    assert.strictEqual(owner.role, 'admin');
    assert.ok(owner.password.startsWith('scrypt$'), 'the password must be stored as a hash');
    assert.ok(!owner.password.includes(ADMIN.password));
  } finally { await c.end(); }
});

test('an existing account signs in with its hashed password and gets a ticket', async () => {
  const r = await call('/api/auth/login', { method: 'POST', body: { username: ADMIN.email, password: ADMIN.password } });
  assert.strictEqual(r.status, 200);
  assert.ok(r.json.token);
  assert.strictEqual(r.json.user.password, undefined, 'the password hash is never sent to the page');
  adminToken = r.json.token;
});

test('a wrong password is refused', async () => {
  const r = await call('/api/auth/login', { method: 'POST', body: { username: ADMIN.email, password: 'wrong-password' } });
  assert.strictEqual(r.status, 401);
});

test('a signed-in Admin receives the shared data', async () => {
  const r = await call('/api/storage', { token: adminToken });
  assert.strictEqual(r.status, 200);
  assert.ok(r.json.data);
  assert.ok(Array.isArray(r.json.data.users));
  assert.ok(r.json.data.users.every(u => u.password === undefined), 'no password hash is ever sent to a browser');
  assert.ok(!JSON.stringify(r.json.data).includes(ADMIN.password), 'the typed password never comes back');
});

test('a sales user cannot change master data', async () => {
  // accounts are created with "Add a person" (a password sent in a plain storage save is dropped on purpose)
  const created = await call('/api/auth/users/invite', {
    method: 'POST', token: adminToken,
    body: { email: SALES.email, name: SALES.name, role: 'user', canEditMaster: false, tempPassword: SALES.password }
  });
  assert.strictEqual(created.status, 200);

  const login = await call('/api/auth/login', { method: 'POST', body: { username: SALES.email, password: SALES.password } });
  assert.strictEqual(login.status, 200);
  salesToken = login.json.token;

  const write = await call('/api/storage/catalog', { method: 'POST', token: salesToken, body: { value: { products: ['pwned'] }, stateRev: Date.now() } });
  assert.strictEqual(write.status, 200, 'the save is accepted so the page does not retry forever');

  const read = await call('/api/storage', { token: adminToken });
  assert.notDeepStrictEqual(read.json.data.catalog && read.json.data.catalog.products, ['pwned'], 'master data must be unchanged');
});

test('a sales user still receives only their own quotation draft', async () => {
  const write = await call('/api/storage/workspaceState', { method: 'POST', token: salesToken, body: { value: { q: { customer: 'Private Draft' } }, stateRev: Date.now() } });
  assert.strictEqual(write.status, 200);
  const salesRead = await call('/api/storage', { token: salesToken });
  assert.deepStrictEqual(salesRead.json.data.workspaceState, { q: { customer: 'Private Draft' } });
  const adminRead = await call('/api/storage', { token: adminToken });
  assert.notDeepStrictEqual(adminRead.json.data.workspaceState, { q: { customer: 'Private Draft' } }, 'the draft is private to each person');
});

test('a password-reset request records only the request — never a password the asker chose', async () => {
  const r = await call('/api/auth/reset-request', { method: 'POST', body: { identifier: SALES.email, newPassword: 'AttackerChosen1' } });
  assert.strictEqual(r.status, 200);
  const c = await db();
  try {
    const { rows } = await c.query("SELECT value FROM app_kv_store WHERE key = 'users'");
    const u = rows[0].value.find(x => x.email === SALES.email);
    assert.strictEqual(u.resetRequested, true);
    assert.strictEqual(u.requestedNewPassword, undefined, 'no password is stored or queued by the asker');
    assert.ok(!JSON.stringify(u).includes('AttackerChosen1'));
  } finally { await c.end(); }

  const login = await call('/api/auth/login', { method: 'POST', body: { username: SALES.email, password: 'AttackerChosen1' } });
  assert.strictEqual(login.status, 401, 'the password the asker typed must never become the account password');
});

test('recovery without a configured key is refused (no built-in master key)', async () => {
  const r = await call('/api/auth/recover', { method: 'POST', body: { identifier: SALES.email, newPassword: 'Hijack123', pin: 'GEPL2026' } });
  assert.strictEqual(r.status, 403);
  assert.strictEqual(r.json.code, 'bad_pin');
  const login = await call('/api/auth/login', { method: 'POST', body: { username: SALES.email, password: 'Hijack123' } });
  assert.strictEqual(login.status, 401, 'the old master key must not change a password');
});

test('an old plain-text password still signs in and is upgraded to a hash on that sign-in', async () => {
  const c = await db();
  try {
    const { rows } = await c.query("SELECT value FROM app_kv_store WHERE key = 'users'");
    const list = rows[0].value.map(u => (u.email === SALES.email ? { ...u, password: 'LegacyPass1', requestedNewPassword: undefined, resetRequested: false } : u));
    await c.query("UPDATE app_kv_store SET value = $1::jsonb WHERE key = 'users'", [JSON.stringify(list)]);
  } finally { await c.end(); }

  // the next read refreshes the server's in-memory copy from the database
  const refresh = await call('/api/storage', { token: adminToken });
  assert.strictEqual(refresh.status, 200);

  const login = await call('/api/auth/login', { method: 'POST', body: { username: SALES.email, password: 'LegacyPass1' } });
  assert.strictEqual(login.status, 200, 'the person keeps their existing password');

  const c2 = await db();
  try {
    const { rows } = await c2.query("SELECT value FROM app_kv_store WHERE key = 'users'");
    const u = rows[0].value.find(x => x.email === SALES.email);
    assert.ok(u.password.startsWith('scrypt$'), 'the plain password was replaced by a hash');
    assert.ok(!u.password.includes('LegacyPass1'));
  } finally { await c2.end(); }

  const again = await call('/api/auth/login', { method: 'POST', body: { username: SALES.email, password: 'LegacyPass1' } });
  assert.strictEqual(again.status, 200, 'the hash works on the next sign-in');
});

test('the Admin sets a new password for an account and only a hash is stored', async () => {
  const r = await call('/api/auth/users/password', { method: 'POST', token: adminToken, body: { identifier: SALES.email, password: 'FreshPass9' } });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.user.password, undefined, 'the hash is never sent back');

  const c = await db();
  try {
    const { rows } = await c.query("SELECT value FROM app_kv_store WHERE key = 'users'");
    const u = rows[0].value.find(x => x.email === SALES.email);
    assert.ok(u.password.startsWith('scrypt$'), 'the new password is stored as a hash');
    assert.ok(!JSON.stringify(u).includes('FreshPass9'));
  } finally { await c.end(); }

  const login = await call('/api/auth/login', { method: 'POST', body: { username: SALES.email, password: 'FreshPass9' } });
  assert.strictEqual(login.status, 200, 'the new password signs the person in');
  const old = await call('/api/auth/login', { method: 'POST', body: { username: SALES.email, password: 'LegacyPass1' } });
  assert.strictEqual(old.status, 401, 'the previous password stops working');
});

test('only an Admin can set a password, and too short a password is refused', async () => {
  const sales = await call('/api/auth/users/password', { method: 'POST', token: salesToken, body: { identifier: ADMIN.email, password: 'Hijack123' } });
  assert.strictEqual(sales.status, 403);
  const anon = await call('/api/auth/users/password', { method: 'POST', body: { identifier: ADMIN.email, password: 'Hijack123' } });
  assert.strictEqual(anon.status, 403);
  const short = await call('/api/auth/users/password', { method: 'POST', token: adminToken, body: { identifier: SALES.email, password: 'abc' } });
  assert.strictEqual(short.status, 400);
  const login = await call('/api/auth/login', { method: 'POST', body: { username: ADMIN.email, password: 'Hijack123' } });
  assert.strictEqual(login.status, 401, 'a non-admin cannot change a password');
});
