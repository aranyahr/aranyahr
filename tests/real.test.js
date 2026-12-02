// Checks the real lists (private/import/, from scripts/make_import.py) with the real Apps Script files, before anything is loaded live:
// every division's home page, every cadre page, posting places, and a save in each cadre that must keep everything else.
// node tests/real.test.js        (nothing leaves this computer; the sheets are in memory)
const fs = require('fs'), path = require('path'), assert = require('assert');
const { load } = require('./mock.js'), real = require('./realseed.js');
if (!fs.existsSync(path.join(__dirname, '..', 'private', 'import', 'Locations.csv'))) { console.log('No private/import/: run scripts/make_import.py first.'); process.exit(0); }

const books = real.books();
const T = load(path.join(__dirname, '..', 'apps-script'), books, { SHEET_IDS: { OFF: 'OFF', FV: 'FV', CDL: 'CDL', ASDEO: 'ASDEO', HR: 'HR' },
  ACCOUNTS: { grv: { role: 'admin', name: 'Test admin', password: 'admin-pass-1' } } });
T.run('hrSetup()');
const ok = r => { if (!r.ok) throw new Error(r.error); return r.data; };
const adm = ok(T.post({ action: 'login', username: 'grv', password: 'admin-pass-1' })).token;
const lists = ok(T.post({ action: 'lists' })).circles;
const problems = [], note = (where, e) => problems.push(where + ': ' + (e.message || e));
const tally = { divisions: 0, people: 0, notMatched: 0, places: 0 };

// 1. every division: home page (all cadres, ranges matched), posting places, cadre pages
lists.forEach(c => c.divisions.forEach(d => {
  try {
    const h = ok(T.post({ action: 'home', token: adm, circle: c.circle, division: d }));
    tally.divisions++; tally.people += h.people.length; tally.notMatched += h.people.filter(p => p.range === 'Range not matched').length;
    const L = ok(T.post({ action: 'locations', token: adm, circle: c.circle, division: d, withStaff: true }));
    tally.places += L.rows.length;
    const fvName = h.own.fv, cdlName = h.own.cdl;
    ok(T.post({ action: 'fv.load', token: adm, circle: fvName.circle, division: fvName.division }));
    ok(T.post({ action: 'cdl.load', token: adm, division: cdlName.division }));
    ok(T.post({ action: 'off.division', token: adm, circle: h.own.off.circle, division: h.own.off.division }));
    // the Explorer: everyone counted once, beats only from the division's list or as written; one profile from each cadre list there
    const X = ok(T.post({ action: 'explore', token: adm, circle: c.circle, division: d }));
    if (X.people.length !== h.people.length) note(d, 'explore has ' + X.people.length + ' people, home ' + h.people.length);
    tally.beatsListed = (tally.beatsListed || 0) + X.people.filter(p => p[4] && X.ranges.some(r => r.name === p[3] && r.beats.includes(p[4]))).length;
    tally.beatsGiven = (tally.beatsGiven || 0) + X.people.filter(p => p[4]).length;
    ['off', 'fv', 'cdl'].forEach(m => { const p = X.people.find(q => q[7] === m); if (!p) return;
      const P = ok(T.post({ action: 'profile', token: adm, circle: c.circle, division: d, mod: m, id: p[8] }));
      if (P.name !== p[1] || !P.fields.length) note(d, 'profile ' + m + ' ' + p[8] + ' does not match'); });
  } catch (e) { note(d, e); }
}));
const ov = ok(T.post({ action: 'overview', token: adm }));
['off.meta', 'fv.meta', 'cdl.meta'].forEach(a => { try { ok(T.post({ action: a, token: adm })); } catch (e) { note(a, e); } });

// 2. a save in each cadre keeps every other value (HRMS ID, verification, the "as in the return" record)
function tab(book, name) { const v = books[book].getSheetByName(name).v; return { head: v[0], rows: v.slice(1) }; }
for (const [cadre, book, name] of [['CDL', 'CDL', 'DL-CDL'], ['BS', 'CDL', 'Ban Sahayak'], ['AS', 'ASDEO', 'Aranya Sathi'], ['DEO', 'ASDEO', 'DEO']]) {
  try {
    const t = tab(book, name), i = t.head.indexOf('HRMS ID'), row = t.rows.find(r => i < 0 || r[i]) || t.rows[0];
    if (!row) continue;
    const id = row[0], before = t.head.reduce((o, h, j) => (o[h] = row[j], o), {});
    const p = ok(T.post({ action: 'cdl.load', token: adm, division: before.Division })).rows.find(x => x.id === id);
    ok(T.post({ action: 'cdl.update', token: adm, id, base: p.updOn, ch: { remarks: (before.Remarks ? before.Remarks + '; ' : '') + 'checked' } }));
    const after = tab(book, name), r2 = after.rows.find(r => r[0] === id), now = after.head.reduce((o, h, j) => (o[h] = r2[j], o), {});
    ['HRMS ID', 'Name', 'Range (or Division HQ)', 'Beat', 'Place of work', 'Name of the place', 'Main duty', 'As in the return (do not edit)'].forEach(h => {
      if (h in before) assert.strictEqual(String(now[h]), String(before[h]), cadre + ' ' + h + ' changed on save');
    });
    assert(/checked$/.test(now.Remarks), cadre + ': the edit was not saved');
  } catch (e) { note('save ' + cadre, e); }
}
try {   // FV: save a whole division back with one edit
  const t = tab('FV', 'Volunteers'), c = t.head.indexOf('Circle'), d = t.head.indexOf('Division');
  const first = t.rows.find(r => r[t.head.indexOf('Verification')]), r0 = first.slice();   // a copy: a save rewrites the sheet's rows in place
  const L = ok(T.post({ action: 'fv.load', token: adm, circle: r0[c], division: r0[d] }));
  const ver0 = L.rows.filter(x => x.ver).length, hrms0 = L.rows.filter(x => x.hrms).length;
  const rows = L.rows.map((x, i) => Object.assign({}, x, { key: 'k' + i }, i === 0 ? { qual: x.qual === 'Graduate' ? 'Post Graduate' : 'Graduate' } : {}));
  ok(T.post({ action: 'fv.save', token: adm, circle: r0[c], division: r0[d], base: L.ver.n, rows }));
  const L2 = ok(T.post({ action: 'fv.load', token: adm, circle: r0[c], division: r0[d] }));
  const lost = L.rows.filter(x => x.ver && !(L2.rows.find(y => y.id === x.id) || {}).ver).map(x => x.name + ' (' + x.id + ', verified by ' + x.verBy + ')');
  assert(!lost.length, 'FV verification lost on save in ' + r0[d] + ': ' + lost.join('; '));
  assert.strictEqual(L2.rows.filter(x => x.hrms).length, hrms0, 'FV HRMS ID lost on save');
  assert.strictEqual(L2.rows.length, L.rows.length, 'FV rows lost on save');
} catch (e) { note('save FV', e); }

try {   // FR / DR / FG: verifying an officer marks them verified and keeps every other value; removed officers are not counted
  const t = tab('OFF', 'FR'), I = h => t.head.indexOf(h);
  const r0 = t.rows.find(r => r[I('Verification')] === 'Corrected' && r[I('Since when in this Range')] && r[I('Present Range / Office')] && r[I('District in which Range lies')]);
  const id = r0[I('Employee ID')], before = t.head.reduce((o, h, j) => (o[h] = r0[j], o), {});
  ok(T.post({ action: 'off.verify', token: adm, cadre: 'FR', id, circle: before.Circle, division: before.Division }));
  const r1 = tab('OFF', 'FR').rows.find(r => r[I('Employee ID')] === id), after = t.head.reduce((o, h, j) => (o[h] = r1[j], o), {});
  assert(/Verified/.test(after.Verification), 'FR: not verified: ' + after.Verification);
  ['Name', 'Present Range / Office', 'Home District', 'Date of Birth', 'Remarks'].forEach(h => assert.strictEqual(String(after[h]), String(before[h]), 'FR ' + h + ' changed on verify'));
  const removed = ['FR', 'DFR', 'FG-HFG'].reduce((n, tb) => n + tab('OFF', tb).rows.filter(r => String(r[tab('OFF', tb).head.indexOf('Verification')]).startsWith('Removed')).length, 0);
  const counted = ok(T.post({ action: 'overview', token: adm })).rows.reduce((n, r) => n + ['FR', 'DFR', 'FG'].reduce((m, c) => m + (r.c[c] ? r.c[c].total : 0), 0), 0);
  const all = ['FR', 'DFR', 'FG-HFG'].reduce((n, tb) => n + tab('OFF', tb).rows.filter(r => r[0]).length, 0);
  assert(counted <= all - removed, `officers counted ${counted}, but ${all} listed and ${removed} removed`);
} catch (e) { note('officers', e); }

// 2b. "-", "--", "---" are blank: a camp with "---" as its name cannot be verified until the name is filled
try {
  const t = tab('CDL', 'DL-CDL'), H = t.head, c = k => H.indexOf(k);
  const row = t.rows.find(r => r[c('Place of work')] === 'Camp' && !r[c('Name of the place')] && r[c('Range (or Division HQ)')] && r[c('Main duty')] && r[c('Monthly pay (Rs)')] !== '' && r[c('District')] && r[c('Engagement date')] && r[c('Main duty')] !== 'Others' && r[c('Status')] === 'Working' && !r[c('Problem')]);
  if (!row) note('dashes', 'no camp row without a name to try');
  else {
    const id = row[0], div = row[c('Division')], load = () => ok(T.post({ action: 'cdl.load', token: adm, division: div })).rows.find(x => x.id === id);
    let p = load();
    ok(T.post({ action: 'cdl.update', token: adm, id, base: p.updOn, ch: { placeName: '---' } }));
    p = load();
    if (p.placeName !== '') note('dashes', '"---" was saved as "' + p.placeName + '"');
    ok(T.post({ action: 'cdl.confirm', token: adm, ids: [id] }));
    if (load().ver) note('dashes', 'a camp without its name was verified');
    ok(T.post({ action: 'cdl.update', token: adm, id, base: load().updOn, ch: { placeName: 'Test Camp' } }));
    ok(T.post({ action: 'cdl.confirm', token: adm, ids: [id] }));
    if (!load().ver) note('dashes', 'not verified once the camp name was filled');
    tally.dashes = 'refused with "---", verified once filled';
  }
} catch (e) { note('dashes', e); }
// 2c. the All beats table is kept until something is saved: the second answer is the kept one, the same; after a save it is made again
try {
  let t = Date.now(); const b1 = ok(T.post({ action: 'beats', token: adm })), first = Date.now() - t;
  t = Date.now(); const b2 = ok(T.post({ action: 'beats', token: adm })), second = Date.now() - t;
  if (!b2.kept) note('beats', 'the second answer was not the kept one');
  if (JSON.stringify(b1.rows) !== JSON.stringify(b2.rows)) note('beats', 'the kept table differs');
  const L0 = ok(T.post({ action: 'locations', token: adm, division: 'Bankura (N)' })), any = L0.rows.find(r => r.level === 'Beat');
  ok(T.post({ action: 'locSave', token: adm, division: 'Bankura (N)', op: 'edit', row: { id: any.id, detail: 'checked' } }));
  const b3 = ok(T.post({ action: 'beats', token: adm }));
  if (!b3.stale) note('beats', 'after a save the last table should come at once, marked stale');
  const b4 = ok(T.post({ action: 'beats', token: adm, fresh: true }));
  if (b4.kept) note('beats', 'fresh: true still gave the kept table');
  const b5 = ok(T.post({ action: 'beats', token: adm }));
  if (!b5.kept || b5.stale) note('beats', 'the fresh table was not kept');
  tally.beatsKept = 'made in ' + first + ' ms, kept answer in ' + second + ' ms; after a save the last one at once, then a fresh one';
} catch (e) { note('beats kept', e); }

// 2d. the home page and the dashboard are kept between saves, and a save shows at once
try {
  const h1 = ok(T.post({ action: 'home', token: adm, division: 'Malda' })), h2 = ok(T.post({ action: 'home', token: adm, division: 'Malda' }));
  if (JSON.stringify(h1.people) !== JSON.stringify(h2.people)) note('kept', 'the kept home page differs');
  ok(T.post({ action: 'locSave', token: adm, division: 'Malda', op: 'add', row: { level: 'Range', range: 'Kept Test Range' } }));
  if (!ok(T.post({ action: 'home', token: adm, division: 'Malda' })).ranges.includes('Kept Test Range')) note('kept', 'a new range did not show on the home page after the save');
  const o1 = ok(T.post({ action: 'overview', token: adm })), o2 = ok(T.post({ action: 'overview', token: adm }));
  if (JSON.stringify(o1.rows) !== JSON.stringify(o2.rows)) note('kept', 'the kept dashboard differs');
} catch (e) { note('kept', e); }

// 2e. DL/CDL and DL/CDL (Agency) are two cadres in the portal: together the whole DL/CDL list
try {
  const t = tab('CDL', 'DL-CDL'), mi = t.head.indexOf('Mode of engagement'), si = t.head.indexOf('Status');
  const live = t.rows.filter(r => r[si] !== 'Removed'), agency = live.filter(r => r[mi] === 'Through agency').length;
  const ov = ok(T.post({ action: 'overview', token: adm })).rows, sum = k => ov.reduce((a, r) => a + (r.c[k] ? r.c[k].total : 0), 0);
  if (sum('CDL') + sum('CDLA') !== live.length) note('agency', 'DL/CDL ' + sum('CDL') + ' + agency ' + sum('CDLA') + ' is not the list\'s ' + live.length);
  if (sum('CDLA') !== agency) note('agency', 'DL/CDL (Agency) ' + sum('CDLA') + ', the list has ' + agency + ' through an agency');
  const h = ok(T.post({ action: 'home', token: adm, division: 'Darjeeling WL' }));
  if (!h.people.some(p => p.cadre === 'CDLA') || h.people.some(p => p.cadre === 'CDL' && /Agency/.test(p.desig))) note('agency', 'the home page does not show agency DL/CDL as their own cadre');
  tally.agency = 'DL/CDL ' + sum('CDL') + ' + DL/CDL (Agency) ' + sum('CDLA') + ' = ' + live.length;
} catch (e) { note('agency', e); }

// 3. posting places: add, rename, remove in one division
try {
  const d = 'S.T.R', s = (op, row) => ok(T.post({ action: 'locSave', token: adm, division: d, op, row }));
  let L = s('add', { level: 'Beat', range: 'Basirhat Range', beat: 'Test Beat' });
  L = s('add', { level: 'Place', range: 'Basirhat Range', beat: 'Test Beat', type: 'Protection camp', name: 'Test Camp' });
  const b = L.rows.find(r => r.beat === 'Test Beat' && r.level === 'Beat');
  L = s('edit', { id: b.id, range: b.range, beat: 'Test Beat 2' });
  assert(L.rows.some(r => r.name === 'Test Camp' && r.beat === 'Test Beat 2'), 'place did not follow its beat');
  s('remove', { id: L.rows.find(r => r.name === 'Test Camp').id }); s('remove', { id: b.id });
} catch (e) { note('posting places', e); }
// 3b. a range, beat or place with staff posted is never removed; a duplicate is joined (staff and places follow); "to check" is answered
try {
  const d = 'Bankura (N)', s = (op, row) => T.post({ action: 'locSave', token: adm, division: d, op, row, withStaff: true });
  let L = ok(T.post({ action: 'locations', token: adm, division: d, withStaff: true }));
  const busy = L.rows.find(r => r.level === 'Beat' && L.at[r.range + '|' + r.beat] > 0 && !L.rows.some(o => o.level === 'Place' && o.range === r.range && o.beat === r.beat));
  const r1 = s('remove', { id: busy.id });
  if (r1.ok || !/cannot be removed/.test(r1.error)) note('remove', 'a beat with ' + L.at[busy.range + '|' + busy.beat] + ' staff: ' + (r1.ok ? 'removed' : r1.error));
  const rg = L.rows.find(r => r.level === 'Range' && L.at[r.range + '|'] > 0);
  const r2 = s('remove', { id: rg.id }); if (r2.ok) note('remove', 'a range with staff could be removed');
  // "G.Ghati Beat" is a duplicate of Gangajalghati's HQ beat: its staff go with it
  const dup = L.rows.find(r => r.level === 'Beat' && r.beat === 'G.Ghati Beat'), into = L.rows.find(r => r.level === 'Beat' && r.range === dup.range && / HQ Beat$/.test(r.beat));
  const before = L.at[dup.range + '|' + dup.beat] + (L.at[into.range + '|' + into.beat] || 0);
  L = ok(s('merge', { id: dup.id, into: into.id }));
  if (L.rows.some(r => r.id === dup.id)) note('merge', 'the duplicate beat is still listed');
  if (!/G\.Ghati Beat/.test(L.rows.find(r => r.id === into.id).aliases)) note('merge', 'the old name is not kept as a spelling');
  if ((L.at[into.range + '|' + into.beat] || 0) !== before) note('merge', 'staff did not follow: ' + before + ' before, ' + L.at[into.range + '|' + into.beat] + ' after');
  // "Yes, it's a separate beat": the mark goes
  const chk = L.rows.find(r => r.level === 'Beat' && /please check/i.test(r.note));
  L = ok(s('ok', { id: chk.id }));
  if (/please check/i.test(L.rows.find(r => r.id === chk.id).note)) note('ok', 'still marked to check');
  tally.places2 = 'removal refused with staff; duplicate joined, ' + before + ' staff moved; "to check" answered';
} catch (e) { note('posting places 2', e); }

// 4. a new verification round (Round.gs, last: it changes everyone): earlier verification kept, everyone to be verified again
try {
  const done = o => o.rows.reduce((n, r) => n + ['FR', 'DFR', 'FG', 'FV', 'CDL', 'BS', 'AS', 'DEO'].reduce((m, c) => m + (r.c[c] ? r.c[c].done : 0), 0), 0);
  const before = done(ok(T.post({ action: 'overview', token: adm })));
  const cdlVer = books.CDL.getSheetByName('DL-CDL').v, vi = cdlVer[0].indexOf('Verification'), verRow = cdlVer.findIndex((r, i) => i && r[vi]);
  const out = T.run('hrNewRound()');
  const ovA = ok(T.post({ action: 'overview', token: adm })), after = done(ovA);
  if (after !== 0) note('round', after + ' still counted verified after the round started');
  // the dashboard: those verified earlier are counted apart ("early"), and the parts still add up to the total
  const sumOf = f => ovA.rows.reduce((n, r) => n + Object.keys(r.c).reduce((m, c) => m + (r.c[c][f] || 0), 0), 0);
  const early = sumOf('early');
  if (!early) note('round', 'no one counted as verified earlier');
  if (['done', 'early', 'mid', 'wait', 'todo'].reduce((a, f) => a + sumOf(f), 0) !== sumOf('total')) note('round', 'the counts no longer add up to the total');
  const hm = ok(T.post({ action: 'home', token: adm, division: ovA.rows.find(r => r.c.FR && r.c.FR.early).division }));
  if (!hm.people.some(p => p.early && p.cadre === 'FR')) note('round', 'home: no one marked as verified earlier');
  const off = books.OFF.getSheetByName('FR').v, h = off[0], e = h.indexOf('Earlier verification'), eo = h.indexOf('Earlier verified on'), eb = h.indexOf('Earlier verified by');
  const kept = off.slice(1).filter(r => r[e]).length;
  if (!kept || !off.slice(1).some(r => r[e] && r[eo] && r[eb])) note('round', 'FR: earlier verification not kept with on / by');
  if (off.slice(1).some(r => /^(Verified|Corrected)/.test(r[h.indexOf('Verification')]))) note('round', 'FR: still verified');
  const fv = books.FV.getSheetByName('Volunteers').v, fh = fv[0];
  if (!fv.slice(1).some(r => r[fh.indexOf('Earlier verification')] && r[fh.indexOf('Earlier verified by')])) note('round', 'FV: earlier verification not kept');
  if (verRow > 0) { const c = books.CDL.getSheetByName('DL-CDL').v, ch = c[0];
    if (c[verRow][ch.indexOf('Verification')] || !c[verRow][ch.indexOf('Earlier verification')]) note('round', 'DL/CDL: the verified worker did not move to earlier'); }
  // what the pages get: the earlier fields on a person
  const d0 = ok(T.post({ action: 'off.division', token: adm, circle: 'Wild Life North', division: 'Jaldapara WL' }));
  const o0 = d0.officers.find(o => o.data['Earlier verification']);
  if (!o0 || o0.status !== 'unverified') note('round', 'an officer verified earlier is not shown as to verify, with the earlier one');
  const r2 = (() => { try { T.run('hrNewRound()'); return 'ran'; } catch (e) { return e.message; } })();
  if (!/already been started/.test(r2)) note('round', 'a second run was not refused: ' + r2);
  // verifying again in the round: green, and the earlier one stays; a save keeps it too
  const fvH = fv[0], fr = fv.find((r, i) => i && r[fvH.indexOf('Earlier verification')]), fc = fr[fvH.indexOf('Circle')], fd = fr[fvH.indexOf('Division')];
  const F = ok(T.post({ action: 'fv.load', token: adm, circle: fc, division: fd }));
  const tgt = F.rows.find(x => x.verPrev);
  if (!tgt || tgt.ver) note('round', 'FV: the page does not get the earlier verification');
  const rows = F.rows.map((x, i) => Object.assign({}, x, { key: 'k' + i }, x.id === tgt.id ? { ver: 'Verified' } : {}));
  const sv = T.post({ action: 'fv.save', token: adm, circle: fc, division: fd, base: F.ver.n, rows });
  const F2 = ok(T.post({ action: 'fv.load', token: adm, circle: fc, division: fd })), t2 = F2.rows.find(x => x.id === tgt.id);
  if (sv.ok && (!t2.ver || !t2.verPrev)) note('round', 'FV: verified again, but ' + (!t2.ver ? 'not verified' : 'the earlier one was lost'));
  if (F2.rows.filter(x => x.verPrev).length !== F.rows.filter(x => x.verPrev).length) note('round', 'FV: a save lost earlier verifications');
  tally.round = before + ' verified before → ' + after + ' after, ' + early + ' verified earlier only; FR kept ' + kept + ' earlier verifications with on / by';
} catch (e) { note('round', e); }

console.log('Loaded: ' + real.loaded().join(', '));
console.log('Explorer: beats given ' + tally.beatsGiven + ', in the division\'s list ' + tally.beatsListed + ' (' + Math.round(100 * tally.beatsListed / tally.beatsGiven) + '%)');
console.log('Agency: ' + (tally.agency || 'not tried'));
console.log('December round: ' + (tally.round || 'not tried'));
console.log('All beats: ' + (tally.beatsKept || 'not tried'));
console.log('Posting places: ' + (tally.places2 || 'not tried'));
console.log('Blank written as dashes: ' + (tally.dashes || 'not tried'));
console.log('Divisions opened: ' + tally.divisions + ' of ' + lists.reduce((a, c) => a + c.divisions.length, 0) + ' · people: ' + tally.people
  + ' · range not matched: ' + tally.notMatched + ' (' + Math.round(tally.notMatched * 100 / Math.max(1, tally.people)) + '%) · posting places rows: ' + tally.places
  + ' · overview rows: ' + ov.rows.length);
if (problems.length) { console.log('PROBLEMS (' + problems.length + '):\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('All real-data checks passed.');
