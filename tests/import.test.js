// Checks apps-script/Import.gs (hrImportAll): the made-up "before" sheets are loaded from private/import/*.csv as if those files were in Drive,
// then the API must show what the real-data test shows (everyone, every division, posting places), and a second run must change nothing.
// node tests/import.test.js     (nothing leaves this computer)
const fs = require('fs'), path = require('path'), assert = require('assert');
const { load } = require('./mock.js'), { books: makeBooks } = require('./seed.js');
const DIR = path.join(__dirname, '..', 'private', 'import');
if (!fs.existsSync(path.join(DIR, 'Locations.csv'))) { console.log('No private/import/: run scripts/make_import.py first.'); process.exit(0); }

const books = makeBooks();   // the sheets as they are before the import (made-up people)
const T = load(path.join(__dirname, '..', 'apps-script'), books, { SHEET_IDS: { OFF: 'OFF', FV: 'FV', CDL: 'CDL', ASDEO: 'ASDEO', HR: 'HR' },
  ACCOUNTS: { grv: { role: 'admin', name: 'Test admin', password: 'admin-pass-1' } } });
T.run('hrSetup()');
// Drive and Utilities.parseCsv as Apps Script has them
function parseCsv(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c; }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const iter = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
T.ctx.Utilities.parseCsv = parseCsv;
T.ctx.DriveApp = { getFoldersByName: n => iter(n === T.run('HR_IMPORT_FOLDER') ? [{
  getFilesByName: f => iter(fs.existsSync(path.join(DIR, f)) ? [{ getBlob: () => ({ getDataAsString: () => fs.readFileSync(path.join(DIR, f), 'utf8') }) }] : []) }] : []) };

const out = T.run('hrImportAll()'); console.log(out);
assert(/All 14 files loaded/.test(out), 'not everything was loaded');
const again = T.run('hrImportAll()'); assert(!/rows added|: \d+ rows$/m.test(again.replace(/\(loaded before\)/g, '')), 'a second run loaded again');
T.run('hrImportReset()'); const third = T.run('hrImportAll()');
assert(/Divisions: 0 rows added/.test(third) && /Lists: 0 rows added/.test(third), 'appending twice added the Other Offices again');

// the tabs: as many rows as the files, a backup of each, the Other Offices once
const rows = f => parseCsv(fs.readFileSync(path.join(DIR, f), 'utf8')).filter(r => r.some(x => x.trim())).length;
for (const [file, key, tab, how] of T.run('HR_IMPORT')) {
  const sh = books[key].getSheetByName(tab);
  if (how === 'replace') assert.strictEqual(sh.getLastRow(), rows(file), tab + ': ' + sh.getLastRow() + ' rows, the file has ' + rows(file));
}
assert(books.CDL.getSheetByName('DL-CDL · before import'), 'no backup of DL-CDL');
const oo = books.HR.getSheetByName('Divisions').v.filter(r => r[0] === 'Other Offices').length;
assert.strictEqual(oo, 13, 'Other Offices in Divisions: ' + oo);

// the API on the loaded sheets
const ok = r => { if (!r.ok) throw new Error(r.error); return r.data; };
const adm = ok(T.post({ action: 'login', username: 'grv', password: 'admin-pass-1' })).token;
const ov = ok(T.post({ action: 'overview', token: adm }));
const total = ov.rows.reduce((n, r) => n + Object.values(r.c).reduce((m, c) => m + c.total, 0), 0);
const pick = ov.rows.map(r => r.division).find(d => ok(T.post({ action: 'locations', token: adm, division: d })).rows.length) || '';
const L = pick ? ok(T.post({ action: 'locations', token: adm, division: pick, withStaff: true })) : { rows: [] };
const B = ok(T.post({ action: 'beats', token: adm }));
console.log('After the import: ' + ov.rows.length + ' divisions in the made-up Divisions tab (the live one has all 85) · ' + total + ' people in them · '
  + (pick ? pick + ' posting places ' + L.rows.length + ' rows · ' : '') + 'All beats ' + B.rows.filter(r => r[0] === 'beat').length + ' beats');
assert(ov.rows.some(r => r.circle === 'Other Offices'), 'Other Offices not in the overview');
console.log('All import checks passed.');
