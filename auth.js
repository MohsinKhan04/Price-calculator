// auth.js - who is calling? (signed sign-in tokens) and what may each person see or change?
// Pure helpers with no database or web-server code, so they can be tested on their own.
//
// How it works
//  - /api/auth/login checks the password and hands the page a signed token (a "session ticket").
//  - The page sends that ticket in the X-Session-Token header with every request.
//  - The server verifies the signature itself and looks the person up in the saved user list, so a request can no longer
//    simply claim "I am user B" or "I am admin": only the server can make a valid ticket.
'use strict';
const crypto = require('crypto');

const DAY = 24 * 3600 * 1000;
const clean = (v, max = 200) => String(v === null || v === undefined ? '' : v).replace(/\u0000/g, '').trim().slice(0, max);
const lc = v => clean(v, 200).toLowerCase();

function makeAuth({ secret, ttlMs = 30 * DAY }) {
  if (!secret || String(secret).length < 8) throw new Error('auth: a secret is required');
  const mac = data => crypto.createHmac('sha256', String(secret)).update(data).digest('base64url');
  const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  return {
    sign(userId, now = Date.now()) {
      const p = Buffer.from(JSON.stringify({ v: 1, uid: String(userId), iat: now, exp: now + ttlMs })).toString('base64url');
      return p + '.' + mac(p);
    },
    // returns { uid } for a genuine, unexpired ticket, otherwise null
    verify(token, now = Date.now()) {
      const t = String(token || '').trim();
      const i = t.indexOf('.');
      if (i < 1 || t.length > 1000) return null;
      const p = t.slice(0, i), sig = t.slice(i + 1);
      if (!same(sig, mac(p))) return null;
      let j; try { j = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')); } catch (_) { return null; }
      if (!j || j.v !== 1 || !j.uid || !(Number(j.exp) > now)) return null;
      return { uid: String(j.uid) };
    }
  };
}

const isLoginAllowed = u => !!u && u.active !== false && u.status !== 'pending' && u.status !== 'rejected';

// the saved user record -> the small identity the rest of the server works with (role always comes from the saved record)
function identityOf(u) {
  return { id: String(u.id), name: clean(u.name || u.username || u.email, 120) || 'User', email: lc(u.email), username: lc(u.username), role: u.role === 'admin' ? 'admin' : 'user', isAdmin: u.role === 'admin' };
}

// token string + current saved users -> identity, or null when the ticket is missing, forged, expired, or the account is gone / switched off
function identify(auth, token, users) {
  const v = auth.verify(token);
  if (!v) return null;
  const u = (Array.isArray(users) ? users : []).find(x => x && String(x.id) === v.uid);
  return isLoginAllowed(u) ? identityOf(u) : null;
}

const stripSecrets = u => { const { password, requestedNewPassword, ...rest } = u || {}; return rest; };

/* ------------------------------------------------------------- legacy shared lists: quotes and quote logs */
const ownsQuote = (q, me) => !!me && !!q && String(q.by || '') === me.id;
const ownsLog = (l, me) => {
  if (!me || !l) return false;
  const e = lc(l.userEmail);
  return !!e && (e === me.email || (!!me.username && e === me.username + '@goverdhanenergy.com'));
};
// The calculator's in-progress draft (customer name, address, GST, rates) is stored once per person: { byUser: { <id>: draft } }
const draftOf = (ws, me) => (me && ws && typeof ws === 'object' && ws.byUser && typeof ws.byUser === 'object' ? ws.byUser[me.id] : undefined);
const withDraft = (ws, me, draft) => ({ byUser: { ...((ws && typeof ws === 'object' && ws.byUser && typeof ws.byUser === 'object') ? ws.byUser : {}), [me.id]: draft } });
const stampOf = (o, k) => { const t = Date.parse(o && o[k]); return isNaN(t) ? 0 : t; };

// What this caller may be sent out of the shared store. Never changes the store itself.
function scopeStore(store, me) {
  const out = { ...store };
  const d = draftOf(store.workspaceState, me);
  if (d === undefined) delete out.workspaceState; else out.workspaceState = d; // everybody gets only their own draft (the Admin too)
  if (Array.isArray(store.users)) out.users = me && me.isAdmin ? store.users : store.users.map(stripSecrets);
  if (!(me && me.isAdmin)) {
    if (Array.isArray(store.quotes)) out.quotes = me ? store.quotes.filter(q => ownsQuote(q, me)) : [];
    if (Array.isArray(store.quoteLogs)) out.quoteLogs = me ? store.quoteLogs.filter(l => ownsLog(l, me)) : [];
  }
  return out;
}

// A person who can only see their own entries saves their list back: keep everybody else's entries, replace only their own
function mergeOwnEntries(existing, incoming, me, owns, dateKey, cap) {
  const base = Array.isArray(existing) ? existing : [];
  if (!Array.isArray(incoming)) return base;
  const others = base.filter(x => !owns(x, me));
  const mine = incoming.filter(x => x && typeof x === 'object' && owns(x, me));
  const all = [...mine, ...others];
  all.sort((a, b) => stampOf(b, dateKey) - stampOf(a, dateKey)); // stable: newest first, as the page keeps them
  return cap && all.length > cap ? all.slice(0, cap) : all;
}

/* ------------------------------------------------------------- users list: who may change what */
const userKey = u => String((u && (u.email || u.username || u.id)) || '').trim().toLowerCase();

// For everyone who is not a signed-in admin. They can still ask for an account (sign-up) and ask for a password reset,
// but they cannot change anybody's role, status, password or details, and cannot remove anyone.
function restrictedUsersMerge(existing, incoming, makeId = () => 'u_' + crypto.randomBytes(6).toString('hex')) {
  const base = Array.isArray(existing) ? existing : [];
  if (!Array.isArray(incoming)) return base;
  if (!base.length) return incoming; // a brand-new database: the very first save creates the accounts, as it always did
  const out = base.map(u => ({ ...u }));
  const at = new Map(out.map((u, i) => [userKey(u), i]));
  const ids = new Set(out.map(u => String(u.id)));
  const now = Date.now();
  for (const inc of incoming) {
    if (!inc || typeof inc !== 'object') continue;
    const k = userKey(inc); if (!k) continue;
    const i = at.get(k);
    if (i === undefined) {
      if (inc.status !== 'pending') continue; // the only thing a visitor can add is a sign-up request
      let id = clean(inc.id, 60); if (!/^[A-Za-z0-9_.-]{3,60}$/.test(id) || ids.has(id)) id = makeId();
      ids.add(id); at.set(k, out.length);
      out.push({
        id, username: lc(inc.username) || lc(inc.email).split('@')[0], email: lc(inc.email), password: clean(inc.password, 200), name: clean(inc.name, 120),
        role: 'user', canEditMaster: false, canQuote: true, active: false, status: 'pending', requestNote: clean(inc.requestNote, 500),
        createdAt: clean(inc.createdAt, 40) || new Date(now).toISOString(), updatedAtMs: now
      });
      continue;
    }
    const cur = out[i];
    if (cur.role === 'admin') {
      // admin accounts can only receive a password-reset request (which the admin must approve)
    } else if (inc.status === 'pending' && (cur.status === 'pending' || cur.status === 'rejected' || cur.active === false)) {
      // somebody applies again (or corrects a request that is still waiting)
      const wasPending = cur.status === 'pending';
      cur.name = clean(inc.name, 120) || cur.name; cur.password = clean(inc.password, 200) || cur.password;
      cur.requestNote = clean(inc.requestNote, 500); cur.status = 'pending'; cur.active = false; cur.updatedAtMs = now;
      if (!wasPending) cur.createdAt = new Date(now).toISOString();
    }
    if (inc.resetRequested === true && cur.status !== 'pending') {
      cur.resetRequested = true; cur.requestedNewPassword = clean(inc.requestedNewPassword, 200);
      cur.resetRequestedAt = clean(inc.resetRequestedAt, 40) || new Date(now).toISOString();
    }
  }
  return out;
}

// Recovery key check (the same two built-in keys as before; RECOVERY_PIN in the environment replaces them)
function pinMatches(pin, { envPin, storedPin }) {
  const p = clean(pin, 100); if (!p) return false;
  if (envPin) return p.toUpperCase() === String(envPin).trim().toUpperCase();
  const master = clean(storedPin, 100) || 'GEPL2026';
  return p.toUpperCase() === master.toUpperCase() || p === '7256';
}

module.exports = { draftOf, withDraft, makeAuth, identify, identityOf, isLoginAllowed, stripSecrets, scopeStore, mergeOwnEntries, restrictedUsersMerge, ownsQuote, ownsLog, pinMatches, userKey };
