/**
 * AranyaHR — every change in one list, for the admins' "Changes" page.
 * It reads the change logs the cadres already keep, and nothing else:
 *   FR, DR/Fr, FG/HFG   "AranyaHR · FR DFR FG" › Change Log   (edits, verifications, additions; with their approval status)
 *   FV                  "AranyaHR · FV" › Change Log
 *   DL/CDL, BS, AS, DEO "AranyaHR · CDL+BS" › Change Log
 *   Posting places      "AranyaHR · Users" › Location changes
 * Each entry becomes [when (yyyy-mm-dd hh:mm), cadre, circle, division, id, person, kind, action, field, old, new, by, status].
 * Circles and divisions are given AranyaHR's own names (the Divisions tab), so one filter works for every cadre.
 * The merged list is kept in the cache until the next save anywhere (hrDataVer_).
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
/** The last rows of a log tab (at most n), as objects by header. */
function chgTail_(sheetKey, tab, n) {
  const sh = SpreadsheetApp.openById(sheetId_(sheetKey)).getSheetByName(tab);
  if (!sh || sh.getLastRow() < 2) return [];
  const last = sh.getLastRow(), width = sh.getLastColumn(), count = Math.min(n, last - 1);
  const head = sh.getRange(1, 1, 1, width).getValues()[0].map(h => String(h).trim());
  return sh.getRange(last - count + 1, 1, count, width).getValues().map(r => { const o = {}; head.forEach((h, i) => o[h] = r[i]); return o; });
}
const chgStr_ = v => v == null ? '' : Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, HR.TZ, 'dd-MM-yyyy') : String(v).trim();
/** AranyaHR's circle and division for a module's own names. */
function chgPlace_(m, circle, division) {
  const d = canonOf_(m, chgStr_(circle), chgStr_(division));
  return d ? [d.circle, d.division] : [chgStr_(circle), chgStr_(division)];
}

/** Every change from the four logs, newest first (cached until the next save). */
function chgAll_() {
  const key = 'hr:chg|' + hrDataVer_(), kept = hrCacheGet_(key);
  if (kept) return kept;
  const out = [], MAX = 20000;
  const push = (when, cadre, place, id, person, action, field, old, now, by, status) => {
    const w = chgWhen_(when); if (!w) return;
    out.push([w, cadre, place[0], place[1], chgStr_(id), chgStr_(person), chgKind_(action, field, now), chgStr_(action), chgStr_(field), chgStr_(old), chgStr_(now), chgStr_(by), chgStr_(status)]);
  };
  try {
    chgTail_('OFF', 'Change Log', MAX).forEach(r => push(r['Submitted On'], ({ FR: 'FR', DFR: 'DFR', FG: 'FG' })[chgStr_(r['Cadre'])] || 'FR',
      chgPlace_('off', r['Circle'], r['Division']), r['Employee ID'], r['Name'], r['Type'] === 'Edit' && r['Field'] === 'Verification' ? 'Verify' : r['Type'],
      r['Field'], r['Old Value'], r['New Value'], [r['Submitter Name'], r['Submitter Designation']].filter(x => chgStr_(x)).join(', '), r['Status']));
  } catch (e) { Logger.log('Changes, officers: ' + e.message); }
  try {
    chgTail_('FV', 'Change Log', MAX).forEach(r => push(r['When'], 'FV', chgPlace_('fv', r['Circle'], r['Division']), r['Volunteer ID'], r['Volunteer'],
      r['Action'], r['Field'], r['Old value'], r['New value'], [r['Saved by'], r['Designation']].filter(x => chgStr_(x)).join(', '), ''));
  } catch (e) { Logger.log('Changes, FV: ' + e.message); }
  try {
    const CAD = { 'DL / CDL': 'CDL', 'Ban Sahayak': 'BS', 'Aranya Sathi': 'AS', 'DEO': 'DEO' };
    chgTail_('CDL', 'Change Log', MAX).forEach(r => push(r['When'], CAD[chgStr_(r['Cadre'])] || 'CDL', chgPlace_('cdl', r['Circle'], r['Division']), r['ID'], r['Person'],
      r['Action'], r['Field'], r['Old value'], r['New value'], r['By'], ''));
  } catch (e) { Logger.log('Changes, DL/CDL: ' + e.message); }
  try {
    const sh = hrTab_(LOC.LOG);
    if (sh && sh.getLastRow() > 1) {
      const n = Math.min(MAX, sh.getLastRow() - 1);
      sh.getRange(sh.getLastRow() - n + 1, 1, n, LOC_LOG.length).getValues().forEach(r =>   // When, By, Circle, Division, Action, What, Before, After
        push(r[0], 'PLACES', [chgStr_(r[2]), chgStr_(r[3])], '', r[5], r[4], '', r[6], r[7], r[1], ''));
    }
  } catch (e) { Logger.log('Changes, places: ' + e.message); }
  out.sort((a, b) => a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0);
  hrCachePut_(key, out, 3600);
  return out;
}

/**
 * Admins: the changes that match. body: from, to ("yyyy-mm-dd", both kept), cadre, circle, division, kind, q (any words), offset, limit.
 * Returns the page of rows, how many match, and the counts by cadre and by kind for the same filters (each without its own filter).
 */
function changes_(body) {
  const all = chgAll_(), f = body || {};
  const from = /^\d{4}-\d{2}-\d{2}$/.test(f.from || '') ? f.from : '', to = /^\d{4}-\d{2}-\d{2}$/.test(f.to || '') ? f.to + ' 99' : '';
  const words = String(f.q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const pass = (r, skip) => (!from || r[0] >= from) && (!to || r[0] <= to)
    && (skip === 'cadre' || !f.cadre || r[1] === f.cadre) && (!f.circle || r[2] === f.circle) && (!f.division || r[3] === f.division)
    && (skip === 'kind' || !f.kind || r[6] === f.kind)
    && (!words.length || words.every(w => (r[4] + ' ' + r[5] + ' ' + r[7] + ' ' + r[8] + ' ' + r[9] + ' ' + r[10] + ' ' + r[11] + ' ' + r[3]).toLowerCase().indexOf(w) >= 0));
  const byCadre = {}, byKind = {}, rows = [];
  all.forEach(r => {
    if (pass(r, 'cadre')) byCadre[r[1]] = (byCadre[r[1]] || 0) + 1;
    if (pass(r, 'kind')) byKind[r[6]] = (byKind[r[6]] || 0) + 1;
    if (pass(r)) rows.push(r);
  });
  const offset = Math.max(0, +f.offset || 0), limit = Math.min(5000, Math.max(1, +f.limit || 300));
  return { rows: rows.slice(offset, offset + limit), total: rows.length, offset, byCadre, byKind, kinds: CHG_KINDS,
    oldest: all.length ? all[all.length - 1][0] : '', newest: all.length ? all[0][0] : '', builtAt: hrNow_() };
}
