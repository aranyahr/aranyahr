/**
 * AranyaHR — every change in one list, for the admins' "Changes" page.
 * It reads the change logs the cadres already keep, and nothing else:
 *   FR, DR/Fr, FG/HFG   "AranyaHR · FR DFR FG" › Change Log   (edits, verifications, additions; with their approval status)
 *   FV                  "AranyaHR · FV" › Change Log
 *   DL/CDL, BS, AS, DEO "AranyaHR · CDL+BS" › Change Log
 *   Posting places      "AranyaHR · Users" › Location changes
 * Each entry becomes [when (yyyy-mm-dd hh:mm), cadre, circle, division, id, person, kind, action, field, old, new, by, status, by's sign-in (email or
 * admin username; '' in the posting places log, which keeps only the name)].
 * Circles and divisions are given AranyaHR's own names (the Divisions tab), so one filter works for every cadre.
 * Only the dates asked for are read, from the bottom of each log up; each log is cached on its own (Changes: chgSource_).
 */
const CHG_KINDS = ['Verified', 'Edited', 'Added', 'Removed', 'Approved', 'Rejected', 'Confirmed', 'Unverified'];
const CHG_CADRES = { FR: 1, DFR: 1, FG: 1, FV: 1, CDL: 1, BS: 1, AS: 1, DEO: 1, PLACES: 1 };

/** "dd-mm-yyyy hh:mm[:ss]" or a Date -> "yyyy-mm-dd hh:mm" (sorts as text); '' when not a date. */
function chgWhen_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, HR.TZ, 'yyyy-MM-dd HH:mm');
  const m = /^(\d{2})-(\d{2})-(\d{4})(?:[ T](\d{2}):(\d{2}))?/.exec(String(v || '').trim());
  return m ? m[3] + '-' + m[2] + '-' + m[1] + ' ' + (m[4] || '00') + ':' + (m[5] || '00') : '';
}
/** The kind of change, from each log's own words. */
function chgKind_(action, field, value) {
  const a = String(action || '') + ' ' + (String(field || '') === 'Verification' ? 'verif ' + value : '');
  if (/verification removed|unverif|not verified/i.test(a)) return 'Unverified';
  if (/reject/i.test(a)) return 'Rejected';
  if (/approv/i.test(a)) return 'Approved';
  if (/remov|not working|withdrawn/i.test(a)) return 'Removed';
  if (/verif/i.test(a)) return 'Verified';
  if (/confirm|certif|^\s*checked/i.test(a)) return 'Confirmed';   // posting places: "Checked" is a "To check" answered
  if (/^\s*add|new/i.test(a)) return 'Added';
  return 'Edited';
}
const chgStr_ = v => v == null ? '' : Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, HR.TZ, 'dd-MM-yyyy') : String(v).trim();
/** module (off / fv / cdl), its circle and division -> AranyaHR's [circle, division]; built once per call from the Divisions tab. */
function chgPlaces_() {
  const by = {};
  divs_().forEach(d => ['off', 'fv', 'cdl'].forEach(m => { const x = d[m]; if (!x) return;
    by[m + '|' + x.circle + '|' + x.division] = [d.circle, d.division]; if (!by[m + '||' + x.division]) by[m + '||' + x.division] = [d.circle, d.division]; }));
  return (m, c, dv) => { c = chgStr_(c); dv = chgStr_(dv); return by[m + '|' + c + '|' + dv] || by[m + '||' + dv] || [c, dv]; };
}
/** "Ramesh Kumar (Head Clerk, Kurseong)" or "Ramesh Kumar, Head Clerk" -> "ramesh kumar": how a name in one log is matched to another. */
const chgShort_ = x => String(x || '').split(' (')[0].split(',')[0].trim().toLowerCase();
const chgJoin_ = (...xs) => xs.map(chgStr_).filter(Boolean).join(', ');
// the four logs: where they are, which column has the date, and how a row becomes an entry
const CHG_SOURCES = [
  { id: 'off', sheet: 'OFF', tab: 'Change Log', when: 'Submitted On', ttl: 600,   // an approval changes a row's Status in place, so this one is kept only 10 minutes
    row: (r, at) => [r['Submitted On'], ({ FR: 'FR', DFR: 'DFR', FG: 'FG' })[chgStr_(r['Cadre'])] || 'FR', at('off', r['Circle'], r['Division']), r['Employee ID'], r['Name'],
      r['Type'] === 'Edit' && r['Field'] === 'Verification' ? 'Verify' : r['Type'], r['Field'], r['Old Value'], r['New Value'], chgJoin_(r['Submitter Name'], r['Submitter Designation']), r['Status'], r['Submitted By (email)']] },
  { id: 'fv', sheet: 'FV', tab: 'Change Log', when: 'When', ttl: 21600,
    row: (r, at) => [r['When'], 'FV', at('fv', r['Circle'], r['Division']), r['Volunteer ID'], r['Volunteer'], r['Action'], r['Field'], r['Old value'], r['New value'], chgJoin_(r['Saved by'], r['Designation']), '', r['Username']] },
  { id: 'cdl', sheet: 'CDL', tab: 'Change Log', when: 'When', ttl: 21600,
    row: (r, at) => [r['When'], ({ 'DL / CDL': 'CDL', 'Ban Sahayak': 'BS', 'Aranya Sathi': 'AS', 'DEO': 'DEO' })[chgStr_(r['Cadre'])] || 'CDL', at('cdl', r['Circle'], r['Division']), r['ID'], r['Person'],
      r['Action'], r['Field'], r['Old value'], r['New value'], r['By'], '', r['Username']] },
  { id: 'places', sheet: 'HR', tab: 'Location changes', when: 'When', ttl: 21600,
    row: r => [r['When'], 'PLACES', [chgStr_(r['Circle']), chgStr_(r['Division'])], '', r['What'], r['Action'], '', r['Before'], r['After'], r['By'], '', ''] },
];
/**
 * One log's entries from `from` ("yyyy-mm-dd", '' for all) on. Logs grow at the bottom, so it reads from the bottom up, 1,500 rows at a time,
 * and stops once a block starts before `from`. Kept in the cache under the log's last row: a new entry makes a new key.
 */
function chgSource_(src, from, at) {
  const ss = src.sheet === 'HR' ? hrSs_() : SpreadsheetApp.openById(sheetId_(src.sheet)), sh = ss.getSheetByName(src.tab);
  if (!sh || sh.getLastRow() < 2) return [];
  const last = sh.getLastRow(), key = 'hr:chg4|' + src.id + '|' + last + '|' + (from || 'all'), kept = hrCacheGet_(key);
  if (kept) return kept;
  const width = sh.getLastColumn(), head = sh.getRange(1, 1, 1, width).getValues()[0].map(h => String(h).trim()), wc = head.indexOf(src.when), out = [];
  for (let end = last; end >= 2; end -= 1500) {
    const start = Math.max(2, end - 1499), vals = sh.getRange(start, 1, end - start + 1, width).getValues();
    vals.forEach(v => {
      const o = {}; head.forEach((h, i) => o[h] = v[i]);
      const r = src.row(o, at), w = chgWhen_(r[0]);
      if (!w || (from && w < from)) return;
      out.push([w, r[1], r[2][0], r[2][1], chgStr_(r[3]), chgStr_(r[4]), chgKind_(r[5], r[6], r[8]), chgStr_(r[5]), chgStr_(r[6]), chgStr_(r[7]), chgStr_(r[8]), chgStr_(r[9]), chgStr_(r[10]), chgStr_(r[11]).toLowerCase()]);
    });
    const top = wc >= 0 ? chgWhen_(vals[0][wc]) : '';
    if (from && top && top < from) break;   // this block already starts before the dates asked for
  }
  hrCachePut_(key, out, src.ttl);
  return out;
}
/** The entries of all four logs from `from` on, newest first. */
function chgAll_(from) {
  const at = chgPlaces_(), out = [];
  CHG_SOURCES.forEach(src => { try { chgSource_(src, from, at).forEach(r => out.push(r)); } catch (e) { Logger.log('Changes, ' + src.id + ': ' + e.message); } });
  out.sort((a, b) => a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0);
  return out;
}

/**
 * Admins: the changes that match. body: from, to ("yyyy-mm-dd", both kept), cadre, circle, division, kind, q (any words), offset, limit,
 * and who made them: byEmail (+ byName) for one account (the Users page's "Changes" link: its email, and its name for the posting places log,
 * which keeps no email), or by (words in the name, designation or email of whoever made the change).
 * Returns the page of rows, how many match, the counts by cadre and by kind for the same filters (each without its own filter),
 * and people: who made the changes that match the other filters, with how many each, most first.
 */
function changes_(body) {
  const f = body || {}, from = /^\d{4}-\d{2}-\d{2}$/.test(f.from || '') ? f.from : '', all = chgAll_(from), to = /^\d{4}-\d{2}-\d{2}$/.test(f.to || '') ? f.to + ' 99' : '';
  const words = String(f.q || '').toLowerCase().split(/\s+/).filter(Boolean), bw = String(f.by || '').toLowerCase().split(/\s+/).filter(Boolean);
  const nm = chgShort_, bE = hrEmail_(f.byEmail), bN = nm(f.byName);
  const byOk = r => bE ? r[13] === bE || (!r[13] && !!bN && nm(r[11]) === bN)
    : !bw.length || bw.every(w => (r[11] + ' ' + r[13]).toLowerCase().indexOf(w) >= 0);
  const pass = (r, skip) => (!from || r[0] >= from) && (!to || r[0] <= to)
    && (skip === 'cadre' || !f.cadre || r[1] === f.cadre) && (!f.circle || r[2] === f.circle) && (!f.division || r[3] === f.division)
    && (skip === 'kind' || !f.kind || r[6] === f.kind) && (skip === 'by' || byOk(r))
    && (!words.length || words.every(w => (r[4] + ' ' + r[5] + ' ' + r[7] + ' ' + r[8] + ' ' + r[9] + ' ' + r[10] + ' ' + r[11] + ' ' + r[3]).toLowerCase().indexOf(w) >= 0));
  const byCadre = {}, byKind = {}, rows = [], ppl = {};
  all.forEach(r => {
    if (pass(r, 'by')) { const k = r[13] || r[11].toLowerCase(), p = ppl[k] = ppl[k] || { email: r[13], name: r[11], n: 0 }; p.n++; }
    if (pass(r, 'cadre')) byCadre[r[1]] = (byCadre[r[1]] || 0) + 1;
    if (pass(r, 'kind')) byKind[r[6]] = (byKind[r[6]] || 0) + 1;
    if (pass(r)) rows.push(r);
  });
  const offset = Math.max(0, +f.offset || 0), limit = Math.min(5000, Math.max(1, +f.limit || 300));
  // the posting places log keeps only "Name (Designation, Division)": count it with the account of the same name, if there is just one
  const byNm = {};
  Object.keys(ppl).forEach(k => { const p = ppl[k]; if (p.email) (byNm[nm(p.name)] = byNm[nm(p.name)] || []).push(p); });
  Object.keys(ppl).forEach(k => { const p = ppl[k], m = !p.email && byNm[nm(p.name)]; if (m && m.length === 1) { m[0].n += p.n; delete ppl[k]; } });
  const people = Object.keys(ppl).map(k => ppl[k]).sort((a, b) => b.n - a.n).slice(0, 500);
  return { rows: rows.slice(offset, offset + limit), total: rows.length, offset, byCadre, byKind, kinds: CHG_KINDS, people,
    oldest: !from && all.length ? all[all.length - 1][0] : '', newest: all.length ? all[0][0] : '', builtAt: hrNow_() };
}
