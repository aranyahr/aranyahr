/**
 * AranyaHR — a new verification round (December 2026): everyone is to be verified again.
 * Run hrNewRound once from the Apps Script editor. For every person in every cadre who is verified now, it copies that verification to
 *   "Earlier verification" · "Earlier verified on" · "Earlier verified by"
 * and then clears it, so everyone starts the round as not verified. The website shows the earlier one in yellow
 * ("Verified earlier on … by …") until the person is verified in this round.
 *   FR, DR/Fr, FG/HFG  Verification (Verified - All correct / Corrected / Verified - Posting…), Last Updated On, Last Updated By
 *   FV                 Verification, Verified On, Verified By
 *   DL/CDL, BS, AS, DEO Verification, Last updated on, Last updated by; their division certificates move to "Certificates (earlier)",
 *                      so certified lists open again.
 * Before it changes a tab it copies it to "<tab> · before <round>". People removed from the cadre are left as they are.
 * It runs once per round (Settings: "Verification round"); a second run stops with a message.
 */
const HR_ROUND = 'December 2026';
const HR_EARLIER = ['Earlier verification', 'Earlier verified on', 'Earlier verified by'];

const HR_ROUND_KEY = 'hrRoundDone';
function hrNewRound() {
  const label = HR_ROUND, started = Date.now(), props = PropertiesService.getScriptProperties(), log = [];
  const done = JSON.parse(props.getProperty(HR_ROUND_KEY) || '{}');
  if (settingsAll_()['Verification round'] === label && done.__all) throw new Error('The ' + label + ' round has already been started.');
  const fmtWhen = v => v instanceof Date ? Utilities.formatDate(v, HR.TZ, 'dd-MM-yyyy HH:mm') : String(v == null ? '' : v).trim();
  const books = {}, open = k => books[k] || (books[k] = SpreadsheetApp.openById(sheetId_(k)));
  const OFF_VER = ['Verified - All correct', 'Corrected', 'Verified - Posting and home district'];
  const off = { ver: 'Verification', on: 'Last Updated On', by: 'Last Updated By', clear: ['Verification'], isVer: v => OFF_VER.indexOf(String(v).trim()) >= 0 };
  const fv = { ver: 'Verification', on: 'Verified On', by: 'Verified By', clear: ['Verification', 'Verified On', 'Verified By'], isVer: v => !!String(v).trim() };
  const cdl = { ver: 'Verification', on: 'Last updated on', by: 'Last updated by', clear: ['Verification'], isVer: v => !!String(v).trim() };
  // one step at a time; each is safe to do again, so a run cut off by Google's time limit just carries on next time
  const steps = [
    ['FR', () => hrRoundTab_(open('OFF'), 'FR', label, off, fmtWhen)],
    ['DR/Fr', () => hrRoundTab_(open('OFF'), 'DFR', label, off, fmtWhen)],
    ['FG/HFG', () => hrRoundTab_(open('OFF'), 'FG-HFG', label, off, fmtWhen)],
    ['FV', () => hrRoundTab_(open('FV'), 'Volunteers', label, fv, fmtWhen)],
    ['DL/CDL', () => hrRoundTab_(open('CDL'), 'DL-CDL', label, cdl, fmtWhen)],
    ['Ban Sahayak', () => hrRoundTab_(open('CDL'), 'Ban Sahayak', label, cdl, fmtWhen)],
    ['Aranya Sathi', () => hrRoundTab_(open('ASDEO'), 'Aranya Sathi', label, cdl, fmtWhen)],
    ['DEO', () => hrRoundTab_(open('ASDEO'), 'DEO', label, cdl, fmtWhen)],
    ['Certificates', () => hrRoundCerts_(open('CDL'), label)],
    ['Round noted in Settings', () => { hrRoundSetting_('Verification round', label); hrRoundSetting_('Round started on', hrNow_()); return 'done'; }],
    ['DL/CDL, BS, AS, DEO cache', () => { modules_().cdl.setup(); return 'made again'; }],
    ['FR, DR/Fr, FG cache', () => { modules_().off.actions.adminRefresh({}); return 'made again'; }],
    ['Other caches', () => { hrForget_(['hr:divs', 'hr:ranges', 'hr:settings']); hrDataChanged_(); return 'cleared'; }],
  ];
  for (const [name, fn] of steps) {
    if (done[name]) { log.push('✓ ' + name + ' (done before)'); continue; }
    if (Date.now() - started > 4 * 60 * 1000) { log.push('… stopped before Google’s time limit: press Run again to carry on.'); break; }
    const what = fn(); done[name] = 1; props.setProperty(HR_ROUND_KEY, JSON.stringify(done));
    log.push('✓ ' + name + ': ' + what); Logger.log('✓ ' + name + ': ' + what);
  }
  if (steps.every(([n]) => done[n])) {
    done.__all = 1; props.setProperty(HR_ROUND_KEY, JSON.stringify(done));
    log.push('The ' + label + ' verification round has started. Everyone is to be verified again; earlier verification shows in yellow.');
  }
  Logger.log(log.join('\n'));
  return log.join('\n');
}

/** One tab: the verified rows' verification goes to the three "Earlier" columns, then is cleared. Returns what it did, in words. */
function hrRoundTab_(ss, tab, label, c, fmtWhen) {
  if (tab === 'Volunteers') hrFvChanged_();
  const sh = ss.getSheetByName(tab);
  if (!sh || sh.getLastRow() < 2) return 'nothing to do';
  const v = sh.getDataRange().getValues(), head = v[0].map(h => String(h).trim()), at = h => head.indexOf(h);
  if (at(c.ver) < 0) return 'no "' + c.ver + '" column';
  const backup = (tab + ' · before ' + label).slice(0, 99);
  if (!ss.getSheetByName(backup)) sh.copyTo(ss).setName(backup);
  // the three columns, after the last one, if the tab does not have them yet
  let width = head.length;
  HR_EARLIER.forEach(h => { if (at(h) < 0) { if (sh.getMaxColumns() < width + 1) sh.insertColumnsAfter(sh.getMaxColumns(), 1); sh.getRange(1, width + 1).setValue(h).setFontWeight('bold'); head.push(h); width++; } });
  const n = v.length - 1, earlier = [], cleared = c.clear.map(() => []);
  let moved = 0;
  for (let r = 1; r <= n; r++) {
    const row = v[r], was = [row[at(HR_EARLIER[0])], row[at(HR_EARLIER[1])], row[at(HR_EARLIER[2])]].map(x => x == null ? '' : x);
    if (c.isVer(row[at(c.ver)])) {
      earlier.push([String(row[at(c.ver)]).trim(), fmtWhen(at(c.on) >= 0 ? row[at(c.on)] : ''), String(at(c.by) >= 0 ? row[at(c.by)] : '').trim()]);
      c.clear.forEach((h, i) => cleared[i].push(['']));
      moved++;
    } else {
      earlier.push(was.map(x => x instanceof Date ? fmtWhen(x) : x));
      c.clear.forEach((h, i) => cleared[i].push([at(h) >= 0 ? row[at(h)] : '']));
    }
  }
  sh.getRange(2, at(HR_EARLIER[0]) + 1, n, 3).setNumberFormat('@').setValues(earlier);
  c.clear.forEach((h, i) => { if (at(h) >= 0) sh.getRange(2, at(h) + 1, n, 1).setValues(cleared[i]); });
  if (tab === 'Volunteers') hrFvChanged_();
  return moved + ' of ' + n + ' verified earlier; all now to be verified again';
}

/** The DL/CDL, BS, AS and DEO certificates of the earlier round move to "Certificates (earlier)"; the lists open again. */
function hrRoundCerts_(ss, label) {
  const sh = ss.getSheetByName('Certificates');
  if (!sh || sh.getLastRow() < 2) return 'none';
  const v = sh.getDataRange().getValues(), rows = v.slice(1).filter(r => r.some(x => String(x).trim()));
  let old = ss.getSheetByName('Certificates (earlier)');
  if (!old) { old = ss.insertSheet('Certificates (earlier)'); old.getRange(1, 1, 1, v[0].length + 1).setValues([v[0].concat(['Round'])]).setFontWeight('bold'); }
  if (rows.length) old.getRange(old.getLastRow() + 1, 1, rows.length, v[0].length + 1).setNumberFormat('@').setValues(rows.map(r => r.map(x => x instanceof Date ? Utilities.formatDate(x, HR.TZ, 'dd-MM-yyyy HH:mm') : x).concat(['Before ' + label])));
  sh.getRange(2, 1, sh.getLastRow() - 1, v[0].length).clearContent();
  return rows.length + ' moved to "Certificates (earlier)"';
}
function hrRoundSetting_(key, value) {
  const sh = hrTab_(HR.SETTINGS), v = sh.getDataRange().getValues(), i = v.findIndex(r => hrFmt_(r[0]) === key);
  sh.getRange(i > 0 ? i + 1 : sh.getLastRow() + 1, 1, 1, 2).setNumberFormat('@').setValues([[key, value]]);
  hrForget_(['hr:settings']);
}
