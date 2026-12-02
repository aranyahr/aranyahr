/**
 * Officers (FR, DR/Fr, FG/HFG) — the UPMC2 API, unchanged inside this wrapper. Sign-in and the division check are in Core.gs.
 * Data: the "AranyaHR · FR DFR FG" sheet (tabs FR, DFR, FG-HFG, Change Log, Lists).
 */
const Officers = (() => {
// the same services, with this module's own key prefix (Core.gs); looked up when used, so the order of the files does not matter
const CacheService = { getScriptCache: () => prefixedCache_('off:').getScriptCache() };
const PropertiesService = { getScriptProperties: () => prefixedProps_('off:').getScriptProperties() };

const CONFIG = {
  TZ: 'Asia/Kolkata',
  LOG: 'Change Log',
  LISTS: 'Lists',
  KEY: 'Employee ID',
};

const CADRES = {
  FR: { sheet: 'FR', label: 'Forest Rangers', designations: ['FR'] },
  DFR: { sheet: 'DFR', label: 'Deputy Rangers / Foresters', designations: ['DR/Fr'] },
  FG: { sheet: 'FG-HFG', label: 'Forest Guards & HFG', designations: ['FG', 'HFG'] },
};

const LOCKED = ['Employee ID', 'Posting List Match', 'Name in Posting List', 'Posting List: Circle / Division',
  'Posting List Remarks', 'Home District (as in Gradation)', 'Remarks in Gradation List', 'Last Updated On', 'Last Updated By'];
const LOG_HEADERS = ['Change ID', 'Submission ID', 'Submitted On', 'Submitted By (email)', 'Submitter Name',
  'Submitter Designation', 'Submitter Mobile', 'Cadre', 'Type', 'Employee ID', 'Name', 'Circle', 'Division',
  'Field', 'Old Value', 'New Value', 'Status', 'Reviewed On', 'Review Note'];
const VERIFIED = 'Verified - All correct';
const VERIFIED_POSTING = 'Verified - Posting and home district';   // only the posting section checked
const REMOVED = 'Removed from cadre';   // no longer in the WB FR / DFR / FG cadre (promoted, retired, deceased…): no required fields
// Fields that must be filled before an officer can be verified (only those the cadre has).
const REQUIRED = ['Present Range / Office', 'District in which Range lies', 'Division', 'Home District', 'Division Date', 'Since when in this Range'];
// A charge or posting field that is filled needs its date too ("No", "Nil", "-" count as empty).
const PAIRS = [['Additional Charge of Range', 'Since when in A/charge'], ["In charge of Range (name, else 'No')", 'Since when in charge of Range'],
  ['Additional charge of Beat(s)', 'Since when in A/charge of Beat(s)'], ['Camp / Checkpost (if any)', 'Since when in Camp / Checkpost'],
  ['Present Beat', 'Since when in this Beat']];
const NONE_ = /^(no|none|nil|na|n\/a|-|–)?$/i;
function missingFor_(d) {
  if (d['Verification'] === REMOVED) return [];
  const has = f => Object.prototype.hasOwnProperty.call(d, f), blank = f => /^[\s\-–—_.,\/\\*#~=+:;|`'\"?]*$/.test(String(d[f] || ''));   // "-", "--", "---" are blank
  const out = REQUIRED.filter(f => has(f) && blank(f));
  PAIRS.forEach(([a, b]) => { if (has(a) && has(b) && !NONE_.test(String(d[a] || '').trim()) && blank(b)) out.push(b); });
  return out;
}

/* ============================================================ sheet helpers */

/** The FR DFR FG sheet, opened once per request. */
let SS_ = null;
function ss_() { return SS_ || (SS_ = SpreadsheetApp.openById(sheetId_('OFF'))); }
/** A division user may change only the officers of their own division (Core passes their division in this sheet's names). */
function mayEdit_(user, rec) {
  if (user.isAdmin || !user.division || (rec['Circle'] === user.circle && rec['Division'] === user.division)) return;
  throw new Error('You can change only ' + user.division + '. ' + (rec['Name'] || 'This officer') + ' is in ' + rec['Division'] + '.');
}
function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('Sheet "' + name + '" not found.');
  return sh;
}
function cadre_(code) { const c = CADRES[code]; if (!c) throw new Error('Unknown cadre: ' + code); return c; }
function isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]'; }
function fmt_(v) {
  if (v === null || v === undefined) return '';
  if (isDate_(v)) return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, CONFIG.TZ, 'dd-MM-yyyy');
  return String(v).trim();
}
function fmtTs_(v) { return isDate_(v) ? Utilities.formatDate(v, CONFIG.TZ, 'dd-MM-yyyy HH:mm') : fmt_(v); }
function now_() { return Utilities.formatDate(new Date(), CONFIG.TZ, 'dd-MM-yyyy HH:mm:ss'); }

function typeOf_(h) {
  if (LOCKED.indexOf(h) >= 0) return 'locked';
  if (h === 'Circle') return 'circle';
  if (h === 'Division') return 'division';
  if (h === 'Designation') return 'designation';
  if (h === 'Verification') return 'verify';
  if (h === 'Home District' || h === 'District in which Range lies') return 'district';
  if (h === 'Deceased/Retired/Absconding etc') return 'status';
  if (h === 'Remarks') return 'longtext';
  if (/^Since when|Date|^Joined as|^Entry in Govt Service/.test(h)) return 'date';
  return 'text';
}

function parseDate_(s) {
  s = String(s || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (!m) throw new Error('Invalid date "' + s + '" (use DD-MM-YYYY)');
  const d = new Date(+m[3], +m[2] - 1, +m[1]);
  if (d.getDate() !== +m[1] || d.getMonth() !== +m[2] - 1 || +m[3] < 1950 || +m[3] > 2075) throw new Error('Invalid date "' + s + '"');
  return d;
}

function readSheet_(code) {
  const values = sheet_(cadre_(code).sheet).getDataRange().getValues();
  const headers = values[0].map(h => String(h).trim()).filter(Boolean);
  const rows = [], index = {};
  for (let r = 1; r < values.length; r++) {
    const o = { _row: r + 1 };
    headers.forEach((h, c) => { o[h] = h === 'Last Updated On' ? fmtTs_(values[r][c]) : fmt_(values[r][c]); });
    if (!o[CONFIG.KEY]) continue;
    rows.push(o); index[o[CONFIG.KEY]] = o;
  }
  return { headers, rows, index };
}

function logSheet_() {
  let sh = ss_().getSheetByName(CONFIG.LOG);
  if (!sh) {
    sh = ss_().insertSheet(CONFIG.LOG);
    sh.getRange(1, 1, 1, LOG_HEADERS.length).setValues([LOG_HEADERS]).setFontWeight('bold');
  }
  return sh;
}
function readLog_() {
  const values = logSheet_().getDataRange().getValues();
  const headers = values[0].map(String), rows = [];
  for (let r = 1; r < values.length; r++) {
    const o = { _row: r + 1 };
    headers.forEach((h, c) => { o[h] = fmtTs_(values[r][c]); });
    if (o['Change ID']) rows.push(o);
  }
  return { headers, rows };
}

function readLists_() {
  const v = sheet_(CONFIG.LISTS).getDataRange().getValues();
  const h = v[0].map(x => String(x).trim());
  const take = name => { const i = h.indexOf(name); return i < 0 ? [] : v.slice(1).map(r => fmt_(r[i])).filter(Boolean); };
  const circles = [], by = {};
  v.slice(1).forEach(r => {
    const c = fmt_(r[h.indexOf('Circle')]), d = fmt_(r[h.indexOf('Division')]), off = fmt_(r[h.indexOf('Office')]);
    if (!c || !d) return;
    if (!by[c]) { by[c] = { circle: c, office: off, divisions: [] }; circles.push(by[c]); }
    by[c].divisions.push(d);
  });
  return { circles, districts: take('Districts'), status: take('Deceased/Retired/Absconding etc') };
}

function statusOf_(r, pendingIds) {
  if (pendingIds[r[CONFIG.KEY]]) return 'pending';
  if (r['Verification'] === VERIFIED || r['Verification'] === 'Corrected') return 'verified';
  if (r['Verification'] === VERIFIED_POSTING) return 'partial';
  if (r['Verification'] === REMOVED) return 'removed';
  return 'unverified';
}

function stamp_(user, op) {
  return (op && op.name ? op.name : user.name) + (op && op.designation ? ' (' + op.designation + ')' : '') + ' · ' + user.email;
}

/* ============================================================ cache
 * Opening the sheet is slow (it holds many formulas), so the whole dataset is read once and kept,
 * gzipped, in the script cache for up to 6 hours: 'meta', 'schema' and one 'div|<circle>|<division>' per division.
 * Verify / submit update the cached copy in place; approvals and "Refresh data" rebuild it. */

const CACHE_TTL = 21600;
function gz_(o) { return Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(o), 'application/json')).getBytes()); }
function ungz_(s) { return JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(s), 'application/x-gzip')).getDataAsString()); }
function cget_(k) { const v = CacheService.getScriptCache().get(k); return v ? ungz_(v) : null; }
function cput_(obj) { const m = {}; Object.keys(obj).forEach(k => m[k] = gz_(obj[k])); CacheService.getScriptCache().putAll(m, CACHE_TTL); }
const divKey_ = (c, d) => 'div|' + c + '|' + d;

/** Reads everything once and fills the cache. Returns {meta, schema, divs}. */
function buildAll_() {
  const lists = readLists_();
  const pending = {};
  readLog_().rows.forEach(l => {
    if (l['Status'] !== 'Pending' || l['Type'] !== 'Edit') return;
    const k = l['Cadre'] + '|' + l['Employee ID'];
    (pending[k] = pending[k] || []).push({ field: l['Field'], value: l['New Value'], by: l['Submitter Name'], on: l['Submitted On'] });
  });
  const schema = {}, divs = {}, counts = {};
  Object.keys(CADRES).forEach(code => {
    const m = readSheet_(code);
    schema[code] = m.headers.map(h => ({ name: h, type: typeOf_(h) }));
    m.rows.forEach(r => {
      const k = divKey_(r['Circle'], r['Division']);
      const o = Object.assign({}, r); delete o._row;
      const p = pending[code + '|' + r[CONFIG.KEY]] || [];
      (divs[k] = divs[k] || { officers: [] }).officers.push({ cadre: code, id: r[CONFIG.KEY], row: r._row, data: o, pending: p,
        status: p.length ? 'pending' : statusOf_(r, {}) });
    });
  });
  // pending transfers: show the officer in the target division as "transfer in"
  Object.keys(divs).forEach(k => divs[k].officers.slice().forEach(o => addIncoming_(divs, o)));
  readLog_().rows.forEach(l => {
    if (l['Status'] !== 'Pending' || l['Type'] !== 'Add' || !CADRES[l['Cadre']]) return;
    let data = {}; try { data = JSON.parse(l['New Value']); } catch (e) { return; }
    const k = divKey_(data['Circle'], data['Division']);
    (divs[k] = divs[k] || { officers: [] }).officers.push({ cadre: l['Cadre'], id: data[CONFIG.KEY], row: null, data, isNew: true,
      pending: [{ field: '(New officer)', value: 'New officer', by: l['Submitter Name'], on: l['Submitted On'] }], status: 'pending' });
  });
  Object.keys(divs).forEach(k => counts[k.slice(4)] = countsOf_(divs[k]));
  const meta = { circles: lists.circles, districts: lists.districts, status: lists.status, counts, builtAt: now_(), builtMs: Date.now(),
    cadres: Object.keys(CADRES).map(k => ({ code: k, label: CADRES[k].label, designations: CADRES[k].designations })) };
  const put = { meta, schema }; Object.keys(divs).forEach(k => put[k] = divs[k]);
  cput_(put);
  return { meta, schema, divs };
}
/** If an officer has a pending division change, put a read-only "transfer in" copy in the target division. */
function addIncoming_(divs, o, loader) {
  if (o.incoming || !o.pending || !o.pending.length) return null;
  const pv = f => { const x = o.pending.filter(p => p.field === f).slice(-1)[0]; return x ? x.value : null; };
  const nd = pv('Division'); if (!nd || nd === o.data['Division']) return null;
  const nc = pv('Circle') || o.data['Circle'], k = divKey_(nc, nd);
  const copy = { cadre: o.cadre, id: o.id, row: null, incoming: true, status: 'pending', pending: o.pending,
    from: o.data['Circle'] + ' / ' + o.data['Division'], data: Object.assign({}, o.data) };
  o.pending.forEach(p => { if (p.field !== '(New officer)') copy.data[p.field] = p.value; });
  const d = divs[k] = divs[k] || (loader && loader(nc, nd)) || { officers: [] };
  d.officers = d.officers.filter(x => !(x.incoming && x.id === o.id && x.cadre === o.cadre));
  d.officers.push(copy);
  return { key: k, circle: nc, division: nd, d };
}

/** Operators: find an officer of a cadre anywhere in the register, by HRMS ID or name (for "already listed?" checks). */
function search_(body) {
  const code = body.cadre; cadre_(code);
  const q = String(body.q || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (q.length < 3) throw new Error('Type at least 3 letters or digits.');
  const meta = getMeta_(), keys = Object.keys(meta.counts).filter(k => hasOfficers_(meta.counts[k])).map(k => 'div|' + k);
  const got = CacheService.getScriptCache().getAll(keys);
  const divs = Object.keys(got).length < keys.length ? buildAll_().divs : keys.reduce((a, k) => (a[k] = ungz_(got[k]), a), {});
  const toks = q.split(' '), out = [];
  Object.keys(divs).forEach(k => divs[k].officers.forEach(o => {
    if (o.cadre !== code || o.incoming) return;
    const hay = (String(o.id) + ' ' + String(o.data.Name || '')).toLowerCase();
    if (!toks.every(t => hay.indexOf(t) >= 0)) return;
    out.push({ cadre: o.cadre, id: o.id, isNew: !!o.isNew, status: o.status, name: o.data.Name, designation: o.data.Designation,
      circle: o.data.Circle, division: o.data.Division, range: o.data['Present Range / Office'] || '', beat: o.data['Present Beat'] || '',
      pendingTransfer: (o.pending || []).some(p => p.field === 'Division') });
  }));
  return { results: out.slice(0, 25), more: Math.max(0, out.length - 25) };
}

function countsOf_(d) {
  // officers removed from the cadre are counted apart and left out of the total
  const c = { total: 0, verified: 0, partial: 0, pending: 0, removed: 0 };
  d.officers.forEach(o => { if (o.incoming) return; if (o.status === 'removed' || (o.pending || []).some(p => p.field === 'Verification' && p.value === REMOVED)) { c.removed++; return; } c.total++; if (c[o.status] != null) c[o.status]++; });
  return c;
}
const hasOfficers_ = c => !!(c && (c.total || c.removed));
function getMeta_() { return cget_('meta') || buildAll_().meta; }
function getSchema_() { return cget_('schema') || buildAll_().schema; }
function getDiv_(circle, division) {
  const k = divKey_(circle, division), meta = getMeta_();
  const known = meta.counts[circle + '|' + division];
  if (!hasOfficers_(known)) return { officers: [] };
  return cget_(k) || buildAll_().divs[k] || { officers: [] };
}
/** After a write: store the patched division and its new counts. */
function saveDiv_(circle, division, d) {
  const meta = cget_('meta');
  const put = {}; put[divKey_(circle, division)] = d;
  if (meta) { meta.counts[circle + '|' + division] = countsOf_(d); put.meta = meta; }
  cput_(put);
}
/** Finds the officer's sheet row from the cache and re-reads just that row; falls back to a full read. */
function locate_(code, id, circle, division) {
  const sh = sheet_(CADRES[code].sheet);
  const headers = (getSchema_()[code] || []).map(f => f.name);
  const d = circle ? getDiv_(circle, division) : null;
  const o = d && d.officers.find(x => x.cadre === code && x.id === id);
  if (o && o.row && headers.length) {
    const vals = sh.getRange(o.row, 1, 1, headers.length).getValues()[0];
    const rec = { _row: o.row }; headers.forEach((h, i) => rec[h] = h === 'Last Updated On' ? fmtTs_(vals[i]) : fmt_(vals[i]));
    if (rec[CONFIG.KEY] === id) return { sh, headers, rec, d, o };
  }
  const m = readSheet_(code), rec = m.index[id];     // sheet changed by hand: slow path + rebuild cache
  if (!rec) throw new Error('Officer not found.');
  buildAll_();
  const d2 = getDiv_(rec['Circle'], rec['Division']);
  return { sh, headers: m.headers, rec, d: d2, o: d2.officers.find(x => x.cadre === code && x.id === id) };
}

/* ============================================================ actions */

/** Circles → divisions with officer and verified counts (all cadres together). */
function meta_(body, user) {
  return Object.assign({}, getMeta_(), { user });
}

/** All officers (all cadres) of one division, with field types and pending proposals. */
function division_(body) {
  const d = getDiv_(body.circle, body.division);
  return { officers: d.officers.map(o => { const x = Object.assign({}, o); delete x.row; return x; }), schema: getSchema_() };
}

/** Marks an officer verified straight away (no approval needed).
 * body.level: 'all' (default) or 'posting' (posting and home district only). 'posting' never downgrades a full verification. */
function verify_(body, user) {
  const code = body.cadre; cadre_(code);
  const posting = body.level === 'posting', VAL = posting ? VERIFIED_POSTING : VERIFIED;
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const L = locate_(code, body.id, body.circle, body.division), rec = L.rec, col = h => L.headers.indexOf(h) + 1;
    mayEdit_(user, rec);
    if (posting && (rec['Verification'] === VERIFIED || rec['Verification'] === 'Corrected'))
      return { level: 'all', unchanged: true, verification: rec['Verification'], verifiedBy: rec['Last Updated By'], verifiedOn: rec['Last Updated On'] };
    if (rec['Verification'] === REMOVED) throw new Error('This officer has been removed from the cadre. Restore them first.');
    const miss = missingFor_(rec);
    if (miss.length) throw new Error('Fill these before verifying: ' + miss.join(', ') + '.');
    if (posting) listValue_('Verification', VERIFIED_POSTING);
    const by = stamp_(user, body.operator), when = new Date(), whenTxt = fmtTs_(when);
    L.sh.getRange(rec._row, col('Verification')).setNumberFormat('@').setValue(VAL);
    L.sh.getRange(rec._row, col('Last Updated By')).setNumberFormat('@').setValue(by);
    L.sh.getRange(rec._row, col('Last Updated On')).setNumberFormat('dd-mm-yyyy hh:mm').setValue(when);
    appendLog_([[id8_(), 'V' + Utilities.formatDate(when, CONFIG.TZ, 'yyMMdd-HHmmss'), now_(), user.email,
      (body.operator && body.operator.name) || user.name, (body.operator && body.operator.designation) || '', (body.operator && body.operator.mobile) || '',
      code, 'Verify', rec[CONFIG.KEY], rec['Name'], rec['Circle'], rec['Division'], 'Verification', rec['Verification'], VAL,
      'Approved', now_(), posting ? 'Posting and home district verified by operator' : 'Verified directly by operator']]);
    if (L.o) {
      Object.assign(L.o.data, { Verification: VAL, 'Last Updated By': by, 'Last Updated On': whenTxt });
      if (!L.o.pending.length) L.o.status = posting ? 'partial' : 'verified';
      saveDiv_(rec['Circle'], rec['Division'], L.d);
    }
    return { level: posting ? 'posting' : 'all', verification: VAL, verifiedBy: by, verifiedOn: whenTxt };
  } finally { lock.releaseLock(); }
}

/** One officer's history from the Change Log (read only), oldest first.
 * Everyone sees what changed, by whom (name, designation) and when; email, mobile and approver emails only reach admins. */
function history_(body, user) {
  const code = body.cadre; cadre_(code);
  const id = String(body.id || '').trim();
  if (!id) throw new Error('Officer is missing.');
  // approver notes carry the admin's login ("Approved by grv (password login)"); operators see a neutral wording
  const hide = s => user.isAdmin ? s : String(s || '').replace(/^(Approved|Rejected) by .*$/, '$1 by the administrator').replace(/[^\s@]+@[^\s@]+/g, 'the administrator');
  // a division sees what was done in its own division, a circle in its circle; admins and the State see everything
  const mine = l => user.isAdmin || (user.division ? l['Division'] === user.division && l['Circle'] === user.circle : user.level === 'Circle' ? l['Circle'] === user.circle : true);
  const events = readLog_().rows.filter(l => l['Cadre'] === code && String(l['Employee ID']) === id && mine(l)).map(l => {
    const e = { id: l['Change ID'], sub: l['Submission ID'], type: l['Type'], field: l['Field'], old: l['Old Value'],
      value: l['Type'] === 'Add' ? '' : l['New Value'], status: l['Status'], on: l['Submitted On'], by: l['Submitter Name'],
      desig: l['Submitter Designation'], circle: l['Circle'], division: l['Division'], reviewedOn: l['Reviewed On'], note: hide(l['Review Note']) };
    if (user.isAdmin) { e.email = l['Submitted By (email)']; e.mobile = l['Submitter Mobile']; }
    return e;
  });
  return { events };
}

/** Proposes edits; they wait for admin approval. */
function submit_(body, user) {
  const code = body.cadre; cadre_(code);
  const changes = body.changes || [];
  if (!changes.length) throw new Error('Nothing was changed.');
  const meta = getMeta_(), lists = { circles: meta.circles, districts: meta.districts, status: meta.status };
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const L = locate_(code, body.id, body.circle, body.division), rec = L.rec;
    mayEdit_(user, rec);
    const op = body.operator || {};
    const sub = 'S' + Utilities.formatDate(new Date(), CONFIG.TZ, 'yyMMdd-HHmmss') + '-' + Math.floor(Math.random() * 900 + 100);
    const rows = [];
    changes.forEach(ch => {
      if (L.headers.indexOf(ch.field) < 0) throw new Error('Unknown field: ' + ch.field);
      if (typeOf_(ch.field) === 'locked') throw new Error(ch.field + ' cannot be changed.');
      const nv = clean_(code, ch.field, ch.value, lists);
      if (nv === rec[ch.field]) return;
      rows.push([id8_(), sub, now_(), user.email, op.name || user.name, op.designation || '', op.mobile || '', code, 'Edit',
        rec[CONFIG.KEY], rec['Name'], rec['Circle'], rec['Division'], ch.field, rec[ch.field], nv, 'Pending', '', '']);
    });
    // "Corrected" counts as verified, so it is kept only when the corrected record has every required field
    const merged = Object.assign({}, rec); rows.forEach(r => merged[r[13]] = r[15]);
    const incomplete = missingFor_(merged).length > 0;
    if (incomplete) rows.splice(0, rows.length, ...rows.filter(r => !(r[13] === 'Verification' && r[15] === 'Corrected')));
    if (!rows.length) throw new Error('Nothing was changed.');
    if (rows.some(r => r[13] === 'Verification' && r[15] === REMOVED)) listValue_('Verification', REMOVED);
    const chg = f => rows.some(r => r[13] === f);
    if (chg('Division') && !chg('Division Date')) throw new Error('This is a transfer: enter the date of joining the new division (Division date).');
    if (chg('Circle') && !chg('Circle Date')) throw new Error('This is a transfer to another circle: enter the date of joining the new circle (Circle date).');
    appendLog_(rows);
    if (L.o) {
      rows.forEach(r => L.o.pending.push({ field: r[13], value: r[15], by: r[4], on: r[2] }));
      L.o.status = 'pending';
      saveDiv_(rec['Circle'], rec['Division'], L.d);
      if (chg('Division')) {
        const inc = addIncoming_({}, L.o, getDiv_);
        if (inc) saveDiv_(inc.circle, inc.division, inc.d);
      }
    }
    return { submissionId: sub, count: rows.length, incomplete };
  } finally { lock.releaseLock(); }
}

/** Proposes a new officer (not in the gradation list); added to the sheet when an admin approves. */
function addOfficer_(body, user) {
  const code = body.cadre; cadre_(code);
  const meta = getMeta_(), lists = { circles: meta.circles, districts: meta.districts, status: meta.status };
  const headers = (getSchema_()[code] || []).map(f => f.name);
  const raw = body.data || {}, data = {};
  const id = String(raw[CONFIG.KEY] || '').trim();
  if (!/^[A-Za-z0-9-]{4,20}$/.test(id)) throw new Error('Enter a valid HRMS ID.');
  if (!String(raw['Name'] || '').trim()) throw new Error('Enter the officer’s name.');
  if (!raw['Circle'] || !raw['Division']) throw new Error('Circle and division are missing.');
  mayEdit_(user, raw);
  headers.forEach(h => {
    if (raw[h] === undefined || raw[h] === null || raw[h] === '') return;
    if (h === CONFIG.KEY) { data[h] = id; return; }
    if (typeOf_(h) === 'locked') return;
    const v = clean_(code, h, raw[h], lists);
    if (v) data[h] = v;
  });
  // a new officer is added as verified, so the required posting fields must be there
  const full = {}; headers.forEach(h => full[h] = data[h] || '');
  const miss = missingFor_(full);
  if (miss.length) throw new Error('Fill these first: ' + miss.join(', ') + '.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    // HRMS ID must be new: not in any cadre and not already proposed
    const keys = Object.keys(meta.counts).map(k => 'div|' + k), got = CacheService.getScriptCache().getAll(keys);
    const divs = Object.keys(got).length < keys.length ? buildAll_().divs : keys.reduce((a, k) => (a[k] = ungz_(got[k]), a), {});
    Object.keys(divs).forEach(k => divs[k].officers.forEach(o => {
      if (String(o.id) === id) throw new Error('HRMS ID ' + id + ' already belongs to ' + (o.data.Name || 'another officer') + ' (' + (o.data.Division || '') + (o.isNew ? ', awaiting approval' : '') + ').');
    }));
    const op = body.operator || {};
    const sub = 'A' + Utilities.formatDate(new Date(), CONFIG.TZ, 'yyMMdd-HHmmss') + '-' + Math.floor(Math.random() * 900 + 100);
    appendLog_([[id8_(), sub, now_(), user.email, op.name || user.name, op.designation || '', op.mobile || '', code, 'Add',
      id, data['Name'], data['Circle'], data['Division'], '(New officer)', '', JSON.stringify(data), 'Pending', '', '']]);
    const k = divKey_(data['Circle'], data['Division']), d = divs[k] || { officers: [] };
    d.officers.push({ cadre: code, id, row: null, data, isNew: true, status: 'pending',
      pending: [{ field: '(New officer)', value: 'New officer', by: op.name || user.name, on: now_() }] });
    saveDiv_(data['Circle'], data['Division'], d);
    return { submissionId: sub, id };
  } finally { lock.releaseLock(); }
}

function clean_(code, field, v, lists) {
  v = String(v === null || v === undefined ? '' : v).trim();
  if (!v) return '';
  const t = typeOf_(field);
  if (t === 'date') return fmt_(parseDate_(v));
  if (t === 'district' && lists.districts.indexOf(v) < 0) throw new Error(field + ': choose a district from the list.');
  if (t === 'status' && lists.status.indexOf(v) < 0) throw new Error(field + ': choose from the list.');
  if (t === 'designation' && CADRES[code].designations.indexOf(v) < 0) throw new Error('Designation: choose from the list.');
  if (t === 'division' && !lists.circles.some(c => c.divisions.indexOf(v) >= 0)) throw new Error('Unknown division: ' + v);
  if (t === 'circle' && !lists.circles.some(c => c.circle === v)) throw new Error('Unknown circle: ' + v);
  return v;
}

/** Adds a value to a dropdown column on the Lists sheet if it is missing (so the Sheet's validation accepts it). Rechecked every few hours. */
function listValue_(name, value) {
  const C = CacheService.getScriptCache(), flag = 'list|' + name + '|' + value;
  if (C.get(flag)) return;
  const sh = sheet_(CONFIG.LISTS), v = sh.getDataRange().getValues(), c = v[0].map(x => String(x).trim()).indexOf(name);
  if (c >= 0) {
    const col = v.map(r => fmt_(r[c]));
    if (col.indexOf(value) < 0) { let r = col.length; while (r > 1 && !col[r - 1]) r--; sh.getRange(r + 1, c + 1).setNumberFormat('@').setValue(value); }
  }
  C.put(flag, '1', CACHE_TTL);
}

/** Points the status dropdown of each cadre sheet at the whole Lists column, so newly added values (Promoted) are accepted. */
function statusValidation_() {
  const lists = sheet_(CONFIG.LISTS), lh = lists.getRange(1, 1, 1, lists.getLastColumn()).getValues()[0].map(x => String(x).trim());
  const lc = lh.indexOf('Deceased/Retired/Absconding etc') + 1; if (!lc) return;
  const rule = SpreadsheetApp.newDataValidation().requireValueInRange(lists.getRange(2, lc, 49, 1), true).setAllowInvalid(false).build();
  Object.keys(CADRES).forEach(code => {
    const sh = sheet_(CADRES[code].sheet), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(x => String(x).trim());
    const c = h.indexOf('Deceased/Retired/Absconding etc') + 1;
    if (c && sh.getMaxRows() > 1) sh.getRange(2, c, sh.getMaxRows() - 1, 1).setDataValidation(rule);
  });
}

function appendLog_(rows) {
  const sh = logSheet_();
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setNumberFormat('@').setValues(rows);
}
function id8_() { return Utilities.getUuid().slice(0, 8); }

/* ============================================================ admin */

function adminSummary_(body, log) {
  const s = { pending: 0, submissions: 0, approved: 0, rejected: 0, verifiedToday: 0, byCadre: {} };
  const subs = {}, today = Utilities.formatDate(new Date(), CONFIG.TZ, 'dd-MM-yyyy');
  (log || readLog_()).rows.forEach(l => {
    if (l['Status'] === 'Pending') { s.pending++; subs[l['Submission ID']] = 1; s.byCadre[l['Cadre']] = (s.byCadre[l['Cadre']] || 0) + 1; }
    else if (l['Type'] === 'Verify') { if (String(l['Submitted On']).indexOf(today) === 0) s.verifiedToday++; }
    else if (l['Status'] === 'Approved') s.approved++;
    else if (l['Status'] === 'Rejected') s.rejected++;
  });
  s.submissions = Object.keys(subs).length;
  return s;
}

/** Approvals screen in one call: the counts and the list, from one read of the Change Log. */
function adminQueue_(body) {
  const log = readLog_();
  return { summary: adminSummary_(body, log), rows: adminChanges_(body, log) };
}
/** Current sheet values for the conflict check, taken from the cache (the sheet is checked again when approving). */
function cachedIndex_() {
  const meta = cget_('meta'); if (!meta) return null;
  const keys = Object.keys(meta.counts).filter(k => hasOfficers_(meta.counts[k])).map(k => 'div|' + k);
  const got = CacheService.getScriptCache().getAll(keys);
  if (Object.keys(got).length < keys.length) return null;
  const idx = {};
  keys.forEach(k => ungz_(got[k]).officers.forEach(o => { if (!o.incoming && !o.isNew) idx[o.cadre + '|' + o.id] = o.data; }));
  return idx;
}
function adminChanges_(body, log) {
  const f = body.filter || {};
  const masters = {}, master = c => masters[c] = masters[c] || readSheet_(c);
  let idx; const current = (c, id) => { if (idx === undefined) idx = cachedIndex_(); return idx ? idx[c + '|' + id] : master(c).index[id]; };
  return (log || readLog_()).rows.filter(l => l['Type'] !== 'Verify' &&
    (!f.status || f.status === 'All' || l['Status'] === f.status) &&
    (!f.cadre || l['Cadre'] === f.cadre) && (!f.circle || l['Circle'] === f.circle)
  ).reverse().slice(0, 2000).map(l => {
    const o = { changeId: l['Change ID'], submissionId: l['Submission ID'], on: l['Submitted On'], email: l['Submitted By (email)'],
      name: l['Submitter Name'], designation: l['Submitter Designation'], mobile: l['Submitter Mobile'], cadre: l['Cadre'],
      type: l['Type'], id: l['Employee ID'], officer: l['Name'], circle: l['Circle'], division: l['Division'],
      field: l['Field'], oldValue: l['Old Value'], newValue: l['New Value'], status: l['Status'], reviewedOn: l['Reviewed On'], note: l['Review Note'] };
    if (CADRES[o.cadre] && o.type !== 'Add') {
      const rec = current(o.cadre, o.id);
      o.current = rec ? rec[o.field] : '(record missing)';
      o.conflict = o.status === 'Pending' && o.field !== 'Verification' && o.current !== o.oldValue && o.current !== o.newValue;
    }
    return o;
  });
}

function adminDecide_(body, user) {
  const ids = {}; (body.ids || []).forEach(i => ids[i] = true);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const lsh = logSheet_(), log = readLog_(), lc = h => log.headers.indexOf(h) + 1;
    const res = { applied: 0, rejected: 0, conflicts: [], errors: [], done: {} };
    const masters = {}, master = c => masters[c] = masters[c] || readSheet_(c);
    const when = new Date(), whenTxt = Utilities.formatDate(when, CONFIG.TZ, 'dd-MM-yyyy HH:mm');
    const touched = {}, touch = (code, id) => { touched[code + '|' + id] = { code, id }; };
    const marks = [], mark = (l, status, note) => {
      l['Status'] = status; l['Reviewed On'] = whenTxt; if (note) l['Review Note'] = note;
      marks.push(l); res.done[l['Change ID']] = status;
    };
    log.rows.filter(l => ids[l['Change ID']] && l['Status'] === 'Pending').forEach(l => {
      try {
        const addId = () => { try { return JSON.parse(l['New Value'])[CONFIG.KEY]; } catch (e) { return l['Employee ID']; } };
        if (body.decision === 'reject') {
          mark(l, 'Rejected', body.note); res.rejected++;
          if (CADRES[l['Cadre']]) touch(l['Cadre'], l['Type'] === 'Add' ? addId() : l['Employee ID']);
          return;
        }
        const by0 = l['Submitter Name'] + (l['Submitter Designation'] ? ' (' + l['Submitter Designation'] + ')' : '') + ' · ' + l['Submitted By (email)'];
        if (l['Type'] === 'Add') {
          const code = l['Cadre'], m = master(code), data = JSON.parse(l['New Value']);
          if (m.index[data[CONFIG.KEY]]) throw new Error('HRMS ID ' + data[CONFIG.KEY] + ' is already in the sheet.');
          const sh = sheet_(CADRES[code].sheet), row = sh.getLastRow() + 1;
          const extra = { 'Verification': VERIFIED, 'Posting List Match': 'Added by division', 'Last Updated By': by0 };
          const vals = m.headers.map(h => {
            const v = data[h] !== undefined ? data[h] : (extra[h] || '');
            return typeOf_(h) === 'date' && v ? parseDate_(v) : (h === 'Last Updated On' ? when : v);
          });
          const rg = sh.getRange(row, 1, 1, m.headers.length);
          rg.setNumberFormats([m.headers.map(h => typeOf_(h) === 'date' ? 'dd-mm-yyyy' : (h === 'Last Updated On' ? 'dd-mm-yyyy hh:mm' : '@'))]).setValues([vals]);
          const o = { _row: row }; m.headers.forEach(h => o[h] = h === 'Last Updated On' ? whenTxt : fmt_(data[h] !== undefined ? data[h] : (extra[h] || '')));
          m.index[data[CONFIG.KEY]] = o; m.rows.push(o);
          mark(l, 'Approved', body.note || ('Approved by ' + user.email));
          touch(code, data[CONFIG.KEY]); res.applied++; return;
        }
        const code = l['Cadre'], m = master(code), rec = m.index[l['Employee ID']];
        if (!rec) throw new Error('Officer not found ' + l['Employee ID']);
        const cur = rec[l['Field']], isVer = l['Field'] === 'Verification';
        // nothing to write: the sheet already has this value, or the officer is already fully verified
        if (cur === l['New Value'] || (isVer && l['New Value'] === 'Corrected' && (cur === VERIFIED || cur === 'Corrected'))) {
          mark(l, 'Approved', 'No change needed: the sheet already had this');
          touch(code, l['Employee ID']); res.applied++; return;
        }
        if (!isVer && cur !== l['Old Value'] && !body.force) {
          res.conflicts.push({ officer: l['Name'], field: l['Field'], old: l['Old Value'], current: cur, value: l['New Value'] }); return;
        }
        const sh = sheet_(CADRES[code].sheet), col = h => m.headers.indexOf(h) + 1;
        const cell = sh.getRange(rec._row, col(l['Field']));
        if (typeOf_(l['Field']) === 'date') cell.setNumberFormat('dd-mm-yyyy').setValue(l['New Value'] ? parseDate_(l['New Value']) : '');
        else cell.setNumberFormat('@').setValue(l['New Value']);
        rec[l['Field']] = l['New Value'];
        sh.getRange(rec._row, col('Last Updated By')).setNumberFormat('@').setValue(by0);
        sh.getRange(rec._row, col('Last Updated On')).setNumberFormat('dd-mm-yyyy hh:mm').setValue(when);
        rec['Last Updated By'] = by0; rec['Last Updated On'] = whenTxt;
        mark(l, 'Approved', body.note || ('Approved by ' + user.email));
        touch(code, l['Employee ID']); res.applied++;
      } catch (err) { res.errors.push(l['Change ID'] + ': ' + err.message); }
    });
    // Status, Reviewed On and Review Note sit side by side: one write per log row
    const c0 = lc('Status'), side = lc('Reviewed On') === c0 + 1 && lc('Review Note') === c0 + 2;
    marks.forEach(l => {
      if (side) lsh.getRange(l._row, c0, 1, 3).setNumberFormat('@').setValues([[l['Status'], l['Reviewed On'], l['Review Note'] || '']]);
      else mark_(lsh, l._row, lc, l['Status'], l['Reviewed On'], l['Review Note']);
    });
    if (marks.length) refreshOfficers_(touched, masters, log);
    return res;
  } finally { lock.releaseLock(); }
}

/** After approvals: rebuilds only the officers that changed, inside the cached divisions,
 * instead of re-reading every sheet (that full rebuild is what made approvals slow). */
function refreshOfficers_(touched, masters, log) {
  const meta = cget_('meta'); if (!meta) { buildAll_(); return; }
  const keys = Object.keys(meta.counts).filter(k => hasOfficers_(meta.counts[k])).map(k => 'div|' + k);
  const got = CacheService.getScriptCache().getAll(keys);
  if (Object.keys(got).length < keys.length) { buildAll_(); return; }
  const divs = {}; keys.forEach(k => divs[k] = ungz_(got[k]));
  const pending = {};
  log.rows.forEach(l => {
    if (l['Status'] !== 'Pending' || l['Type'] !== 'Edit') return;
    const k = l['Cadre'] + '|' + l['Employee ID'];
    if (touched[k]) (pending[k] = pending[k] || []).push({ field: l['Field'], value: l['New Value'], by: l['Submitter Name'], on: l['Submitted On'] });
  });
  const changed = {};
  Object.keys(touched).forEach(k => {
    const t = touched[k], same = o => o.cadre === t.code && String(o.id) === String(t.id);
    let old = null, oldKey = null, oldPos = -1;
    Object.keys(divs).forEach(dk => {
      const list = divs[dk].officers, i = list.findIndex(o => same(o) && !o.incoming);
      if (i >= 0 && !old) { old = list[i]; oldKey = dk; oldPos = i; }
      const kept = list.filter(o => !same(o));
      if (kept.length !== list.length) { divs[dk].officers = kept; changed[dk] = 1; }
    });
    const rec = masters[t.code] && masters[t.code].index[t.id];
    let data;
    if (rec) { data = Object.assign({}, rec); delete data._row; }
    else if (old && !old.isNew) data = old.data;      // rejected edit: sheet unchanged
    else return;                                       // rejected new officer: gone
    const p = pending[k] || [];
    const o = { cadre: t.code, id: t.id, row: rec ? rec._row : old.row, data, pending: p, status: p.length ? 'pending' : statusOf_(data, {}) };
    const dk = divKey_(data['Circle'], data['Division']), d = divs[dk] = divs[dk] || { officers: [] };
    if (dk === oldKey) d.officers.splice(oldPos, 0, o); else d.officers.push(o);
    changed[dk] = 1;
    const inc = addIncoming_(divs, o); if (inc) changed[inc.key] = 1;
  });
  const put = { meta };
  Object.keys(changed).forEach(dk => { put[dk] = divs[dk]; meta.counts[dk.slice(4)] = countsOf_(divs[dk]); });
  cput_(put);
}

/** Admin dashboard: every officer of one cadre (from the cache), with the field schema. */
function adminData_(body) {
  const code = body.cadre; cadre_(code);
  const meta = getMeta_(), schema = getSchema_();
  const keys = Object.keys(meta.counts).filter(k => hasOfficers_(meta.counts[k])).map(k => 'div|' + k);
  const got = CacheService.getScriptCache().getAll(keys);
  let divs = {};
  if (Object.keys(got).length < keys.length) divs = buildAll_().divs;
  else keys.forEach(k => divs[k] = ungz_(got[k]));
  const officers = [];
  Object.keys(divs).forEach(k => divs[k].officers.forEach(o => {
    if (o.cadre !== code) return;
    const x = Object.assign({}, o); delete x.row; officers.push(x);
  }));
  return { cadre: code, officers, schema: { [code]: schema[code] }, builtAt: meta.builtAt, circles: meta.circles };
}

/** Admin: re-read the sheet now (use after editing the sheet by hand). */
function adminRefresh_() { const all = buildAll_(); return { builtAt: all.meta.builtAt, divisions: Object.keys(all.divs).length }; }

function mark_(sh, row, lc, status, whenTxt, note) {
  sh.getRange(row, lc('Status')).setValue(status);
  sh.getRange(row, lc('Reviewed On')).setNumberFormat('@').setValue(whenTxt);
  if (note) sh.getRange(row, lc('Review Note')).setValue(note);
}

/**
 * Keeps the app fast. Add a time-driven trigger for this function (every 10 minutes):
 * it keeps Google's server for this script awake and re-reads the sheet before the cache expires (every 5 hours).
 */
function keepWarm() {
  const m = cget_('meta');
  if (!m || !m.builtMs || Date.now() - m.builtMs > 5 * 3600 * 1000) buildAll_();
}

/** Run once from the editor to authorise and check the sheet. */
function setup() {
  Logger.log('Sheet: ' + ss_().getName());
  readLists_(); logSheet_(); listValue_('Verification', VERIFIED_POSTING); listValue_('Verification', REMOVED);
  listValue_('Deceased/Retired/Absconding etc', 'Promoted'); statusValidation_();
  const all = buildAll_(); Logger.log('Cache ready: ' + Object.keys(all.divs).length + ' divisions');
  Object.keys(CADRES).forEach(c => Logger.log(c + ': ' + readSheet_(c).rows.length + ' officers'));
}

/* ============================================================ for Core: home page, overview, divisions */

function allDivs_() {
  const meta = getMeta_(), keys = Object.keys(meta.counts).filter(k => meta.counts[k].total).map(k => 'div|' + k);
  const got = CacheService.getScriptCache().getAll(keys);
  if (Object.keys(got).length < keys.length) return buildAll_().divs;
  const divs = {}; keys.forEach(k => divs[k] = ungz_(got[k])); return divs;
}
function people_(circle, division) {
  // officers removed from the cadre are not on the AranyaHR home page or in its counts (as UPMC2 leaves them out of its totals)
  return getDiv_(circle, division).officers.filter(o => !o.incoming && o.status !== 'removed').map(o => ({ cadre: o.cadre, id: o.id, name: o.data['Name'] || '',
    desig: o.data['Designation'] || '', range: o.data['Present Range / Office'] || '', place: o.data['Present Beat'] || '', status: o.status,
    beat: o.data['Present Beat'] || '', spot: o.data['Camp / Checkpost (if any)'] || '',   // beat, spot: for the Explorer
    early: earlyOf_(o) }));
}
/** When the officer was verified in an earlier round, if not verified in this one (Round.gs); '' otherwise. */
function earlyOf_(o) {
  const d = o.data || {};
  if (!String(d['Earlier verification'] || '').trim() || o.status === 'verified' || o.status === 'pending') return '';
  return String(d['Earlier verified on'] || '').trim() || 'yes';
}
/** One officer, every filled column, for the Explorer's profile panel. */
function profile_(circle, division, id) {
  const o = getDiv_(circle, division).officers.find(x => !x.incoming && String(x.id) === String(id) && x.status !== 'removed');
  if (!o) return null;
  return { name: o.data['Name'] || '', fields: Object.keys(o.data).filter(k => !/^(Circle|Division|Name|_.*)$/.test(k)).map(k => [k, o.data[k]]), status: o.status };
}
function counts_() {
  const divs = allDivs_(), out = {};
  Object.keys(divs).forEach(k => divs[k].officers.forEach(o => {
    if (o.incoming) return;
    const c = o.data['Circle'], d = o.data['Division'], key = c + '|' + d + '|' + o.cadre;
    const x = out[key] = out[key] || countRow_(c, d, o.cadre);
    if (o.status === 'removed') { x.removed++; return; }   // removed from the cadre: not in the total, counted apart
    // not yet verified in this round but verified in an earlier one: "early" (partly verified this round stays "mid")
    x.total++; x[o.status === 'unverified' && earlyOf_(o) ? 'early' : { verified: 'done', partial: 'mid', pending: 'wait' }[o.status] || 'todo']++;
    if (o.status === 'pending') x.appr++;
    x.last = laterOf_(x.last, o.data['Last Updated On']);
  }));
  return Object.keys(out).map(k => out[k]);
}
function divisions_() { const out = []; readLists_().circles.forEach(c => c.divisions.forEach(d => out.push({ circle: c.circle, division: d }))); return out; }

return {
  actions: { meta: meta_, division: division_, verify: verify_, submit: submit_, addOfficer: addOfficer_, search: search_, history: history_,
    // these two take the Change Log as their second argument, so the user is not passed on
    adminSummary: body => adminSummary_(body), adminChanges: body => adminChanges_(body), adminQueue: adminQueue_, adminDecide: adminDecide_, adminRefresh: adminRefresh_, adminData: adminData_ },
  admin: ['adminSummary', 'adminChanges', 'adminQueue', 'adminDecide', 'adminRefresh', 'adminData'],
  writes: ['verify', 'submit', 'addOfficer'],
  people: people_, profile: profile_, counts: counts_, divisions: divisions_, setup, warm: keepWarm,
};
})();
