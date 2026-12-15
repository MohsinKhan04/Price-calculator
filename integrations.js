// integrations.js - each person's own sending Gmail and Cloudinary account, saved from inside the app.
// The Gmail App Password and the Cloudinary API secret are kept encrypted (AES-256-GCM) and are never sent back to any
// browser: the page only ever learns which fields are set. Everything here is pure helpers, so it can be tested alone.
'use strict';
const crypto = require('crypto');

const clean = (v, max = 300) => String(v === null || v === undefined ? '' : v).replace(/\u0000/g, '').trim().slice(0, max);
const isEmail = s => /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]{2,}$/.test(String(s || ''));

// The encryption key is derived from the server's own session secret (see server.js), so nobody has to set another
// variable. It stays the same across restarts, which is why saved credentials keep working.
function keyOf(secret) {
  return crypto.createHash('sha256').update('refinecalc-integrations|' + String(secret || '')).digest();
}

function encrypt(secret, plain) {
  const text = String(plain === null || plain === undefined ? '' : plain);
  if (!text) return '';
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyOf(secret), iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), body.toString('base64url')].join(':');
}

function decrypt(secret, blob) {
  const s = String(blob || '');
  if (!s) return '';
  const [v, iv, tag, body] = s.split(':');
  if (v !== 'v1' || !iv || !tag || !body) return '';
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', keyOf(secret), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8');
  } catch (_) {
    return ''; // wrong key or damaged value: behave as "not set up" rather than breaking the page
  }
}

// What the page sends -> the record we store. A blank secret field keeps the value already saved, so somebody can
// correct their Gmail address without retyping the App Password.
function fromInput(input, existing, secret) {
  const src = input && typeof input === 'object' ? input : {};
  const cur = existing && typeof existing === 'object' ? existing : {};
  const gmailUser = clean(src.gmailUser, 200).toLowerCase();
  const out = {
    gmailUser: isEmail(gmailUser) ? gmailUser : '',
    gmailAppPassword: clean(cur.gmailAppPassword, 500),
    cloudinaryCloudName: clean(src.cloudinaryCloudName, 120),
    cloudinaryApiKey: clean(src.cloudinaryApiKey, 120),
    cloudinaryApiSecret: clean(cur.cloudinaryApiSecret, 500),
    updatedAt: new Date().toISOString()
  };
  const pass = clean(src.gmailAppPassword, 200).replace(/\s+/g, ''); // Google shows it in groups of four
  if (pass) out.gmailAppPassword = encrypt(secret, pass);
  const cloudSecret = clean(src.cloudinaryApiSecret, 200);
  if (cloudSecret) out.cloudinaryApiSecret = encrypt(secret, cloudSecret);
  return out;
}

// Safe to send to a browser: what is set up, never the secrets themselves.
function publicView(record) {
  const r = record && typeof record === 'object' ? record : {};
  const hasGmailPassword = !!r.gmailAppPassword;
  const hasCloudinarySecret = !!r.cloudinaryApiSecret;
  return {
    gmailUser: r.gmailUser || '',
    hasGmailPassword,
    cloudinaryCloudName: r.cloudinaryCloudName || '',
    cloudinaryApiKey: r.cloudinaryApiKey || '',
    hasCloudinarySecret,
    emailReady: !!(r.gmailUser && hasGmailPassword),
    imagesReady: !!(r.cloudinaryCloudName && r.cloudinaryApiKey && hasCloudinarySecret),
    updatedAt: r.updatedAt || ''
  };
}

// The decrypted credentials the email and image code actually uses. null when this person has set up nothing.
function creds(record, secret) {
  const r = record && typeof record === 'object' ? record : {};
  const gmailUser = clean(r.gmailUser, 200);
  const gmailPass = decrypt(secret, r.gmailAppPassword);
  const cloud = clean(r.cloudinaryCloudName, 120);
  const apiKey = clean(r.cloudinaryApiKey, 120);
  const apiSecret = decrypt(secret, r.cloudinaryApiSecret);
  const out = {
    gmailUser: gmailUser && gmailPass ? gmailUser : '',
    gmailPass: gmailUser && gmailPass ? gmailPass : '',
    cloudinary: cloud && apiKey && apiSecret ? { cloud, apiKey, apiSecret } : null
  };
  return (out.gmailUser || out.cloudinary) ? out : null;
}

const isEmpty = record => {
  const r = record && typeof record === 'object' ? record : {};
  return !r.gmailUser && !r.gmailAppPassword && !r.cloudinaryCloudName && !r.cloudinaryApiKey && !r.cloudinaryApiSecret;
};

module.exports = { encrypt, decrypt, fromInput, publicView, creds, isEmpty, isEmail };
