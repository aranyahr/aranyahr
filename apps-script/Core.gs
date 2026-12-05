/**
 * AranyaHR — one JSON API for FR, DR/Fr, FG/HFG (Officers.gs), FV (Volunteers.gs) and DL/CDL, BS, AS, DEO (Cdlbs.gs).
 * Each module is the code of the earlier app (UPMC2, FV, CDL+BS) inside one wrapper, reading its own Google Sheet.
 * This file: sign-in, sign-up, users, divisions, ranges, settings, and the router that keeps every user to their own division.
 * Data: the "AranyaHR · Users" sheet — tabs Users, Divisions, Ranges, Settings, and Locations and Location changes (Locations.gs).
 * Private settings (sheet IDs, admin accounts) live in Config.local.gs, which is NOT in GitHub.
 * Deploy: Web app · Execute as: Me · Who has access: Anyone.
 */

const HR = { TZ: 'Asia/Kolkata', USERS: 'Users', DIVS: 'Divisions', RANGES: 'Ranges', SETTINGS: 'Settings', APP: 'AranyaHR' };
const HR_SESSION_HOURS = 6, HR_MAX_FAILS = 5, HR_LOCK_MIN = 15;
const USER_COLS = [['email', 'Email'], ['level', 'Level'], ['circle', 'Circle'], ['division', 'Division'], ['name', 'Name'], ['desig', 'Designation'],
  ['phone', 'Mobile'], ['status', 'Status'], ['verified', 'Email verified'], ['password', 'Password'], ['on', 'Signed up on'], ['approvedBy', 'Approved by'],
  ['approvedOn', 'Approved on'], ['last', 'Last sign-in'], ['oldSalt', 'Old salt'], ['oldHash', 'Old hash']];
const LEVELS = ['Division', 'Circle', 'State'];
const SUPERADMIN = 'grv';   // the one admin who creates users and admins (in Config.local.gs)
const ADMIN = 'Admin';      // the Level of an admin made by the superadmin on the Users page: sees everything, approves, manages users
const ST = { active: 'Active', pending: 'Pending approval', disabled: 'Disabled', rejected: 'Rejected' };
// the column of the Divisions tab that holds each module's own "Circle | Division"
const MOD_COL = { off: 'In FR DFR FG', fv: 'In FV', cdl: 'In CDL+BS' };
const DIV_HQ = 'Div HQ', NOT_MATCHED = 'Range not matched';
const SETTINGS_DEFAULT = {};   // no settings are changed from the website now (the app sends no e-mail)

function modules_() { return { off: Officers, fv: Volunteers, cdl: Cdlbs }; }
function hrLocal_() {
  const L = (typeof LOCAL_CONFIG !== 'undefined') ? LOCAL_CONFIG : {};
  return { accounts: L.ACCOUNTS || {}, ids: L.SHEET_IDS || {} };
}
/** The sheet ID of a module (OFF, FV, CDL, ASDEO) for the module wrappers. */
function sheetId_(k) { const id = hrLocal_().ids[k]; if (!id) throw new Error('Put SHEET_IDS.' + k + ' in Config.local.gs.'); return id; }

/* ============================================================ wrappers given to each module
 * The modules use CacheService and PropertiesService as before; these give each module its own key prefix,
 * so their keys ('meta', 'div|…', 'ver|…') never meet in the one shared script cache. */

function prefixedCache_(p) {
  const strip = o => Object.keys(o).reduce((a, k) => (a[k.slice(p.length)] = o[k], a), {});
  const add = o => Object.keys(o).reduce((a, k) => (a[p + k] = o[k], a), {});
  return { getScriptCache: () => { const c = CacheService.getScriptCache(); return {
    get: k => c.get(p + k), put: (k, v, t) => c.put(p + k, v, t), remove: k => c.remove(p + k),
    getAll: ks => strip(c.getAll(ks.map(k => p + k))), putAll: (o, t) => c.putAll(add(o), t), removeAll: ks => c.removeAll(ks.map(k => p + k)) }; } };
}
function prefixedProps_(p) {
  return { getScriptProperties: () => { const s = PropertiesService.getScriptProperties(); return {
    getProperty: k => s.getProperty(p + k), setProperty: (k, v) => s.setProperty(p + k, v), deleteProperty: k => s.deleteProperty(p + k),
    getProperties: () => { const all = s.getProperties(), o = {}; Object.keys(all).forEach(k => { if (k.indexOf(p) === 0) o[k.slice(p.length)] = all[k]; }); return o; } }; } };
}

/* ============================================================ HTTP */

/**
 * GET: a health check. As the web app runs as its owner, it also finishes the owner's one-off jobs, so no one has to run them in the editor:
 * the Circle HQs (CircleHq.gs, once) and the 10-minute timer (warm), made again if the owner has none.
 */
function doGet(e) {
  HR_REQ_ = {};
  const out = { ok: true, app: 'AranyaHR API', time: hrNow_() };
  // ?circlehqs: run the Circle HQ check again and show what it did (it only adds what is missing)
  if (e && e.parameter && 'circlehqs' in e.parameter) { try { out.circleHqsLog = hrCircleHqs(); } catch (err) { out.circleHqsLog = 'error: ' + err.message; } }
  try { hrCircleHqsOnce_(); out.circleHqs = PropertiesService.getScriptProperties().getProperty(CHQ_DONE) ? 'done' : 'pending'; } catch (e) { out.circleHqs = 'error: ' + e.message; }
  try { out.duties = hrDutiesOnce_(); } catch (e) { out.duties = 'error: ' + e.message; }   // Duties.gs: "Others" that clearly are a new duty, once
  try {
    if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'warm')) { ScriptApp.newTrigger('warm').timeBased().everyMinutes(10).create(); out.timer = 'made'; }
    else out.timer = 'on';
  } catch (e) { out.timer = 'error: ' + e.message; }
  return hrJson_(out);
}

function doPost(e) {
  HR_REQ_ = {};
  try {
    const body = hrDefuse_(JSON.parse((e && e.postData && e.postData.contents) || '{}')), a = String(body.action || '');
    if (a === 'logout') { hrLogout_(body.token); return hrJson_({ ok: true, data: {} }); }
    // the app sends no e-mail: no sign-up codes and no password-reset codes; an admin sets a forgotten password on the Users page
    const open = { login: hrLogin_, lists: lists_, divisionUsers: divisionUsers_, signup: signup_ };
    if (open[a]) return hrJson_({ ok: true, data: open[a](body) });
    const user = hrAuth_(body.token);
    if (a.indexOf('.') > 0) return hrJson_({ ok: true, data: callModule_(a, body, user) });
    const core = { home: home_, overview: overview_, users: users_, userDecide: userDecide_, userStatus: userStatus_, userPassword: userPassword_,
      settings: settings_, setSetting: setSetting_, ranges: ranges_, rangeAlias: rangeAlias_, userCreate: userCreate_, userRole: userRole_,
      locations: locations_, locSave: locSave_, explore: explore_, profile: profile_, beats: beats_,
      // the division's Posting places summary, for the strip every page shows until the list is verified
      tasks: (b, u) => { const d = scopeDiv_(b, u); return d ? { division: d.division, tasks: taskRows_(d.division) } : null; },   // Tasks.gs
      taskSet: taskSet_, taskApprove: taskApprove_, taskPending: taskPending_, taskProgress: taskProgress_, fuSave: fuSave_, fuMark: fuMark_,   // admins: the Task progress page
      changes: changes_,   // Changes.gs: every change in every cadre's log, for admins
      wbfs: wbfs_,   // Wbfs.gs: WBFS officers (DFO, ADFO) and their phones and e-mails, circle by circle, for admins
      placesStatus: (b, u) => { const d = scopeDiv_(b, u); return d ? Object.assign({ circle: d.circle, division: d.division }, locSummary_(d.division) || {}) : null; } };
    const fn = core[a];
    if (!fn) throw new Error('Unknown action: ' + a);
    // everyone: home, overview and posting places (each checks the user's own division or circle)
    if (['home', 'overview', 'locations', 'locSave', 'explore', 'profile', 'beats', 'placesStatus', 'tasks', 'taskSet'].indexOf(a) < 0 && !user.isAdmin) throw new Error('Only administrators can do this.');
    if ((a === 'userCreate' || a === 'userRole') && !user.isSuper) throw new Error('Only the superadmin can create users and admins.');
    const data = fn(body, user);
    if (a === 'locSave' || a === 'rangeAlias') hrDataChanged_();
    return hrJson_({ ok: true, data });
  } catch (err) {
    return hrJson_({ ok: false, error: String(err && err.message || err), conflict: !!(err && err.conflict) });
  }
}
/**
 * Text typed into the website never becomes a formula in a sheet: a value starting with = + @ (or - and a letter) gets a leading
 * apostrophe, which Google Sheets keeps as "this is text" and does not show (reading the cell gives the text as typed).
 * Without it, "=IMAGE(…)" or "=IMPORTXML(…)" in a name would run when someone opens the sheet. Passwords, tokens and codes are left alone.
 */
const HR_RAW_KEYS = { action: 1, token: 1, password: 1, newPassword: 1, oldPassword: 1, code: 1, op: 1, q: 1, base: 1, key: 1 };
function hrDefuse_(v, k) {
  if (typeof v === 'string') return k && HR_RAW_KEYS[k] ? v : /^\s*([=+@]|-(?=[^\d\s.\-]))/.test(v) ? "'" + v : v;
  if (Array.isArray(v)) return v.map(x => hrDefuse_(x));
  if (v && typeof v === 'object') { const o = {}; Object.keys(v).forEach(x => o[x] = hrDefuse_(v[x], x)); return o; }
  return v;
}
function hrJson_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/**
 * "module.action": Core checks what the user may do, puts their own division (in that sheet's spelling) into the request,
 * fills in who is saving, and calls the module's action with a user object in the module's own terms.
 */
function callModule_(a, body, user) {
  const [m, act] = a.split('.'), mod = modules_()[m];
  if (!mod || !mod.actions[act]) throw new Error('Unknown action: ' + a);
  const admin = mod.admin.indexOf(act) >= 0, write = mod.writes.indexOf(act) >= 0;
  if (admin && !user.isAdmin) throw new Error('Only administrators can do this.');
  if (admin && user.mods && user.mods.indexOf(m) < 0) throw new Error('This admin account is not for this cadre.');
  const mu = Object.assign({}, user);
  if (!user.isAdmin) {
    // a circle account changes only its own Circle HQ: it then acts as that division's user
    const hq = user.level === 'Circle' ? circleHq_(user.circle) : null;
    if (write && user.level !== 'Division' && !hq) throw new Error('Your account can only view. Changes are made by the division.');
    body.operator = { name: user.name, designation: user.desig, mobile: user.phone };
    if (user.level === 'Division' || (write && hq)) {
      const own = nameIn_(m, user.circle, user.level === 'Division' ? user.division : hq.division);
      body.circle = own.circle; body.division = own.division;
      if (body.person) body.person.division = own.division;
      mu.circle = own.circle; mu.division = own.division;
    } else if (user.level === 'Circle' && body.division) {
      const canon = canonOf_(m, body.circle, body.division);
      if (!canon || canon.circle !== user.circle) throw new Error('Your account is for ' + user.circle + ' circle only.');
    }
  }
  const out = mod.actions[act](body, mu);
  if (write || admin) hrDataChanged_();
  return out;
}

/* ============================================================ finished answers kept until the data changes */
// A stamp that changes with every save; a finished answer (the All beats table) is kept under it, so it is rebuilt only after a change.
function hrDataVer_() { return CacheService.getScriptCache().get('hr:dv') || '0'; }
function hrDataChanged_() { CacheService.getScriptCache().put('hr:dv', String(Date.now()), 21600); }
// any size: zipped, then cut into pieces of 90 KB (a cache value may be 100 KB at most); kept 6 hours
function hrCachePut_(key, obj, sec) {
  try {
    const z = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(obj))).getBytes()), parts = {}, n = Math.ceil(z.length / 90000);
    if (n > 30) return;
    for (let i = 0; i < n; i++) parts[key + '#' + i] = z.slice(i * 90000, (i + 1) * 90000);
    parts[key] = String(n);
    CacheService.getScriptCache().putAll(parts, sec || 21600);
  } catch (e) { /* too big or busy: it is built again next time */ }
}
function hrCacheGet_(key) {
  const c = CacheService.getScriptCache(), n = +c.get(key); if (!n) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push(key + '#' + i);
  const got = c.getAll(keys); if (keys.some(k => !got[k])) return null;
  try { return JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(keys.map(k => got[k]).join('')), 'application/x-gzip')).getDataAsString()); } catch (e) { return null; }
}

/* ============================================================ sheet and helpers */

let HR_SS_ = null;
var HR_MEMO_ = null;   // read-once store for one request that reads every division (beats_), else null
// divisions, ranges and settings, once per request: emptied when a request starts and whenever their cache is cleared (hrForget_)
var HR_REQ_ = {};
function hrForget_(keys) { CacheService.getScriptCache().removeAll(keys); HR_REQ_ = {}; }
/** The FV sheet was written outside the FV page (round, import, refresh): its cached copy (Volunteers.gs readAll_) is old now. */
function hrFvChanged_() { prefixedProps_('fv:').getScriptProperties().setProperty('allVer', String(Date.now())); }
function hrSs_() { return HR_SS_ || (HR_SS_ = SpreadsheetApp.openById(sheetId_('HR'))); }
function hrTab_(name) { return hrSs_().getSheetByName(name); }
function hrIsDate_(v) { return Object.prototype.toString.call(v) === '[object Date]'; }
function hrFmt_(v) {
  if (v === null || v === undefined) return '';
  if (hrIsDate_(v)) return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, HR.TZ, 'dd-MM-yyyy HH:mm');
  return String(v).trim();
}
function hrNow_() { return Utilities.formatDate(new Date(), HR.TZ, 'dd-MM-yyyy HH:mm:ss'); }
const hrEmail_ = s => String(s || '').trim().toLowerCase();
const HR_EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function hrSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}
/** CDL+BS's password hash (500 rounds), only to let users moved from CDL+BS sign in once with their old password. */
function oldHash_(salt, pw) { let h = hrSha_(salt + pw); for (let i = 1; i < 500; i++) h = hrSha_(salt + h); return h; }
function hrLock_(fn) { const l = LockService.getScriptLock(); l.waitLock(25000); try { return fn(); } finally { l.releaseLock(); } }
function readTabRows_(name, cols) {
  const sh = hrTab_(name), v = sh.getDataRange().getValues(), head = (v[0] || []).map(h => String(h).trim()), rows = [];
  for (let r = 1; r < v.length; r++) { const o = { _r: r + 1 }; cols.forEach(c => { const i = head.indexOf(c[1]); o[c[0]] = i < 0 ? '' : hrFmt_(v[r][i]); }); rows.push(o); }
  return { sh, head, rows };
}
function setCells_(t, r, vals) {
  Object.keys(vals).forEach(k => { const c = USER_COLS.find(x => x[0] === k), i = t.head.indexOf(c[1]); if (i >= 0) t.sh.getRange(r._r, i + 1).setNumberFormat('@').setValue(vals[k]); });
}

/* ============================================================ settings */

function settingsAll_() {
  if (HR_REQ_.settings) return HR_REQ_.settings;
  return (HR_REQ_.settings = settingsRead_());
}
function settingsRead_() {
  const c = CacheService.getScriptCache(), s = c.get('hr:settings');
  if (s) return JSON.parse(s);
  const o = Object.assign({}, SETTINGS_DEFAULT);
  hrTab_(HR.SETTINGS).getDataRange().getValues().slice(1).forEach(r => { if (hrFmt_(r[0])) o[hrFmt_(r[0])] = hrFmt_(r[1]); });
  c.put('hr:settings', JSON.stringify(o), 600);
  return o;
}
function settings_() { return { settings: settingsAll_() }; }
function setSetting_(body) {
  const key = String(body.key || ''), value = String(body.value || '');
  if (!(key in SETTINGS_DEFAULT)) throw new Error('Unknown setting.');
  hrLock_(() => {
    const sh = hrTab_(HR.SETTINGS), v = sh.getDataRange().getValues(), i = v.findIndex(r => hrFmt_(r[0]) === key);
    sh.getRange(i > 0 ? i + 1 : sh.getLastRow() + 1, 1, 1, 2).setNumberFormat('@').setValues([[key, value]]);
  });
  hrForget_(['hr:settings']);
  return settings_();
}

/* ============================================================ divisions
 * Divisions tab: Circle, Division (the names AranyaHR uses), and each module's own "Circle | Division". */

function divs_() {
  if (HR_REQ_.divs) return HR_REQ_.divs;
  return (HR_REQ_.divs = divsRead_());
}
function divsRead_() {
  const c = CacheService.getScriptCache(), s = c.get('hr:divs');
  if (s) return JSON.parse(s);
  const v = hrTab_(HR.DIVS).getDataRange().getValues(), head = v[0].map(h => String(h).trim()), out = [];
  v.slice(1).forEach(r => {
    const d = { circle: hrFmt_(r[head.indexOf('Circle')]), division: hrFmt_(r[head.indexOf('Division')]) };
    if (!d.circle || !d.division) return;
    Object.keys(MOD_COL).forEach(m => { const x = hrFmt_(r[head.indexOf(MOD_COL[m])]).split('|').map(s => s.trim()); d[m] = x[1] ? { circle: x[0], division: x[1] } : null; });
    out.push(d);
  });
  c.put('hr:divs', JSON.stringify(out), 3600);
  return out;
}
/** A division's name in one module's sheet (the division itself when it has no entry there). */
function nameIn_(m, circle, division) {
  const d = divs_().find(x => x.circle === circle && x.division === division);
  return (d && d[m]) || { circle, division };
}
/** The division's names in every module's sheet, for the website to open each page at it. */
function ownAll_(circle, division) { return Object.keys(MOD_COL).reduce((a, m) => (a[m] = nameIn_(m, circle, division), a), {}); }
/** A circle's own HQ office: a division named "<circle> Circle HQ" (WL HQ's: "WL HQ Division") in that circle; null if it has none. */
function circleHq_(circle) { return divs_().find(d => d.circle === circle && isCircleHq_(circle, d.division)) || null; }   // CircleHq.gs
/** May this account change this division (AranyaHR's name)? Admins all; a division its own; a circle account its own Circle HQ. */
function canEditDiv_(user, division) {
  if (user.isAdmin) return true;
  if (user.level === 'Division') return user.division === division;
  const hq = user.level === 'Circle' ? circleHq_(user.circle) : null;
  return !!hq && hq.division === division;
}
/** The AranyaHR division for a module's own names. */
function canonOf_(m, circle, division) {
  return divs_().find(x => x[m] && x[m].division === division && (!circle || x[m].circle === circle)) || null;
}
function lists_() {
  const circles = [], by = {};
  divs_().forEach(d => { if (!by[d.circle]) { by[d.circle] = { circle: d.circle, divisions: [] }; circles.push(by[d.circle]); } by[d.circle].divisions.push(d.division); });
  return { circles, levels: LEVELS };
}

/* ============================================================ ranges
 * Ranges tab: Circle, Division, Range, Aliases (other spellings, separated by ";").
 * Each person's range (as written in their cadre's sheet) is matched to one of these. */

const normRange_ = s => String(s || '').toLowerCase().replace(/\b(range|rng|r|forest|office)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
// the Division HQ, however a list writes it: "Div HQ", "DFO office", "Attached to Division Office", "Leave Reserve", "On training at SFTI"…
const isHq_ = s => /^\s*(div(ision|n|isional)?\.?\s*(hq|h\.q\.?|head\s*quarters?|(forest\s+)?office\b.*)|hq|h\.q\.?|dfo\s*office|head\s*quarters?|circle\s*hq|division office head\s*quarters?|apccf office|awlw( office)?|attach(ed)?\s+(officer\s+)?(to|with)\s+(the\s+)?(division|div\.?|h\.?\s*q|office of the awlw|awlw)\b.*|attach(ed)?\s+(to|with)\s+.*\bdivision|div\.?\s*attached|leave reserve.*|.*\btraining\b.*|.*,\s*hq|hq\s*\/.*|.*\bwildlife division)\s*$/i.test(String(s || ''));
function rangesAll_() {
  if (HR_REQ_.ranges) return HR_REQ_.ranges;
  return (HR_REQ_.ranges = rangesRead_());
}
function rangesRead_() {
  const c = CacheService.getScriptCache(), s = c.get('hr:ranges');
  if (s) return JSON.parse(s);
  if (locHas_()) { const o = locRanges_(); c.put('hr:ranges', JSON.stringify(o), 3600); return o; }   // Locations.gs; the Ranges tab until it is filled
  const out = {};
  hrTab_(HR.RANGES).getDataRange().getValues().slice(1).forEach(r => {
    const d = hrFmt_(r[1]), name = hrFmt_(r[2]); if (!d || !name) return;
    const list = out[d] = out[d] || [];
    list.push({ range: name, keys: [name].concat(hrFmt_(r[3]).split(';')).map(normRange_).filter(Boolean) });
  });
  c.put('hr:ranges', JSON.stringify(out), 3600);
  return out;
}
/** The AranyaHR range for a raw value in a division: a range name, Div HQ, or Range not matched. */
const noRange_ = s => /^\s*(n\.?\s*a\.?|n\/a|nil+|none|-+|\.+)\s*$/i.test(String(s || ''));   // "NA", "nil", "-": no range written
function canonRange_(division, raw, ranges) {
  if (!String(raw || '').trim() || noRange_(raw) || isHq_(raw)) return DIV_HQ;
  const k = normRange_(raw), hit = ((ranges || rangesAll_())[division] || []).find(x => x.keys.indexOf(k) >= 0);
  return hit ? hit.range : NOT_MATCHED;
}

/* ============================================================ sign-in */

function userObj_(r) {
  return { name: r.name, username: r.email, email: r.email, level: r.level || 'Division', circle: r.circle, division: r.division, desig: r.desig,
    phone: r.phone, isAdmin: r.level === ADMIN, verified: r.verified === 'Yes' };
}
function readUsers_() { const t = readTabRows_(HR.USERS, USER_COLS); t.rows = t.rows.filter(r => (r.email = hrEmail_(r.email))); return t; }

/** {username or email, password} -> {token, user}. Admins (Config.local.gs) sign in with their username, everyone else with their email. */
function hrLogin_(body) {
  const cache = CacheService.getScriptCache();
  const u = hrEmail_(body.username), pw = String(body.password || '');
  if (!u || !pw) throw new Error('Enter your email and password.');
  const failKey = 'hr:fail|' + u, fails = Number(cache.get(failKey) || 0);
  if (fails >= HR_MAX_FAILS) throw new Error('Too many wrong attempts. Try again after ' + HR_LOCK_MIN + ' minutes, or ask the admin to set a new password.');
  const wrong = () => { cache.put(failKey, String(fails + 1), HR_LOCK_MIN * 60); return new Error('Wrong email or password.'); };
  let user;
  const acc = hrLocal_().accounts[u];
  if (acc) {
    if (acc.password ? acc.password !== pw : hrSha_(acc.salt + pw) !== acc.hash) throw wrong();
    user = { name: acc.name || u, username: u, email: acc.email || u, level: 'State', isAdmin: acc.role === 'admin', isSuper: u === SUPERADMIN && acc.role === 'admin', mods: acc.modules || null };
    PropertiesService.getScriptProperties().setProperty('hr:last|' + u, hrNow_());
  } else {
    user = hrLock_(() => {
      const t = readUsers_(), r = t.rows.find(x => x.email === u);
      if (!r) throw wrong();
      const ok = r.password ? r.password === pw : (r.oldHash && oldHash_(r.oldSalt, pw) === r.oldHash);
      if (!ok) throw wrong();
      if (r.status === ST.pending) throw new Error('Your account is waiting for the admin’s approval. Please contact the admin.');
      if (r.status !== ST.active) throw new Error('This account is ' + (r.status || 'not active').toLowerCase() + '. Please contact the admin.');
      const set = { last: hrNow_() };
      if (!r.password) Object.assign(set, { password: pw, oldSalt: '', oldHash: '' });   // moved from CDL+BS: keep the password from now on
      setCells_(t, r, set);
      const o = userObj_(r);
      if (o.level === 'Division') o.own = ownAll_(o.circle, o.division);
      const hq = o.level === 'Circle' ? circleHq_(o.circle) : null;   // a circle account edits its own Circle HQ
      if (hq) o.hq = { division: hq.division, own: ownAll_(o.circle, hq.division) };
      return o;
    });
    cache.remove('hr:off|' + u);
  }
  cache.remove(failKey);
  const token = 'hr.' + Utilities.getUuid() + Utilities.getUuid().slice(0, 8);
  user.at = Math.max(Date.now(), Number(cache.get('hr:re|' + user.email) || 0) + 1);   // after any role change, so this session counts
  cache.put('hr:sess|' + token, JSON.stringify(user), HR_SESSION_HOURS * 3600);
  return { token, user };
}
function hrLogout_(token) { if (token) CacheService.getScriptCache().remove('hr:sess|' + token); }
function hrAuth_(token) {
  if (!token || String(token).indexOf('hr.') !== 0) throw new Error('Please sign in.');
  const cache = CacheService.getScriptCache(), s = cache.get('hr:sess|' + token);
  if (!s) throw new Error('Your sign-in has expired. Please sign in again.');
  const user = JSON.parse(s);
  if (!hrLocal_().accounts[user.username]) {   // a Users-tab account: disabled, or its role changed, since it signed in
    if (cache.get('hr:off|' + user.email)) { cache.remove('hr:sess|' + token); throw new Error('This account is disabled. Please sign in again.'); }
    if (Number(cache.get('hr:re|' + user.email) || 0) >= (user.at || 0)) { cache.remove('hr:sess|' + token); throw new Error('Your account was changed. Please sign in again.'); }
  }
  return user;
}

/* ============================================================ sign-up and passwords (set by the admin) */

/** Who has already signed up, for the sign-up form (open to everyone, before sign-in). count: the Active and Waiting users of body.division
 *  (its 1st, 2nd, 3rd...). users: every Division, Circle and State account in sign-up order, Rejected and Disabled too, with name, designation,
 *  circle, division, status, sign-up date, its place in its division (nth) and the email partly hidden. No mobile numbers, no admins. */
function divisionUsers_(body) {
  const d = String(body.division || ''), rows = readUsers_().rows, seen = {}, users = [];
  const word = { [ST.active]: 'active', [ST.pending]: 'pending', [ST.rejected]: 'rejected', [ST.disabled]: 'disabled' };
  rows.forEach(r => {
    const level = r.level || 'Division';
    if (level === ADMIN) return;
    const nth = hrDivUser_(r, r.division) ? (seen[r.division] = (seen[r.division] || 0) + 1) : 0;
    users.push({ level, circle: r.circle || '', division: level === 'Division' ? r.division || '' : '', name: r.name || '', desig: r.desig || '',
      status: word[r.status] || 'pending', on: String(r.on || '').slice(0, 10), email: hrMaskEmail_(r.email), nth });
  });
  return { count: d ? rows.filter(r => hrDivUser_(r, d)).length : 0, users };
}
/** ab•••@gmail.com: enough for someone to tell whether an account is theirs. */
function hrMaskEmail_(e) { const i = String(e || '').indexOf('@'); return i < 0 ? '' : e.slice(0, Math.min(2, i)) + '•••' + e.slice(i); }
/** An Active or Waiting Division account of division d: these are the ones counted as its 1st, 2nd, 3rd user (Rejected and Disabled are not). */
function hrDivUser_(r, d) { return (r.level || 'Division') === 'Division' && r.division === d && (r.status === ST.active || r.status === ST.pending); }
/** 1 -> '1st', 2 -> '2nd', 3 -> '3rd', 11 -> '11th', 22 -> '22nd'. */
function hrOrdinal_(n) { const t = n % 100, e = n % 10; return n + (t >= 11 && t <= 13 ? 'th' : e === 1 ? 'st' : e === 2 ? 'nd' : e === 3 ? 'rd' : 'th'); }
function cleanSignup_(body) {
  const u = { email: hrEmail_(body.email), level: LEVELS.indexOf(body.level) >= 0 ? body.level : 'Division',
    name: String(body.name || '').replace(/\s+/g, ' ').trim(), desig: String(body.desig || '').replace(/\s+/g, ' ').trim(),
    phone: String(body.phone || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, ''), password: String(body.password || ''), circle: '', division: '' };
  if (u.level !== 'State') {
    const c = lists_().circles.find(x => x.circle === String(body.circle || ''));
    if (!c) throw new Error('Choose your circle.');
    u.circle = c.circle;
    if (u.level === 'Division') {
      if (c.divisions.indexOf(String(body.division || '')) < 0) throw new Error('Choose your division.');
      u.division = String(body.division);
    }
  }
  if (!HR_EMAIL_OK.test(u.email)) throw new Error('Write a valid email address.');
  if (u.name.length < 3) throw new Error('Write your name.');
  if (u.desig.length < 2) throw new Error('Write your designation.');
  if (!/^[6-9]\d{9}$/.test(u.phone)) throw new Error('Write a 10-digit mobile number.');
  if (u.password.length < 8) throw new Error('The password must have at least 8 characters.');
  if (hrLocal_().accounts[u.email] || readUsers_().rows.some(r => r.email === u.email)) throw new Error('This email already has an account. Sign in, or ask the admin to set a new password.');
  return u;
}
/** Sign-up: the account is made at once and waits for the admin's approval. */
function signup_(body) { return createUser_(cleanSignup_(body), false); }
/** The superadmin makes an account for someone, a user or an admin: it works at once (it is approved by the superadmin). */
function userCreate_(body, user) {
  const admin = body.level === ADMIN, u = cleanSignup_(Object.assign({}, body, admin ? { level: 'State' } : {}));
  if (admin) u.level = ADMIN;
  createUser_(u, false, { status: ST.active, approvedBy: user.name + ' (created the account)', approvedOn: hrNow_() });
  return users_(null, user);
}
/** Superadmin: makes a user an admin, or an admin a user again (back to their division or circle; State if neither). */
function userRole_(body, user) {
  withUser_(body.email, (t, r) => {
    const level = body.admin ? ADMIN : r.division ? 'Division' : r.circle ? 'Circle' : 'State';
    setCells_(t, r, { level, approvedBy: user.name + (body.admin ? ' (made admin)' : ' (removed admin)'), approvedOn: hrNow_() });
  });
  CacheService.getScriptCache().put('hr:re|' + hrEmail_(body.email), String(Date.now()), HR_SESSION_HOURS * 3600);   // signs them out
  return users_(null, user);
}
/** Only the superadmin may change an admin's account. */
function guardAdminRow_(r, user) { if (r.level === ADMIN && !user.isSuper) throw new Error('Only the superadmin can change an admin’s account.'); }
/** Every new account waits for the admin's approval (unless extra says otherwise). A 2nd, 3rd... user of a division is told so. Returns {pending, nth, second, message}. */
function createUser_(u, verified, extra) {
  const r = hrLock_(() => {
    const t = readUsers_();
    if (t.rows.some(x => x.email === u.email)) throw new Error('This email already has an account. Please sign in.');
    const taken = u.level === 'Division' ? t.rows.filter(x => hrDivUser_(x, u.division)).length : 0;
    const o = Object.assign({}, u, { status: ST.pending, verified: verified ? 'Yes' : 'No', on: hrNow_(), last: '' }, extra || {});
    const row = t.head.map(h => { const c = USER_COLS.find(x => x[1] === h); return c ? (o[c[0]] || '') : ''; });
    t.sh.getRange(t.sh.getLastRow() + 1, 1, 1, row.length).setNumberFormat('@').setValues([row]);
    return Object.assign(o, { taken });
  });
  const nth = u.level === 'Division' ? r.taken + 1 : 0;
  return { pending: true, nth, second: nth > 1, message: nth > 1
    ? 'Your account is made. You are the ' + hrOrdinal_(nth) + ' user of ' + u.division + '. It will work after the admin approves it.'
    : 'Your account is made. It will work after the admin approves it.' };
}
function setPassword_(email, pw, extra) {
  hrLock_(() => {
    const t = readUsers_(), r = t.rows.find(x => x.email === email);
    if (!r) throw new Error('No account with this email.');
    setCells_(t, r, Object.assign({ password: pw, oldSalt: '', oldHash: '' }, extra || {}));
  });
}

/* ============================================================ admin: users */

/** The Users page. Passwords go only to the superadmin; an admin can set a new one (userPassword_) but never sees it. */
function users_(body, user) {
  const props = PropertiesService.getScriptProperties(), accs = hrLocal_().accounts, sup = !!(user && user.isSuper);
  const rows = readUsers_().rows, seen = {};   // sheet order is sign-up order
  return { rows: rows.map(r => { const o = Object.assign({}, r); delete o._r; delete o.oldSalt; delete o.oldHash; o.level = o.level || 'Division';
    o.hasPassword = !!o.password; if (!sup) delete o.password;
    // a Division account's place among its division's Active and Waiting users, and who came before it
    if (hrDivUser_(r, r.division)) { const b = seen[r.division] = seen[r.division] || []; o.nth = b.length + 1; o.before = b.slice(); b.push({ name: r.name, status: r.status }); }
    return o; }),
    accounts: Object.keys(accs).map(u => ({ username: u, name: accs[u].name || u, role: accs[u].role, last: props.getProperty('hr:last|' + u) || '' })),
    circles: lists_().circles };
}
function withUser_(email, fn) {
  return hrLock_(() => { const t = readUsers_(), r = t.rows.find(x => x.email === hrEmail_(email)); if (!r) throw new Error('No account with this email.'); return fn(t, r); });
}
/** Approve or reject a pending account (the admin tells the person; the app sends no e-mail). */
function userDecide_(body, user) {
  const ok = !!body.approve;
  const r = withUser_(body.email, (t, r) => { guardAdminRow_(r, user); setCells_(t, r, { status: ok ? ST.active : ST.rejected, approvedBy: user.name, approvedOn: hrNow_() }); return r; });
  return users_(null, user);
}
function userStatus_(body, user) {
  const on = !!body.active;
  withUser_(body.email, (t, r) => { guardAdminRow_(r, user); setCells_(t, r, { status: on ? ST.active : ST.disabled }); });
  const c = CacheService.getScriptCache(), k = 'hr:off|' + hrEmail_(body.email);
  if (on) c.remove(k); else c.put(k, '1', HR_SESSION_HOURS * 3600);
  return users_(null, user);
}
function userPassword_(body, user) {
  const pw = String(body.password || '');
  if (pw.length < 8) throw new Error('The password must have at least 8 characters.');
  withUser_(body.email, (t, r) => guardAdminRow_(r, user));
  setPassword_(hrEmail_(body.email), pw);
  CacheService.getScriptCache().remove('hr:fail|' + hrEmail_(body.email));   // a locked-out user can sign in with the new password at once
  return users_(null, user);
}

/* ============================================================ home, overview, ranges */

/** The division a request is about: a division user's own; a circle user's choice inside their circle; anyone else's choice. */
function scopeDiv_(body, user) {
  if (!user.isAdmin && user.level === 'Division') return { circle: user.circle, division: user.division };
  const d = divs_().find(x => x.division === String(body.division || '') && (!body.circle || x.circle === body.circle));
  if (!d) return null;
  if (!user.isAdmin && user.level === 'Circle' && d.circle !== user.circle) throw new Error('Your account is for ' + user.circle + ' circle only.');
  return { circle: d.circle, division: d.division };
}
/** Everyone in one division, all cadres, with their AranyaHR range. */
function home_(body, user) {
  const d = scopeDiv_(body, user);
  if (!d) return { division: null, people: [], lists: lists_() };
  // the people of a division are read from the three cadre lists once, then kept until something is saved (an hour at most)
  const key = 'hr:home2|' + hrDataVer_() + '|' + d.division, kept = hrCacheGet_(key);
  let people, rs;
  if (kept) { people = kept.people; rs = kept.ranges; }
  else {
    const ranges = rangesAll_(); people = [];
    Object.keys(modules_()).forEach(m => {
      const own = nameIn_(m, d.circle, d.division);
      modules_()[m].people(own.circle, own.division).forEach(p => { p.mod = m; p.rawRange = p.range; p.range = canonRange_(d.division, p.range, ranges); people.push(p); });
    });
    rs = (ranges[d.division] || []).map(x => x.range);
    hrCachePut_(key, { people, ranges: rs }, 3600);
  }
  // places: the Posting places summary, for the "verify posting places" strip (Locations.gs)
  let places = null; try { places = locSummary_(d.division); } catch (e) { /* the strip is left out */ }
  // tasks: the division's task tracker (Tasks.gs), read fresh each time
  let tasks = []; try { tasks = taskRows_(d.division); } catch (e) { /* the tracker shows nothing done */ }
  return { circle: d.circle, division: d.division, own: ownAll_(d.circle, d.division), people, ranges: rs, lists: lists_(), places, tasks };
}
/** One person's details, from the cadre's own list (Explorer). body: circle, division, mod (off / fv / cdl), id. */
function profile_(body, user) {
  const d = scopeDiv_(body, user); if (!d) throw new Error('Choose a division.');
  const mod = modules_()[body.mod]; if (!mod || !mod.profile) throw new Error('Unknown list.');
  const own = nameIn_(body.mod, d.circle, d.division), p = mod.profile(own.circle, own.division, body.id);
  if (!p) throw new Error('This person is no longer in the list.');
  const show = v => v instanceof Date ? Utilities.formatDate(v, 'Asia/Kolkata', 'dd-MM-yyyy') : String(v == null ? '' : v).trim();
  p.fields = p.fields.map(([k, v]) => [k, show(v)]).filter(f => f[1]);
  return Object.assign(p, { circle: d.circle, division: d.division, mod: body.mod });
}
/**
 * One division's counts for one cadre, as every module reports them: total = done + mid + wait + todo.
 * done verified (FV: complete) · mid partly verified / ready to verify · wait awaiting the admin · todo not yet;
 * early: not verified in this round but verified in an earlier one (Round.gs), taken out of mid / todo, so the five still add up;
 * appr: changes waiting for an admin · last: the latest save ("dd-mm-yyyy HH:mm").
 */
// removed: officers removed from the cadre (a verified outcome), kept out of total and shown beside it
function countRow_(circle, division, cadre) { return { circle, division, cadre, total: 0, done: 0, early: 0, mid: 0, wait: 0, todo: 0, appr: 0, removed: 0, last: '' }; }
const whenKey_ = s => { const m = /^(\d{2})-(\d{2})-(\d{4})(?: (\d{2}):(\d{2}))?/.exec(s || ''); return m ? m[3] + m[2] + m[1] + (m[4] || '00') + (m[5] || '00') : ''; };
const laterOf_ = (a, b) => whenKey_(b) > whenKey_(a) ? String(b).slice(0, 16) : a;
/** Every division with each cadre's counts (countRow_), its active division users, and what waits for an admin. */
/**
 * opt (Task progress only): users = the Users tab's rows already read; staleOk = after a save anywhere, counts up to 2 minutes old may be
 * used instead of reading every cadre's sheet again (they change with every verification in the state, so a fresh build is frequent).
 */
/** Waiting Division accounts that would be a 2nd, 3rd... user of their division (for the Approvals page). */
function hrPendingExtra_(users) {
  const n = {}; let extra = 0;
  users.forEach(r => { if (!hrDivUser_(r, r.division)) return; n[r.division] = (n[r.division] || 0) + 1; if (r.status === ST.pending && n[r.division] > 1) extra++; });
  return extra;
}
function overview_(body, user, opt) {
  opt = opt || {};
  const users = opt.users || readUsers_().rows, active = {};
  users.forEach(r => { if (r.status === ST.active && (r.level || 'Division') === 'Division') active[r.division] = (active[r.division] || 0) + 1; });
  const rows = divs_().map(d => ({ circle: d.circle, division: d.division, users: active[d.division] || 0, c: {} }));
  const at = {}; rows.forEach(r => at[r.division] = r);
  const ckey = 'hr:counts3|' + hrDataVer_();
  let counts = hrCacheGet_(ckey);
  if (!counts && opt.staleOk) { const last = hrCacheGet_('hr:counts3|last'); if (last && Date.now() - last.at < 120000) counts = last.counts; }
  if (!counts) {
    counts = []; Object.keys(modules_()).forEach(m => modules_()[m].counts().forEach(x => counts.push([m, x])));
    hrCachePut_(ckey, counts, 3600); hrCachePut_('hr:counts3|last', { at: Date.now(), counts }, 600);
  }
  counts.forEach(([m, x]) => { const canon = canonOf_(m, x.circle, x.division), r = canon && at[canon.division]; if (r) r.c[x.cadre] = x; });
  const shown = !user.isAdmin && user.level === 'Circle' ? rows.filter(r => r.circle === user.circle) : user.isAdmin || user.level === 'State' ? rows : [];
  return { rows: shown, builtAt: hrNow_(), pendingUsers: user.isAdmin ? users.filter(r => r.status === ST.pending).length : 0,
    pendingExtra: user.isAdmin ? hrPendingExtra_(users) : 0 };
}
/** Admins: the Ranges tab and, per division, the range spellings that did not match. */
function ranges_(body) {
  const d = divs_().find(x => x.division === String(body.division || ''));
  if (!d) return { divisions: divs_().map(x => ({ circle: x.circle, division: x.division })) };
  const h = home_({ division: d.division, circle: d.circle }, { isAdmin: true });
  const odd = {}; h.people.forEach(p => { if (p.range === NOT_MATCHED) odd[p.rawRange] = (odd[p.rawRange] || 0) + 1; });
  return { circle: d.circle, division: d.division, ranges: h.ranges, unmatched: Object.keys(odd).map(k => ({ value: k, count: odd[k] })) };
}
/** Admins: adds a spelling to a range (or makes a new range when `range` is not in the list yet). */
function rangeAlias_(body, user) {
  const d = divs_().find(x => x.division === String(body.division || '')), range = String(body.range || '').trim(), alias = String(body.value || '').trim();
  if (!d || !range) throw new Error('Choose a division and a range.');
  if (locHas_()) { locSave_({ division: d.division, circle: d.circle, op: 'alias', row: { range, value: alias } }, user); return ranges_({ division: d.division }); }
  hrLock_(() => {
    const sh = hrTab_(HR.RANGES), v = sh.getDataRange().getValues();
    const i = v.findIndex((r, j) => j > 0 && hrFmt_(r[1]) === d.division && hrFmt_(r[2]) === range);
    if (i > 0) { const al = hrFmt_(v[i][3]).split(';').map(s => s.trim()).filter(Boolean); if (alias && al.indexOf(alias) < 0) al.push(alias); sh.getRange(i + 1, 4).setNumberFormat('@').setValue(al.join('; ')); }
    else sh.getRange(sh.getLastRow() + 1, 1, 1, 4).setNumberFormat('@').setValues([[d.circle, d.division, range, alias && alias !== range ? alias : '']]);
  });
  hrForget_(['hr:ranges']);
  return ranges_({ division: d.division });
}

/* ============================================================ setup and timer */

/**
 * Run once from the editor (and again after updating the script): adds the AranyaHR tabs, fills Divisions and Ranges
 * the first time, runs each module's setup, and sets the 10-minute timer (warm).
 */
function hrSetup() {
  const ss = hrSs_();
  const want = [[HR.USERS, USER_COLS.map(c => c[1])], [HR.DIVS, ['Circle', 'Division', MOD_COL.off, MOD_COL.fv, MOD_COL.cdl]],
    [HR.RANGES, ['Circle', 'Division', 'Range', 'Aliases (other spellings, separated by ;)']], [HR.SETTINGS, ['Setting', 'Value']]];
  want.forEach(([name, headers]) => {
    if (ss.getSheetByName(name)) return;
    const first = ss.getSheets()[0], blank = ss.getSheets().length === 1 && first.getLastRow() === 0 && want.every(w => w[0] !== first.getName());
    const sh = blank ? first.setName(name) : ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setWrap(true);
    sh.setFrozenRows(1);
  });
  Object.keys(modules_()).forEach(m => { modules_()[m].setup(); Logger.log(m + ': ready'); });
  locTabs_();
  if (hrTab_(HR.DIVS).getLastRow() < 2) seedDivisions_();
  hrForget_(['hr:divs', 'hr:ranges', 'hr:settings']); hrDataChanged_();
  if (hrTab_(HR.RANGES).getLastRow() < 2) seedRanges_();
  if (hrTab_(HR.USERS).getLastRow() < 2) moveCdlUsers_();
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'warm')) ScriptApp.newTrigger('warm').timeBased().everyMinutes(10).create();
  Logger.log('AranyaHR sheet: ' + ss.getUrl());
  Logger.log('Divisions: ' + divs_().length + ' · users: ' + readUsers_().rows.length + ' · admins: ' + Object.keys(hrLocal_().accounts).join(', '));
}
/** Every 10 minutes: each module refills its cache before it expires. */
function warm() {
  HR_REQ_ = {};
  try { hrCircleHqsOnce_(); } catch (e) { Logger.log('Circle HQs: ' + e.message); }   // CircleHq.gs: once, after it is first deployed
  Object.keys(modules_()).forEach(m => { try { modules_()[m].warm(); } catch (e) { Logger.log(m + ': ' + e.message); } });
}

const normDiv_ = s => String(s || '').toLowerCase().replace(/\b(division|dn|div|forest|circle)\b\.?/g, '').replace(/[^a-z0-9]+/g, '');
/** First fill of the Divisions tab: CDL+BS's divisions, matched by name to the other two sheets. Check the blanks by hand. */
function seedDivisions_() {
  const lists = {}; Object.keys(modules_()).forEach(m => lists[m] = modules_()[m].divisions());
  const rows = lists.cdl.map(d => [d.circle, d.division].concat(Object.keys(MOD_COL).map(m => {
    const hit = lists[m].find(x => normDiv_(x.division) === normDiv_(d.division)) ;
    return hit ? hit.circle + ' | ' + hit.division : '';
  })));
  const sh = hrTab_(HR.DIVS);
  if (rows.length) sh.getRange(2, 1, rows.length, 5).setNumberFormat('@').setValues(rows);
  Logger.log('Divisions tab filled: ' + rows.length + ' rows. Fill any blank "In …" cell by hand.');
}
/** First fill of the Ranges tab: each different range spelling found in the division (one row per spelling; merge them later). */
function seedRanges_() {
  const rows = [];
  divs_().forEach(d => {
    const seen = {};
    Object.keys(modules_()).forEach(m => {
      const own = nameIn_(m, d.circle, d.division);
      modules_()[m].people(own.circle, own.division).forEach(p => {
        const raw = String(p.range || '').trim(), k = normRange_(raw);
        if (raw && !isHq_(raw) && k && !seen[k]) { seen[k] = 1; rows.push([d.circle, d.division, raw, '']); }
      });
    });
  });
  const sh = hrTab_(HR.RANGES);
  if (rows.length) sh.getRange(2, 1, rows.length, 4).setNumberFormat('@').setValues(rows);
  Logger.log('Ranges tab filled: ' + rows.length + ' ranges.');
}
/** Users from the CDL+BS sheet's Users tab: Active division users with their old hash (replaced by the password at their next sign-in). */
function moveCdlUsers_() {
  const old = Cdlbs.oldUsers();
  if (!old.length) return;
  const t = readUsers_();
  const rows = old.map(u => {
    const canon = canonOf_('cdl', u.circle, u.division) || { circle: u.circle, division: u.division };
    const o = { email: u.email, level: 'Division', circle: canon.circle, division: canon.division, name: u.name, desig: u.desig, phone: u.phone,
      status: u.status === 'Active' ? ST.active : ST.disabled, verified: 'Yes', password: '', on: u.on, approvedBy: 'Moved from CDL+BS', approvedOn: hrNow_(),
      last: u.last, oldSalt: u.salt, oldHash: u.hash };
    return t.head.map(h => { const c = USER_COLS.find(x => x[1] === h); return c ? (o[c[0]] || '') : ''; });
  });
  t.sh.getRange(t.sh.getLastRow() + 1, 1, rows.length, t.head.length).setNumberFormat('@').setValues(rows);
  Logger.log('Users moved from CDL+BS: ' + rows.length);
}
