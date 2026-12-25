// crmflow.js - CRM module "Leads to Purchase Order", built to the SOP (v2 roles / escalation / metrics, detailed v1.1).
// Stage 1 Leads (manual, Excel/CSV import, Google Sheet sync, duplicate check, assignment, activity log, follow-ups)
// Stage 2 Quotations against the lead (versions R0, R1…, sent date + channel, revision note, discount approval note, expiry)
// Stage 3 Won / Lost (lost reason + remark mandatory, competitor and price), reopen by managers
// Stage 4 Purchase orders (many per lead), dispatches with partial deliveries, proof of delivery, non-delivery reasons
//         with Sales Manager approval
// Plus CRM roles and permissions, an audit log nobody can edit, escalation timers with reminder emails, and settings.
// Everything is in its own tables (prefix crm_flow_ / crm_leads / crm_pos), so the existing app data is untouched.
'use strict';
const crypto = require('crypto');
const http = require('http');
const https = require('https');

const TZ_OFFSET = (process.env.APP_TIMEZONE_OFFSET || '+05:30').trim();
const TZ_MS = (() => { const m = /^([+-])(\d\d):(\d\d)$/.exec(TZ_OFFSET) || ['', '+', '05', '30']; return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 60000; })();
class HttpError extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra || {}; } }

const nowIso = () => new Date().toISOString();
const pad = (n, w) => String(n).padStart(w, '0');
const localDate = (d = new Date()) => { const x = new Date(new Date(d).getTime() + TZ_MS); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1, 2)}-${pad(x.getUTCDate(), 2)}`; };
const todayYmd = () => localDate();
const isYmd = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(new Date(s + 'T00:00:00Z'));
const str = (v, max = 500) => (v === null || v === undefined ? '' : String(v)).replace(/\u0000/g, '').trim().slice(0, max);
const one = (v, max = 300) => str(v, max).replace(/[\r\n]+/g, ' ');
const numOr = (v, d = null) => { if (v === null || v === undefined || v === '') return d; const n = Number(String(v).replace(/[, ₹]/g, '')); return Number.isFinite(n) ? n : d; };
const isEmail = s => /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]{2,}$/.test(s);
const GST_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const cleanMobile = v => { let d = String(v || '').replace(/\D/g, ''); if (d.length === 12 && d.startsWith('91')) d = d.slice(2); if (d.length === 11 && d.startsWith('0')) d = d.slice(1); return d; };
const HOUR = 3600000, DAY = 24 * HOUR;

/* ---------------------------------------------------------------- reference lists (defaults from the SOP) */
const ROLES = {
  lead_entry: 'Lead Entry Executive', sales_exec: 'Sales Executive', sales_mgr: 'Sales Manager',
  senior_mgr: 'Senior Manager / Management', dispatch: 'Dispatch / Logistics', crm_admin: 'CRM Admin'
};
const LEAD_STATUSES = ['New', 'Contacted', 'Qualified', 'Quoted', 'Negotiation', 'Won', 'Lost', 'Disqualified', 'Completed'];
const PO_STATUSES = ['Open', 'Partially delivered', 'Delivered', 'Not delivered - pending approval', 'Closed - not delivered'];
const DEFAULT_SETTINGS = {
  sources: ['IndiaMART', 'TradeIndia', 'JustDial', 'Website', 'Existing customer', 'Other'],
  channels: ['Call', 'WhatsApp', 'Email', 'Visit', 'Meeting', 'PO received directly'],
  sendChannels: ['App email', 'Gmail', 'WhatsApp', 'By hand'],
  lostReasons: ['Price too high', 'Bought from competitor', 'Delivery time not acceptable', 'Product or specification mismatch', 'Payment terms not agreed',
    'Requirement cancelled or postponed', 'No response from customer', 'Minimum order quantity not met', 'Location not serviceable', 'Other'],
  disqualifyReasons: ['Spam', 'Duplicate', 'Wrong product', 'Not serviceable', 'Unreachable', 'Other'],
  nonDeliveryReasons: ['Stock not available', 'Production delay', 'Transport or logistics issue', 'Payment not received', 'Customer cancelled order',
    'Customer not ready to receive', 'Quality issue or rejection', 'Wrong address or documents', 'Other'],
  highValueLimit: 500000,        // Rs; a Lost lead above this goes to the Senior Manager the same day
  quoteValidityDays: 15,
  targets: {                     // starting targets from the SOP; changed only by the Senior Manager (logged with date)
    sameDayEntry: 95, firstResponseHours: 24, duplicateRate: 5, quoteTurnaroundDays: 2, leadToQuote: 70, winRateCount: 30,
    winRateValue: 30, avgRevisions: 2, avgDiscount: 3, otherLostShare: 10, onTimeDelivery: 95, nonDeliveryRate: 2
  },
  targetsApproved: null,         // { by, at, note }
  sheetCsvUrl: '',               // Google Sheet "Publish to web" CSV link for live sync
  syncMinutes: 15,
  importMapping: null,           // saved column mapping for Excel/CSV import { field: header }
  workingDays: [1, 2, 3, 4, 5, 6], // Monday–Saturday (Sunday off)
  emailEscalations: true
};
// SOP lead-sheet columns -> CRM field (header text matched loosely)
const IMPORT_FIELDS = [
  ['enquiryDate', 'Enquiry date', true], ['source', 'Source', true], ['sourceRef', 'Enquiry ID', false], ['company', 'Company name', true],
  ['contact', 'Contact person', true], ['mobile', 'Mobile', false], ['email', 'Email', false], ['city', 'City', true], ['state', 'State', false],
  ['gstin', 'GST number', false], ['product', 'Product', true], ['qty', 'Quantity', false], ['unit', 'Unit', false],
  ['deliveryTown', 'Delivery town', false], ['notes', 'Requirement notes', false]
];

/* ---------------------------------------------------------------- permissions (SOP permission matrix) */
// 'super' = an app Admin who has not been given a CRM role: can do everything (small teams where the owner runs the CRM).
const MATRIX = {
  addLead:      ['lead_entry', 'sales_exec', 'sales_mgr', 'crm_admin', 'super'],
  importLeads:  ['lead_entry', 'sales_mgr', 'crm_admin', 'super'],
  assign:       ['sales_mgr', 'senior_mgr', 'crm_admin', 'super'],
  workLead:     ['sales_exec', 'sales_mgr', 'super'],            // activities, qualify, quotations, sent, follow-ups
  discountNote: ['sales_exec', 'sales_mgr', 'senior_mgr', 'super'],
  outcome:      ['sales_exec', 'sales_mgr', 'super'],            // Won / Lost
  reopen:       ['sales_mgr', 'senior_mgr', 'super'],
  disqualify:   ['sales_exec', 'sales_mgr', 'crm_admin', 'super'],
  createPo:     ['sales_exec', 'sales_mgr', 'super'],
  dispatch:     ['dispatch', 'super'],
  ndRequest:    ['dispatch', 'super'],
  ndApprove:    ['sales_mgr', 'senior_mgr', 'super'],
  lostReview:   ['sales_mgr', 'senior_mgr', 'super'],
  settings:     ['crm_admin', 'super'],                          // reason lists, sheet sync, mapping
  targets:      ['senior_mgr', 'super'],                         // targets and the high-value limit
  merge:        ['crm_admin', 'super'],
  viewAll:      ['senior_mgr', 'crm_admin', 'super']
};

function createCrmFlow({ pool, authenticate, getUsers, sendNotice, publicUrl }) {
  let ready = false;
  const log = (...a) => console.log('[crm-flow]', ...a);
  const users = () => (typeof getUsers === 'function' ? getUsers() || [] : []).filter(u => u && u.status !== 'pending' && u.status !== 'rejected' && u.active !== false);
  const userRec = id => (typeof getUsers === 'function' ? getUsers() || [] : []).find(u => u && String(u.id) === String(id));
  const roleOfUser = u => { if (!u) return 'none'; if (ROLES[u.crmRole]) return u.crmRole; if (u.role === 'admin') return 'super'; if (u.role === 'user' || u.canQuote === true) return 'sales_exec'; return 'none'; };
  const roleOf = me => roleOfUser(userRec(me.id) || { role: me.isAdmin ? 'admin' : 'user', canQuote: me.canQuote });
  const can = (me, action) => (MATRIX[action] || []).includes(roleOf(me));
  const need = (me, action, msg) => { if (!can(me, action)) throw new HttpError(403, msg || 'Your CRM role does not allow this.'); };
  const nameOf = id => { const u = userRec(id); return u ? one(u.name || u.username || u.email, 120) : ''; };
  const teamOf = mgrId => users().filter(u => String(u.crmManagerId || '') === String(mgrId)).map(u => String(u.id));
  const usersWithRole = (...roles) => users().filter(u => roles.includes(roleOfUser(u)));

  async function tx(fn) {
    const c = await pool.connect();
    try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
    catch (e) { try { await c.query('ROLLBACK'); } catch (_) {} throw e; }
    finally { c.release(); }
  }

  const SCHEMA = `
  CREATE TABLE IF NOT EXISTS crm_flow_counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS crm_leads (
    id TEXT PRIMARY KEY, status TEXT NOT NULL, owner_id TEXT NOT NULL DEFAULT '', created_by_id TEXT NOT NULL DEFAULT '',
    data JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL);
  CREATE INDEX IF NOT EXISTS crm_leads_owner_idx ON crm_leads (owner_id);
  CREATE INDEX IF NOT EXISTS crm_leads_status_idx ON crm_leads (status);
  CREATE TABLE IF NOT EXISTS crm_pos (
    id TEXT PRIMARY KEY, lead_id TEXT NOT NULL REFERENCES crm_leads(id), status TEXT NOT NULL, owner_id TEXT NOT NULL DEFAULT '',
    data JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL);
  CREATE INDEX IF NOT EXISTS crm_pos_lead_idx ON crm_pos (lead_id);
  CREATE TABLE IF NOT EXISTS crm_flow_files (id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, data BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL, created_by_id TEXT NOT NULL DEFAULT '', entity_id TEXT NOT NULL DEFAULT '');
  CREATE TABLE IF NOT EXISTS crm_flow_log (id TEXT PRIMARY KEY, at TIMESTAMPTZ NOT NULL, actor_id TEXT NOT NULL DEFAULT '', actor_name TEXT NOT NULL DEFAULT '',
    entity TEXT NOT NULL, entity_id TEXT NOT NULL, action TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', detail JSONB);
  CREATE INDEX IF NOT EXISTS crm_flow_log_entity_idx ON crm_flow_log (entity_id, at);
  CREATE INDEX IF NOT EXISTS crm_flow_log_at_idx ON crm_flow_log (at);
  CREATE TABLE IF NOT EXISTS crm_flow_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL);
  CREATE TABLE IF NOT EXISTS crm_flow_imported (key TEXT PRIMARY KEY, lead_id TEXT NOT NULL, at TIMESTAMPTZ NOT NULL);
  CREATE TABLE IF NOT EXISTS crm_flow_esc (key TEXT PRIMARY KEY, trigger TEXT NOT NULL, entity_id TEXT NOT NULL, owner_id TEXT NOT NULL DEFAULT '',
    level INTEGER NOT NULL DEFAULT -1, first_at TIMESTAMPTZ NOT NULL, level_at TIMESTAMPTZ, notified INTEGER NOT NULL DEFAULT -1,
    resolved_at TIMESTAMPTZ, detail JSONB);
  CREATE INDEX IF NOT EXISTS crm_flow_esc_open_idx ON crm_flow_esc (resolved_at);
  CREATE OR REPLACE FUNCTION crm_flow_protect() RETURNS trigger AS $fn$
  BEGIN RAISE EXCEPTION 'crm: rows in % are permanent and cannot be % through the application', TG_TABLE_NAME, lower(TG_OP); END;
  $fn$ LANGUAGE plpgsql;
  DROP TRIGGER IF EXISTS crm_flow_log_frozen ON crm_flow_log;
  CREATE TRIGGER crm_flow_log_frozen BEFORE UPDATE OR DELETE ON crm_flow_log FOR EACH ROW EXECUTE FUNCTION crm_flow_protect();
  DROP TRIGGER IF EXISTS crm_leads_nodelete ON crm_leads;
  CREATE TRIGGER crm_leads_nodelete BEFORE DELETE ON crm_leads FOR EACH ROW EXECUTE FUNCTION crm_flow_protect();
  DROP TRIGGER IF EXISTS crm_pos_nodelete ON crm_pos;
  CREATE TRIGGER crm_pos_nodelete BEFORE DELETE ON crm_pos FOR EACH ROW EXECUTE FUNCTION crm_flow_protect();
  `;

  async function init() {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('SELECT pg_advisory_xact_lock(748209)');
      await c.query(SCHEMA);
      await c.query('COMMIT');
    } catch (e) { try { await c.query('ROLLBACK'); } catch (_) {} throw e; }
    finally { c.release(); }
    ready = true;
    log('lead / PO tables ready');
  }

  async function nextNo(db, prefix) {
    const y = todayYmd().slice(0, 4), name = `${prefix}-${y}`;
    const r = await db.query('INSERT INTO crm_flow_counters (name, value) VALUES ($1, 1) ON CONFLICT (name) DO UPDATE SET value = crm_flow_counters.value + 1 RETURNING value', [name]);
    return `${prefix}-${y}-${pad(Number(r.rows[0].value), 5)}`;
  }
  async function audit(db, me, entity, entityId, action, summary, detail) {
    await db.query('INSERT INTO crm_flow_log (id, at, actor_id, actor_name, entity, entity_id, action, summary, detail) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      ['FL-' + crypto.randomUUID(), nowIso(), me ? me.id : '', me ? (me.name || '') : 'System', entity, entityId, action, one(summary, 400), JSON.stringify(detail || {})]);
  }

  /* ---------- settings ---------- */
  let settingsCache = null;
  async function getSettings() {
    if (settingsCache) return settingsCache;
    const r = await pool.query("SELECT value FROM crm_flow_settings WHERE key = 'settings'");
    const v = r.rows[0] ? r.rows[0].value : {};
    settingsCache = { ...DEFAULT_SETTINGS, ...v, targets: { ...DEFAULT_SETTINGS.targets, ...(v.targets || {}) } };
    return settingsCache;
  }
  async function saveSettings(me, patch) {
    const cur = await getSettings();
    const next = { ...cur };
    const list = (v, max = 30) => (Array.isArray(v) ? v : String(v || '').split('\n')).map(x => one(x, 80)).filter(Boolean).slice(0, max);
    const changed = [];
    const setList = k => { if (patch[k] !== undefined) { const l = list(patch[k]); if (!l.length) throw new HttpError(400, 'A list cannot be empty.'); if (['lostReasons', 'nonDeliveryReasons', 'disqualifyReasons'].includes(k) && !l.includes('Other')) l.push('Other'); next[k] = l; changed.push(k); } };
    if (['sources', 'channels', 'sendChannels', 'lostReasons', 'nonDeliveryReasons', 'disqualifyReasons', 'sheetCsvUrl', 'syncMinutes', 'importMapping', 'quoteValidityDays', 'emailEscalations', 'workingDays'].some(k => patch[k] !== undefined)) {
      need(me, 'settings', 'Only the CRM Admin can change reason lists, sync and import settings.');
      ['sources', 'channels', 'sendChannels', 'lostReasons', 'nonDeliveryReasons', 'disqualifyReasons'].forEach(setList);
      if (patch.sheetCsvUrl !== undefined) {
        const u = one(patch.sheetCsvUrl, 600);
        if (u && !/^https:\/\/docs\.google\.com\//.test(u)) throw new HttpError(400, 'Paste the Google Sheet "Publish to web" CSV link (it starts with https://docs.google.com/).');
        next.sheetCsvUrl = u; changed.push('sheetCsvUrl');
      }
      if (patch.syncMinutes !== undefined) { next.syncMinutes = Math.min(Math.max(Math.round(numOr(patch.syncMinutes, 15)), 5), 240); changed.push('syncMinutes'); }
      if (patch.quoteValidityDays !== undefined) { next.quoteValidityDays = Math.min(Math.max(Math.round(numOr(patch.quoteValidityDays, 15)), 1), 120); changed.push('quoteValidityDays'); }
      if (patch.emailEscalations !== undefined) { next.emailEscalations = !!patch.emailEscalations; changed.push('emailEscalations'); }
      if (patch.workingDays !== undefined && Array.isArray(patch.workingDays)) { const wd = patch.workingDays.map(Number).filter(d => d >= 0 && d <= 6); if (wd.length) { next.workingDays = [...new Set(wd)]; changed.push('workingDays'); } }
      if (patch.importMapping !== undefined) { const m = {}; IMPORT_FIELDS.forEach(([k]) => { if (patch.importMapping && patch.importMapping[k]) m[k] = one(patch.importMapping[k], 80); }); next.importMapping = m; changed.push('importMapping'); }
    }
    if (patch.targets !== undefined || patch.highValueLimit !== undefined) {
      need(me, 'targets', 'Targets and the high-value limit are changed only by the Senior Manager.');
      if (patch.targets) { const t = { ...cur.targets }; Object.keys(DEFAULT_SETTINGS.targets).forEach(k => { if (patch.targets[k] !== undefined) { const n = numOr(patch.targets[k]); if (n !== null && n >= 0) t[k] = n; } }); next.targets = t; }
      if (patch.highValueLimit !== undefined) { const n = numOr(patch.highValueLimit); if (n === null || n < 0) throw new HttpError(400, 'High-value limit must be a number of rupees.'); next.highValueLimit = n; }
      next.targetsApproved = { by: me.name, byId: me.id, at: nowIso(), note: one(patch.approvalNote, 200) };
      changed.push('targets');
    }
    if (!changed.length) return cur;
    await tx(async db => {
      await db.query("INSERT INTO crm_flow_settings (key, value, updated_at) VALUES ('settings', $1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at", [JSON.stringify(next), nowIso()]);
      await audit(db, me, 'settings', 'settings', 'settings.changed', `CRM settings changed: ${changed.join(', ')}`, { changed, targets: next.targets, highValueLimit: next.highValueLimit });
    });
    settingsCache = next;
    return next;
  }

  /* ---------- working-day arithmetic ---------- */
  function addWorkingDays(startMs, days, s) {
    const wd = (s && s.workingDays) || DEFAULT_SETTINGS.workingDays;
    let t = startMs, left = days;
    while (left > 0) {
      t += DAY;
      const dow = new Date(t + TZ_MS).getUTCDay();
      if (wd.includes(dow)) left -= 1;
    }
    return t;
  }
  function workingDaysBetween(aMs, bMs, s) {
    const wd = (s && s.workingDays) || DEFAULT_SETTINGS.workingDays;
    if (!(bMs > aMs)) return 0;
    let n = 0, t = aMs;
    while (t + DAY <= bMs) { t += DAY; if (wd.includes(new Date(t + TZ_MS).getUTCDay())) n += 1; }
    return n + (bMs - t) / DAY * (wd.includes(new Date(bMs + TZ_MS).getUTCDay()) ? 1 : 0);
  }

  /* ---------- visibility ---------- */
  function leadVisible(me, row) {
    const r = roleOf(me);
    if (['super', 'senior_mgr', 'crm_admin'].includes(r)) return true;
    if (r === 'sales_mgr') return !row.owner_id || row.owner_id === me.id || teamOf(me.id).includes(row.owner_id) || teamOf(me.id).length === 0;
    if (r === 'sales_exec') return row.owner_id === me.id;
    if (r === 'lead_entry') return row.created_by_id === me.id;
    if (r === 'dispatch') return !!row.has_po;
    return false;
  }
  const isOwnerOrMgr = (me, row) => { const r = roleOf(me); return r === 'super' || r === 'sales_mgr' || (r === 'sales_exec' && row.owner_id === me.id); };

  const leadOut = (row, extra = {}) => {
    const d = row.data || {};
    return { id: row.id, status: row.status, ownerId: row.owner_id, ownerName: row.owner_id ? (nameOf(row.owner_id) || d.ownerName || '') : '', createdById: row.created_by_id, createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at, updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at, ...d, ...extra };
  };
  const poOut = row => ({ id: row.id, leadId: row.lead_id, status: row.status, ownerId: row.owner_id, ownerName: nameOf(row.owner_id), createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at, updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at, ...(row.data || {}) });

  async function loadLead(db, id, me, forUpdate) {
    const r = await db.query(`SELECT l.*, EXISTS (SELECT 1 FROM crm_pos p WHERE p.lead_id = l.id) AS has_po FROM crm_leads l WHERE l.id = $1${forUpdate ? ' FOR UPDATE OF l' : ''}`, [one(id, 40)]);
    const row = r.rows[0];
    if (!row || (me && !leadVisible(me, row))) throw new HttpError(404, 'Lead not found.');
    return row;
  }
  async function saveLead(db, row, status, ownerId) {
    await db.query('UPDATE crm_leads SET status = $2, owner_id = $3, data = $4, updated_at = $5 WHERE id = $1', [row.id, status || row.status, ownerId === undefined ? row.owner_id : ownerId, JSON.stringify(row.data), nowIso()]);
  }

  /* ---------- leads: clean + duplicate check ---------- */
  async function cleanLeadInput(b, s, { forImport = false } = {}) {
    const o = {
      kind: b.kind === 'existing' ? 'existing' : 'new',
      enquiryDate: isYmd(b.enquiryDate) ? b.enquiryDate : todayYmd(),
      source: one(b.source, 60) || (b.kind === 'existing' ? 'Existing customer' : ''),
      sourceRef: one(b.sourceRef, 80),
      channel: one(b.channel, 40),
      company: one(b.company, 160), contact: one(b.contact, 120), mobile: cleanMobile(b.mobile), email: one(b.email, 160).toLowerCase(),
      city: one(b.city, 80), state: one(b.state, 80), gstin: one(b.gstin, 20).toUpperCase().replace(/\s+/g, ''),
      product: one(b.product, 120), qty: numOr(b.qty), unit: one(b.unit, 20), deliveryTown: one(b.deliveryTown, 80),
      requiredBy: isYmd(b.requiredBy) ? b.requiredBy : '', notes: str(b.notes, 2000), customerId: one(b.customerId, 40)
    };
    const errs = [];
    if (o.company.length < 2) errs.push('Company name is required');
    if (!o.contact && o.kind === 'new') errs.push('Contact person is required');
    if (!o.mobile && !o.email) errs.push('Mobile or email is required');
    if (o.mobile && o.mobile.length !== 10) errs.push('Mobile must be 10 digits');
    if (o.email && !isEmail(o.email)) errs.push('Email does not look right');
    if (o.gstin && !GST_RE.test(o.gstin)) errs.push('GST number must be 15 characters like 27ABCDE1234F1Z5');
    if (!o.city && o.kind === 'new') errs.push('City is required');
    if (!o.product) errs.push('Product is required');
    if (o.kind === 'new' && !o.source) errs.push('Source is required');
    if (o.source && !s.sources.includes(o.source)) { if (forImport) errs.push(`Source "${o.source}" is not in the list (${s.sources.join(', ')})`); else o.source = 'Other'; }
    return { lead: o, errors: errs };
  }
  async function findMatches(db, o, excludeId) {
    const out = { customer: null, openLead: null };
    const conds = [], params = [];
    const p = v => { params.push(v); return '$' + params.length; };
    try {
      if (o.mobile) conds.push(`regexp_replace(mobile, '\\D', '', 'g') LIKE ${p('%' + o.mobile)}`);
      if (o.email) conds.push(`email_key = ${p(o.email)}`);
      if (o.gstin) conds.push(`gst_key = ${p(o.gstin)}`);
      if (conds.length) {
        const r = await db.query(`SELECT id, name, owner_id FROM crm_customers WHERE status <> 'archived' AND (${conds.join(' OR ')}) LIMIT 1`, params);
        if (r.rows[0]) out.customer = { id: r.rows[0].id, name: r.rows[0].name, ownerId: r.rows[0].owner_id };
      }
    } catch (_) { /* customer tables not there yet */ }
    const lc = [], lp = [];
    const q = v => { lp.push(v); return '$' + lp.length; };
    if (o.mobile) lc.push(`data->>'mobile' = ${q(o.mobile)}`);
    if (o.email) lc.push(`data->>'email' = ${q(o.email)}`);
    if (o.gstin) lc.push(`data->>'gstin' = ${q(o.gstin)}`);
    if (o.sourceRef) lc.push(`(data->>'sourceRef' = ${q(o.sourceRef)} AND data->>'source' = ${q(o.source)})`);
    if (lc.length) {
      let sql = `SELECT id, data->>'company' AS company, data->>'product' AS product, status FROM crm_leads WHERE status NOT IN ('Won','Lost','Disqualified','Completed') AND (${lc.join(' OR ')})`;
      if (excludeId) sql += ` AND id <> ${q(excludeId)}`;
      const r = await db.query(sql + ' LIMIT 1', lp);
      if (r.rows[0]) out.openLead = r.rows[0];
    }
    return out;
  }

  async function createLead(db, me, o, { via = 'manual', autoOwn = true } = {}) {
    const s = await getSettings();
    const m = await findMatches(db, o);
    if (m.customer) { o.kind = 'existing'; o.customerId = o.customerId || m.customer.id; o.customerName = m.customer.name; }
    if (m.openLead) { o.dupOf = m.openLead.id; o.dupFlag = true; }
    const id = await nextNo(db, 'LD');
    const t = nowIso();
    const r = roleOf(me);
    let owner = '';
    if (autoOwn && (r === 'sales_exec')) owner = me.id;                // a Sales Executive's own lead is theirs
    if (o.ownerId && can(me, 'assign')) owner = one(o.ownerId, 60);
    delete o.ownerId;
    const data = { ...o, via, activities: [], quotes: [], enteredSameDay: o.enquiryDate >= localDate(t), assignedAt: owner ? t : null, ownerName: owner ? nameOf(owner) : '' };
    await db.query('INSERT INTO crm_leads (id, status, owner_id, created_by_id, data, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$6)', [id, 'New', owner, me.id, JSON.stringify(data), t]);
    await audit(db, me, 'lead', id, 'lead.created', `Lead ${id} created (${via}) for ${o.company} - ${o.product}`, { via, kind: o.kind, dupOf: o.dupOf || null, customerId: o.customerId || null, owner });
    return { id, dupOf: o.dupOf || null, existing: o.kind === 'existing', customer: m.customer };
  }

  /* ---------- list / get ---------- */
  async function listLeads(me, q) {
    const r = await pool.query(`SELECT l.*, EXISTS (SELECT 1 FROM crm_pos p WHERE p.lead_id = l.id) AS has_po FROM crm_leads l ORDER BY l.updated_at DESC LIMIT 5000`);
    let rows = r.rows.filter(row => leadVisible(me, row));
    const st = one(q.status, 40), owner = one(q.owner, 60), search = one(q.q, 80).toLowerCase();
    if (st === 'open') rows = rows.filter(x => !['Won', 'Lost', 'Disqualified', 'Completed'].includes(x.status));
    else if (st === 'unassigned') rows = rows.filter(x => !x.owner_id && !['Lost', 'Disqualified'].includes(x.status));
    else if (st === 'duplicates') rows = rows.filter(x => x.data && x.data.dupFlag);
    else if (st && st !== 'all') rows = rows.filter(x => x.status === st);
    if (owner) rows = rows.filter(x => x.owner_id === owner);
    if (search) rows = rows.filter(x => { const d = x.data || {}; return [x.id, d.company, d.contact, d.mobile, d.email, d.product, d.city, d.gstin, d.sourceRef].some(v => String(v || '').toLowerCase().includes(search)); });
    return rows.map(row => leadOut(row, { activities: undefined, activityCount: (row.data.activities || []).length, lastActivityAt: lastActivityAt(row.data), hasPo: row.has_po }));
  }
  const lastActivityAt = d => { const a = (d.activities || []).slice(-1)[0]; const qs = (d.quotes || []).map(x => x.sentAt).filter(Boolean).sort().slice(-1)[0]; return [a && a.at, qs].filter(Boolean).sort().slice(-1)[0] || null; };

  async function getLead(me, id) {
    const row = await loadLead(pool, id, me);
    const pos = (await pool.query('SELECT * FROM crm_pos WHERE lead_id = $1 ORDER BY created_at', [row.id])).rows.map(poOut);
    const hist = (await pool.query('SELECT at, actor_name, action, summary FROM crm_flow_log WHERE entity_id = $1 OR entity_id = ANY($2) ORDER BY at DESC LIMIT 200', [row.id, pos.map(p => p.id)])).rows;
    let customerHistory = null;
    if (row.data.customerId) {
      try {
        const qn = await pool.query('SELECT id, quotation_date, status, revision_no FROM crm_quotations WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 10', [row.data.customerId]);
        const other = await pool.query("SELECT id, status, data->>'product' AS product, created_at FROM crm_leads WHERE data->>'customerId' = $1 AND id <> $2 ORDER BY created_at DESC LIMIT 10", [row.data.customerId, row.id]);
        const opos = await pool.query("SELECT p.id, p.status, p.data->>'customerPoNo' AS po_no, p.data->'nd'->>'reason' AS nd_reason FROM crm_pos p JOIN crm_leads l ON l.id = p.lead_id WHERE l.data->>'customerId' = $1 AND p.lead_id <> $2 ORDER BY p.created_at DESC LIMIT 10", [row.data.customerId, row.id]);
        customerHistory = { quotations: qn.rows, leads: other.rows, pos: opos.rows };
      } catch (_) { customerHistory = null; }
    }
    return { lead: leadOut(row, { hasPo: row.has_po }), pos, history: hist, customerHistory, can: permsFor(me, row) };
  }
  function permsFor(me, row) {
    const own = isOwnerOrMgr(me, row);
    return {
      edit: own || (roleOf(me) === 'lead_entry' && row.created_by_id === me.id && row.status === 'New') || can(me, 'settings'),
      assign: can(me, 'assign'), work: can(me, 'workLead') && own, outcome: can(me, 'outcome') && own, reopen: can(me, 'reopen'),
      disqualify: can(me, 'disqualify') && (own || roleOf(me) === 'crm_admin'), createPo: can(me, 'createPo') && own,
      discount: can(me, 'discountNote') && (own || roleOf(me) === 'senior_mgr'), merge: can(me, 'merge'), lostReview: can(me, 'lostReview'),
      dispatch: can(me, 'dispatch'), ndRequest: can(me, 'ndRequest'), ndApprove: can(me, 'ndApprove')
    };
  }

  /* ---------- lead actions ---------- */
  const OPEN = s => !['Won', 'Lost', 'Disqualified', 'Completed'].includes(s);
  async function leadAction(me, id, b) {
    const s = await getSettings();
    const act = one(b.action, 40);
    return tx(async db => {
      const row = await loadLead(db, id, me, true);
      const d = row.data; const t = nowIso();
      const perms = permsFor(me, row);
      let status = row.status, owner;
      const pushAct = (type, note, extra) => { d.activities = d.activities || []; const a = { id: crypto.randomUUID().slice(0, 8), at: t, by: me.id, byName: me.name, type, note: str(note, 1500), ...(extra || {}) }; d.activities.push(a); return a; };
      switch (act) {
        case 'edit': {
          if (!perms.edit) throw new HttpError(403, 'You cannot edit this lead.');
          const { lead: o, errors } = await cleanLeadInput({ ...d, ...b.lead, kind: d.kind }, s);
          if (errors.length) throw new HttpError(400, errors.join('. ') + '.');
          ['enquiryDate', 'source', 'sourceRef', 'channel', 'company', 'contact', 'mobile', 'email', 'city', 'state', 'gstin', 'product', 'qty', 'unit', 'deliveryTown', 'requiredBy', 'notes'].forEach(k => { d[k] = o[k]; });
          if (b.lead && b.lead.customerId !== undefined) { d.customerId = one(b.lead.customerId, 40); d.customerName = one(b.lead.customerName, 160); if (d.customerId) d.kind = 'existing'; }
          await audit(db, me, 'lead', row.id, 'lead.edited', `Lead details edited`, { lead: o });
          break;
        }
        case 'assign': {
          if (!perms.assign) throw new HttpError(403, 'Only the Sales Manager assigns leads.');
          const to = one(b.ownerId, 60);
          const u = to ? userRec(to) : null;
          if (to && (!u || u.active === false)) throw new HttpError(400, 'That user was not found.');
          owner = to; d.ownerName = to ? nameOf(to) : '';
          if (to && !d.assignedAt) d.assignedAt = t;
          if (to && row.owner_id && row.owner_id !== to) { d.assignedAt = t; d.reassigned = (d.reassigned || 0) + 1; }
          await audit(db, me, 'lead', row.id, 'lead.assigned', to ? `Assigned to ${d.ownerName}` : 'Unassigned', { from: row.owner_id, to });
          break;
        }
        case 'activity': {
          if (!perms.work) throw new HttpError(403, 'Only the lead owner or the Sales Manager logs activities.');
          const type = one(b.type, 40) || 'Call';
          if (!s.channels.includes(type) && type !== 'Complaint' && type !== 'Note') throw new HttpError(400, 'Pick how you contacted the customer.');
          const note = str(b.note, 1500);
          if (note.length < 3) throw new HttpError(400, 'Write what the customer said.');
          const next = isYmd(b.nextFollowUp) ? b.nextFollowUp : '';
          pushAct(type, note, { outcome: one(b.outcome, 80), nextFollowUp: next, complaint: type === 'Complaint' ? { open: true } : undefined });
          if (next) d.nextFollowUp = next;
          if (!d.firstContactAt && type !== 'Note' && type !== 'Complaint') { d.firstContactAt = t; if (status === 'New') status = 'Contacted'; }
          if (b.verbalYes) { d.verbalYesAt = d.verbalYesAt || t; if (['Quoted', 'Qualified', 'Contacted'].includes(status)) status = 'Negotiation'; }
          await audit(db, me, 'lead', row.id, 'lead.activity', `${type}: ${note.slice(0, 120)}`, { type, next, verbalYes: !!b.verbalYes });
          break;
        }
        case 'resolveComplaint': {
          if (!perms.work) throw new HttpError(403, 'Only the lead owner or the Sales Manager can close a complaint.');
          const a = (d.activities || []).find(x => x.id === b.activityId && x.complaint && x.complaint.open);
          if (!a) throw new HttpError(404, 'Complaint not found.');
          const rem = str(b.remark, 500); if (rem.length < 5) throw new HttpError(400, 'Write how the complaint was resolved.');
          a.complaint = { open: false, resolvedAt: t, resolvedBy: me.name, remark: rem };
          await audit(db, me, 'lead', row.id, 'lead.complaint_resolved', `Complaint resolved: ${rem.slice(0, 120)}`, {});
          break;
        }
        case 'qualify': {
          if (!perms.work) throw new HttpError(403, 'Only the lead owner or the Sales Manager qualifies a lead.');
          if (!['New', 'Contacted'].includes(status)) throw new HttpError(400, 'Only a New or Contacted lead can be qualified.');
          ['product', 'deliveryTown', 'unit'].forEach(k => { if (b[k] !== undefined) d[k] = one(b[k], 120); });
          if (b.qty !== undefined) d.qty = numOr(b.qty);
          if (b.requiredBy !== undefined && isYmd(b.requiredBy)) d.requiredBy = b.requiredBy;
          if (!d.product || !(numOr(d.qty) > 0) || !d.deliveryTown) throw new HttpError(400, 'To qualify, confirm product, quantity and delivery town.');
          d.requirementClearAt = t; if (!d.firstContactAt) d.firstContactAt = t;
          status = 'Qualified';
          await audit(db, me, 'lead', row.id, 'lead.qualified', `Qualified: ${d.product} ${d.qty || ''} ${d.unit || ''} to ${d.deliveryTown}`, {});
          break;
        }
        case 'addQuote': case 'revise': {
          if (!perms.work) throw new HttpError(403, 'Only the lead owner or the Sales Manager adds quotations.');
          if (!OPEN(status)) throw new HttpError(400, 'This lead is closed. A Sales Manager can reopen it.');
          d.quotes = d.quotes || [];
          const latest = d.quotes.filter(x => !x.superseded).slice(-1)[0];
          if (act === 'revise' && !latest) throw new HttpError(400, 'There is no quotation to revise yet.');
          const note = str(b.revisionNote, 300);
          if ((act === 'revise' || latest) && note.length < 5) throw new HttpError(400, 'Write a short revision note (for example "Price reduced 3% on customer request").');
          const value = numOr(b.value);
          if (!(value > 0)) throw new HttpError(400, 'Enter the quotation value (rate × quantity, before GST).');
          const ver = act === 'revise' ? latest.ver + 1 : (latest ? latest.ver + 1 : 0);
          if (latest) latest.superseded = true;
          const validTill = isYmd(b.validTill) ? b.validTill : localDate(Date.now() + s.quoteValidityDays * DAY);
          const qn = {
            id: crypto.randomUUID().slice(0, 8), no: one(b.no, 60) || '', ver, label: 'R' + ver, at: t, by: me.name, byId: me.id,
            rate: numOr(b.rate), qty: numOr(b.qty), unit: one(b.unit, 20), value, listRate: numOr(b.listRate), freight: numOr(b.freight), gstPct: numOr(b.gstPct),
            deliveryPeriod: one(b.deliveryPeriod, 120), paymentTerms: one(b.paymentTerms, 200), validTill, product: one(b.product, 120) || d.product,
            discountNote: one(b.discountNote, 300), revisionNote: note, remarks: str(b.remarks, 1000), sentAt: null, channel: ''
          };
          if (qn.listRate > 0 && qn.rate > 0 && qn.rate < qn.listRate) qn.discountPct = Math.round((1 - qn.rate / qn.listRate) * 10000) / 100;
          d.quotes.push(qn);
          if (!d.requirementClearAt) d.requirementClearAt = t;
          if (act === 'revise' && ['Quoted', 'Negotiation'].includes(status)) status = 'Negotiation';
          await audit(db, me, 'lead', row.id, act === 'revise' ? 'quote.revised' : 'quote.added', `${qn.no || 'Quotation'} ${qn.label} saved, value ${value}${note ? ' - ' + note : ''}`, { quote: qn });
          break;
        }
        case 'markSent': {
          if (!perms.work) throw new HttpError(403, 'Only the lead owner or the Sales Manager marks a quotation sent.');
          const qn = (d.quotes || []).find(x => x.id === b.quoteId);
          if (!qn) throw new HttpError(404, 'Quotation not found.');
          if (qn.superseded) throw new HttpError(400, 'Only the latest version can be sent.');
          const ch = one(b.channel, 40), date = isYmd(b.date) ? b.date : '';
          if (!ch || !s.sendChannels.includes(ch)) throw new HttpError(400, 'Pick the channel it was sent by.');
          if (!date) throw new HttpError(400, 'Enter the date it was sent.');
          qn.sentAt = date === todayYmd() ? t : new Date(`${date}T12:00:00${TZ_OFFSET}`).toISOString(); qn.channel = ch; qn.sentBy = me.name;
          if (['New', 'Contacted', 'Qualified'].includes(status)) status = 'Quoted';
          if (!d.firstQuoteSentAt) d.firstQuoteSentAt = qn.sentAt;
          if (!d.firstContactAt) d.firstContactAt = qn.sentAt;
          await audit(db, me, 'lead', row.id, 'quote.sent', `${qn.no || 'Quotation'} ${qn.label} marked sent by ${ch} on ${date}`, { quoteId: qn.id, channel: ch, date });
          break;
        }
        case 'discountNote': {
          if (!perms.discount) throw new HttpError(403, 'Your role cannot record discount approval.');
          const qn = (d.quotes || []).find(x => x.id === b.quoteId);
          if (!qn) throw new HttpError(404, 'Quotation not found.');
          const note = one(b.note, 300); if (note.length < 5) throw new HttpError(400, 'Write who approved the discount and when.');
          qn.discountNote = note;
          await audit(db, me, 'lead', row.id, 'quote.discount_note', `Discount approval recorded on ${qn.label}: ${note}`, {});
          break;
        }
        case 'lost': {
          if (!perms.outcome) throw new HttpError(403, 'Only the lead owner or the Sales Manager marks a lead Lost.');
          if (!OPEN(status)) throw new HttpError(400, 'This lead is already closed.');
          const reason = one(b.reason, 80), remark = str(b.remark, 1000);
          if (!s.lostReasons.includes(reason)) throw new HttpError(400, 'Pick a lost reason from the list.');
          if (remark.length < 10) throw new HttpError(400, 'Write a remark of at least 10 characters (for example "Competitor quoted Rs 82/kg against our Rs 88/kg").');
          const latest = (d.quotes || []).filter(x => !x.superseded).slice(-1)[0];
          d.outcome = { status: 'Lost', at: t, by: me.name, byId: me.id, reason, remark, competitor: one(b.competitor, 120), competitorPrice: numOr(b.competitorPrice), value: latest ? latest.value : null, reviewedAt: null };
          status = 'Lost';
          await audit(db, me, 'lead', row.id, 'lead.lost', `Lost: ${reason} - ${remark.slice(0, 120)}`, { outcome: d.outcome });
          break;
        }
        case 'lostReviewed': {
          if (!perms.lostReview) throw new HttpError(403, 'Only managers review Lost leads.');
          if (!d.outcome || d.outcome.status !== 'Lost') throw new HttpError(400, 'This lead is not Lost.');
          d.outcome.reviewedAt = t; d.outcome.reviewedBy = me.name; d.outcome.reviewRemark = one(b.remark, 300);
          await audit(db, me, 'lead', row.id, 'lead.lost_reviewed', `Lost reason reviewed${b.remark ? ': ' + one(b.remark, 120) : ''}`, {});
          break;
        }
        case 'reopen': {
          if (!perms.reopen) throw new HttpError(403, 'Only the Sales Manager can reopen a Lost lead.');
          if (status !== 'Lost') throw new HttpError(400, 'Only a Lost lead can be reopened.');
          const rem = one(b.remark, 300); if (rem.length < 5) throw new HttpError(400, 'Write why it is reopened.');
          d.reopened = (d.reopened || []).concat({ at: t, by: me.name, remark: rem, previous: d.outcome });
          d.outcome = null; status = (d.quotes || []).length ? 'Negotiation' : 'Contacted';
          await audit(db, me, 'lead', row.id, 'lead.reopened', `Reopened: ${rem}`, {});
          break;
        }
        case 'disqualify': {
          if (!perms.disqualify) throw new HttpError(403, 'Your role cannot disqualify this lead.');
          if (!['New', 'Contacted'].includes(status) && !d.dupFlag) throw new HttpError(400, 'Only a New or Contacted lead can be disqualified. Use Lost after quoting.');
          const reason = one(b.reason, 60); if (!s.disqualifyReasons.includes(reason)) throw new HttpError(400, 'Pick a reason.');
          d.disqualified = { at: t, by: me.name, reason, remark: one(b.remark, 300) }; status = 'Disqualified';
          await audit(db, me, 'lead', row.id, 'lead.disqualified', `Disqualified: ${reason}`, {});
          break;
        }
        case 'merge': case 'keepDuplicate': {
          if (!perms.merge) throw new HttpError(403, 'Only the CRM Admin merges duplicates.');
          if (!d.dupFlag) throw new HttpError(400, 'This lead is not flagged as a duplicate.');
          if (act === 'keepDuplicate') { d.dupFlag = false; d.dupCleared = { at: t, by: me.name }; await audit(db, me, 'lead', row.id, 'lead.duplicate_kept', 'Duplicate flag cleared: kept as a separate lead', {}); break; }
          const target = await loadLead(db, d.dupOf, null, true);
          target.data.activities = (target.data.activities || []).concat({ id: crypto.randomUUID().slice(0, 8), at: t, by: me.id, byName: me.name, type: 'Note', note: `Merged duplicate ${row.id}: ${d.product || ''} ${d.qty || ''} ${d.unit || ''}. ${d.notes || ''}`.trim() });
          await saveLead(db, target);
          d.dupFlag = false; d.mergedInto = target.id; d.disqualified = { at: t, by: me.name, reason: 'Duplicate', remark: `Merged into ${target.id}` }; status = 'Disqualified';
          await audit(db, me, 'lead', row.id, 'lead.merged', `Merged into ${target.id}`, { into: target.id });
          await audit(db, me, 'lead', target.id, 'lead.merged_from', `Duplicate ${row.id} merged into this lead`, { from: row.id });
          break;
        }
        default: throw new HttpError(400, 'Unknown action.');
      }
      row.data = d;
      await saveLead(db, row, status, owner);
      return { ok: true };
    });
  }

  /* ---------- purchase orders ---------- */
  async function createPo(me, leadId, b) {
    return tx(async db => {
      const row = await loadLead(db, leadId, me, true);
      if (!permsFor(me, row).createPo) throw new HttpError(403, 'Only the lead owner or the Sales Manager creates POs.');
      if (['Lost', 'Disqualified'].includes(row.status)) throw new HttpError(400, 'A Lost or Disqualified lead cannot get a PO.');
      const d = row.data;
      const qn = (d.quotes || []).find(x => x.id === b.quoteId);
      if (!qn) throw new HttpError(400, 'Pick the accepted quotation version: a PO is created only from a quotation.');
      if (qn.superseded) throw new HttpError(400, 'Pick the latest quotation version. If the customer PO differs, issue a revised quotation first.');
      if (!qn.sentAt) throw new HttpError(400, 'Mark the quotation as sent first.');
      const poNo = one(b.customerPoNo, 60), poDate = isYmd(b.customerPoDate) ? b.customerPoDate : '', committed = isYmd(b.committedDate) ? b.committedDate : '';
      if (!poNo) throw new HttpError(400, "Enter the customer's PO number.");
      if (!poDate) throw new HttpError(400, "Enter the customer's PO date.");
      if (!committed) throw new HttpError(400, 'Enter the committed delivery date.');
      const address = str(b.address, 600); if (address.length < 5) throw new HttpError(400, 'Enter the delivery address.');
      const qty = numOr(b.qty, qn.qty);
      if (!(qty > 0)) throw new HttpError(400, 'Enter the ordered quantity.');
      const id = await nextNo(db, 'PO'); const t = nowIso();
      const data = {
        customerPoNo: poNo, customerPoDate: poDate, committedDate: committed, address, quoteId: qn.id, quoteNo: qn.no, quoteLabel: qn.label,
        product: qn.product || d.product, qty, unit: qn.unit || d.unit, rate: qn.rate, value: qn.rate ? Math.round(qn.rate * qty * 100) / 100 : qn.value,
        company: d.company, attachmentId: one(b.attachmentId, 60), dispatches: [], delivered: 0, createdBy: me.name, poReceivedAt: poDate
      };
      await db.query('INSERT INTO crm_pos (id, lead_id, status, owner_id, data, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$6)', [id, row.id, 'Open', row.owner_id, JSON.stringify(data), t]);
      qn.accepted = true;
      if (!d.outcome || d.outcome.status !== 'Won') { d.outcome = { status: 'Won', at: t, by: me.name, byId: me.id, acceptedQuoteId: qn.id, value: data.value || qn.value }; }
      row.data = d;
      await saveLead(db, row, 'Won');
      if (data.attachmentId) await db.query('UPDATE crm_flow_files SET entity_id = $2 WHERE id = $1', [data.attachmentId, id]);
      await audit(db, me, 'po', id, 'po.created', `PO ${id} created from ${qn.no || 'quotation'} ${qn.label} (customer PO ${poNo}); lead ${row.id} Won`, { leadId: row.id, data });
      return { ok: true, id };
    });
  }
  async function loadPo(db, id, me, forUpdate) {
    const r = await db.query(`SELECT * FROM crm_pos WHERE id = $1${forUpdate ? ' FOR UPDATE' : ''}`, [one(id, 40)]);
    const po = r.rows[0]; if (!po) throw new HttpError(404, 'PO not found.');
    if (me && roleOf(me) !== 'dispatch') { const l = await loadLead(db, po.lead_id, null); if (!leadVisible(me, { ...l, has_po: true })) throw new HttpError(404, 'PO not found.'); }
    return po;
  }
  async function listPos(me, q) {
    const r = await pool.query("SELECT p.*, l.owner_id AS lead_owner, l.created_by_id AS lead_creator, l.status AS lead_status FROM crm_pos p JOIN crm_leads l ON l.id = p.lead_id ORDER BY p.updated_at DESC LIMIT 5000");
    let rows = r.rows.filter(p => roleOf(me) === 'dispatch' || leadVisible(me, { owner_id: p.lead_owner, created_by_id: p.lead_creator, has_po: true }));
    const st = one(q.status, 40);
    if (st === 'open') rows = rows.filter(p => ['Open', 'Partially delivered', 'Not delivered - pending approval'].includes(p.status));
    else if (st === 'overdue') rows = rows.filter(p => ['Open', 'Partially delivered'].includes(p.status) && p.data.committedDate < todayYmd());
    else if (st && st !== 'all') rows = rows.filter(p => p.status === st);
    return rows.map(poOut);
  }
  async function poAction(me, id, b) {
    const s = await getSettings();
    const act = one(b.action, 40);
    return tx(async db => {
      const po = await loadPo(db, id, me, true);
      const d = po.data; const t = nowIso(); let status = po.status;
      const closed = ['Delivered', 'Closed - not delivered'].includes(status);
      switch (act) {
        case 'dispatch': {
          need(me, 'dispatch', 'Only Dispatch / Logistics records dispatches.');
          if (closed) throw new HttpError(400, 'This PO is closed.');
          const qty = numOr(b.qty);
          const balance = Math.round((numOr(d.qty, 0) - numOr(d.delivered, 0)) * 1000) / 1000;
          if (!(qty > 0)) throw new HttpError(400, 'Enter the dispatched quantity.');
          if (qty > balance + 1e-9) throw new HttpError(400, `Only ${balance} ${d.unit || ''} is left on this PO.`);
          const date = isYmd(b.date) ? b.date : ''; if (!date) throw new HttpError(400, 'Enter the dispatch date.');
          const inv = one(b.invoiceNo, 60); if (!inv) throw new HttpError(400, 'Enter the invoice number.');
          const disp = { id: crypto.randomUUID().slice(0, 8), at: t, by: me.name, qty, date, invoiceNo: inv, vehicle: one(b.vehicle, 40), lr: one(b.lr, 60), transporter: one(b.transporter, 120), ewayBill: one(b.ewayBill, 40), deliveredDate: '', podFileId: '' };
          d.dispatches = (d.dispatches || []).concat(disp);
          d.dispatched = Math.round(((d.dispatches || []).reduce((a, x) => a + numOr(x.qty, 0), 0)) * 1000) / 1000;
          if (!d.firstDispatchAt) d.firstDispatchAt = date;
          d.delay = null;
          await audit(db, me, 'po', po.id, 'po.dispatched', `Dispatched ${qty} ${d.unit || ''} on ${date}, invoice ${inv}`, { dispatch: disp });
          break;
        }
        case 'delivered': {
          need(me, 'dispatch', 'Only Dispatch / Logistics confirms delivery.');
          const disp = (d.dispatches || []).find(x => x.id === b.dispatchId);
          if (!disp) throw new HttpError(404, 'Dispatch not found.');
          const date = isYmd(b.deliveredDate) ? b.deliveredDate : ''; if (!date) throw new HttpError(400, 'Enter the delivery date.');
          const pod = one(b.podFileId, 60); if (!pod) throw new HttpError(400, 'Attach the proof of delivery (signed challan or photo).');
          disp.deliveredDate = date; disp.podFileId = pod; disp.confirmedBy = me.name; disp.confirmedAt = t;
          await db.query('UPDATE crm_flow_files SET entity_id = $2 WHERE id = $1', [pod, po.id]);
          d.delivered = Math.round(((d.dispatches || []).filter(x => x.deliveredDate).reduce((a, x) => a + numOr(x.qty, 0), 0)) * 1000) / 1000;
          if (d.delivered + 1e-9 >= numOr(d.qty, 0)) { status = 'Delivered'; d.deliveredAt = date; d.closedAt = t; }
          else status = 'Partially delivered';
          await audit(db, me, 'po', po.id, 'po.delivered', `Delivery confirmed ${disp.qty} ${d.unit || ''} on ${date} (invoice ${disp.invoiceNo}); ${status}`, { dispatchId: disp.id });
          break;
        }
        case 'delay': {
          need(me, 'dispatch', 'Only Dispatch / Logistics records a delay.');
          if (closed) throw new HttpError(400, 'This PO is closed.');
          const reason = one(b.reason, 80), remark = str(b.remark, 600), exp = isYmd(b.expectedDate) ? b.expectedDate : '';
          if (!s.nonDeliveryReasons.includes(reason)) throw new HttpError(400, 'Pick a reason.');
          if (remark.length < 5) throw new HttpError(400, 'A remark is required.');
          if (!exp) throw new HttpError(400, 'Enter the new expected delivery date.');
          d.delay = { reason, remark, expectedDate: exp, at: t, by: me.name };
          await audit(db, me, 'po', po.id, 'po.delay', `Delay: ${reason} - new expected date ${exp}`, { delay: d.delay });
          break;
        }
        case 'ndRequest': {
          need(me, 'ndRequest', 'Only Dispatch / Logistics requests closure as Not delivered.');
          if (closed) throw new HttpError(400, 'This PO is closed.');
          const reason = one(b.reason, 80), remark = str(b.remark, 600);
          if (!s.nonDeliveryReasons.includes(reason)) throw new HttpError(400, 'Pick a non-delivery reason.');
          if (remark.length < 5 || (reason === 'Other' && remark.length < 10)) throw new HttpError(400, 'A remark is required (explain the reason).');
          d.nd = { reason, remark, requestedBy: me.name, requestedAt: t, previousStatus: status, balance: Math.round((numOr(d.qty, 0) - numOr(d.delivered, 0)) * 1000) / 1000 };
          status = 'Not delivered - pending approval';
          await audit(db, me, 'po', po.id, 'po.nd_requested', `Not delivered requested: ${reason} - ${remark.slice(0, 120)}`, { nd: d.nd });
          break;
        }
        case 'ndApprove': case 'ndReject': {
          need(me, 'ndApprove', 'Only the Sales Manager approves closing a PO as Not delivered.');
          if (status !== 'Not delivered - pending approval') throw new HttpError(400, 'There is no pending request on this PO.');
          if (act === 'ndApprove') { d.nd.approvedBy = me.name; d.nd.approvedAt = t; status = 'Closed - not delivered'; d.closedAt = t; }
          else { d.nd.rejectedBy = me.name; d.nd.rejectedAt = t; d.nd.rejectRemark = one(b.remark, 300); status = d.nd.previousStatus || 'Open'; }
          await audit(db, me, 'po', po.id, act === 'ndApprove' ? 'po.nd_approved' : 'po.nd_rejected', act === 'ndApprove' ? 'Closure as Not delivered approved' : `Closure request rejected${b.remark ? ': ' + one(b.remark, 120) : ''}`, {});
          break;
        }
        default: throw new HttpError(400, 'Unknown action.');
      }
      await db.query('UPDATE crm_pos SET status = $2, data = $3, updated_at = $4 WHERE id = $1', [po.id, status, JSON.stringify(d), t]);
      // a Won lead is Completed when every one of its POs is closed
      const all = (await db.query('SELECT status FROM crm_pos WHERE lead_id = $1', [po.lead_id])).rows;
      const lead = (await db.query('SELECT * FROM crm_leads WHERE id = $1 FOR UPDATE', [po.lead_id])).rows[0];
      const allClosed = all.length && all.every(x => ['Delivered', 'Closed - not delivered'].includes(x.status));
      if (lead && allClosed && lead.status === 'Won') { await db.query("UPDATE crm_leads SET status = 'Completed', updated_at = $2 WHERE id = $1", [lead.id, t]); await audit(db, me, 'lead', lead.id, 'lead.completed', 'All POs closed: lead Completed', {}); }
      if (lead && !allClosed && lead.status === 'Completed') await db.query("UPDATE crm_leads SET status = 'Won', updated_at = $2 WHERE id = $1", [lead.id, t]);
      return { ok: true, status };
    });
  }

  /* ---------- files (PO copy, proof of delivery) ---------- */
  const FILE_TYPES = { 'application/pdf': 1, 'image/png': 1, 'image/jpeg': 1, 'image/webp': 1, 'image/gif': 1 };
  async function saveFile(me, b) {
    const name = one(b.name, 120) || 'file', mime = one(b.mime, 60);
    if (!FILE_TYPES[mime]) throw new HttpError(400, 'Attach a PDF or an image (PNG, JPG, WEBP).');
    const buf = Buffer.from(String(b.base64 || ''), 'base64');
    if (!buf.length) throw new HttpError(400, 'The file is empty.');
    if (buf.length > 6 * 1024 * 1024) throw new HttpError(400, 'The file is larger than 6 MB. Take a smaller photo or compress the PDF.');
    const id = 'FILE-' + crypto.randomUUID();
    await pool.query('INSERT INTO crm_flow_files (id, name, mime, size, data, created_at, created_by_id) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, name, mime, buf.length, buf, nowIso(), me.id]);
    return { id, name, size: buf.length };
  }

  /* ---------- import (Excel/CSV rows already mapped by the page) and Google Sheet sync ---------- */
  async function importRows(me, rows, via, opt = {}) {
    if (!opt.system) need(me, 'importLeads', 'Your CRM role cannot import leads.');
    const s = await getSettings();
    const out = { created: [], duplicates: [], existing: [], errors: [], skipped: 0 };
    for (let i = 0; i < (rows || []).length && i < 2000; i++) {
      const raw = rows[i] || {};
      const dateIn = String(raw.enquiryDate || '').trim();
      let ymd = '';
      const m1 = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(dateIn); const m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIn);
      if (m1) ymd = `${m1[3]}-${pad(m1[2], 2)}-${pad(m1[1], 2)}`; else if (m2) ymd = `${m2[1]}-${m2[2]}-${m2[3]}`;
      const { lead: o, errors } = await cleanLeadInput({ ...raw, enquiryDate: ymd, kind: 'new' }, s, { forImport: true });
      if (!ymd) errors.unshift('Enquiry date must be DD-MM-YYYY');
      const rowNo = raw._row || i + 2;
      if (errors.length) { out.errors.push({ row: rowNo, company: o.company, errors }); continue; }
      const key = crypto.createHash('sha256').update([o.source, o.sourceRef || '', o.mobile, o.email, o.company.toLowerCase(), o.product.toLowerCase(), o.enquiryDate].join('|')).digest('hex').slice(0, 40);
      const seen = await pool.query('SELECT lead_id FROM crm_flow_imported WHERE key = $1', [key]);
      if (seen.rows[0]) { out.skipped += 1; continue; }   // this row was already brought in (the sheet's Synced column, kept here)
      const r = await tx(async db => {
        const res = await createLead(db, me, o, { via, autoOwn: false });
        await db.query('INSERT INTO crm_flow_imported (key, lead_id, at) VALUES ($1,$2,$3) ON CONFLICT (key) DO NOTHING', [key, res.id, nowIso()]);
        return res;
      });
      if (r.dupOf) out.duplicates.push({ row: rowNo, id: r.id, dupOf: r.dupOf, company: o.company });
      else if (r.existing) out.existing.push({ row: rowNo, id: r.id, customer: r.customer && r.customer.name, company: o.company });
      else out.created.push({ row: rowNo, id: r.id, company: o.company });
    }
    const report = { at: nowIso(), by: me.name, via, created: out.created.length, duplicates: out.duplicates.length, existing: out.existing.length, errors: out.errors, skipped: out.skipped, total: (rows || []).length };
    await pool.query("INSERT INTO crm_flow_settings (key, value, updated_at) VALUES ('lastImport', $1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at", [JSON.stringify(report), nowIso()]);
    await tx(db => audit(db, me, 'import', 'import', 'leads.imported', `${via}: ${report.created + report.existing + report.duplicates} leads in, ${out.errors.length} rows with errors, ${out.skipped} already imported`, report));
    return out;
  }
  function getText(urlStr, hops = 0) {
    return new Promise((resolve, reject) => {
      let u; try { u = new URL(urlStr); } catch (e) { return reject(new Error('Bad sheet link')); }
      const lib = u.protocol === 'http:' ? http : https;
      const req = lib.get(u, { timeout: 20000, headers: { 'User-Agent': 'crm-sheet-sync' } }, res => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hops < 5) { res.resume(); return resolve(getText(new URL(res.headers.location, u).toString(), hops + 1)); }
        if (res.statusCode !== 200) { res.resume(); return reject(new Error('The sheet answered ' + res.statusCode + '. Check it is published to the web as CSV.')); }
        let body = ''; res.setEncoding('utf8'); res.on('data', c => { body += c; if (body.length > 5e6) req.destroy(); }); res.on('end', () => resolve(body));
      });
      req.on('timeout', () => req.destroy(new Error('The sheet did not answer in 20 seconds.')));
      req.on('error', reject);
    });
  }
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => String(c).trim()));
  }
  const normH = h => String(h || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  function mapRows(table, mapping) {
    const head = (table[0] || []).map(normH);
    const idx = {};
    IMPORT_FIELDS.forEach(([k, label]) => {
      const want = normH((mapping && mapping[k]) || label);
      let i = head.indexOf(want);
      if (i < 0) i = head.findIndex(h => h && (h.includes(want) || want.includes(h)));
      if (i >= 0) idx[k] = i;
    });
    return table.slice(1).map((r, n) => { const o = { _row: n + 2 }; Object.keys(idx).forEach(k => { o[k] = r[idx[k]]; }); return o; });
  }
  let syncing = false;
  async function syncSheet(me) {
    const s = await getSettings();
    if (!s.sheetCsvUrl) throw new HttpError(400, 'No Google Sheet link is saved in CRM settings yet.');
    if (syncing) throw new HttpError(409, 'A sync is already running.');
    syncing = true;
    try {
      const text = await getText(s.sheetCsvUrl);
      const rows = mapRows(parseCsv(text), s.importMapping);
      const sysMe = me || { id: 'system', name: 'Sheet sync', isAdmin: true };
      const res = await importRows(sysMe, rows, 'sheet sync', { system: !me });
      await pool.query("INSERT INTO crm_flow_settings (key, value, updated_at) VALUES ('syncState', $1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at", [JSON.stringify({ ok: true, at: nowIso(), failingSince: null, error: '' }), nowIso()]);
      return res;
    } catch (e) {
      const prev = (await pool.query("SELECT value FROM crm_flow_settings WHERE key = 'syncState'")).rows[0];
      const since = prev && prev.value && prev.value.failingSince ? prev.value.failingSince : nowIso();
      await pool.query("INSERT INTO crm_flow_settings (key, value, updated_at) VALUES ('syncState', $1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at", [JSON.stringify({ ok: false, at: nowIso(), failingSince: since, error: one(e.message, 300) }), nowIso()]);
      if (e instanceof HttpError) throw e;
      throw new HttpError(502, 'Sync failed: ' + one(e.message, 200));
    } finally { syncing = false; }
  }
  /* ---------- escalations ---------- */
  const TRIGGERS = {
    unassigned:     { label: 'New lead not assigned', owner: 'Sales Manager', delivery: false },
    notContacted:   { label: 'New lead not contacted after assignment', owner: 'Sales Executive' },
    notQuoted:      { label: 'Quotation not sent after requirement is clear', owner: 'Sales Executive' },
    noFollowUp:     { label: 'No follow-up logged on an open quotation', owner: 'Sales Executive' },
    followUpDue:    { label: 'Follow-up date reached', owner: 'Sales Executive' },
    quoteExpired:   { label: 'Quotation expired with no outcome', owner: 'Sales Executive' },
    verbalNoPo:     { label: 'Verbal yes but no customer PO', owner: 'Sales Executive' },
    lostReview:     { label: 'Lead marked Lost (review)', owner: 'Sales Executive' },
    complaint:      { label: 'Customer complaint open', owner: 'Record owner' },
    poNotDispatched:{ label: 'PO not dispatched by committed date', owner: 'Dispatch / Logistics', delivery: true },
    partialPending: { label: 'Partial delivery balance pending', owner: 'Dispatch / Logistics', delivery: true },
    deliveryNotUpdated: { label: 'Delivery status not updated after dispatch', owner: 'Dispatch / Logistics', delivery: true },
    ndApproval:     { label: 'PO closure as Not delivered waiting for approval', owner: 'Sales Manager', delivery: true },
    syncFailing:    { label: 'Sheet sync failing', owner: 'CRM Admin' }
  };
  async function computeEscalations(now = Date.now()) {
    const s = await getSettings();
    const wd = n => from => addWorkingDays(from, n, s);
    const hrs = n => from => from + n * HOUR;
    const days = n => from => from + n * DAY;
    const out = [];
    const add = (trigger, entity, entityId, ownerId, startMs, due, l1, l2, title, extra) => {
      if (!Number.isFinite(startMs)) return;
      const dueAt = due(startMs), l1At = l1(startMs), l2At = l2(startMs);
      if (now < dueAt) return;
      const level = now >= l2At ? 2 : now >= l1At ? 1 : 0;
      out.push({ key: `${trigger}|${entityId}`, trigger, label: TRIGGERS[trigger].label, entity, entityId, ownerId, level, startAt: new Date(startMs).toISOString(), dueAt: new Date(dueAt).toISOString(), l1At: new Date(l1At).toISOString(), l2At: new Date(l2At).toISOString(), title, delivery: !!TRIGGERS[trigger].delivery, ...(extra || {}) });
    };
    const ms = v => (v ? new Date(v).getTime() : NaN);
    const leads = (await pool.query("SELECT * FROM crm_leads WHERE status NOT IN ('Disqualified','Completed')")).rows;
    const poLeads = new Set((await pool.query('SELECT DISTINCT lead_id FROM crm_pos')).rows.map(r => r.lead_id));
    const today = todayYmd();
    for (const l of leads) {
      const d = l.data || {}; const title = `${l.id} · ${d.company || ''} · ${d.product || ''}`;
      const open = !['Won', 'Lost'].includes(l.status);
      if (open && !l.owner_id) add('unassigned', 'lead', l.id, '', ms(l.created_at), wd(1), wd(1), wd(2), title);
      if (open && l.owner_id && !d.firstContactAt) add('notContacted', 'lead', l.id, l.owner_id, ms(d.assignedAt || l.created_at), hrs(24), hrs(24), hrs(48), title);
      const sent = (d.quotes || []).some(q => q.sentAt);
      if (open && d.requirementClearAt && !sent) add('notQuoted', 'lead', l.id, l.owner_id, ms(d.requirementClearAt), wd(2), wd(2), wd(4), title);
      if (['Quoted', 'Negotiation'].includes(l.status)) {
        const last = ms(lastActivityAt(d)) || ms(l.updated_at);
        add('noFollowUp', 'lead', l.id, l.owner_id, last, days(7), days(7), days(14), title);
        const latest = (d.quotes || []).filter(q => !q.superseded).slice(-1)[0];
        if (latest && latest.validTill && latest.validTill < today) { const exp = ms(latest.validTill + 'T23:59:59' + TZ_OFFSET); add('quoteExpired', 'lead', l.id, l.owner_id, exp, days(0), days(0), days(7), title, { quote: `${latest.no || ''} ${latest.label}`.trim() }); }
      }
      if (open && d.nextFollowUp && d.nextFollowUp <= today) add('followUpDue', 'lead', l.id, l.owner_id, ms(d.nextFollowUp + 'T09:00:00' + TZ_OFFSET), days(0), days(3650), days(3650), title, { date: d.nextFollowUp });
      if (open && d.verbalYesAt && !poLeads.has(l.id)) add('verbalNoPo', 'lead', l.id, l.owner_id, ms(d.verbalYesAt), days(7), days(7), days(15), title);
      if (l.status === 'Lost' && d.outcome && !d.outcome.reviewedAt) {
        const high = numOr(d.outcome.value, 0) > numOr(s.highValueLimit, Infinity);
        add('lostReview', 'lead', l.id, l.owner_id, ms(d.outcome.at), days(0), days(0), high ? days(0) : days(3650), title, { value: d.outcome.value, high });
      }
      (d.activities || []).filter(a => a.complaint && a.complaint.open).forEach(a => add('complaint', 'lead', l.id, l.owner_id, ms(a.at), days(0), days(0), wd(2), title + ' · complaint', { activityId: a.id }));
    }
    const pos = (await pool.query("SELECT * FROM crm_pos WHERE status NOT IN ('Delivered','Closed - not delivered')")).rows;
    for (const p of pos) {
      const d = p.data || {}; const title = `${p.id} · ${d.company || ''} · ${d.product || ''}`;
      if (p.status === 'Not delivered - pending approval') { add('ndApproval', 'po', p.id, '', ms(d.nd && d.nd.requestedAt), days(0), wd(1), wd(2), title); continue; }
      const committed = ms((d.delay && d.delay.expectedDate || d.committedDate) + 'T23:59:59' + TZ_OFFSET);
      if (!(d.dispatches || []).length) add('poNotDispatched', 'po', p.id, '', committed, days(0), days(0), days(3), title, { committedDate: d.committedDate, expectedDate: d.delay && d.delay.expectedDate });
      if (p.status === 'Partially delivered' && d.firstDispatchAt) add('partialPending', 'po', p.id, '', ms(d.firstDispatchAt + 'T12:00:00' + TZ_OFFSET), days(7), days(7), days(15), title);
      (d.dispatches || []).filter(x => !x.deliveredDate).forEach(x => add('deliveryNotUpdated', 'po', p.id, '', ms(x.date + 'T18:00:00' + TZ_OFFSET), wd(1), wd(1), wd(3), title + ` · dispatch ${x.invoiceNo}`, { dispatchId: x.id }));
    }
    const sync = (await pool.query("SELECT value FROM crm_flow_settings WHERE key = 'syncState'")).rows[0];
    if (sync && sync.value && sync.value.failingSince) add('syncFailing', 'settings', 'sync', '', ms(sync.value.failingSince), hrs(0), hrs(4), wd(1), 'Google Sheet sync: ' + (sync.value.error || 'failing'));
    return out;
  }
  // who sees / is told about an escalation at its current level
  function recipients(e) {
    const ids = new Set();
    const owner = e.ownerId ? userRec(e.ownerId) : null;
    if (e.ownerId) ids.add(e.ownerId);
    if (e.trigger === 'unassigned' || e.trigger === 'ndApproval') usersWithRole('sales_mgr', 'super').forEach(u => ids.add(String(u.id)));
    if (e.delivery && e.trigger !== 'ndApproval') usersWithRole('dispatch').forEach(u => ids.add(String(u.id)));
    if (e.trigger === 'syncFailing') usersWithRole('crm_admin', 'super').forEach(u => ids.add(String(u.id)));
    if (e.level >= 1) {
      const mgr = owner && owner.crmManagerId ? userRec(owner.crmManagerId) : null;
      if (mgr) ids.add(String(mgr.id)); else usersWithRole('sales_mgr').forEach(u => ids.add(String(u.id)));
      if (!usersWithRole('sales_mgr').length) usersWithRole('super').forEach(u => ids.add(String(u.id)));
    }
    if (e.level >= 2) usersWithRole('senior_mgr', 'super').forEach(u => ids.add(String(u.id)));
    return [...ids];
  }
  async function myEscalations(me) {
    const all = await computeEscalations();
    const r = roleOf(me);
    const mine = all.filter(e => {
      if (['super', 'senior_mgr'].includes(r)) return true;
      if (r === 'crm_admin') return e.trigger === 'syncFailing' || e.trigger === 'unassigned';
      return recipients(e).includes(me.id);
    });
    return mine.map(e => ({ ...e, ownerName: e.ownerId ? nameOf(e.ownerId) : (e.delivery ? 'Dispatch' : e.trigger === 'syncFailing' ? 'CRM Admin' : 'Sales Manager') }));
  }
  // every 15 minutes: update the escalation log, email new levels, resolve what was fixed; and run the timed sheet sync
  let lastSyncAt = 0;
  async function tick() {
    if (!ready) return;
    try {
      const s = await getSettings();
      if (s.sheetCsvUrl && Date.now() - lastSyncAt >= s.syncMinutes * 60000) { lastSyncAt = Date.now(); try { await syncSheet(null); } catch (e) { log('sheet sync:', e.message); } }
      const list = await computeEscalations();
      const keys = new Set(list.map(e => e.key));
      const openRows = (await pool.query('SELECT * FROM crm_flow_esc WHERE resolved_at IS NULL')).rows;
      const byKey = new Map(openRows.map(r => [r.key, r]));
      for (const e of list) {
        const row = byKey.get(e.key);
        if (!row) {
          await pool.query('INSERT INTO crm_flow_esc (key, trigger, entity_id, owner_id, level, first_at, level_at, notified, detail) VALUES ($1,$2,$3,$4,$5,$6,$6,-1,$7) ON CONFLICT (key) DO UPDATE SET level = EXCLUDED.level, resolved_at = NULL, first_at = EXCLUDED.first_at, level_at = EXCLUDED.level_at, notified = -1, detail = EXCLUDED.detail',
            [e.key, e.trigger, e.entityId, e.ownerId || '', e.level, nowIso(), JSON.stringify({ title: e.title, label: e.label })]);
        } else if (row.level !== e.level) {
          await pool.query('UPDATE crm_flow_esc SET level = $2, level_at = $3 WHERE key = $1', [e.key, Math.max(row.level, e.level), nowIso()]);
        }
        const notified = row ? row.notified : -1;
        if (e.level > notified && s.emailEscalations && typeof sendNotice === 'function' && e.trigger !== 'followUpDue') {
          const to = recipients(e).map(id => userRec(id)).filter(u => u && u.email);
          const lvl = e.level === 0 ? 'Reminder' : e.level === 1 ? 'Escalation level 1 (Sales Manager)' : 'Escalation level 2 (Senior Manager)';
          for (const u of to) {
            try { await sendNotice({ toEmail: u.email, toName: u.name || '', subject: `CRM ${lvl}: ${e.label}`, lines: [`${e.label}`, e.title, `Owner: ${e.ownerId ? nameOf(e.ownerId) : 'not assigned'}`, `Due since: ${localDate(e.dueAt)}`, `Open it: ${(typeof publicUrl === 'function' && publicUrl()) || ''}/#crm-tasks`] }); } catch (_) {}
          }
          await pool.query('UPDATE crm_flow_esc SET notified = $2 WHERE key = $1', [e.key, e.level]);
        }
      }
      for (const r of openRows) if (!keys.has(r.key)) await pool.query('UPDATE crm_flow_esc SET resolved_at = $2 WHERE key = $1', [r.key, nowIso()]);
    } catch (e) { log('escalation tick failed:', e.message); }
  }
  async function escalationLog(me) {
    if (!['super', 'senior_mgr', 'sales_mgr', 'crm_admin'].includes(roleOf(me))) throw new HttpError(403, 'Only managers see the escalation log.');
    const r = await pool.query('SELECT * FROM crm_flow_esc ORDER BY first_at DESC LIMIT 500');
    return r.rows.map(x => ({ key: x.key, trigger: x.trigger, label: (TRIGGERS[x.trigger] || {}).label || x.trigger, entityId: x.entity_id, ownerName: nameOf(x.owner_id), levelReached: x.level, firstAt: x.first_at, levelAt: x.level_at, resolvedAt: x.resolved_at, hours: x.resolved_at ? Math.round((new Date(x.resolved_at) - new Date(x.first_at)) / HOUR * 10) / 10 : null, title: (x.detail || {}).title || '' }));
  }

  /* ---------- metrics (14 SOP metrics) and reports, from CRM records only ---------- */
  async function metrics(me, q) {
    const s = await getSettings();
    const r = roleOf(me);
    const from = isYmd(q.from) ? q.from : localDate(Date.now() - 30 * DAY), to = isYmd(q.to) ? q.to : todayYmd();
    let leads = (await pool.query('SELECT l.*, EXISTS (SELECT 1 FROM crm_pos p WHERE p.lead_id = l.id) AS has_po FROM crm_leads l')).rows;
    let pos = (await pool.query('SELECT p.*, l.owner_id AS lead_owner, l.created_by_id AS lead_creator, l.data->>\'source\' AS source FROM crm_pos p JOIN crm_leads l ON l.id = p.lead_id')).rows;
    if (r === 'dispatch') leads = [];
    else if (!['super', 'senior_mgr', 'crm_admin'].includes(r)) { leads = leads.filter(l => leadVisible(me, l)); const ids = new Set(leads.map(l => l.id)); pos = pos.filter(p => ids.has(p.lead_id)); }
    const owner = one(q.owner, 60); if (owner) { leads = leads.filter(l => l.owner_id === owner); const ids = new Set(leads.map(l => l.id)); pos = pos.filter(p => ids.has(p.lead_id)); }
    const inRange = iso => { if (!iso) return false; const d = localDate(iso); return d >= from && d <= to; };
    const L = leads.map(l => ({ ...l, d: l.data || {} }));
    const created = L.filter(l => inRange(l.created_at));
    const bySource = {}; created.forEach(l => { const k = l.d.source || 'Other'; bySource[k] = bySource[k] || { new: 0, existing: 0 }; bySource[k][l.d.kind === 'existing' ? 'existing' : 'new'] += 1; });
    const market = created.filter(l => l.d.kind !== 'existing');
    const sameDay = market.length ? market.filter(l => l.d.enteredSameDay).length / market.length * 100 : null;
    const resp = L.filter(l => l.d.assignedAt && l.d.firstContactAt && inRange(l.d.firstContactAt)).map(l => (new Date(l.d.firstContactAt) - new Date(l.d.assignedAt)) / HOUR).filter(h => h >= 0);
    const imported = created.filter(l => ['sheet sync', 'excel import'].includes(l.d.via));
    const dupRate = imported.length ? imported.filter(l => l.d.dupOf).length / imported.length * 100 : null;
    const turn = L.filter(l => l.d.requirementClearAt && l.d.firstQuoteSentAt && inRange(l.d.firstQuoteSentAt)).map(l => workingDaysBetween(new Date(l.d.requirementClearAt).getTime(), new Date(l.d.firstQuoteSentAt).getTime(), s));
    const contacted = created.filter(l => l.d.firstContactAt);
    const leadToQuote = contacted.length ? contacted.filter(l => (l.d.quotes || []).some(x => x.sentAt)).length / contacted.length * 100 : null;
    const wonAt = l => { const ps = pos.filter(p => p.lead_id === l.id).map(p => p.data.customerPoDate).filter(Boolean).sort(); return ps[0] ? ps[0] + 'T12:00:00' + TZ_OFFSET : (l.d.outcome && l.d.outcome.status === 'Won' ? l.d.outcome.at : null); };
    const won = L.filter(l => ['Won', 'Completed'].includes(l.status) && inRange(wonAt(l)));
    const lost = L.filter(l => l.status === 'Lost' && l.d.outcome && inRange(l.d.outcome.at));
    const valOf = l => { const qn = (l.d.quotes || []).find(x => x.accepted) || (l.d.quotes || []).filter(x => !x.superseded).slice(-1)[0]; return numOr(qn && qn.value, 0); };
    const winCount = won.length + lost.length ? won.length / (won.length + lost.length) * 100 : null;
    const wv = won.reduce((a, l) => a + valOf(l), 0), lv = lost.reduce((a, l) => a + valOf(l), 0);
    const winValue = wv + lv ? wv / (wv + lv) * 100 : null;
    const revs = won.map(l => { const qn = (l.d.quotes || []).find(x => x.accepted); return qn ? qn.ver : null; }).filter(v => v !== null);
    const discs = won.map(l => { const qn = (l.d.quotes || []).find(x => x.accepted); return qn && qn.discountPct != null ? qn.discountPct : null; }).filter(v => v !== null);
    const lostByReason = {}; lost.forEach(l => { const k = l.d.outcome.reason; lostByReason[k] = (lostByReason[k] || 0) + 1; });
    const otherShare = lost.length ? (lostByReason.Other || 0) / lost.length * 100 : null;
    const openQuotes = L.filter(l => ['Quoted', 'Negotiation'].includes(l.status));
    const pipeline = openQuotes.reduce((a, l) => a + valOf(l), 0);
    const due = pos.filter(p => p.data.committedDate >= from && p.data.committedDate <= to);
    const onTime = due.length ? due.filter(p => p.status === 'Delivered' && p.data.deliveredAt && p.data.deliveredAt <= p.data.committedDate).length / due.length * 100 : null;
    const closedPos = pos.filter(p => ['Delivered', 'Closed - not delivered'].includes(p.status) && inRange(p.data.closedAt || p.updated_at));
    const ndRate = closedPos.length ? closedPos.filter(p => p.status === 'Closed - not delivered').length / closedPos.length * 100 : null;
    const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const T = s.targets;
    const m = [
      { key: 'bySource', group: 'Lead', name: 'Leads received by source', value: created.length, unit: 'leads', target: null, detail: bySource, owner: 'Sales Manager', reviewed: 'Weekly' },
      { key: 'sameDayEntry', group: 'Lead', name: 'Same-day lead entry', value: sameDay, unit: '%', target: T.sameDayEntry, better: 'higher', owner: 'Lead Entry Executive', reviewed: 'Weekly' },
      { key: 'firstResponseHours', group: 'Lead', name: 'First response time', value: avg(resp), unit: 'hours', target: T.firstResponseHours, better: 'lower', owner: 'Sales Executive', reviewed: 'Weekly' },
      { key: 'duplicateRate', group: 'Lead', name: 'Duplicate rate', value: dupRate, unit: '%', target: T.duplicateRate, better: 'lower', owner: 'CRM Admin', reviewed: 'Monthly' },
      { key: 'quoteTurnaroundDays', group: 'Quotation', name: 'Quote turnaround time', value: avg(turn), unit: 'working days', target: T.quoteTurnaroundDays, better: 'lower', owner: 'Sales Executive', reviewed: 'Weekly' },
      { key: 'leadToQuote', group: 'Quotation', name: 'Lead to quote rate', value: leadToQuote, unit: '%', target: T.leadToQuote, better: 'higher', owner: 'Sales Executive', reviewed: 'Monthly' },
      { key: 'winRateCount', group: 'Quotation', name: 'Win rate (count)', value: winCount, unit: '%', target: T.winRateCount, better: 'higher', owner: 'Sales Manager', reviewed: 'Monthly', detail: { won: won.length, lost: lost.length } },
      { key: 'winRateValue', group: 'Quotation', name: 'Win rate (value)', value: winValue, unit: '%', target: T.winRateValue, better: 'higher', owner: 'Sales Manager', reviewed: 'Monthly', detail: { wonValue: wv, lostValue: lv } },
      { key: 'avgRevisions', group: 'Quotation', name: 'Average revisions to win', value: avg(revs), unit: 'revisions', target: T.avgRevisions, better: 'lower', owner: 'Sales Manager', reviewed: 'Monthly' },
      { key: 'avgDiscount', group: 'Quotation', name: 'Average discount given', value: avg(discs), unit: '%', target: T.avgDiscount, better: 'lower', owner: 'Senior Manager', reviewed: 'Monthly' },
      { key: 'otherLostShare', group: 'Quotation', name: 'Lost reasons share ("Other")', value: otherShare, unit: '%', target: T.otherLostShare, better: 'lower', owner: 'Sales Manager', reviewed: 'Weekly', detail: lostByReason },
      { key: 'pipeline', group: 'Quotation', name: 'Open pipeline value', value: pipeline, unit: 'Rs', target: null, owner: 'Sales Manager', reviewed: 'Weekly', detail: { openQuotations: openQuotes.length } },
      { key: 'onTimeDelivery', group: 'Order', name: 'On-time delivery', value: onTime, unit: '%', target: T.onTimeDelivery, better: 'higher', owner: 'Dispatch / Logistics', reviewed: 'Weekly', detail: { due: due.length } },
      { key: 'nonDeliveryRate', group: 'Order', name: 'Non-delivery rate', value: ndRate, unit: '%', target: T.nonDeliveryRate, better: 'lower', owner: 'Dispatch / Logistics', reviewed: 'Monthly', detail: { closed: closedPos.length } }
    ].map(x => ({ ...x, value: x.value === null || x.value === undefined ? null : Math.round(x.value * 10) / 10 }));
    const visibleMetrics = r === 'dispatch' ? m.filter(x => x.group === 'Order') : m;
    // reports
    const rep = {
      leadSource: Object.entries(bySource).map(([k, v]) => ({ source: k, new: v.new, existing: v.existing, total: v.new + v.existing })),
      pipeline: openQuotes.map(l => { const qn = (l.d.quotes || []).filter(x => !x.superseded).slice(-1)[0] || {}; return { id: l.id, company: l.d.company, product: l.d.product, owner: nameOf(l.owner_id), version: qn.label || '', value: numOr(qn.value, 0), sentAt: qn.sentAt, ageDays: qn.sentAt ? Math.floor((Date.now() - new Date(qn.sentAt)) / DAY) : null, validTill: qn.validTill, expired: !!(qn.validTill && qn.validTill < todayYmd()) }; }),
      winLoss: (() => { const g = {}; [...won.map(l => [l, 'won']), ...lost.map(l => [l, 'lost'])].forEach(([l, k]) => { for (const [dim, val] of [['Executive', nameOf(l.owner_id) || 'Unassigned'], ['Source', l.d.source || 'Other'], ['Product', l.d.product || '']]) { const key = dim + '|' + val; g[key] = g[key] || { dim, val, won: 0, lost: 0, wonValue: 0, lostValue: 0 }; g[key][k] += 1; g[key][k + 'Value'] += valOf(l); } }); return Object.values(g).map(x => ({ ...x, winRate: x.won + x.lost ? Math.round(x.won / (x.won + x.lost) * 1000) / 10 : null })); })(),
      lostReasons: lost.map(l => { const qn = (l.d.quotes || []).filter(x => !x.superseded).slice(-1)[0] || {}; return { id: l.id, company: l.d.company, product: l.d.product, reason: l.d.outcome.reason, remark: l.d.outcome.remark, competitor: l.d.outcome.competitor || '', competitorPrice: l.d.outcome.competitorPrice, ourRate: qn.rate, gap: qn.rate && l.d.outcome.competitorPrice ? Math.round((qn.rate - l.d.outcome.competitorPrice) * 100) / 100 : null, owner: nameOf(l.owner_id) }; }),
      poDelivery: pos.map(p => ({ id: p.id, leadId: p.lead_id, company: p.data.company, product: p.data.product, status: p.status, committedDate: p.data.committedDate, ordered: p.data.qty, delivered: p.data.delivered || 0, balance: Math.round((numOr(p.data.qty, 0) - numOr(p.data.delivered, 0)) * 1000) / 1000, overdue: ['Open', 'Partially delivered'].includes(p.status) && p.data.committedDate < todayYmd() })),
      nonDelivery: pos.filter(p => p.data.nd).map(p => ({ id: p.id, company: p.data.company, reason: p.data.nd.reason, remark: p.data.nd.remark, status: p.status, approvedBy: p.data.nd.approvedBy || '' }))
    };
    if (r === 'dispatch') { rep.leadSource = []; rep.pipeline = []; rep.winLoss = []; rep.lostReasons = []; }
    // Sales Executives with more than 3 escalations in a month are reviewed by the Sales Manager
    let escCount = [];
    if (['super', 'senior_mgr', 'sales_mgr'].includes(r)) {
      const er = await pool.query("SELECT owner_id, COUNT(*) AS n FROM crm_flow_esc WHERE level >= 1 AND first_at >= date_trunc('month', now()) AND owner_id <> '' GROUP BY owner_id");
      escCount = er.rows.map(x => ({ ownerId: x.owner_id, name: nameOf(x.owner_id), count: Number(x.n) })).filter(x => r !== 'sales_mgr' || teamOf(me.id).includes(x.ownerId) || !teamOf(me.id).length);
    }
    return { from, to, metrics: visibleMetrics, reports: rep, escalationsThisMonth: escCount, targetsApproved: s.targetsApproved };
  }

  /* ---------- routes ---------- */
  function register(app) {
    const guard = fn => async (req, res) => {
      try {
        if (!pool) throw new HttpError(503, 'The CRM needs the Neon database. Set DATABASE_URL first.', { code: 'no_database' });
        if (!ready) throw new HttpError(503, 'The CRM is still starting. Please retry in a few seconds.', { code: 'starting' });
        const me = typeof authenticate === 'function' ? authenticate(req) : null;
        if (!me) throw new HttpError(401, 'Please sign in again.', { code: 'auth_required' });
        if (roleOf(me) === 'none') throw new HttpError(403, 'You do not have a CRM role yet. Ask the Admin to give you one in Users.');
        req.me = me;
        await fn(req, res);
      } catch (e) {
        if (e instanceof HttpError) return res.status(e.status).json({ ok: false, error: e.message, ...e.extra });
        console.error('[crm-flow] error on', req.method, req.path, '-', e && e.message);
        res.status(500).json({ ok: false, error: 'Server error, please retry.' });
      }
    };
    const R = p => '/api/flow' + p;
    app.get(R('/me'), guard(async (req, res) => {
      const s = await getSettings(); const r = roleOf(req.me);
      const perms = Object.fromEntries(Object.keys(MATRIX).map(k => [k, can(req.me, k)]));
      const sync = (await pool.query("SELECT value FROM crm_flow_settings WHERE key IN ('syncState') ")).rows[0];
      const lastImport = (await pool.query("SELECT value FROM crm_flow_settings WHERE key = 'lastImport'")).rows[0];
      res.json({ ok: true, role: r, roleName: r === 'super' ? 'Admin (all CRM rights)' : ROLES[r], perms, settings: s, roles: ROLES, importFields: IMPORT_FIELDS, leadStatuses: LEAD_STATUSES, poStatuses: PO_STATUSES,
        users: users().map(u => ({ id: String(u.id), name: one(u.name || u.username || u.email, 120), crmRole: roleOfUser(u), managerId: String(u.crmManagerId || '') })),
        team: r === 'sales_mgr' ? teamOf(req.me.id) : [], syncState: sync ? sync.value : null, lastImport: lastImport ? lastImport.value : null });
    }));
    app.get(R('/leads'), guard(async (req, res) => res.json({ ok: true, leads: await listLeads(req.me, req.query) })));
    app.post(R('/leads'), guard(async (req, res) => {
      need(req.me, 'addLead', 'Your CRM role cannot add leads.');
      const s = await getSettings(); const b = req.body || {};
      const { lead: o, errors } = await cleanLeadInput(b, s);
      if (errors.length) throw new HttpError(400, errors.join('. ') + '.');
      if (b.ownerId) o.ownerId = b.ownerId;
      const r = await tx(db => createLead(db, req.me, o, { via: b.kind === 'existing' ? 'existing customer' : 'manual' }));
      res.status(201).json({ ok: true, ...r });
    }));
    app.get(R('/leads/:id'), guard(async (req, res) => res.json({ ok: true, ...(await getLead(req.me, req.params.id)) })));
    app.post(R('/leads/:id/action'), guard(async (req, res) => res.json(await leadAction(req.me, req.params.id, req.body || {}))));
    app.post(R('/leads/:id/po'), guard(async (req, res) => res.status(201).json(await createPo(req.me, req.params.id, req.body || {}))));
    app.post(R('/import'), guard(async (req, res) => res.json({ ok: true, ...(await importRows(req.me, (req.body || {}).rows, 'excel import')) })));
    app.post(R('/sync'), guard(async (req, res) => { need(req.me, 'importLeads', 'Your CRM role cannot run the sheet sync.'); res.json({ ok: true, ...(await syncSheet(req.me)) }); }));
    app.get(R('/pos'), guard(async (req, res) => res.json({ ok: true, pos: await listPos(req.me, req.query) })));
    app.get(R('/pos/:id'), guard(async (req, res) => {
      const po = await loadPo(pool, req.params.id, req.me);
      const hist = (await pool.query('SELECT at, actor_name, action, summary FROM crm_flow_log WHERE entity_id = $1 ORDER BY at DESC LIMIT 100', [po.id])).rows;
      res.json({ ok: true, po: poOut(po), history: hist, can: { dispatch: can(req.me, 'dispatch'), ndRequest: can(req.me, 'ndRequest'), ndApprove: can(req.me, 'ndApprove') } });
    }));
    app.post(R('/pos/:id/action'), guard(async (req, res) => res.json(await poAction(req.me, req.params.id, req.body || {}))));
    app.post(R('/files'), guard(async (req, res) => res.status(201).json({ ok: true, ...(await saveFile(req.me, req.body || {})) })));
    app.get(R('/files/:id'), guard(async (req, res) => {
      const f = (await pool.query('SELECT * FROM crm_flow_files WHERE id = $1', [one(req.params.id, 60)])).rows[0];
      if (!f) throw new HttpError(404, 'File not found.');
      if (f.entity_id) {
        const po = (await pool.query('SELECT * FROM crm_pos WHERE id = $1', [f.entity_id])).rows[0];
        if (po && roleOf(req.me) !== 'dispatch') { const l = (await pool.query('SELECT owner_id, created_by_id FROM crm_leads WHERE id = $1', [po.lead_id])).rows[0]; if (!l || !leadVisible(req.me, { ...l, has_po: true })) throw new HttpError(404, 'File not found.'); }
      } else if (f.created_by_id !== req.me.id) throw new HttpError(404, 'File not found.');
      res.set('Content-Type', f.mime); res.set('Content-Disposition', `inline; filename="${String(f.name).replace(/[^\w. -]+/g, '_')}"`); res.set('Cache-Control', 'private, max-age=3600');
      res.send(f.data);
    }));
    app.get(R('/tasks'), guard(async (req, res) => res.json({ ok: true, items: await myEscalations(req.me) })));
    app.get(R('/escalation-log'), guard(async (req, res) => res.json({ ok: true, rows: await escalationLog(req.me) })));
    app.get(R('/metrics'), guard(async (req, res) => res.json({ ok: true, ...(await metrics(req.me, req.query)) })));
    app.post(R('/settings'), guard(async (req, res) => res.json({ ok: true, settings: await saveSettings(req.me, req.body || {}) })));
    app.get(R('/log'), guard(async (req, res) => {
      if (!['super', 'senior_mgr', 'crm_admin', 'sales_mgr'].includes(roleOf(req.me))) throw new HttpError(403, 'Only managers see the CRM audit log.');
      const r = await pool.query('SELECT at, actor_name, entity, entity_id, action, summary FROM crm_flow_log ORDER BY at DESC LIMIT 300');
      res.json({ ok: true, rows: r.rows });
    }));
  }

  return { init, register, tick, isReady: () => ready };
}

module.exports = { createCrmFlow, ROLES };
