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
const PROVIDERS = ['script', 'brevo', 'smtp'];
// A Google Apps Script web-app address (personal Gmail or Google Workspace).
const isScriptUrl = u => /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]{20,}\/exec$/.test(String(u || ''));

function fromInput(input, existing, secret) {
  const src = input && typeof input === 'object' ? input : {};
  const cur = existing && typeof existing === 'object' ? existing : {};
  const gmailUser = clean(src.gmailUser, 200).toLowerCase();
  const scriptUrl = clean(src.scriptUrl, 300);
  const out = {
    // How emails leave the server. 'smtp' = Gmail App Password over SMTP (blocked on Render's free plan),
    // 'script' = the Admin's own Gmail through a Google Apps Script web app (HTTPS), 'brevo' = Brevo's HTTPS API.
    provider: PROVIDERS.includes(src.provider) ? src.provider : (PROVIDERS.includes(cur.provider) ? cur.provider : 'smtp'),
    gmailUser: isEmail(gmailUser) ? gmailUser : '',
    gmailAppPassword: clean(cur.gmailAppPassword, 500),
    scriptUrl: isScriptUrl(scriptUrl) ? scriptUrl : '',
    scriptKey: clean(cur.scriptKey, 500),
    brevoApiKey: clean(cur.brevoApiKey, 1000),
    fromName: clean(src.fromName, 80).replace(/["<>]/g, ''),
    cloudinaryCloudName: clean(src.cloudinaryCloudName, 120),
    cloudinaryApiKey: clean(src.cloudinaryApiKey, 120),
    cloudinaryApiSecret: clean(cur.cloudinaryApiSecret, 500),
    updatedAt: new Date().toISOString()
  };
  const pass = clean(src.gmailAppPassword, 200).replace(/\s+/g, ''); // Google shows it in groups of four
  if (pass) out.gmailAppPassword = encrypt(secret, pass);
  const sKey = clean(src.scriptKey, 200).replace(/\s+/g, '');
  if (sKey) out.scriptKey = encrypt(secret, sKey);
  const bKey = clean(src.brevoApiKey, 400).replace(/\s+/g, '');
  if (bKey) out.brevoApiKey = encrypt(secret, bKey);
  const cloudSecret = clean(src.cloudinaryApiSecret, 200);
  if (cloudSecret) out.cloudinaryApiSecret = encrypt(secret, cloudSecret);
  return out;
}

function emailReadyOf(r) {
  if (!r.gmailUser) return false;
  const p = PROVIDERS.includes(r.provider) ? r.provider : 'smtp';
  if (p === 'script') return !!(r.scriptUrl && r.scriptKey);
  if (p === 'brevo') return !!r.brevoApiKey;
  return !!r.gmailAppPassword;
}

// Safe to send to a browser: what is set up, never the secrets themselves.
function publicView(record) {
  const r = record && typeof record === 'object' ? record : {};
  const hasGmailPassword = !!r.gmailAppPassword;
  const hasCloudinarySecret = !!r.cloudinaryApiSecret;
  return {
    provider: PROVIDERS.includes(r.provider) ? r.provider : 'smtp',
    gmailUser: r.gmailUser || '',
    fromName: r.fromName || '',
    scriptUrl: r.scriptUrl || '',
    hasScriptKey: !!r.scriptKey,
    hasBrevoKey: !!r.brevoApiKey,
    hasGmailPassword,
    cloudinaryCloudName: r.cloudinaryCloudName || '',
    cloudinaryApiKey: r.cloudinaryApiKey || '',
    hasCloudinarySecret,
    emailReady: emailReadyOf(r),
    imagesReady: !!(r.cloudinaryCloudName && r.cloudinaryApiKey && hasCloudinarySecret),
    updatedAt: r.updatedAt || ''
  };
}

// The decrypted credentials the email and image code actually uses. null when this person has set up nothing.
function creds(record, secret) {
  const r = record && typeof record === 'object' ? record : {};
  const provider = PROVIDERS.includes(r.provider) ? r.provider : 'smtp';
  const gmailUser = clean(r.gmailUser, 200);
  const gmailPass = decrypt(secret, r.gmailAppPassword);
  const scriptKey = decrypt(secret, r.scriptKey);
  const brevoKey = decrypt(secret, r.brevoApiKey);
  const cloud = clean(r.cloudinaryCloudName, 120);
  const apiKey = clean(r.cloudinaryApiKey, 120);
  const apiSecret = decrypt(secret, r.cloudinaryApiSecret);
  const ready = !!gmailUser && (provider === 'script' ? !!(r.scriptUrl && scriptKey) : provider === 'brevo' ? !!brevoKey : !!gmailPass);
  const out = {
    provider,
    gmailUser: ready ? gmailUser : '',
    gmailPass: ready && provider === 'smtp' ? gmailPass : '',
    scriptUrl: ready && provider === 'script' ? clean(r.scriptUrl, 300) : '',
    scriptKey: ready && provider === 'script' ? scriptKey : '',
    brevoKey: ready && provider === 'brevo' ? brevoKey : '',
    fromName: clean(r.fromName, 80),
    cloudinary: cloud && apiKey && apiSecret ? { cloud, apiKey, apiSecret } : null
  };
  return (out.gmailUser || out.cloudinary) ? out : null;
}

const isEmpty = record => {
  const r = record && typeof record === 'object' ? record : {};
  return !r.gmailUser && !r.gmailAppPassword && !r.scriptUrl && !r.scriptKey && !r.brevoApiKey && !r.cloudinaryCloudName && !r.cloudinaryApiKey && !r.cloudinaryApiSecret;
};

module.exports = { encrypt, decrypt, fromInput, publicView, creds, isEmpty, isEmail, isScriptUrl, PROVIDERS };
