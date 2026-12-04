/**
 * AranyaHR — the 12 duties added in December 2026 (Nature of works / Main duty), and a one-off move of "Others" to them.
 * The options themselves are in Cdlbs.gs (DUTIES), docs/js/cdl/store.js and docs/js/fv/app.js.
 *
 * Once, after it is deployed (the health check runs it, as the owner, like the Circle HQs): every "Others" whose written work
 * clearly is one of the new duties gets that duty instead. The written work is kept. Only clear words move:
 *   Mahut · Patawalla · Boatman (boatman, launch operator) · Entry Ticket Issue (ticket) · Zoo Related Works (zoo)
 *   IT Infrastructure Maintenance (computer maintenance, hardware) · Other Menial Office Works (menial / minial office or paper
 *   works, attendant, peon, orderly) · Clerical Works (clerical, paper works, computer operator, data entry, assistant, dak section,
 *   accountant, docket, dispatch). When a text names two, the one written first wins ("paper works & other minial office works": Clerical Works).
 *   Left as Others: veterinary assistant, animal attendant, and anything vague ("office duty", "field work").
 * Tabs: DL-CDL, Ban Sahayak (CDL+BS sheet), Aranya Sathi, DEO (AS+DEO sheet): Main duty / Duty details;
 *       Volunteers (FV sheet): "Nature of Works assigned", kept as "Others: <work>".
 * Before it changes a tab it copies it to "<tab> · before duties". Each move is written to the cadre's Change Log.
 */
const HR_DUTY_DONE = 'hrDutiesMoved';
const HR_DUTY_RULES = [
  ['Mahut', /\bmah?out\b|\bmahut/i], ['Patawalla', /pat+a ?wal+a/i], ['Boatman', /boatman|launch operator/i],
  ['Entry Ticket Issue', /ticket/i], ['Zoo Related Works', /\bzoo\b/i], ['IT Infrastructure Maintenance', /computer maintenance|hardware/i],
  ['Other Menial Office Works', /(menial|minial|minimal) (office|paper|official)|attendant|\bpeon\b|orderly/i],
  ['Clerical Works', /cler(i|ai)cal|pap[ea]rs? works?|peper works?|computer operator|data entry|assistant|dak section|accountant|docket|dispatch/i],
];
const HR_DUTY_SKIP = /veterinary|animal attendant/i;
/** The new duty a written work clearly is, or '' (stays Others). */
function hrDutyOf_(text) {
  const t = String(text || '');
  if (!t.trim() || HR_DUTY_SKIP.test(t)) return '';
  let best = '', at = Infinity;
  HR_DUTY_RULES.forEach(([d, re]) => { const m = re.exec(t); if (m && m.index < at) { at = m.index; best = d; } });
  return best;
}

/** Runs the move once (the health check calls it). Returns what it did, in words. */
function hrDutiesOnce_() {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty(HR_DUTY_DONE)) return 'done ' + p.getProperty(HR_DUTY_DONE);
  const out = hrMoveOthers(false);
  p.setProperty(HR_DUTY_DONE, hrNow_());
  return out;
}

/** dry: only count (and list) what would move. Returns { text, moves: [[cadre, circle, division, id, name, duty, work]] } when dry. */
function hrMoveOthers(dry) {
  const books = {}, open = k => books[k] || (books[k] = SpreadsheetApp.openById(sheetId_(k)));
  const when = hrNow_(), BY = 'AranyaHR (new duty options, December 2026)', moves = [], said = [];
  // DL/CDL, BS, AS, DEO: Main duty "Others" → the new duty; the change goes to the CDL+BS Change Log
  const cdlLog = [];
  [['CDL', 'DL / CDL', 'DL-CDL'], ['CDL', 'Ban Sahayak', 'Ban Sahayak'], ['ASDEO', 'Aranya Sathi', 'Aranya Sathi'], ['ASDEO', 'DEO', 'DEO']].forEach(([bk, cadre, tab]) => {
    const ss = open(bk), sh = ss.getSheetByName(tab);
    if (!sh || sh.getLastRow() < 2) { said.push(cadre + ': nothing to do'); return; }
    const v = sh.getDataRange().getValues(), h = v[0].map(x => String(x).trim()), at = k => h.indexOf(k);
    const iD = at('Main duty'), iT = at('Duty details');
    if (iD < 0) { said.push(cadre + ': no "Main duty" column'); return; }
    const col = v.slice(1).map(r => [r[iD]]); let n = 0;
    v.slice(1).forEach((r, i) => {
      if (String(r[iD]).trim() !== 'Others') return;
      const d = hrDutyOf_(r[iT]); if (!d) return;
      col[i][0] = d; n++;
      moves.push([cadre, r[at('Circle')], r[at('Division')], r[at('ID')], r[at('Name')], d, String(r[iT]).trim()]);
      cdlLog.push([when, 'script', BY, r[at('Circle')], r[at('Division')], cadre, r[at('ID')], r[at('Name')], 'Edit', 'Main duty', 'Others', d]);
    });
    if (!dry && n) {
      const backup = (tab + ' · before duties').slice(0, 99);
      if (!ss.getSheetByName(backup)) sh.copyTo(ss).setName(backup);
      sh.getRange(2, iD + 1, col.length, 1).setValues(col);
    }
    said.push(cadre + ': ' + n + ' moved from Others');
  });
  if (!dry && cdlLog.length) { const lg = open('CDL').getSheetByName('Change Log'); lg.getRange(lg.getLastRow() + 1, 1, cdlLog.length, cdlLog[0].length).setNumberFormat('@').setValues(cdlLog); }
  // FV: "Others: <work>" → "<duty>: <work>"
  (() => {
    const ss = open('FV'), sh = ss.getSheetByName('Volunteers');
    if (!sh || sh.getLastRow() < 2) { said.push('FV: nothing to do'); return; }
    const v = sh.getDataRange().getValues(), h = v[0].map(x => String(x).trim()), at = k => h.indexOf(k), iW = at('Nature of Works assigned');
    if (iW < 0) { said.push('FV: no "Nature of Works assigned" column'); return; }
    const col = v.slice(1).map(r => [r[iW]]), log = [], touched = {}; let n = 0;
    v.slice(1).forEach((r, i) => {
      const m = /^\s*Others\s*:\s*(.*)$/i.exec(String(r[iW])); if (!m) return;
      const d = hrDutyOf_(m[1]); if (!d) return;
      col[i][0] = d + ': ' + m[1].trim(); n++;
      const c = String(r[at('Circle')]).trim(), dv = String(r[at('Division')]).trim();
      moves.push(['FV', c, dv, r[at('Volunteer ID')], r[at('Name of Forest Volunteer Engaged')], d, m[1].trim()]);
      log.push([when, 'script', BY, 'Administrator', '', c, dv, r[at('Volunteer ID')], r[at('Name of Forest Volunteer Engaged')], 'Edited', 'Nature of Works assigned', String(r[iW]), col[i][0]]);
      touched[c + '|' + dv] = [c, dv];
    });
    if (!dry && n) {
      hrFvChanged_();
      const backup = 'Volunteers · before duties';
      if (!ss.getSheetByName(backup)) sh.copyTo(ss).setName(backup);
      sh.getRange(2, iW + 1, col.length, 1).setNumberFormat('@').setValues(col);
      const lg = ss.getSheetByName('Change Log'); if (lg) lg.getRange(lg.getLastRow() + 1, 1, log.length, log[0].length).setNumberFormat('@').setValues(log);
      Object.keys(touched).forEach(k => modules_().fv.bumpVer(touched[k][0], touched[k][1], BY));
      hrFvChanged_();
    }
    said.push('FV: ' + n + ' moved from Others');
  })();
  if (!dry && moves.length) { modules_().cdl.setup(); hrDataChanged_(); }
  const text = (dry ? 'Would move ' : 'Moved ') + moves.length + ' from Others. ' + said.join('; ');
  Logger.log(text);
  return dry ? { text, moves } : text;
}
