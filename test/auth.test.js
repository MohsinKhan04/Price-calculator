// Unit tests for the sign-in and permission helpers in auth.js. Run with: node --test test/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const authLib = require('../auth');

test('a password is stored as a salted scrypt hash and verifies', () => {
  const h1 = authLib.hashPassword('secret123');
  const h2 = authLib.hashPassword('secret123');
  assert.ok(authLib.isPasswordHash(h1));
  assert.notStrictEqual(h1, h2, 'the same password must hash differently every time (per-password salt)');
  assert.ok(!h1.includes('secret123'), 'the hash must not contain the password');
  assert.ok(authLib.verifyPassword(h1, 'secret123'));
  assert.ok(!authLib.verifyPassword(h1, 'secret124'));
  assert.ok(!authLib.verifyPassword(h1, ''));
});

test('an old plain-text password still signs in and is flagged for migration', () => {
  assert.strictEqual(authLib.isPasswordHash('admin123'), false);
  assert.ok(authLib.verifyPassword('admin123', 'admin123'));
  assert.ok(!authLib.verifyPassword('admin123', 'admin124'));
});

test('hashUserSecrets hashes plain passwords and pending resets, and never re-hashes a hash', () => {
  const already = authLib.hashPassword('keep-me');
  const [u1, u2] = authLib.hashUserSecrets([
    { id: 'a', password: 'plain-pass', requestedNewPassword: 'reset-pass' },
    { id: 'b', password: already }
  ]);
  assert.ok(authLib.isPasswordHash(u1.password));
  assert.ok(authLib.verifyPassword(u1.password, 'plain-pass'));
  assert.ok(authLib.isPasswordHash(u1.requestedNewPassword));
  assert.ok(authLib.verifyPassword(u1.requestedNewPassword, 'reset-pass'));
  assert.strictEqual(u2.password, already);
});

test('the recovery key has no built-in default', () => {
  assert.strictEqual(authLib.pinMatches('GEPL2026', {}), false);
  assert.strictEqual(authLib.pinMatches('7256', {}), false);
  assert.strictEqual(authLib.pinMatches('my-key', { envPin: 'my-key' }), true);
  assert.strictEqual(authLib.pinMatches('MY-KEY', { envPin: 'my-key' }), true);
  assert.strictEqual(authLib.pinMatches('wrong', { envPin: 'my-key' }), false);
  assert.strictEqual(authLib.pinMatches('stored', { storedPin: 'stored' }), true);
});

test('sign-in tickets reject forged, expired and tampered values', () => {
  const auth = authLib.makeAuth({ secret: 'test-secret-value' });
  const good = auth.sign('u1');
  assert.strictEqual(auth.verify(good).uid, 'u1');
  assert.strictEqual(auth.verify(good.slice(0, -1) + 'x'), null);
  assert.strictEqual(auth.verify('u1.' + 'a'.repeat(43)), null);
  assert.strictEqual(auth.verify(''), null);
  const old = auth.sign('u1', Date.now() - 40 * 24 * 3600 * 1000);
  assert.strictEqual(auth.verify(old), null, 'a ticket older than its 30-day life must not work');
});

test('a disabled or removed account cannot use its ticket', () => {
  const auth = authLib.makeAuth({ secret: 'test-secret-value' });
  const users = [{ id: 'u1', role: 'admin', active: true, status: 'approved', email: 'a@b.com' }];
  assert.ok(authLib.identify(auth, auth.sign('u1'), users));
  assert.strictEqual(authLib.identify(auth, auth.sign('u1'), [{ ...users[0], active: false }]), null);
  assert.strictEqual(authLib.identify(auth, auth.sign('u1'), []), null);
});

test('scopeStore sends each person only their own quotes, draft, and never a password', () => {
  const store = {
    users: [{ id: 'u1', email: 'one@x.com', password: 'h1', requestedNewPassword: 'h2' }],
    quotes: [{ by: 'u1', createdAt: '2026-01-01' }, { by: 'u2', createdAt: '2026-01-02' }],
    quoteLogs: [{ userEmail: 'one@x.com', ts: '2026-01-01' }, { userEmail: 'two@x.com', ts: '2026-01-02' }],
    workspaceState: { byUser: { u1: { q: 1 }, u2: { q: 2 } } },
    catalog: { products: [] }
  };
  const me = { id: 'u1', email: 'one@x.com', username: 'one', isAdmin: false, role: 'user' };
  const out = authLib.scopeStore(store, me);
  assert.deepStrictEqual(out.quotes.map(q => q.by), ['u1']);
  assert.deepStrictEqual(out.quoteLogs.map(l => l.userEmail), ['one@x.com']);
  assert.deepStrictEqual(out.workspaceState, { q: 1 });
  assert.strictEqual(out.users[0].password, undefined);
  assert.strictEqual(out.users[0].requestedNewPassword, undefined);
  assert.ok(out.catalog, 'shared price data is still sent to a signed-in person');
});

test('a signed-out caller gets no quotes, no draft and no credentials', () => {
  const store = {
    users: [{ id: 'u1', email: 'one@x.com', password: 'h1' }],
    quotes: [{ by: 'u1' }], quoteLogs: [{ userEmail: 'one@x.com' }],
    workspaceState: { byUser: { u1: { q: 1 } } }
  };
  const out = authLib.scopeStore(store, null);
  assert.deepStrictEqual(out.quotes, []);
  assert.deepStrictEqual(out.quoteLogs, []);
  assert.strictEqual(out.workspaceState, undefined);
  assert.deepStrictEqual(out.users, [], 'no account list before signing in');
});

test('only the Admin receives the account list and the sign-in settings', () => {
  const store = {
    users: [
      { id: 'a1', email: 'boss@x.com', role: 'admin', password: 'h0' },
      { id: 'u1', email: 'one@x.com', role: 'user', password: 'h1', resetRequested: true, requestedNewPassword: 'h2' },
      { id: 'u2', email: 'two@x.com', role: 'user', password: 'h3', status: 'pending', requestNote: 'please' }
    ],
    authSettings: { recoveryPin: 'SECRET', deletedUserKeys: ['old@x.com'] }
  };
  const user = authLib.scopeStore(store, { id: 'u1', email: 'one@x.com', isAdmin: false, role: 'user' });
  assert.deepStrictEqual(user.users.map(u => u.id), ['u1'], 'a user sees only their own account');
  assert.strictEqual(user.users[0].resetRequested, undefined);
  assert.strictEqual(user.authSettings, undefined, 'the recovery key never reaches a user');
  const admin = authLib.scopeStore(store, { id: 'a1', email: 'boss@x.com', isAdmin: true, role: 'admin' });
  assert.strictEqual(admin.users.length, 3);
  assert.ok(admin.users.every(u => u.password === undefined));
  assert.strictEqual(admin.authSettings.recoveryPin, 'SECRET');
});

test('the first account of a brand-new installation becomes the Admin, without a client-chosen role', () => {
  const first = authLib.restrictedUsersMerge([], [
    { email: 'owner@x.com', username: 'owner', password: 'pw', name: 'Owner', role: 'user', active: false, status: 'pending' }
  ]);
  assert.strictEqual(first.length, 1);
  assert.strictEqual(first[0].role, 'admin');
  assert.strictEqual(first[0].status, 'approved');
  assert.strictEqual(first[0].active, true);
});

test('a visitor cannot promote themselves or anyone else', () => {
  const base = [
    { id: 'u1', email: 'admin@x.com', role: 'admin', active: true, status: 'approved', password: 'h' },
    { id: 'u2', email: 'user@x.com', role: 'user', active: true, status: 'approved', password: 'h' }
  ];
  const out = authLib.restrictedUsersMerge(base, [
    { id: 'u2', email: 'user@x.com', role: 'admin', active: true, status: 'approved', canEditMaster: true, password: 'pwned' },
    { id: 'u1', email: 'admin@x.com', role: 'admin', password: 'pwned' },
    { email: 'new@x.com', password: 'pw', status: 'approved' }
  ]);
  const u2 = out.find(u => u.id === 'u2');
  const u1 = out.find(u => u.id === 'u1');
  assert.strictEqual(u2.role, 'user');
  assert.strictEqual(u2.password, 'h', 'a visitor must not overwrite a password');
  assert.strictEqual(u1.password, 'h', 'a visitor must not overwrite the admin password');
  assert.ok(!out.some(u => u.email === 'new@x.com'), 'only a pending sign-up may be added, not an approved account');
});

test('a sign-up request is added as pending and can never arrive pre-approved', () => {
  const base = [{ id: 'u1', email: 'admin@x.com', role: 'admin', active: true, status: 'approved', password: 'h' }];
  const out = authLib.restrictedUsersMerge(base, [
    { email: 'new@x.com', username: 'new', password: 'pw', name: 'New', status: 'pending' }
  ]);
  const added = out.find(u => u.email === 'new@x.com');
  assert.ok(added, 'the sign-up request is stored');
  assert.strictEqual(added.status, 'pending');
  assert.strictEqual(added.active, false);
  assert.strictEqual(added.role, 'user');
});

test('merging a person\'s own quotes keeps everybody else\'s', () => {
  const me = { id: 'u1' };
  const existing = [{ by: 'u1', createdAt: '2026-01-01' }, { by: 'u2', createdAt: '2026-01-02' }];
  const out = authLib.mergeOwnEntries(existing, [{ by: 'u1', createdAt: '2026-03-01' }, { by: 'u2', createdAt: '2026-04-01' }], me, authLib.ownsQuote, 'createdAt', 5000);
  assert.deepStrictEqual(out.map(q => q.createdAt), ['2026-03-01', '2026-01-02']);
});

test('the quote cap limits one person and never drops somebody else\'s entries', () => {
  const me = { id: 'u1' };
  const mine = Array.from({ length: 10 }, (_, i) => ({ by: 'u1', createdAt: `2026-01-${String(i + 1).padStart(2, '0')}` }));
  const theirs = [{ by: 'u2', createdAt: '2025-01-01' }];
  const out = authLib.mergeOwnEntries(theirs, mine, me, authLib.ownsQuote, 'createdAt', 3);
  assert.strictEqual(out.filter(q => q.by === 'u1').length, 3, 'only three of my own entries are kept');
  assert.strictEqual(out.filter(q => q.by === 'u2').length, 1, 'the other person\'s entry is untouched');
});

test('a reset request from a visitor records the flag only, never a password', () => {
  const base = [{ id: 'u1', email: 'admin@x.com', role: 'admin', active: true, status: 'approved', password: 'h' }];
  const out = authLib.restrictedUsersMerge(base, [
    { email: 'admin@x.com', resetRequested: true, requestedNewPassword: 'attacker-chosen' }
  ]);
  assert.strictEqual(out[0].resetRequested, true);
  assert.strictEqual(out[0].requestedNewPassword, undefined);
  assert.strictEqual(out[0].password, 'h');
});

test('a quote log belongs to its own Gmail, not to a look-alike username', () => {
  const me = { id: 'u9', email: 'sales@x.com', username: 'admin' };
  assert.ok(authLib.ownsLog({ userEmail: 'sales@x.com' }, me));
  assert.ok(!authLib.ownsLog({ userEmail: 'admin@goverdhanenergy.com' }, me), 'a user named "admin" must not own the Admin\'s rows');
});

test('a password change ends sign-in tickets issued before it', () => {
  const auth = authLib.makeAuth({ secret: 'test-secret-value' });
  const old = auth.sign('u1', Date.now() - 60000);
  const users = [{ id: 'u1', email: 'a@x.com', role: 'user', active: true, status: 'approved', sessionsValidAfter: Date.now() - 1000 }];
  assert.strictEqual(authLib.identify(auth, old, users), null, 'the older ticket is refused');
  assert.strictEqual(authLib.identify(auth, auth.sign('u1'), users).id, 'u1', 'a new ticket works');
});

test('a visitor cannot reopen a switched-off account or replace a waiting request\'s password', () => {
  const base = [
    { id: 'u1', email: 'old@x.com', role: 'user', active: false, status: 'approved', password: 'h1' },
    { id: 'u2', email: 'new@x.com', role: 'user', active: false, status: 'pending', password: 'h2' }
  ];
  const out = authLib.restrictedUsersMerge(base, [
    { email: 'old@x.com', status: 'pending', password: 'attacker' },
    { email: 'new@x.com', status: 'pending', password: 'attacker' }
  ]);
  assert.strictEqual(out[0].status, 'approved'); assert.strictEqual(out[0].password, 'h1');
  assert.strictEqual(out[1].password, 'h2');
});

test('a view-only account cannot quote; sales users and admins can', () => {
  assert.strictEqual(authLib.identityOf({ id: 'a', role: 'viewer' }).canQuote, false);
  assert.strictEqual(authLib.identityOf({ id: 'b', role: 'viewer', canQuote: true }).canQuote, true);
  assert.strictEqual(authLib.identityOf({ id: 'c', role: 'user' }).canQuote, true);
  assert.strictEqual(authLib.identityOf({ id: 'd', role: 'admin' }).canQuote, true);
});
