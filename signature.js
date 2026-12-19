// signature.js - each person's email signature, and the company default for people who have not made their own.
// Every value is cleaned to one short line and escaped before it goes into an email, so a signature can never add HTML.
'use strict';

const LIMITS = { closing: 60, name: 80, title: 80, phone: 40, phone2: 40, email: 120, company: 120, website: 120, address: 200 };
const FIELDS = Object.keys(LIMITS);
const oneLine = (v, max) => String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const esc = s => String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// What the page sends -> what we store
function cleanSig(input) {
  const o = input && typeof input === 'object' ? input : {};
  const out = { enabled: o.enabled !== false, showLogo: o.showLogo === true, updatedAt: new Date().toISOString() };
  for (const f of FIELDS) out[f] = oneLine(o[f], LIMITS[f]);
  if (out.website && !/^https?:\/\//i.test(out.website) && !/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(out.website)) out.website = '';
  if (out.email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(out.email)) out.email = '';
  return out;
}

const hasContent = s => !!s && FIELDS.some(f => f !== 'closing' && s[f]);

// The signature that is used for one person: their own when they made one and switched it on, otherwise the company
// default with their own name and Gmail filled in. null when there is nothing to show.
function effectiveSig(store, user) {
  const st = store && typeof store === 'object' ? store : {};
  const u = user || {};
  const mine = st.byUser && typeof st.byUser === 'object' ? st.byUser[String(u.id || '')] : null;
  if (mine && mine.enabled !== false && hasContent(mine)) return { ...mine, name: mine.name || oneLine(u.name, LIMITS.name), email: mine.email || oneLine(u.email, LIMITS.email), source: 'mine' };
  const def = st.default;
  if (!def || def.enabled === false || !hasContent({ ...def, name: def.name || u.name })) return null;
  return {
    ...def,
    name: def.name || oneLine(u.name, LIMITS.name),
    email: def.email || oneLine(u.email, LIMITS.email),
    source: 'default'
  };
}

const siteHref = w => (/^https?:\/\//i.test(w) ? w : 'https://' + w);

function sigHtml(sig, { logoUrl } = {}) {
  if (!sig) return '';
  const line = (v, style) => (v ? `<div style="${style}">${v}</div>` : '');
  const contact = [sig.phone && esc(sig.phone), sig.phone2 && esc(sig.phone2), sig.email && `<a href="mailto:${esc(sig.email)}" style="color:#17633F;text-decoration:none">${esc(sig.email)}</a>`, sig.website && `<a href="${esc(siteHref(sig.website))}" style="color:#17633F;text-decoration:none">${esc(sig.website)}</a>`].filter(Boolean);
  const text = [
    line(esc(sig.closing || 'Warm regards,'), 'margin-bottom:10px'),
    line(sig.name && `<b>${esc(sig.name)}</b>`, 'font-size:14px'),
    line(esc(sig.title), 'color:#5f6b59;font-size:13px'),
    line(sig.company && `<b>${esc(sig.company)}</b>`, 'color:#17633F;margin-top:2px'),
    line(contact.join(' &nbsp;|&nbsp; '), 'color:#5f6b59;font-size:12px;margin-top:2px'),
    line(esc(sig.address), 'color:#5f6b59;font-size:12px')
  ].join('');
  const logo = sig.showLogo && logoUrl ? `<td width="154" style="width:154px;padding:0 14px 0 0;vertical-align:middle;border-right:2px solid #F2AE12"><img src="${esc(logoUrl)}" alt="${esc(sig.company || 'Logo')}" width="140" style="display:block;width:140px;max-width:140px;height:auto;border:0"></td><td style="width:auto;padding:0 0 0 14px;vertical-align:top">` : '<td style="width:auto;vertical-align:top">';
  return `<table role="presentation" cellspacing="0" cellpadding="0" class="gepl-signature" style="width:auto;border-collapse:collapse;font-family:'Segoe UI',Arial,Helvetica,sans-serif;font-size:13px;line-height:1.45;color:#1b2414"><tr>${logo}${text}</td></tr></table>`;
}

function sigText(sig) {
  if (!sig) return '';
  return [sig.closing || 'Warm regards,', sig.name, sig.title, sig.company, [sig.phone, sig.phone2, sig.email, sig.website].filter(Boolean).join(' | '), sig.address].filter(Boolean).join('\n');
}

// True when the typed message already ends with this signature (or holds its name together with its phone or email),
// so the email does not show it twice.
function alreadyIn(message, sig) {
  if (!sig) return false;
  const m = String(message || '').toLowerCase().replace(/\s+/g, ' ');
  if (!m) return false;
  const name = String(sig.name || '').toLowerCase();
  const marks = [sig.phone, sig.email].map(x => String(x || '').toLowerCase().replace(/\s+/g, ' ')).filter(Boolean);
  return !!name && m.includes(name) && marks.some(x => m.includes(x));
}

module.exports = { cleanSig, effectiveSig, sigHtml, sigText, alreadyIn, hasContent, FIELDS, LIMITS };
