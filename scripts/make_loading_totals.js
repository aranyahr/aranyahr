// The loading checklist's built-in numbers (docs/js/loading-totals.js): per division, per circle and for the state, counts only.
// node scripts/make_loading_totals.js . docs/js/loading-totals.js   (after scripts/make_import.py; reads private/import/)
const path = require('path'), fs = require('fs'), T0 = path.resolve(process.argv[2]); process.chdir(T0);
const { load } = require(T0 + '/tests/mock.js'), real = require(T0 + '/tests/realseed.js');
const T = load(T0 + '/apps-script', real.books(), { SHEET_IDS: { OFF: 'OFF', FV: 'FV', CDL: 'CDL', ASDEO: 'ASDEO', HR: 'HR' }, ACCOUNTS: { a: { role: 'admin', name: 'x', password: 'p-123456' } } });
T.run('hrSetup()'); const ok = r => { if (!r.ok) throw new Error(r.error); return r.data; };
const tok = ok(T.post({ action: 'login', username: 'a', password: 'p-123456' })).token;
const B = ok(T.post({ action: 'beats', token: tok }));
const CAD = ['FR', 'DFR', 'FG', 'FV', 'CDL', 'BS', 'AS', 'DEO', 'CDLA'];
const places = {};   // Place rows per division, read from the Locations sheet as loaded
(() => { const v = T.ctx.SpreadsheetApp.openById('HR').getSheetByName('Locations').getDataRange().getValues(), h = v[0];
  v.slice(1).forEach(r => { if (r[h.indexOf('Level')] === 'Place') places[r[h.indexOf('Division')]] = (places[r[h.indexOf('Division')]] || 0) + 1; }); })();
const out = {}, add = (k, r, d) => { const t = out[k] = out[k] || { circles: new Set(), divisions: new Set(), ranges: 0, beats: 0 };
  t.circles.add(r[1]); t.divisions.add(r[2]); if (r[0] === 'ro') t.ranges++; if (r[0] === 'beat') t.beats++; CAD.forEach(c => t[c] = (t[c] || 0) + (r[6][c] || 0)); };
B.rows.filter(r => r[0] !== 'pl').forEach(r => { add('WB', r); add('C:' + r[1], r); add('D:' + r[2], r); });   // a place's staff are in its beat already
Object.keys(out).forEach(k => { const t = out[k], divs = [...t.divisions]; t.places = divs.reduce((a, d) => a + (places[d] || 0), 0); t.circles = t.circles.size; t.divisions = divs.length;
  out[k] = ['circles', 'divisions', 'ranges', 'beats', 'places'].concat(CAD).map(x => t[x] || 0); });
fs.writeFileSync(process.argv[3], '// AranyaHR — the numbers the loading checklist starts from when this browser has none saved (made from the lists of ' + new Date().toISOString().slice(0, 10) + ').\n'
  + '// [circles, divisions, ranges, beats, places, FR, DFR, FG, FV, CDL, BS, AS, DEO, CDLA] for West Bengal (WB), each circle (C:) and each division (D:). Counts only.\n'
  + 'window.HR_LOADING_DEFAULTS = ' + JSON.stringify(out) + ';\n');
console.log(Object.keys(out).length + ' places; WB = ' + out.WB.join(', '));
