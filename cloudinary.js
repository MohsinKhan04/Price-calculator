// cloudinary.js - stores quotation images on Cloudinary and returns their public link.
// A signed upload over the plain REST API, so the app keeps its dependency list unchanged (no SDK).
// Keys live only on the server (Render > Environment); the web page never sees them.
'use strict';
const crypto = require('crypto');
const https = require('https');

// `account` (optional) is the signed-in person's own Cloudinary account, saved in the app. When they have one it is used;
// otherwise the server's CLOUDINARY_* variables are.
function cloudinaryConfig(account) {
  const own = account && typeof account === 'object' ? account : null;
  const cloud = (own ? own.cloud : process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (own ? own.apiKey : process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (own ? own.apiSecret : process.env.CLOUDINARY_API_SECRET || '').trim();
  const folder = (process.env.CLOUDINARY_FOLDER || 'quotations').trim();
  const timeoutMs = Number(process.env.CLOUDINARY_TIMEOUT_MS) > 0 ? Number(process.env.CLOUDINARY_TIMEOUT_MS) : 20000;
  return { cloud, apiKey, apiSecret, folder, timeoutMs, enabled: !!cloud && !!apiKey && !!apiSecret };
}

function postMultipart(host, path, boundary, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    let done = false;
    const fin = (fn, v) => { if (!done) { done = true; fn(v); } };
    const req = https.request({
      method: 'POST', hostname: host, path, port: 443,
      headers: { 'Content-Type': 'multipart/form-data; boundary=' + boundary, 'Content-Length': body.length, Accept: 'application/json' }
    }, res => {
      const ch = []; res.on('data', d => ch.push(d));
      res.on('end', () => fin(resolve, { status: res.statusCode, text: Buffer.concat(ch).toString('utf8') }));
      res.on('error', e => fin(reject, e));
    });
    req.setTimeout(timeoutMs, () => { req.destroy(); fin(reject, new Error('Cloudinary did not answer in time')); });
    req.on('error', e => fin(reject, e));
    req.end(body);
  });
}

// Uploads a PNG/JPEG buffer and resolves { ok, url, publicId, error }. A failure never throws: the caller decides
// whether the quotation still goes out without the link.
async function uploadImage(buffer, { publicId = '', folder = '', mime = 'image/png', account = null } = {}) {
  const cfg = cloudinaryConfig(account);
  if (!cfg.enabled) return { ok: false, error: 'Cloudinary is not set up yet. Add your Cloudinary cloud name, API key and API secret in ⚙️ Email & Images (or CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET on the server).' };
  if (!buffer || !buffer.length) return { ok: false, error: 'The image was empty.' };

  const timestamp = Math.floor(Date.now() / 1000);
  const params = { timestamp: String(timestamp) };
  const f = String(folder || cfg.folder || '').trim();
  if (f) params.folder = f;
  if (publicId) params.public_id = String(publicId).replace(/[^\w\-./]+/g, '_').slice(0, 120);
  // Cloudinary signs the alphabetically sorted parameters, followed by the API secret.
  const toSign = Object.keys(params).sort().map(k => `${k}=${params[k]}`).join('&');
  const signature = crypto.createHash('sha1').update(toSign + cfg.apiSecret).digest('hex');

  const boundary = '----refinecalc' + crypto.randomBytes(8).toString('hex');
  const chunks = [];
  const field = (name, value) => chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  Object.keys(params).forEach(k => field(k, params[k]));
  field('api_key', cfg.apiKey);
  field('signature', signature);
  chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${(params.public_id || 'quotation')}.png"\r\nContent-Type: ${mime}\r\n\r\n`));
  chunks.push(buffer);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`));

  let r;
  try { r = await postMultipart('api.cloudinary.com', `/v1_1/${encodeURIComponent(cfg.cloud)}/image/upload`, boundary, Buffer.concat(chunks), cfg.timeoutMs); }
  catch (e) { return { ok: false, error: 'Could not reach Cloudinary (' + (e.code || e.message) + ').' }; }

  let j = null; try { j = JSON.parse(r.text); } catch (_) {}
  if (r.status >= 200 && r.status < 300 && j && j.secure_url) return { ok: true, url: String(j.secure_url), publicId: String(j.public_id || '') };
  const msg = (j && (j.error && (j.error.message || j.error)) ) || r.text.slice(0, 200) || 'no details';
  return { ok: false, error: `Cloudinary refused the image (HTTP ${r.status}): ${String(msg).slice(0, 300)}` };
}

module.exports = { cloudinaryConfig, uploadImage };
