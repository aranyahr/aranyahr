/**
 * AranyaHR — a Circle HQ in every circle, open for every cadre.
 * A circle's own HQ office is a division named "<circle> Circle HQ" (WL HQ's is "WL HQ Division"). A circle account changes it
 * (Core.gs circleHq_); this makes sure every circle has one and that every cadre's sheet lists it, so any kind of staff can be added:
 *   - the Divisions tab (AranyaHR · Users): a row for the HQ, with its name in each sheet ("In FR DFR FG", "In FV", "In CDL+BS");
 *   - the Lists tab of AranyaHR · FR DFR FG (Circle, Division, Office), AranyaHR · FV (Circle, Office, Division) and
 *     AranyaHR · CDL+BS (Circle, Division), which also serves Aranya Sathi and DEO.
 * "Other Offices" is a group of offices, not a circle: it gets no HQ.
 * hrCircleHqs() can be run from the editor; the 10-minute timer (warm) also runs it once by itself after a deploy.
 * It only adds what is missing, so running it again changes nothing.
 */
const CHQ_SKIP = ['Other Offices'];
const CHQ_DONE = 'hrCircleHqs1';
const isCircleHq_ = (circle, division) => /circle\s*hq/i.test(division) || division === circle + ' Division';

function hrCircleHqs() {
  const log = [], sh = hrTab_(HR.DIVS), v = sh.getDataRange().getValues(), head = v[0].map(h => String(h).trim());
  const col = name => head.indexOf(name), C = col('Circle'), D = col('Division'), MC = { off: col(MOD_COL.off), fv: col(MOD_COL.fv), cdl: col(MOD_COL.cdl) };
  const rows = v.slice(1).map((r, i) => ({ r: i + 2, circle: hrFmt_(r[C]), division: hrFmt_(r[D]), m: { off: hrFmt_(r[MC.off]), fv: hrFmt_(r[MC.fv]), cdl: hrFmt_(r[MC.cdl]) } }))
    .filter(x => x.circle && x.division);
  const circles = [...new Set(rows.map(x => x.circle))].filter(c => CHQ_SKIP.indexOf(c) < 0);
  // each sheet's Lists tab, read once
  const LIST = {
    off: { book: 'OFF', cols: ['Circle', 'Division', 'Office'] },
    fv: { book: 'FV', cols: null },     // A Circle, B Office, C Division
    cdl: { book: 'CDL', cols: null },   // A Circle, B Division
  };
  Object.keys(LIST).forEach(m => { const L = LIST[m]; L.sh = SpreadsheetApp.openById(sheetId_(L.book)).getSheetByName('Lists'); L.v = L.sh.getDataRange().getValues(); });
  const listed = (m, c, d) => { const L = LIST[m], h = L.v[0].map(x => String(x).trim());
    const ci = m === 'off' ? h.indexOf('Circle') : 0, di = m === 'off' ? h.indexOf('Division') : m === 'fv' ? 2 : 1;
    return L.v.slice(1).some(r => hrFmt_(r[ci]) === c && hrFmt_(r[di]) === d); };
  const officeOf = (m, c) => { const L = LIST[m], h = L.v[0].map(x => String(x).trim()), ci = m === 'off' ? h.indexOf('Circle') : 0, oi = m === 'off' ? h.indexOf('Office') : 1;
    const r = L.v.slice(1).find(x => hrFmt_(x[ci]) === c); return r && oi >= 0 ? hrFmt_(r[oi]) : ''; };
  const addToList = (m, c, d) => {
    const L = LIST[m], h = L.v[0].map(x => String(x).trim()), row = new Array(h.length).fill('');
    if (m === 'off') { row[h.indexOf('Circle')] = c; row[h.indexOf('Division')] = d; if (h.indexOf('Office') >= 0) row[h.indexOf('Office')] = officeOf(m, c) || c + ' Circle'; }
    else if (m === 'fv') { row[0] = c; row[1] = officeOf(m, c) || c + ' Circle'; row[2] = d; }
    else { row[0] = c; row[1] = d; }
    // the Lists tabs keep other lists (districts…) in later columns: write into the first row whose circle and division cells are empty
    const ci = m === 'off' ? h.indexOf('Circle') : 0, di = m === 'off' ? h.indexOf('Division') : m === 'fv' ? 2 : 1;
    let at = L.v.findIndex((r, i) => i > 0 && !hrFmt_(r[ci]) && !hrFmt_(r[di]));
    if (at < 0) { at = L.v.length; L.v.push(new Array(h.length).fill('')); }
    [ci, di].concat(m === 'off' && h.indexOf('Office') >= 0 ? [h.indexOf('Office')] : m === 'fv' ? [1] : []).forEach(i => { L.sh.getRange(at + 1, i + 1).setNumberFormat('@').setValue(row[i]); L.v[at][i] = row[i]; });
  };
  hrLock_(() => {
    circles.forEach(circle => {
      const mine = rows.filter(x => x.circle === circle);
      let hq = mine.find(x => isCircleHq_(circle, x.division));
      if (!hq) {   // a new Circle HQ
        const name = circle + ' Circle HQ', r = sh.getLastRow() + 1;
        sh.getRange(r, C + 1).setNumberFormat('@').setValue(circle); sh.getRange(r, D + 1).setNumberFormat('@').setValue(name);
        hq = { r, circle, division: name, m: { off: '', fv: '', cdl: '' } }; rows.push(hq);
        log.push('Added ' + name + ' to the Divisions tab');
      }
      Object.keys(LIST).forEach(m => {
        // the circle as this sheet spells it: from another division of the circle in this sheet, else AranyaHR's
        const other = mine.find(x => x.m[m] && x !== hq), mc = hq.m[m] ? hq.m[m].split('|')[0].trim() : other ? other.m[m].split('|')[0].trim() : circle;
        const md = hq.m[m] ? hq.m[m].split('|').slice(1).join('|').trim() : hq.division;
        if (!hq.m[m]) { sh.getRange(hq.r, MC[m] + 1).setNumberFormat('@').setValue(mc + ' | ' + md); hq.m[m] = mc + ' | ' + md; log.push(hq.division + ': named in ' + MOD_COL[m]); }
        if (!listed(m, mc, md)) { addToList(m, mc, md); log.push(hq.division + ': added to the Lists tab of ' + LIST[m].book); }
      });
    });
  });
  // what was read from those tabs is made again
  CacheService.getScriptCache().removeAll(['hr:divs', 'hr:ranges']);
  try { modules_().off.actions.adminRefresh({}); } catch (e) { log.push('Officers cache: ' + e.message); }
  try { modules_().cdl.setup(); } catch (e) { log.push('DL/CDL cache: ' + e.message); }
  hrDataChanged_();
  const out = log.length ? log.join('\n') : 'Every circle already has its Circle HQ in every sheet.';
  Logger.log(out);
  return out;
}
/** Once, from the 10-minute timer, after this is first deployed. */
function hrCircleHqsOnce_() {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty(CHQ_DONE)) return;
  hrCircleHqs();
  p.setProperty(CHQ_DONE, hrNow_());
}
