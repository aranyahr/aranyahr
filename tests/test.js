// End-to-end checks of the AranyaHR API against made-up sheets.
const { load } = require('./mock.js'), assert = require('assert');
const { books: makeBooks, OFF_H } = require('./seed.js');
const books = makeBooks();
const T = load(process.argv[2] || __dirname + '/../apps-script', books, { SHEET_IDS: { OFF: 'OFF', FV: 'FV', CDL: 'CDL', ASDEO: 'ASDEO', HR: 'HR' }, ACCOUNTS: { grv: { role: 'admin', name: 'PMC admin', password: 'admin-pass-1' }, adm2: { role: 'admin', name: 'Second admin', password: 'admin-pass-2' } } });
// an old CDL+BS user, with the old 500-round hash
const oldHash = T.run("oldHash_('salt1', 'oldpassword')");
books.CDL.getSheetByName('Users').v.push(['old@x.in', 'Hill', 'Kurseong', 'Old User', 'RO', '9876543210', 'Active', '01-10-2026', '', 'salt1', oldHash]);
const ok = r => { if (!r.ok) throw new Error(r.error); return r.data; };
const bad = (r, re) => { assert(!r.ok, 'expected an error'); assert(re.test(r.error), r.error); };

T.run('hrSetup()');
const divs = books.HR.getSheetByName('Divisions').v; console.log('Divisions:', JSON.stringify(divs.slice(1)));
assert.deepStrictEqual(divs[1], ['Hill', 'Kurseong', 'Hill | Kurseong Dn.', 'Hill | Kurseong Dn.', 'Hill | Kurseong']);
console.log('Ranges:', JSON.stringify(books.HR.getSheetByName('Ranges').v.slice(1)));
assert(books.ASDEO.getSheetByName('Aranya Sathi') && books.ASDEO.getSheetByName('DEO'), 'AS+DEO tabs');

// moved CDL user signs in with the old password; the password is kept as text after that
const s0 = ok(T.post({ action: 'login', username: 'old@x.in', password: 'oldpassword' }));
const urow = books.HR.getSheetByName('Users').v.find(r => r[0] === 'old@x.in'), H = books.HR.getSheetByName('Users').v[0];
assert.strictEqual(urow[H.indexOf('Password')], 'oldpassword'); assert.strictEqual(urow[H.indexOf('Old hash')], '');
ok(T.post({ action: 'login', username: 'old@x.in', password: 'oldpassword' }));

// sign-up: every new account waits for approval; Kurseong already has old@x.in, so that one is told it is the second user
const base = { name: 'New Person', desig: 'DFO', phone: '9876500000', password: 'password12' };
assert.strictEqual(ok(T.post({ action: 'divisionUsers', division: 'Kurseong' })).count, 1);
const sec = ok(T.post(Object.assign({ action: 'signup', email: 'two@x.in', level: 'Division', circle: 'Hill', division: 'Kurseong' }, base)));
assert(sec.pending && sec.second && /You are the 2nd user of Kurseong/.test(sec.message), JSON.stringify(sec));
assert.strictEqual(sec.nth, 2);
assert.strictEqual(ok(T.post({ action: 'divisionUsers', division: 'Kurseong' })).count, 2);
{ // the sign-up form lists who has signed up: names and status, email partly hidden, no mobile numbers
  const us = ok(T.post({ action: 'divisionUsers' })).users, two = us.find(u => u.email === 'tw•••@x.in');
  assert(two && two.division === 'Kurseong' && two.status === 'pending' && two.nth === 2 && two.name === 'New Person', JSON.stringify(us));
  assert(us.every(u => !('phone' in u) && !('password' in u) && u.email.indexOf('•••') > 0), 'no phones, passwords or whole emails');
}
const third = ok(T.post(Object.assign({ action: 'signup', email: 'three@x.in', level: 'Division', circle: 'Hill', division: 'Kurseong' }, base)));
assert(third.nth === 3 && /3rd user of Kurseong/.test(third.message), JSON.stringify(third));
bad(T.post({ action: 'login', username: 'two@x.in', password: 'password12' }), /waiting for the admin/);
const first = ok(T.post(Object.assign({ action: 'signup', email: 'dj@x.in', level: 'Division', circle: 'Hill', division: 'Darjeeling' }, base)));
assert(first.pending && !first.second && !first.token && first.nth === 1 && !/user of/.test(first.message), 'first user of a division waits too');
bad(T.post({ action: 'login', username: 'dj@x.in', password: 'password12' }), /waiting for the admin/);
const circ = ok(T.post(Object.assign({ action: 'signup', email: 'ccf@x.in', level: 'Circle', circle: 'Hill' }, base)));
assert(circ.pending && !circ.second);
ok(T.post(Object.assign({ action: 'signup', email: 'state@x.in', level: 'State' }, base)));

// admin approves the circle user
const adm = ok(T.post({ action: 'login', username: 'grv', password: 'admin-pass-1' })).token;
bad(T.post({ action: 'login', username: 'grv', password: 'nope' }), /Wrong/);
const ov0 = ok(T.post({ action: 'overview', token: adm })); assert.strictEqual(ov0.pendingUsers, 5); assert.strictEqual(ov0.pendingExtra, 2);
{ const us = ok(T.post({ action: 'users', token: adm })).rows, by = e => us.find(r => r.email === e);
  assert.strictEqual(by('old@x.in').nth, 1); assert.strictEqual(by('two@x.in').nth, 2); assert.strictEqual(by('three@x.in').nth, 3);
  assert.deepStrictEqual(by('three@x.in').before.map(b => b.status), [by('old@x.in').status, 'Pending approval']);
  assert.strictEqual(by('dj@x.in').nth, 1); assert(!by('ccf@x.in').nth, 'circle accounts get no number');
  // rejecting the 2nd moves the 3rd up
  ok(T.post({ action: 'userDecide', token: adm, email: 'three@x.in', approve: false }));
  assert.strictEqual(ok(T.post({ action: 'users', token: adm })).rows.find(r => r.email === 'two@x.in').nth, 2);
  assert(!ok(T.post({ action: 'users', token: adm })).rows.find(r => r.email === 'three@x.in').nth, 'a rejected account gets no number'); }
const us = ok(T.post({ action: 'users', token: adm })); assert(us.rows.find(r => r.email === 'two@x.in').password === 'password12');
ok(T.post({ action: 'userDecide', token: adm, email: 'ccf@x.in', approve: true }));
assert.strictEqual(T.mail.length, 0, 'the app sends no e-mail');
const ccf = ok(T.post({ action: 'login', username: 'ccf@x.in', password: 'password12' })).token;
ok(T.post({ action: 'userDecide', token: adm, email: 'dj@x.in', approve: true }));
const djTok = ok(T.post({ action: 'login', username: 'dj@x.in', password: 'password12' })).token;

// division user: home shows all cadres of their own division, ranges matched
const ku = s0.token;
const h = ok(T.post({ action: 'home', token: ku, division: 'Darjeeling' }));   // asks for another division: gets their own
assert.strictEqual(h.division, 'Kurseong');
console.log('Home Kurseong:', h.people.map(p => p.cadre + ':' + p.name + '@' + p.range).join(', '));
assert.deepStrictEqual(h.people.map(p => p.cadre).sort(), ['CDL', 'DFR', 'FG', 'FR']);
const fr1 = h.people.find(p => p.id === 'FR1'), d1 = h.people.find(p => p.id === 'D1'), c1 = h.people.find(p => p.id === 'C1');
assert.strictEqual(fr1.range, d1.range, 'Sukna Range and Sukna are one range'); assert.strictEqual(c1.range, fr1.range, 'Sukna R. too');
assert.strictEqual(h.people.find(p => p.id === 'G1').range, 'Div HQ');

// officers: own division verified; another division refused even when asked by ID
const od = ok(T.post({ action: 'off.division', token: ku, circle: 'Hill', division: 'Darjeeling' }));
assert.deepStrictEqual(od.officers.map(o => o.id).sort(), ['D1', 'FR1', 'G1']);
ok(T.post({ action: 'off.verify', token: ku, cadre: 'FR', id: 'FR1' }));
assert.strictEqual(books.OFF.getSheetByName('FR').v[1][OFF_H.indexOf('Verification')], 'Verified - All correct');
bad(T.post({ action: 'off.verify', token: ku, cadre: 'FR', id: 'FR2' }), /only Kurseong/);
const op = books.OFF.getSheetByName('Change Log').v.find(r => r[9] === 'FR1'); assert.strictEqual(op[4], 'Old User'); assert.strictEqual(op[5], 'RO');
bad(T.post({ action: 'off.adminData', token: ku, cadre: 'FR' }), /administrators/);
assert.strictEqual(typeof ok(T.post({ action: 'off.adminSummary', token: adm })).pending, 'number');
assert(Array.isArray(ok(T.post({ action: 'off.adminChanges', token: adm })))); 

// FV: saves into Kurseong's FV name
const fvm = ok(T.post({ action: 'fv.meta', token: ku }));
const fvs = ok(T.post({ action: 'fv.save', token: ku, circle: 'Northern', division: 'Jalpaiguri', base: 0, rows: [{ key: 'k1', name: 'Gopal Lama', placeType: 'Range', placeName: 'Sukna', placeSub: 'Range HQ' }] }));
assert.strictEqual(fvs.changes > 0, true);
assert.strictEqual(books.FV.getSheetByName('Volunteers').v[1][2], 'Kurseong Dn.', 'saved to own division (FV spelling)');

// CDL module: AS and DEO added straight away; a new DL waits; confirm and certify
const asId = 'AS-0000ABCD', deoId = 'DEO-0000ABCD';
const per = (id, cadre) => ({ id, cadre, name: 'Hari ' + cadre, mode: 'Agency', agency: 'X', date: '2024', district: 'Darjeeling', range: 'Sukna', place: 'Office', duty: 'Driver', pay: 9000 });
assert.strictEqual(ok(T.post({ action: 'cdl.add', token: ku, person: per(asId, 'AS') })).rows[0].state, 'active');
ok(T.post({ action: 'cdl.add', token: ku, person: per(deoId, 'DEO') }));
assert.strictEqual(ok(T.post({ action: 'cdl.add', token: ku, person: per('NEW-0000ABCD', 'CDL') })).rows[0].state, 'add-pending');
assert.strictEqual(books.ASDEO.getSheetByName('Aranya Sathi').v[1][0], asId); assert.strictEqual(books.ASDEO.getSheetByName('DEO').v[1][2], 'Kurseong');
const cl = ok(T.post({ action: 'cdl.load', token: ku, division: 'Darjeeling' }));
assert.strictEqual(cl.division, 'Kurseong'); assert.deepStrictEqual(cl.rows.map(r => r.cadre).sort(), ['AS', 'CDL', 'CDL', 'DEO']);
const cf = ok(T.post({ action: 'cdl.confirm', token: ku, ids: [asId] })); assert.strictEqual(cf.done, 1);
ok(T.post({ action: 'cdl.certify', token: ku, division: 'x', cadre: 'AS', name: 'DFO', desig: 'DFO Kurseong' }));
bad(T.post({ action: 'cdl.update', token: ku, id: asId, ch: { remarks: 'x' } }), /certified/);
const cm = ok(T.post({ action: 'cdl.meta', token: adm })); const km = cm.divisions.find(d => d.division === 'Kurseong');
assert.strictEqual(km.AS.confirmed, 1); assert.strictEqual(km.DEO.all, 1); assert.strictEqual(cm.userCounts.Kurseong, 1);
assert.strictEqual(ok(T.post({ action: 'cdl.pending', token: adm })).rows.length, 1);
// the pending list comes from the cache and follows each change: a removal request appears, a decision takes it away; the overview counts it too
{
  const cdlId = cl.rows.find(r => r.cadre === 'CDL' && r.state === 'active').id;
  ok(T.post({ action: 'cdl.notWorking', token: ku, id: cdlId, reason: 'Left the job' }));
  const pd = ok(T.post({ action: 'cdl.pending', token: adm })).rows;
  assert.strictEqual(pd.length, 2); assert(pd.some(r => r.id === cdlId && r.state === 'remove-pending'), 'the removal request is listed');
  const kov = ok(T.post({ action: 'overview', token: adm })).rows.find(r => r.division === 'Kurseong');
  assert.strictEqual(['CDL', 'CDLA', 'BS', 'AS', 'DEO'].reduce((a, k) => a + ((kov.c[k] && kov.c[k].appr) || 0), 0), 2, 'the overview counts what waits');
  ok(T.post({ action: 'cdl.decide', token: adm, id: cdlId, approve: false }));
  assert.strictEqual(ok(T.post({ action: 'cdl.pending', token: adm })).rows.length, 1, 'gone once decided');
}
const log = ok(T.post({ action: 'cdl.log', token: adm })); assert(log.rows.some(r => r.cadre === 'AS'), 'AS in the log');

// circle user: reads inside the circle, cannot change anything, cannot see another circle
const hc = ok(T.post({ action: 'home', token: ccf, division: 'Darjeeling' })); assert.strictEqual(hc.division, 'Darjeeling');
bad(T.post({ action: 'home', token: ccf, division: 'Jalpaiguri' }), /Hill circle only/);
bad(T.post({ action: 'off.verify', token: ccf, cadre: 'FR', id: 'FR2', circle: 'Hill', division: 'Darjeeling' }), /only view/);
bad(T.post({ action: 'off.division', token: ccf, circle: 'Northern', division: 'Jalpaiguri' }), /Hill circle only/);
const ovc = ok(T.post({ action: 'overview', token: ccf })); assert(ovc.rows.every(r => r.circle === 'Hill'));

// overview and ranges for admins
const ov = ok(T.post({ action: 'overview', token: adm })); const ko = ov.rows.find(r => r.division === 'Kurseong').c;
console.log('Overview Kurseong:', JSON.stringify(ko));
assert.strictEqual(ko.FR.done, 1); assert.strictEqual(ko.FV.total, 1); assert.strictEqual(ko.AS.done, 1);
['FR', 'DFR', 'FG', 'FV', 'CDL', 'AS', 'DEO'].forEach(k => { const x = ko[k]; assert.strictEqual(x.done + x.mid + x.wait + x.todo, x.total, k + ' adds up'); });
assert.strictEqual(ko.CDL.appr, 1, 'the new DL waits for the admin'); assert(ko.FR.last, 'FR has a last save');
assert.strictEqual(ov.rows.find(r => r.division === 'Kurseong').users, 1);
books.HR.getSheetByName('Ranges').v.push(['Hill', 'Kurseong', 'Bagdogra', '']); T.run("CacheService.getScriptCache().remove('hr:ranges')");
ok(T.post({ action: 'off.submit', token: ku, cadre: 'DFR', id: 'D1', changes: [{ field: 'Present Range / Office', value: 'Bagdogra Rng' }] }));
const rg = ok(T.post({ action: 'ranges', token: adm, division: 'Kurseong' })); console.log('Ranges Kurseong:', JSON.stringify(rg));
ok(T.post({ action: 'rangeAlias', token: adm, division: 'Kurseong', range: 'Bagdogra', value: 'Bagdogra R' }));

// no e-mail: no codes, no verify links; the admin sets a forgotten password, which also lifts a lock-out
bad(T.post({ action: 'forgotStart', email: 'dj@x.in' }), /sign in|Unknown/i);
bad(T.post({ action: 'sendVerify', token: adm, email: 'dj@x.in' }), /Unknown action/);
assert(!ok(T.post({ action: 'lists' })).emailCode);
for (let i = 0; i < 5; i++) T.post({ action: 'login', username: 'dj@x.in', password: 'wrong-pass' });
bad(T.post({ action: 'login', username: 'dj@x.in', password: 'password12' }), /Too many wrong attempts.*admin/);
ok(T.post({ action: 'userPassword', token: adm, email: 'dj@x.in', password: 'newpass123' }));
assert(ok(T.post({ action: 'login', username: 'dj@x.in', password: 'newpass123' })).token, 'signs in with the password the admin set');
ok(T.post({ action: 'userStatus', token: adm, email: 'dj@x.in', active: false }));
bad(T.post({ action: 'home', token: djTok }), /disabled/);
// superadmin: only grv creates users, and they work at once
const nu = { email: 'made@x.in', level: 'Division', circle: 'Hill', division: 'Darjeeling', name: 'Made By Grv', desig: 'Clerk', phone: '9876522222', password: 'madepass1' };
const adm2 = ok(T.post({ action: 'login', username: 'adm2', password: 'admin-pass-2' }));
// passwords: only the superadmin sees them; an admin sees that one is set, and can set a new one
{
  const ua = ok(T.post({ action: 'users', token: adm2.token })).rows.find(r => r.email === 'two@x.in');
  assert(ua && !('password' in ua) && ua.hasPassword, 'an admin does not get passwords');
  assert.strictEqual(ok(T.post({ action: 'users', token: adm })).rows.find(r => r.email === 'two@x.in').password, 'password12', 'the superadmin does');
  const after = ok(T.post({ action: 'userPassword', token: adm2.token, email: 'two@x.in', password: 'resetpass9' })).rows.find(r => r.email === 'two@x.in');
  assert(!('password' in after), 'not even in the reply to a reset');
}
assert(!adm2.user.isSuper && ok(T.post({ action: 'login', username: 'grv', password: 'admin-pass-1' })).user.isSuper, 'only grv is superadmin');
bad(T.post(Object.assign({ action: 'userCreate', token: adm2.token }, nu)), /Only the superadmin/);
bad(T.post(Object.assign({ action: 'userCreate', token: ccf }, nu)), /administrators/);
const made = ok(T.post(Object.assign({ action: 'userCreate', token: adm }, nu))).rows.find(r => r.email === 'made@x.in');
assert.strictEqual(made.status, 'Active'); assert(/created the account/.test(made.approvedBy));
assert(ok(T.post({ action: 'login', username: 'made@x.in', password: 'madepass1' })).token, 'made user signs in at once');
bad(T.post(Object.assign({ action: 'userCreate', token: adm }, nu)), /already has an account/);
bad(T.post(Object.assign({ action: 'userCreate', token: adm }, nu, { email: 'x2@x.in', phone: '12' })), /mobile/);
// admins made by the superadmin on the Users page
const na = { email: 'newadmin@x.in', level: 'Admin', name: 'New Admin', desig: 'ACF', phone: '9876544444', password: 'adminpass9' };
bad(T.post(Object.assign({ action: 'userCreate', token: adm2.token }, na)), /Only the superadmin/);
assert.strictEqual(ok(T.post(Object.assign({ action: 'userCreate', token: adm }, na))).rows.find(r => r.email === 'newadmin@x.in').level, 'Admin');
const nat = ok(T.post({ action: 'login', username: 'newadmin@x.in', password: 'adminpass9' }));
assert(nat.user.isAdmin && !nat.user.isSuper, 'a web admin is an admin, not superadmin');
assert(ok(T.post({ action: 'overview', token: nat.token })).rows.length > 1, 'sees every division');
ok(T.post({ action: 'userDecide', token: nat.token, email: 'state@x.in', approve: true }));   // approves users
bad(T.post({ action: 'userStatus', token: nat.token, email: 'newadmin@x.in', active: false }), /superadmin/);   // cannot touch admins
bad(T.post(Object.assign({ action: 'userCreate', token: nat.token }, nu, { email: 'z@x.in' })), /Only the superadmin/);
bad(T.post({ action: 'userRole', token: nat.token, email: 'made@x.in', admin: true }), /Only the superadmin/);
// make admin / remove admin: back to their own account, and signed out
const madeTok = ok(T.post({ action: 'login', username: 'made@x.in', password: 'madepass1' })).token;
assert.strictEqual(ok(T.post({ action: 'userRole', token: adm, email: 'made@x.in', admin: true })).rows.find(r => r.email === 'made@x.in').level, 'Admin');
bad(T.post({ action: 'home', token: madeTok }), /sign in again/);
assert(ok(T.post({ action: 'login', username: 'made@x.in', password: 'madepass1' })).user.isAdmin);
assert.strictEqual(ok(T.post({ action: 'userRole', token: adm, email: 'made@x.in', admin: false })).rows.find(r => r.email === 'made@x.in').level, 'Division');
assert(!ok(T.post({ action: 'login', username: 'made@x.in', password: 'madepass1' })).user.isAdmin);

// posting places (Locations.gs): before the tab has rows, ranges come from the Ranges tab; after, from Locations
const kt = ok(T.post({ action: 'login', username: 'old@x.in', password: 'oldpassword' })).token;   // Kurseong's division user
const L0 = ok(T.post({ action: 'locations', token: kt, withStaff: true }));
assert.strictEqual(L0.division, 'Kurseong'); assert(L0.canEdit && !L0.rows.length, 'empty list, own division, may edit');
const ls = (op, row, tok = kt) => T.post({ action: 'locSave', token: tok, op, row, withStaff: true });
let L = ok(ls('add', { level: 'Range', range: 'Sukna Range' }));
L = ok(ls('add', { level: 'Beat', range: 'Sukna Range', beat: 'Rohini' }));
L = ok(ls('add', { level: 'Place', range: 'Sukna Range', beat: 'Rohini', type: 'Protection tower', name: 'Rohini Tower' }));
L = ok(ls('add', { level: 'Place', type: 'Office', name: 'DFO Office' }));   // at the Division HQ
bad(ls('add', { level: 'Beat', range: 'Nowhere', beat: 'X' }), /range of the beat/);
bad(ls('add', { level: 'Range', range: 'sukna' }), /already in the list/);
bad(ls('remove', { id: L.rows.find(r => r.level === 'Range').id }), /First remove or move/);
// renaming the range carries its beat and place along and keeps the old name as a spelling
L = ok(ls('edit', { id: L.rows.find(r => r.level === 'Range').id, range: 'Sukna' }));
assert(L.rows.filter(r => r.range === 'Sukna').length === 4, JSON.stringify(L.rows));   // the range, its HQ beat, the beat, the tower
assert(L.rows.some(r => r.level === 'Beat' && r.beat === 'Sukna HQ Beat'), 'a new range gets its HQ beat: ' + JSON.stringify(L.rows.filter(r => r.level === 'Beat').map(r => r.range + '/' + r.beat)));
assert(/Sukna Range/.test(L.rows.find(r => r.level === 'Range').aliases));
// people's "Sukna R." matches Sukna as it is ("R." is ignored); a short form joins the range as a spelling
assert(!L.unmatched, 'a quick save does not read the staff lists');
const Ls = ok(T.post({ action: 'locations', token: kt, withStaff: true }));
assert(!Ls.unmatched.length && Ls.staff.Sukna >= 1, JSON.stringify([Ls.unmatched, Ls.staff]));
// a pasted list: all added in one go; one bad name and nothing is added
L = ok(T.post({ action: 'locSave', token: kt, op: 'addMany', rows: ['Camp A', 'Camp B', 'Camp C'].map(n => ({ level: 'Place', range: 'Sukna', beat: 'Rohini', type: 'Protection camp', name: n })) }));
assert.strictEqual(L.rows.filter(r => /^Camp [ABC]$/.test(r.name)).length, 3);
bad(T.post({ action: 'locSave', token: kt, op: 'addMany', rows: [{ level: 'Place', range: 'Sukna', name: 'Camp D' }, { level: 'Place', range: 'Sukna', name: 'Camp A', beat: 'Rohini' }] }), /already listed/);
assert(!ok(T.post({ action: 'locations', token: kt })).rows.some(r => r.name === 'Camp D'), 'nothing written when one row is wrong');
// written while filling in a person: what is listed already is skipped, the rest added (the FV page names the division "Kurseong Dn.")
L = ok(T.post({ action: 'locSave', token: kt, mod: 'fv', circle: 'Hill', division: 'Kurseong Dn.', op: 'addMany', skipExisting: true,
  rows: [{ level: 'Range', range: 'Sukna' }, { level: 'Range', range: 'Mirik' }, { level: 'Beat', range: 'Mirik', beat: 'Mirik Lake' }, { level: 'Place', range: 'Sukna', beat: 'Rohini', type: 'Protection camp', name: 'Camp A' }] }));
assert(L.rows.some(r => r.range === 'Mirik' && r.beat === 'Mirik Lake') && L.rows.filter(r => r.name === 'Camp A').length === 1 && L.rows.filter(r => r.level === 'Range' && r.range === 'Sukna').length === 1);
assert(ok(T.post({ action: 'home', token: kt })).people.filter(p => p.range === 'Sukna').length >= 1, 'Sukna R. counts as Sukna');
L = ok(ls('alias', { range: 'Sukna', value: 'SKN' }));
assert(/SKN/.test(L.rows.find(r => r.level === 'Range').aliases));
L = ok(ls('alias', { range: 'Bagdogra', value: 'BGD' }));   // not in the list yet: a new range
assert(Array.isArray(L.unmatched), 'joining a spelling reads the staff lists again');
assert(L.rows.some(r => r.level === 'Range' && r.range === 'Bagdogra' && /BGD/.test(r.aliases)));
L = ok(ls('confirm', {})); assert(L.confirmed && /Old User/.test(L.confirmed.by));
// FV names the division "Kurseong Dn.": the same list
assert.strictEqual(ok(T.post({ action: 'locations', token: adm, mod: 'fv', circle: 'Hill', division: 'Kurseong Dn.' })).rows.length, 13);
// another division's user may read only their own; circle users only view
const ct = ok(T.post({ action: 'login', username: 'ccf@x.in', password: 'password12' })).token;
assert.strictEqual(ok(T.post({ action: 'locations', token: ct, division: 'Kurseong' })).canEdit, false);
bad(T.post({ action: 'locSave', token: ct, division: 'Kurseong', op: 'add', row: { level: 'Range', range: 'X' } }), /only view/);
assert(books.HR.getSheetByName('Location changes').v.length >= 7, 'every change logged');
assert(ok(T.post({ action: 'locations', token: adm })).divisions.length > 1, 'an admin without a division gets the list of divisions');
// the admin Ranges page joins a spelling into Locations once Locations has rows
ok(T.post({ action: 'rangeAlias', token: adm, division: 'Kurseong', range: 'Sukna', value: 'Sukna Rng.' }));
assert(/Sukna Rng\./.test(ok(T.post({ action: 'locations', token: adm, division: 'Kurseong' })).rows.find(r => r.level === 'Range' && r.range === 'Sukna').aliases));
// typed text never becomes a formula in a sheet: "=IMAGE(…)" is kept as text (a leading apostrophe), passwords are left alone
{
  const L = ok(T.post({ action: 'locSave', token: adm, division: 'Kurseong', op: 'add', row: { level: 'Range', range: '=IMAGE("http://x/"&A1)' } }));
  const cell = books.HR.getSheetByName('Locations').v.find(r => String(r).indexOf('IMAGE') >= 0).find(x => String(x).indexOf('IMAGE') >= 0);
  assert(String(cell).startsWith("'="), 'a formula reached the sheet: ' + cell);
  assert(!T.run("hrDefuse_({ password: '=secret' })").password.startsWith("'"), 'a password was changed');
  assert.strictEqual(T.run("hrDefuse_({ n: '-12' })").n, '-12'); assert.strictEqual(T.run("hrDefuse_({ n: '-x' })").n, "'-x");
}
// the task tracker (Tasks.gs): the division ticks its steps; "mailed" waits for an admin; other divisions and view-only accounts cannot tick
{
  let t = ok(T.post({ action: 'taskSet', token: ku, division: 'Darjeeling', cadre: 'FR', step: 'ver', done: true }));
  assert.strictEqual(t.division, 'Kurseong', 'a division user ticks only their own division');
  assert.strictEqual(t.tasks.find(x => x.cadre === 'FR' && x.step === 'ver').state, 'Done');
  t = ok(T.post({ action: 'taskSet', token: ku, cadre: 'FR', step: 'mail', done: true }));
  assert.strictEqual(t.tasks.find(x => x.step === 'mail').state, 'Sent', 'mailed waits for the admin');
  bad(T.post({ action: 'taskApprove', token: ku, division: 'Kurseong', cadre: 'FR', approve: true }), /administrators/);
  assert.strictEqual(ok(T.post({ action: 'taskPending', token: adm })).rows.length, 1);
  t = ok(T.post({ action: 'taskApprove', token: adm, division: 'Kurseong', cadre: 'FR', approve: true }));
  assert.strictEqual(t.tasks.find(x => x.step === 'mail').state, 'Approved');
  bad(T.post({ action: 'taskSet', token: ku, cadre: 'FR', step: 'mail', done: false }), /approved/);
  bad(T.post({ action: 'taskSet', token: ct, division: 'Kurseong', cadre: 'FR', step: 'dl', done: true }), /Only the division/);
  bad(T.post({ action: 'taskSet', token: ku, cadre: 'XX', step: 'dl', done: true }), /Unknown task/);
  t = ok(T.post({ action: 'taskSet', token: ku, cadre: 'FR', step: 'ver', done: false }));
  assert(!t.tasks.some(x => x.step === 'ver'), 'unticked');
  assert.strictEqual(ok(T.post({ action: 'home', token: ku })).tasks.length, 1, 'home carries the tasks');
}
// the Task progress page (admins): every division, its posting places and each cadre's tasks; nobody else
{
  const tp = ok(T.post({ action: 'taskProgress', token: adm })), k = tp.rows.find(r => r.division === 'Kurseong');
  // after a save anywhere, numbers up to 2 minutes old are used; Refresh (fresh) builds them anew; both give every division
  T.run('hrDataChanged_()');
  assert.strictEqual(ok(T.post({ action: 'taskProgress', token: adm })).rows.length, tp.rows.length, 'kept numbers');
  assert.strictEqual(ok(T.post({ action: 'taskProgress', token: adm, fresh: true })).rows.length, tp.rows.length, 'fresh numbers');
  assert(tp.rows.length > 1 && k, 'every division');
  assert(k.places && k.places.ranges > 0, 'posting places counted: ' + JSON.stringify(k.places));
  assert.strictEqual(k.tasks['FR|mail'][0], 'Approved', 'the tasks: ' + JSON.stringify(k.tasks));
  assert(k.c.FR && k.c.FR.total, 'each cadre\'s counts');
  assert(k.accounts && k.accounts.active >= 1, 'signed up: ' + JSON.stringify(k.accounts));
  bad(T.post({ action: 'taskProgress', token: ku }), /administrators/);
}
// the admins' follow-ups: two columns, steps set by the superadmin; only the linked admin (or the superadmin) ticks them
{
  const adm2 = ok(T.post({ action: 'login', username: 'adm2', password: 'admin-pass-2' })).token;
  let fu = ok(T.post({ action: 'taskProgress', token: adm })).fu;
  assert.strictEqual(fu.admins.length, 2); assert.strictEqual(fu.admins[0].steps.length, 3, 'default steps'); assert.deepStrictEqual(fu.mine, [1, 2], 'the superadmin ticks both');
  assert(fu.accounts.some(a => a.id === 'adm2'), 'admins to link');
  const f2 = ok(T.post({ action: 'taskProgress', token: adm2 })).fu;
  assert.deepStrictEqual(f2.mine, [], 'not linked yet'); assert(!f2.accounts, 'only the superadmin gets the accounts');
  bad(T.post({ action: 'fuMark', token: adm2, division: 'Kurseong', slot: 1, step: 's1', done: true }), /Only Ekam Singh/);
  bad(T.post({ action: 'fuSave', token: adm2, admins: fu.admins }), /superadmin/);
  const defs = JSON.parse(JSON.stringify(fu.admins)); defs[0].account = 'adm2'; defs[1].steps.push({ label: 'Call again', due: '2026-12-08' });
  fu = ok(T.post({ action: 'fuSave', token: adm, admins: defs }));
  assert.strictEqual(fu.admins[1].steps.length, 4); assert(fu.admins[1].steps[3].id, 'new step gets an id');
  fu = ok(T.post({ action: 'fuMark', token: adm2, division: 'Kurseong', slot: 1, step: 's1', done: true }));
  assert(fu.marks.Kurseong['1|s1'], 'ticked: ' + JSON.stringify(fu.marks)); assert.deepStrictEqual(fu.mine, [1]);
  bad(T.post({ action: 'fuMark', token: adm2, division: 'Kurseong', slot: 2, step: 's1', done: true }), /Only Sudipta/);
  bad(T.post({ action: 'fuMark', token: adm2, division: 'Kurseong', slot: 1, step: 'zz', done: true }), /Unknown step/);
  ok(T.post({ action: 'fuMark', token: adm2, division: 'Kurseong', slot: 1, step: 's1', done: true }));   // twice: still one tick
  assert.strictEqual(books.HR.getSheetByName('Follow-ups').v.length, 2);
  fu = ok(T.post({ action: 'fuMark', token: adm, division: 'Kurseong', slot: 1, step: 's1', done: false }));
  assert(!fu.marks.Kurseong, 'unticked');
  bad(T.post({ action: 'fuMark', token: ku, division: 'Kurseong', slot: 1, step: 's1', done: true }), /administrators/);
}
// the Changes page: every cadre's log in one list, for admins only, with AranyaHR's division names, filters and counts
{
  const all = ok(T.post({ action: 'changes', token: adm, limit: 5000 }));
  assert(all.total > 0 && all.rows.length === all.total, 'changes listed');
  ['FR', 'FV', 'AS', 'PLACES'].forEach(k => assert(all.byCadre[k] > 0, 'changes of ' + k + ' listed: ' + JSON.stringify(all.byCadre)));
  assert(all.rows.every((r, i) => !i || all.rows[i - 1][0] >= r[0]), 'newest first');
  const pl = ok(T.post({ action: 'changes', token: adm, cadre: 'PLACES', division: 'Kurseong' }));
  assert(pl.total > 0 && pl.rows.every(r => r[1] === 'PLACES' && r[3] === 'Kurseong'), 'posting places changes, by division');
  const ver = ok(T.post({ action: 'changes', token: adm, kind: 'Verified' }));
  assert(ver.total > 0 && ver.rows.every(r => r[6] === 'Verified'), 'filtered by kind');
  assert.strictEqual(ok(T.post({ action: 'changes', token: adm, from: '2099-01-01' })).total, 0, 'filtered by date');
  // who made them: the people list, one account (email, and name for the posting places), and words
  assert(all.people.length > 0 && all.people.every(p => p.n > 0), 'people listed: ' + JSON.stringify(all.people));
  const sh = x => x.split(' (')[0].split(',')[0].trim().toLowerCase();
  const p1 = all.people.find(p => p.email), mine = ok(T.post({ action: 'changes', token: adm, byEmail: p1.email, byName: sh(p1.name), limit: 5000 }));
  assert(mine.total === p1.n && mine.rows.every(r => r[13] === p1.email || (!r[13] && sh(r[11]) === sh(p1.name))), 'by one account: ' + mine.total + ' vs ' + p1.n);
  const w = p1.email.split('@')[0], byW = ok(T.post({ action: 'changes', token: adm, by: w, limit: 5000 }));
  assert(byW.total > 0 && byW.rows.every(r => (r[11] + ' ' + r[13]).toLowerCase().includes(w.toLowerCase())), 'by words');
  assert.strictEqual(ok(T.post({ action: 'changes', token: adm, by: 'nobody-at-all' })).total, 0, 'by: no match');
  bad(T.post({ action: 'changes', token: ku }), /administrators/);
  bad(T.post({ action: 'changes', token: ccf }), /administrators/);
}
// WBFS officers (Wbfs.gs): DFO and ADFO with phones and e-mails, for the superadmin and admins only
{
  const w = ok(T.post({ action: 'wbfs', token: adm }));
  assert(Array.isArray(w.rows) && w.divs.some(d => d.circle === 'Hill' && d.division === 'Kurseong'), 'divisions with their circles');
  assert(Array.isArray(ok(T.post({ action: 'wbfs', token: ok(T.post({ action: 'login', username: 'adm2', password: 'admin-pass-2' })).token })).rows), 'any admin');
  bad(T.post({ action: 'wbfs', token: ku }), /administrators/);
  bad(T.post({ action: 'wbfs', token: ccf }), /administrators/);
}
// the duties added in December 2026 (Duties.gs): clear "Others" move to them, once; vague ones stay
{
  const D = t => T.run('hrDutyOf_(' + JSON.stringify(t) + ')');
  assert.strictEqual(D('Mahut'), 'Mahut'); assert.strictEqual(D('other minial office works'), 'Other Menial Office Works');
  assert.strictEqual(D('Office Assistant'), 'Clerical Works'); assert.strictEqual(D('office attendant'), 'Other Menial Office Works');
  assert.strictEqual(D('paper works & other minial office works'), 'Clerical Works', 'the duty written first');
  assert.strictEqual(D('veterinary assistant'), ''); assert.strictEqual(D('office duty'), ''); assert.strictEqual(D(''), '');
  const sh = books.CDL.getSheetByName('DL-CDL'), h = sh.v[0], iD = h.indexOf('Main duty'), iT = h.indexOf('Duty details');
  const r = sh.v.find((x, i) => i > 0); r[iD] = 'Others'; r[iT] = 'Patawalla in range office';
  assert.strictEqual(T.run('hrMoveOthers(true)').moves.length, 1, 'counted, not changed');
  assert.strictEqual(r[iD], 'Others');
  ok({ ok: true, data: T.run('hrDutiesOnce_()') });
  assert.strictEqual(sh.v.find((x, i) => i > 0)[iD], 'Patawalla'); assert.strictEqual(sh.v.find((x, i) => i > 0)[iT], 'Patawalla in range office', 'written work kept');
  assert(books.CDL.getSheetByName('DL-CDL · before duties'), 'backup tab');
  assert(books.CDL.getSheetByName('Change Log').v.some(x => x[9] === 'Main duty' && x[10] === 'Others' && x[11] === 'Patawalla'), 'logged');
  assert(/^done /.test(T.run('hrDutiesOnce_()')), 'only once');
}
assert.strictEqual(T.mail.length, 0, 'the app sends no e-mail');
console.log('All checks passed.');
