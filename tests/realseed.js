// The sheets as they will be after loading private/import/ (scripts/make_import.py), for trying the real lists locally:
// node tests/devserver.js 8782 --real. Only the files that exist are loaded; every other tab starts empty.
// Real names: private/ stays on this computer, and nothing here is sent anywhere.
const fs = require('fs'), path = require('path');
const { Book } = require('./mock.js'), { OFF_H, CDL_H, OLD_U } = require('./seed.js');
const DIR = path.join(__dirname, '..', 'private', 'import');

function parse(t) {   // CSV as Google Sheets reads it (quoted fields, "" inside quotes)
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const csv = (name, empty) => fs.existsSync(path.join(DIR, name)) ? parse(fs.readFileSync(path.join(DIR, name), 'utf8')) : [empty];
const loaded = () => fs.readdirSync(DIR).filter(f => f.endsWith('.csv'));

function books() {
  const lists = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'private', 'lists.json'), 'utf8')).circles;
  // every AranyaHR division, in each sheet's own spelling (FV and UPMC2 say "Circle HQ"; WL HQ is "Division HQ" in FV)
  const cdlLists = [['Circle', 'Division']], fvLists = [['Circle', 'Office', 'Division']], offLists = [['Circle', 'Office', 'Division', 'Districts', 'Deceased/Retired/Absconding etc', 'Verification']];
  lists.forEach(c => c.divisions.forEach(d => {
    cdlLists.push([c.circle, d]);
    const fv = d.endsWith(' Circle HQ') ? 'Circle HQ' : d === 'WL HQ Division' ? 'Division HQ' : d;
    fvLists.push([c.circle, '', fv]); offLists.push([c.circle, '', fv, '', '', '']);
  }));
  const asHead = CDL_H.filter(h => h !== 'As in the return (do not edit)');
  return {
    // FR / DR / FG: the UPMC2 sheet as exported (Officers *.csv), else empty tabs
    OFF: new Book('OFF', fs.existsSync(path.join(DIR, 'Officers FR.csv')) ? { FR: csv('Officers FR.csv'), DFR: csv('Officers DFR.csv'), 'FG-HFG': csv('Officers FG-HFG.csv'),
      'Change Log': csv('Officers Change Log.csv'), Lists: csv('Officers Lists.csv') } : { FR: [OFF_H], DFR: [OFF_H], 'FG-HFG': [OFF_H], 'Change Log': [['Change ID', 'Submission ID', 'Submitted On', 'Submitted By (email)', 'Submitter Name',
      'Submitter Designation', 'Submitter Mobile', 'Cadre', 'Type', 'Employee ID', 'Name', 'Circle', 'Division', 'Field', 'Old Value', 'New Value', 'Status', 'Reviewed On', 'Review Note']], Lists: offLists }),
    FV: new Book('FV', { Volunteers: csv('Volunteers.csv', ['Volunteer ID']), 'Change Log': csv('FV Change Log.csv', ['When']), Lists: fvLists }),
    CDL: new Book('CDL', { 'DL-CDL': csv('DL-CDL.csv', CDL_H), 'Ban Sahayak': csv('Ban Sahayak.csv', CDL_H),
      'Change Log': [['When', 'Username', 'By', 'Circle', 'Division', 'Cadre', 'ID', 'Person', 'Action', 'Field', 'Old value', 'New value']],
      Certificates: [['Division', 'Cadre', 'Certified by', 'Designation', 'On', 'Entered by']], Lists: cdlLists, Users: [OLD_U] }),
    // DEO has no new return: the DEO list made earlier (private/DEO_import.csv, no heading row), as it is in the live sheet
    ASDEO: new Book('ASDEO', { 'Aranya Sathi': csv('Aranya Sathi.csv', asHead),
      DEO: [asHead].concat(fs.existsSync(path.join(DIR, '..', 'DEO_import.csv')) ? parse(fs.readFileSync(path.join(DIR, '..', 'DEO_import.csv'), 'utf8')) : []) }),
    HR: new Book('HR', fs.existsSync(path.join(DIR, 'Locations.csv')) ? { Locations: csv('Locations.csv') } : {}),
  };
}
module.exports = { books, loaded };
