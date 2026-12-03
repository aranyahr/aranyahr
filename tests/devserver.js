// Local preview: serves docs/ and answers the API with the real .gs files on the made-up sheets (tests/seed.js).
// node tests/devserver.js [port] [--big | --real]  →  http://localhost:8780  (admin: as in Config.local.gs, else grv / admin-pass-1 · division: old@x.in / oldpassword)
// --real: the lists in private/import/ (scripts/make_import.py), as the live sheets will be after loading them; one test division user per division,
//         dfo.<n>@test.local / testpass1 (the list is printed at start). Changes stay in memory and are gone when the server stops.
const http = require('http'), fs = require('fs'), path = require('path');
const { load } = require('./mock.js'), { books: makeBooks } = require('./seed.js');
const root = path.join(__dirname, '..'), docs = path.join(root, 'docs'), port = +process.argv[2] || 8780;
// admins: the same as in the private apps-script/Config.local.gs, if it is on this computer
let ADMINS = { grv: { role: 'admin', name: 'PMC admin', email: 'aranyahr.pmc@gmail.com', password: 'admin-pass-1' } };
try { const c = {}; require('vm').runInNewContext(fs.readFileSync(path.join(root, 'apps-script', 'Config.local.gs'), 'utf8') + ';this.L = LOCAL_CONFIG', c); if (c.L.ACCOUNTS) ADMINS = c.L.ACCOUNTS; } catch (e) {}
ADMINS = Object.assign({}, ADMINS, { 'admin@test.local': { role: 'admin', name: 'Test admin', password: 'testpass1' } });   // a local test admin (dev server only)
const ADMIN_USER = Object.keys(ADMINS)[0], ADMIN_PW = ADMINS[ADMIN_USER].password || 'admin-pass-1';
const REAL = process.argv.includes('--real');
const books = process.argv.includes('--big') ? require('./bigseed.js').books() : REAL ? require('./realseed.js').books() : makeBooks();
const T = load(path.join(root, 'apps-script'), books, { SHEET_IDS: { OFF: 'OFF', FV: 'FV', CDL: 'CDL', ASDEO: 'ASDEO', HR: 'HR' },
  ACCOUNTS: ADMINS });
if (!REAL) books.CDL.getSheetByName('Users').v.push(['old@x.in', 'Hill', 'Kurseong', 'Old User', 'RO', '9876543210', 'Active', '01-10-2026', '', 'salt1', T.run("oldHash_('salt1', 'oldpassword')")]);
T.run('hrSetup()');
try { T.run('hrCircleHqs()'); } catch (e) { console.log('Circle HQs: ' + e.message); }   // as the live timer does once (CircleHq.gs)
if (process.argv.includes('--big')) {   // some approved division users
  const adm = JSON.parse(T.ctx.doPost({ postData: { contents: JSON.stringify({ action: 'login', username: ADMIN_USER, password: ADMIN_PW }) } })).data.token;
  const post = b => JSON.parse(T.ctx.doPost({ postData: { contents: JSON.stringify(b) } }));
  post({ action: 'lists' }).data.circles.forEach((c, i) => c.divisions.forEach((d, j) => { if ((i + j) % 3 === 2) return;
    const email = 'dfo' + i + '_' + j + '@x.in'; post({ action: 'signup', level: 'Division', circle: c.circle, division: d, email, name: 'Operator ' + d, desig: 'Head Clerk', phone: '9876500000', password: 'password12' });
    if ((i + j) % 5) post({ action: 'userDecide', token: adm, email, approve: true }); }));
}
if (REAL) {   // a test division user for every division, so each division's own view can be tried
  const post = b => JSON.parse(T.ctx.doPost({ postData: { contents: JSON.stringify(b) } }));
  const adm = post({ action: 'login', username: ADMIN_USER, password: ADMIN_PW }).data.token;
  const made = [];
  post({ action: 'lists' }).data.circles.forEach(c => c.divisions.forEach(d => {
    const email = 'dfo.' + (made.length + 1) + '@test.local';
    post({ action: 'signup', level: 'Division', circle: c.circle, division: d, email, name: 'Test ' + d, desig: 'Test', phone: '9000000000', password: 'testpass1' });
    post({ action: 'userDecide', token: adm, email, approve: true }); made.push(email + '  ' + d);
  }));
  [['state@test.local', 'State', '', ''], ['circle@test.local', 'Circle', 'Northern', '']].forEach(([email, level, circle, division]) => {   // view-only accounts
    post({ action: 'signup', level, circle, division, email, name: 'Test ' + level + ' viewer', desig: 'Test', phone: '9000000000', password: 'testpass1' });
    post({ action: 'userDecide', token: adm, email, approve: true }); made.unshift(email + '  ' + level + (circle ? ' · ' + circle : '') + ' (view only)');
  });
  if (process.argv.includes('--round')) console.log(T.run('hrNewRound()'));   // try the December round on the in-memory copy
  console.log('Loaded from private/import: ' + require('./realseed.js').loaded().join(', '));
  console.log('Admin: ' + ADMIN_USER + ' (password as in Config.local.gs), or admin@test.local. Test users, password testpass1:\n  ' + made.join('\n  '));
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api') {
    let b = ''; req.on('data', c => b += c);
    req.on('end', () => { let out; try { out = T.ctx.doPost({ postData: { contents: b } }); } catch (e) { out = JSON.stringify({ ok: false, error: String(e.stack) }); }
      setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(out); }, 250); });
    return;
  }
  const url = decodeURIComponent(req.url.split('?')[0]), file = path.join(docs, url === '/' ? 'index.html' : url);
  if (!file.startsWith(docs) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('Not found'); return; }
  let body = fs.readFileSync(file);
  if (url === '/js/config.js') body = String(body).replace(/API_URL: '[^']*'/, "API_URL: '/api'");   // always the made-up sheets
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(body);
}).listen(port, () => console.log('AranyaHR dev server on http://localhost:' + port + (T.mail.length ? '' : '')));
