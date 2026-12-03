/**
 * AranyaHR — one-click load of the lists rebuilt from the November 2026 returns (scripts/make_import.py → private/import/*.csv).
 *
 * The CSV files are in Drive, in the AranyaHR folder: "Import 2026-11-29 (from the Nov 2026 returns)".
 * In the Apps Script editor choose hrImportAll and press Run (the first time Google asks to allow reading Drive).
 *   - Each tab is first copied to "<tab> · before import" in the same sheet (once), so nothing is lost.
 *   - "replace" tabs are cleared and written as plain text (no dates or numbers made up by Sheets).
 *   - "append" tabs get only the rows they do not have yet (the Other Offices circle).
 *   - If Google's 6-minute limit stops it, press Run again: it carries on from the next file.
 *   - At the end it runs hrSetup (fresh caches) and writes what it did to the log (View → Logs / Execution log).
 * Run it once. To load again from the start, run hrImportReset first.
 */
const HR_IMPORT_FOLDER = 'Import 2026-11-29 (from the Nov 2026 returns)';
const HR_IMPORT = [   // [file, sheet (SHEET_IDS key), tab, how]
  ['Other Offices - Divisions tab.csv', 'HR', 'Divisions', 'append'],
  ['Other Offices - CDL+BS Lists tab.csv', 'CDL', 'Lists', 'append'],
  ['Other Offices - FV Lists tab.csv', 'FV', 'Lists', 'append'],
  ['Locations.csv', 'HR', 'Locations', 'replace'],
  ['Officers FR.csv', 'OFF', 'FR', 'replace'],
  ['Officers DFR.csv', 'OFF', 'DFR', 'replace'],
  ['Officers FG-HFG.csv', 'OFF', 'FG-HFG', 'replace'],
  ['Officers Change Log.csv', 'OFF', 'Change Log', 'replace'],
  ['Officers Lists.csv', 'OFF', 'Lists', 'replace'],
  ['Volunteers.csv', 'FV', 'Volunteers', 'replace'],
  ['FV Change Log.csv', 'FV', 'Change Log', 'replace'],
  ['Aranya Sathi.csv', 'ASDEO', 'Aranya Sathi', 'replace'],
  ['Ban Sahayak.csv', 'CDL', 'Ban Sahayak', 'replace'],
  ['DL-CDL.csv', 'CDL', 'DL-CDL', 'replace'],
];
const HR_IMPORT_KEY = 'hrImportDone';

function hrImportAll() {
  const started = Date.now(), props = PropertiesService.getScriptProperties(), log = [];
  const done = JSON.parse(props.getProperty(HR_IMPORT_KEY) || '{}');
  const folders = DriveApp.getFoldersByName(HR_IMPORT_FOLDER);
  if (!folders.hasNext()) throw new Error('No Drive folder named "' + HR_IMPORT_FOLDER + '".');
  const folder = folders.next(), books = {};
  const book = k => books[k] || (books[k] = SpreadsheetApp.openById(sheetId_(k)));
  for (const [file, key, tab, how] of HR_IMPORT) {
    if (done[file]) { log.push('✓ ' + file + ' (loaded before)'); continue; }
    if (Date.now() - started > 4.5 * 60 * 1000) { log.push('… stopped before Google’s time limit: press Run again to load the rest.'); break; }
    const files = folder.getFilesByName(file);
    if (!files.hasNext()) { log.push('✗ ' + file + ': not in the folder'); continue; }
    const rows = Utilities.parseCsv(files.next().getBlob().getDataAsString('UTF-8')).filter(r => r.some(x => String(x).trim() !== ''));
    if (!rows.length) { log.push('✗ ' + file + ': empty'); continue; }
    const ss = book(key), sh = ss.getSheetByName(tab) || ss.insertSheet(tab);
    hrImportBackup_(ss, sh);
    const n = how === 'append' ? hrImportAppend_(sh, rows) : hrImportReplace_(sh, rows);
    done[file] = n; props.setProperty(HR_IMPORT_KEY, JSON.stringify(done));
    log.push('✓ ' + file + ' → ' + ss.getName() + ' › ' + tab + ': ' + n + (how === 'append' ? ' rows added' : ' rows'));
  }
  if (HR_IMPORT.every(x => done[x[0]])) {
    hrSetup();   // fresh caches and any missing tabs
    log.push('All ' + HR_IMPORT.length + ' files loaded; hrSetup has run. Now deploy a new version (Deploy → Manage deployments → ✎ → New version).');
  }
  Logger.log(log.join('\n'));
  return log.join('\n');
}
/** To load everything again from the start (the "before import" copies are kept). */
function hrImportReset() { PropertiesService.getScriptProperties().deleteProperty(HR_IMPORT_KEY); Logger.log('Ready to load again.'); }

function hrImportBackup_(ss, sh) {
  const name = (sh.getName() + ' · before import').slice(0, 99);
  if (ss.getSheetByName(name) || sh.getLastRow() === 0) return;
  sh.copyTo(ss).setName(name);
}
function hrImportFit_(sh, nr, nc) {
  if (sh.getMaxRows() < nr) sh.insertRowsAfter(sh.getMaxRows(), nr - sh.getMaxRows());
  if (sh.getMaxColumns() < nc) sh.insertColumnsAfter(sh.getMaxColumns(), nc - sh.getMaxColumns());
}
function hrImportReplace_(sh, rows) {
  const nc = Math.max(...rows.map(r => r.length)), data = rows.map(r => r.concat(Array(nc - r.length).fill('')));
  sh.clearContents();
  hrImportFit_(sh, data.length, nc);
  sh.getRange(1, 1, data.length, nc).setNumberFormat('@').setValues(data);
  sh.setFrozenRows(1);
  if (sh.getName() === 'Volunteers') hrFvChanged_();   // the FV list's cached copy is old now
  return data.length - 1;
}
// adds the rows whose Circle + Division (or, without those columns, the whole row) the tab does not have yet, column by column heading
function hrImportAppend_(sh, rows) {
  const head = rows[0].map(h => String(h).trim()), body = rows.slice(1);
  let have = sh.getLastRow() ? sh.getDataRange().getValues() : [];
  if (!have.length) { hrImportFit_(sh, 1, head.length); sh.getRange(1, 1, 1, head.length).setValues([head]); have = [head]; }
  const th = have[0].map(h => String(h).trim()), ci = th.indexOf('Circle'), di = th.indexOf('Division');
  const keyOf = r => ci >= 0 && di >= 0 ? String(r[ci]).trim() + '|' + String(r[di]).trim() : r.map(x => String(x).trim()).join('|');
  const seen = new Set(have.slice(1).map(keyOf));
  const add = body.map(r => th.map(h => { const j = head.indexOf(h); return j >= 0 ? r[j] : ''; })).filter(r => !seen.has(keyOf(r)));
  if (!add.length) return 0;
  const at = Math.max(have.length, sh.getLastRow()) + 1;
  hrImportFit_(sh, at - 1 + add.length, th.length);
  sh.getRange(at, 1, add.length, th.length).setNumberFormat('@').setValues(add);
  if (sh.getName() === 'Volunteers') hrFvChanged_();
  return add.length;
}
