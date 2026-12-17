// AranyaHR — sign-in, sign-up, the division home (all cadres, by range) and the admin pages.
// Each cadre's own work (verify, edit, approve) is done on its own page: officers.html, fv.html, cdl.html.
(function () {
  const API = window.HR_API, CFG = API.config, HELP = CFG.HELP, ADMIN = CFG.ADMIN, MORE = CFG.HELP_MORE || [];
  const moreHelp = () => MORE.map(m => ` · <b>${esc(m.name)}</b> · <a href="tel:${m.tel}">${esc(m.phone)}</a>`).join('');
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#app');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = encodeURIComponent;
  const pct = (a, b) => b ? Math.round(a * 100 / b) : 0;
  const go = h => { location.hash = h; };
  function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'toast on' + (err ? ' err' : ''); clearTimeout(t._t); t._t = setTimeout(() => t.className = 'toast', 3800); }

  // each cadre: its page, and (for the CDL+BS page) which tab to open
  const CADRES = [
    { k: 'FR', label: 'Forest Rangers', mod: 'off' }, { k: 'DFR', label: 'Deputy Rangers / Foresters', mod: 'off' }, { k: 'FG', label: 'Forest Guards & HFG', mod: 'off' },
    { k: 'FV', label: 'Forest Volunteers', mod: 'fv' }, { k: 'CDL', label: 'DL / CDL', mod: 'cdl', tab: ['cdl-cadre', 'CDL'] }, { k: 'CDLA', label: 'DL / CDL (Agency)', mod: 'cdl', tab: ['cdl-cadre', 'CDL'] }, { k: 'BS', label: 'Ban Sahayaks', mod: 'cdl', tab: ['cdl-cadre', 'BS'] },
    { k: 'AS', label: 'Aranya Sathis', mod: 'cdl', set: 'sathi', tab: ['cdl-cadre-sathi', 'AS'] }, { k: 'DEO', label: 'DEOs', mod: 'cdl', set: 'sathi', tab: ['cdl-cadre-sathi', 'DEO'] },
  ];
  const CAD = CADRES.reduce((a, c) => (a[c.k] = c, a), {});
  const SHORT = { DFR: 'DR/Fr', FG: 'FG/HFG', CDL: 'DL/CDL', CDLA: 'DL/CDL (Agency)' };   // the chips' short names
  function pageOf(c, own) {
    const o = own && own[c.mod];
    if (c.mod === 'cdl') return 'cdl.html' + (c.set ? '?set=' + c.set : '') + (o ? '#/d/' + enc(o.division) : '#/');
    return (c.mod === 'off' ? 'officers.html' : 'fv.html') + (o ? '#/d/' + enc(o.circle) + '/' + enc(o.division) : '#/');
  }
  // status words of the three apps, and how they count on the home page
  const STATUS = { verified: ['Verified', 'verified'], partial: ['Posting verified', 'partial'], pending: ['Awaiting approval', 'pending'], unverified: ['Not verified', 'unverified'],
    added: ['Complete', 'verified'], missing: ['Details missing', 'attn'], confirmed: ['Verified', 'verified'], ready: ['Ready to verify', 'partial'], problem: ['Problem', 'attn'], remove: ['Removal pending', 'pending'] };
  const isDone = s => (STATUS[s] || [])[1] === 'verified';
  // verified in an earlier round, not yet in this one: "Last verified Oct 2026", in yellow
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthOf = s => { const m = /(\d{2})-(\d{2})-(\d{4})/.exec(s || ''); return m ? MON[+m[2] - 1] + ' ' + m[3] : ''; };
  const earlyPill = p => p.early ? ` <span class="pill earlier" title="Verified in an earlier round${p.early !== 'yes' ? ' on ' + esc(p.early) : ''}. To be verified again in this round.">Last verified${monthOf(p.early) ? ' ' + monthOf(p.early) : ' earlier'}</span>` : '';

  /* ---------------- loading animation (UPMC's tree) ---------------- */
  const TREE = `<svg class="tree" viewBox="0 0 64 64" aria-hidden="true">
    <path class="canopy" d="M32 7c-8 0-14 6-14 13.5 0 1.6.3 3 .8 4.4C14.2 27 11 31.3 11 36.5 11 43.4 16.8 49 24 49h16c7.2 0 13-5.6 13-12.5 0-5.2-3.2-9.5-7.8-11.6.5-1.4.8-2.8.8-4.4C46 13 40 7 32 7Z"/>
    <path class="trunk" d="M32 57V30M32 42l-7-6M32 37l6-5"/><path class="ground" d="M17 57h30"/></svg>`;
  // every "loading" box is the loading checklist (loading.js); key: whose numbers to count up to ('D:<division>', 'C:<circle>', else West Bengal)
  const loader = (title, step, key) => window.HR_LOADING ? window.HR_LOADING.html(title, step || 'Fetching the latest lists', key ? { key } : {}) : `<div class="loader">${TREE}<b class="ld-title">${esc(title)}</b><div class="ibar"><i></i></div><p class="ld-step">${esc(step || 'Almost there…')}</p>
    <p class="ld-help">Need help? ${esc(HELP.name)}, ${esc(HELP.office)} · <a href="tel:${HELP.tel}">${esc(HELP.phone)}</a>${moreHelp()}</p></div>`;
  // Each page change gets a number. A page that waits for the server draws only if it is still the page on screen,
  // so a slow answer (e.g. Approvals) never draws over the page opened after it.
  let SEQ = 0;
  const now = () => SEQ, left = seq => seq !== SEQ;
  async function guard(fn) {
    try { return await fn(); }
    catch (e) { toast(e.message || 'Something went wrong.', true); if (e.auth) { go('#/'); route(); } throw e; }
  }
  const helpStrip = () => `<div class="help-strip"><span class="hq" aria-hidden="true">?</span>
    <span>Need help? Contact <b>${esc(HELP.name)}</b>, ${esc(HELP.office)} · <a href="tel:${HELP.tel}">${esc(HELP.phone)}</a>${moreHelp()}</span></div>`;

  /* ---------------- header ---------------- */
  // the header (header.js) shows who is signed in, the menus and Sign out
  const renderWho = () => window.HR_HEADER && window.HR_HEADER.render();

  /* ---------------- sign in, sign up, forgot password (the admin sets a new one; the app sends no e-mail) ---------------- */
  const A = { email: '', msg: '', lists: null, form: {}, pw: '' };
  const card = (title, sub, body) => `<section class="signin"><div class="card hr-auth"><img class="emb" src="assets/emblem.svg" alt="National Emblem of India">
    <h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}${A.msg ? `<div class="notice info">${esc(A.msg)}</div>` : ''}${body}${helpStrip()}</div></section>`;
  const field = (name, label, type = 'text', extra = '') => `<label>${label}<input name="${name}" type="${type}" ${extra}></label>`;
  const formErr = '<div id="ferr" class="hr-err" role="alert"></div>';
  async function submitting(form, label, fn) {
    const btn = form.querySelector('button[type=submit]'), was = btn.textContent;
    btn.disabled = true; btn.textContent = label; $('#ferr').textContent = '';
    try { await fn(); } catch (e) { $('#ferr').textContent = e.message; btn.disabled = false; btn.textContent = was; }
  }

  function renderSignin() {
    app.innerHTML = card('AranyaHR', 'Directorate of Forests, West Bengal. FR, DR/Fr, FG, FV, DL / CDL, Ban Sahayak, Aranya Sathi and DEO, division by division.',
      API.DEMO ? `<button class="btn primary" id="demoBtn" style="width:100%">Try with demo data</button>
        <p class="faint" style="margin:12px 0 0">This copy is not connected to the live sheets. All names and numbers are made up.</p>`
      : `<form class="form" id="f" autocomplete="on">
        ${field('username', 'Email', 'text', `autocomplete="username" autocapitalize="none" required value="${esc(A.email)}"`)}
        <label>Password<span class="pw"><input name="password" type="password" autocomplete="current-password" required><button type="button" class="btn sm ghost" id="showPw">Show</button></span></label>
        <button class="btn primary" type="submit">Sign in</button>${formErr}</form>
        <p class="hr-alt"><a href="#/forgot">Forgot password?</a> · New here? <a href="#/signup">Create an account</a></p>`);
    A.msg = '';
    if (API.DEMO) { $('#demoBtn').onclick = () => { API.demoSignIn(); start(); }; return; }
    $('#showPw').onclick = () => { const i = $('#f').password; i.type = i.type === 'password' ? 'text' : 'password'; $('#showPw').textContent = i.type === 'password' ? 'Show' : 'Hide'; };
    $('#f').onsubmit = e => {
      e.preventDefault(); const f = e.target; A.email = f.username.value.trim();
      submitting(f, 'Signing in…', async () => { await API.signIn(A.email, f.password.value); start(); });
    };
  }

  async function renderSignup() {
    const seq = now();
    if (!A.lists) { app.innerHTML = loader('Getting the list of divisions…'); A.lists = await API.open('lists').catch(e => { if (!left(seq)) app.innerHTML = card('Create an account', esc(e.message), ''); throw e; }); if (left(seq)) return; }
    const L = A.lists, ff = A.form, level = ff.level || 'Division';
    const circle = L.circles.find(c => c.circle === ff.circle);
    app.innerHTML = card('Create an account', '', `<form class="form" id="f" novalidate>
      <label>Account for<div class="seg hr-seg">${L.levels.map(l => `<button type="button" data-level="${l}" class="${l === level ? 'on' : ''}">${l === 'State' ? 'State (Directorate)' : l}</button>`).join('')}</div></label>
      <div class="notice info hr-rule">${level === 'Division' ? 'Preferably only <b>one authorised user</b> from each division should sign up: the person who will keep its records. Your account will work after the admin approves it.' : `${level} accounts can view every division ${level === 'Circle' ? 'of the circle' : ''}, not change them. They work after the admin approves them.`}
        <button type="button" class="hr-reg-toggle" id="regBtn" aria-expanded="${R.open}">${R.open ? 'Hide registered users' : 'Check already registered users ›'}</button></div>
      <div id="regAll" ${R.open ? '' : 'hidden'}></div>
      ${level === 'State' ? '' : `<label>Circle<select name="circle"><option value="">— Choose —</option>${L.circles.map(c => `<option ${c.circle === ff.circle ? 'selected' : ''}>${esc(c.circle)}</option>`).join('')}</select></label>`}
      ${level === 'Division' ? `<label>Division<select name="division" ${circle ? '' : 'disabled'}><option value="">${circle ? '— Choose —' : 'Choose the circle first'}</option>${circle ? circle.divisions.map(d => `<option ${d === ff.division ? 'selected' : ''}>${esc(d)}</option>`).join('') : ''}</select></label>` : ''}
      ${level === 'State' ? '' : '<div id="taken" aria-live="polite"></div>'}
      ${field('email', 'Email <span class="faint">(you will sign in with it)</span>', 'email', `autocomplete="email" value="${esc(ff.email || '')}"`)}
      ${field('name', 'Your name', 'text', `autocomplete="name" value="${esc(ff.name || '')}"`)}
      <div class="hr-two">${field('desig', 'Designation', 'text', `value="${esc(ff.desig || '')}" placeholder="e.g. Head Clerk"`)}${field('phone', 'Mobile number', 'tel', `inputmode="numeric" autocomplete="tel" value="${esc(ff.phone || '')}"`)}</div>
      <div class="hr-two">${field('password', 'Password <span class="faint">(8+ characters)</span>', 'password', 'autocomplete="new-password"')}${field('password2', 'Password again', 'password', 'autocomplete="new-password"')}</div>
      <button class="btn primary" type="submit">Create my account</button>${formErr}</form>
      <p class="hr-alt">Already have an account? <a href="#/">Sign in</a></p>`);
    const f = $('#f'), keep = () => { ['circle', 'division', 'email', 'name', 'desig', 'phone'].forEach(k => { if (f[k]) ff[k] = f[k].value; }); };
    f.querySelectorAll('[data-level]').forEach(b => b.onclick = () => { keep(); ff.level = b.dataset.level; renderSignup(); });
    if (f.circle) f.circle.onchange = () => { keep(); ff.division = ''; renderSignup(); };
    // who has already signed up: for the circle or division chosen (#taken), and a search over everyone (#regAll)
    const taken = () => {
      const box = $('#taken'); if (!box) return;
      const c = f.circle && f.circle.value, d = f.division && f.division.value;
      if (!c) { box.innerHTML = ''; return; }
      if (!R.users) box.innerHTML = '<p class="faint hr-reg-wait">Looking up who has signed up…</p>';
      regUsers().then(us => {
        if ((f.circle && f.circle.value) !== c || (f.division && f.division.value) !== d) return;
        box.innerHTML = d ? divisionBox(us, d) : circleBox(us, c, level);
      }, () => { box.innerHTML = ''; });
    };
    if (f.division) f.division.onchange = () => { keep(); taken(); };
    taken();
    $('#regBtn').onclick = () => { R.open = !R.open; const b = $('#regBtn'), box = $('#regAll'); box.hidden = !R.open; b.setAttribute('aria-expanded', R.open);
      b.textContent = R.open ? 'Hide registered users' : 'Check already registered users ›'; if (R.open) drawRegAll(); };
    if (R.open) drawRegAll();
    f.onsubmit = e => {
      e.preventDefault(); keep();
      submitting(f, 'Please wait…', async () => {
        if (f.password.value !== f.password2.value) throw new Error('The two passwords are not the same.');
        if (level === 'Division' && !ff.division) throw new Error('Choose your circle and division.');
        A.pw = f.password.value;
        const r = await API.open('signup', Object.assign({}, ff, { level, password: A.pw }));
        signedUp(r, ff.email);
      });
    };
  }
  /* who has already signed up: name, designation, status; email partly hidden, no mobile numbers */
  const R = { users: null, p: null, open: false, q: '', st: 'all' };
  const REG_ST = { active: ['Approved', 'verified'], pending: ['Waiting', 'pending'], rejected: ['Rejected', 'rej'], disabled: ['Disabled', 'unverified'] };
  function regUsers() {
    if (R.users) return Promise.resolve(R.users);
    return R.p = R.p || API.open('divisionUsers', {}).then(r => (R.users = r.users || []), e => { R.p = null; throw e; });
  }
  const regWhere = u => u.level === 'State' ? 'State (Directorate)' : u.level === 'Circle' ? u.circle + ' circle · Circle account' : u.division + (u.circle ? ' · ' + u.circle : '');
  const regRow = (u, where) => { const s = REG_ST[u.status] || REG_ST.pending;
    return `<li><div class="hr-reg-who"><b>${esc(u.name || '(no name)')}</b>${u.desig ? ` <span class="faint">· ${esc(u.desig)}</span>` : ''}
      <span class="hr-reg-meta">${where ? esc(regWhere(u)) + ' · ' : ''}${u.nth ? ordinal(u.nth) + ' user · ' : ''}${esc(u.email)}${u.on ? ' · signed up ' + esc(u.on) : ''}</span></div>
      <span class="pill ${s[1]}">${s[0]}</span></li>`; };
  const regList = (us, where) => `<ul class="hr-reg">${us.map(u => regRow(u, where)).join('')}</ul>`;
  /** The division chosen: who is there, and "you will be the 2nd user" when someone is Approved or Waiting. */
  function divisionBox(all, d) {
    const us = all.filter(u => u.level === 'Division' && u.division === d), live = us.filter(u => u.nth).length;
    if (!us.length) return `<div class="notice ok hr-reg-box"><b>No one has signed up for ${esc(d)} yet.</b> You will be its first user.</div>`;
    return `<div class="notice ${live ? 'attn' : 'ok'} hr-reg-box">${live
      ? `<b>${esc(d)} already has ${live === 1 ? 'a user' : live + ' users'}. You will be its ${ordinal(live + 1)}.</b> Sign up only if the division needs another user: the admin (${esc(ADMIN.email)}) will check before approving.`
      : `<b>No approved or waiting user in ${esc(d)}.</b> You will be its first user. Earlier sign-ups:`}
      ${regList(us)}</div>`;
  }
  /** The circle chosen (before a division): its Circle accounts and, division by division, who has signed up. */
  function circleBox(all, c, level) {
    const circle = (A.lists.circles.find(x => x.circle === c) || { divisions: [] }), us = all.filter(u => u.circle === c && u.level !== 'State');
    const mine = us.filter(u => u.level === 'Circle'), by = circle.divisions.map(d => [d, us.filter(u => u.level === 'Division' && u.division === d)]);
    const none = by.filter(x => !x[1].length).map(x => x[0]);
    return `<details class="hr-reg-box hr-reg-circle" open><summary><b>Registered in ${esc(c)} circle</b>
      <span class="faint">${by.length - none.length} of ${by.length} division${by.length > 1 ? 's' : ''} ${by.length - none.length === 1 ? 'has' : 'have'} a user${mine.length ? ` · ${mine.length} circle account${mine.length > 1 ? 's' : ''}` : ''}</span></summary>
      ${mine.length ? `<h4>Circle accounts</h4>${regList(mine)}` : ''}
      ${by.filter(x => x[1].length).map(([d, l]) => `<h4>${esc(d)}</h4>${regList(l)}`).join('')}
      ${none.length ? `<p class="faint hr-reg-none">No one yet: ${none.map(esc).join(', ')}</p>` : ''}</details>`;
  }
  /** "Check already registered users": search everyone by name, division, circle or email, and by status. */
  function drawRegAll() {
    const box = $('#regAll');
    if (!R.users) { box.innerHTML = '<p class="faint hr-reg-wait">Looking up who has signed up…</p>';
      regUsers().then(() => { if (R.open && $('#regAll')) drawRegAll(); }, e => { box.innerHTML = `<p class="hr-err">${esc(e.message)}</p>`; }); return; }
    const n = k => R.users.filter(u => k === 'all' || u.status === k).length;
    box.innerHTML = `<div class="hr-reg-all"><label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input id="regQ" type="search" placeholder="Search a name, division, circle or email" value="${esc(R.q)}" aria-label="Search registered users"></label>
      <div class="chips">${[['all', 'All'], ['active', 'Approved'], ['pending', 'Waiting'], ['rejected', 'Rejected']].concat(n('disabled') ? [['disabled', 'Disabled']] : [])
        .map(([k, t]) => `<button type="button" class="chip ${R.st === k ? 'on' : ''}" data-st="${k}">${t}<span class="n">${n(k)}</span></button>`).join('')}</div>
      <div id="regRes"></div></div>`;
    const res = () => {
      const q = R.q.trim().toLowerCase(), hits = R.users.filter(u => (R.st === 'all' || u.status === R.st) && (!q || [u.name, u.desig, u.division, u.circle, u.email, u.level].join(' ').toLowerCase().includes(q)))
        .sort((a, b) => (a.circle || '~').localeCompare(b.circle || '~') || (a.division || '').localeCompare(b.division || '') || (a.nth || 99) - (b.nth || 99));
      $('#regRes').innerHTML = hits.length ? `<p class="faint hr-reg-count">${hits.length} account${hits.length > 1 ? 's' : ''}</p>${regList(hits.slice(0, 200), true)}${hits.length > 200 ? '<p class="faint">Type more to see the rest.</p>' : ''}`
        : `<p class="faint hr-reg-none">No account matches${q ? ` “${esc(R.q)}”` : ''}.</p>`;
    };
    $('#regQ').oninput = e => { R.q = e.target.value; res(); };
    box.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { R.st = b.dataset.st; box.querySelectorAll('[data-st]').forEach(x => x.classList.toggle('on', x === b)); res(); });
    res();
  }
  /** 1 -> 1st, 2 -> 2nd, 3 -> 3rd, 11 -> 11th. */
  const ordinal = n => { const t = n % 100, e = n % 10; return n + (t >= 11 && t <= 13 ? 'th' : e === 1 ? 'st' : e === 2 ? 'nd' : e === 3 ? 'rd' : 'th'); };
  function signedUp(r, email) {
    A.email = email; R.users = R.p = null;   // the list now has them too
    if (r.token) { A.form = {}; toast('Welcome! Your account is ready.'); start(); return; }
    A.form = {};
    app.innerHTML = card('Waiting for approval', esc(r.message), `<p>Admin: <b>${esc(ADMIN.name)}</b>, <a href="mailto:${esc(ADMIN.email)}">${esc(ADMIN.email)}</a></p>
      <p class="hr-alt"><a href="#/">Back to sign in</a></p>`);
  }
  function renderForgot() {
    app.innerHTML = card('Forgot password', 'The PMC cell sets a new password for you. Call with the e-mail address you signed up with and your division.',
      `<ul class="hr-call">${[{ name: HELP.name + ', PMC Cell, ' + HELP.office, phone: HELP.phone, tel: HELP.tel }].concat(MORE).map(m => `<li><b>${esc(m.name)}</b><a href="tel:${m.tel}">${esc(m.phone)}</a></li>`).join('')}</ul>
      <p class="hr-alt"><a href="#/">Back to sign in</a></p>`);
  }


  /* ---------------- home: one division, every cadre, by range ---------------- */
  const H = { data: null, range: 'all', cadre: 'all', q: '' };
  function renderDemoHome() {
    app.innerHTML = `<div class="head"><div><h1 class="page-title">Demo.</h1><p class="page-sub">The cadre pages run on made-up data in this browser. The division home and admin pages need the live API.</p></div></div>
      <div class="tiles">${[['officers.html', 'FR, DR/Fr, FG', 'Officer verification'], ['fv.html', 'Forest Volunteers', 'List of volunteers'], ['cdl.html', 'DL / CDL and Ban Sahayak', 'Verify and update'], ['cdl.html?set=sathi', 'Aranya Sathi and DEO', 'Verify and update']]
        .map(([h, t, s]) => `<a class="tile" href="${h}" style="text-decoration:none"><div class="t"><b>${t}</b><span>${s}</span></div></a>`).join('')}</div>`;
  }
  async function renderHome(division) {
    const u = API.user;
    if (API.DEMO) { renderDemoHome(); return; }
    if (!division && (u.isAdmin || u.level !== 'Division')) { await renderPicker(); return; }
    if (!H.data || H.data.division !== division) {
      const seq = now(), dn = division || u.division;
      const d = await guard(() => window.HR_LOADING.run(app, { title: dn ? `Opening ${dn}…` : 'Opening your division…', sub: 'Every cadre’s list', key: 'D:' + dn,
        only: ['ranges', 'FR', 'DFR', 'FG', 'FV', 'BS', 'AS', 'DEO', 'CDL', 'CDLA'] }, API.call('home', { division }), window.HR_LOADING.fromHome));
      if (left(seq)) return;
      if (H.data && H.data.division !== d.division) Object.assign(H, { range: 'all', cadre: 'all', q: '' });
      H.data = d;
    }
    drawHome();
  }
  function drawHome() {
    const D = H.data, u = API.user, all = D.people;
    const inR = p => H.range === 'all' || p.range === H.range;
    const here = all.filter(inR), q = H.q.toLowerCase();
    const inC = p => H.cadre === 'all' || p.cadre === H.cadre, nEarly = here.filter(p => inC(p) && p.early).length;
    if (!nEarly) H.early = false;
    const list = here.filter(p => inC(p) && (!H.early || p.early) && (!q || (p.name + ' ' + p.place + ' ' + p.rawRange).toLowerCase().includes(q)))
      .sort((a, b) => CADRES.findIndex(c => c.k === a.cadre) - CADRES.findIndex(c => c.k === b.cadre) || a.name.localeCompare(b.name));
    const ranges = ['Div HQ'].concat(D.ranges.filter(r => r !== 'Div HQ')).concat(all.some(p => p.range === 'Range not matched') ? ['Range not matched'] : []);
    const n = r => all.filter(p => p.range === r).length;
    const by = CADRES.map(c => { const ps = here.filter(p => p.cadre === c.k); return { c, total: ps.length, done: ps.filter(p => isDone(p.status)).length }; });
    app.innerHTML = `${u.level === 'Division' && !u.isAdmin ? '' : `<div class="crumbs"><a href="#/">All divisions</a><span class="sep">/</span><span>${esc(D.circle)}</span><span class="sep">/</span><span>${esc(D.division)}</span></div>`}
      <div class="head"><div><h1 class="page-title">${esc(D.division)}</h1><p class="page-sub">${esc(D.circle)} circle · ${all.length} people in all cadres${API.mayEdit('hr', D.circle, D.division) ? (u.level === 'Circle' ? ' · your Circle HQ: you can make changes' : '') : ' · view only'}</p></div>
        <span class="sp"></span><a class="btn soft" href="#/explore/~beats/${enc(D.circle)}/${enc(D.division)}">Explore ›</a><a class="btn soft" href="#/places${u.level === 'Division' && !u.isAdmin ? '' : '/' + enc(D.division)}">Posting places</a><button class="btn soft" id="dlBtn">↓ Download staff list</button></div>
      <section class="hr-tasks" id="hrTasks">${tasksHtml(D, u)}</section>
      <div class="hr-ranges"><span class="faint">Range</span><div class="chips">
        <button class="chip ${H.range === 'all' ? 'on' : ''}" data-range="all">All<span class="n">${all.length}</span></button>
        ${ranges.map(r => `<button class="chip ${H.range === r ? 'on' : ''}" data-range="${esc(r)}">${esc(r)}<span class="n">${n(r)}</span></button>`).join('')}</div></div>
      <div class="tiles hr-cadres">${by.map(({ c, total, done }) => `<a class="tile${total ? '' : ' empty'}" href="${pageOf(c, D.own)}" data-open="${c.k}" style="text-decoration:none">
        <div class="ring" style="--p:${pct(done, total)}"><i>${pct(done, total)}%</i></div>
        <div class="t"><b>${esc(c.label)}</b><span class="num">${total} · ${done} ${c.k === 'FV' ? 'complete' : 'verified'}</span><br><span class="hr-open">Open ›</span></div></a>`).join('')}</div>
      <div class="toolbar hr-toolbar"><div class="chips"><button class="chip ${H.cadre === 'all' ? 'on' : ''}" data-cadre="all">All cadres<span class="n">${here.length}</span></button>
        ${by.filter(x => x.total).map(({ c, total }) => `<button class="chip ${H.cadre === c.k ? 'on' : ''}" data-cadre="${c.k}">${esc(SHORT[c.k] || c.k)}<span class="n">${total}</span></button>`).join('')}
        ${nEarly ? `<button class="chip early ${H.early ? 'on' : ''}" id="earlyF" title="Verified in an earlier round, not yet in this one">Verified earlier only<span class="n">${nEarly}</span></button>` : ''}</div>
        <label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="q" type="search" placeholder="Search name or place" value="${esc(H.q)}"></label></div>
      <div class="tablecard"><div class="tscroll"><table class="hr-table"><thead><tr><th>Name</th><th>Cadre</th><th>Range</th><th>Beat / place</th><th>Status</th></tr></thead><tbody>
        ${list.length ? list.map(p => { const st = STATUS[p.status] || [p.status, 'unverified']; return `<tr data-open="${p.cadre}" tabindex="0"><td><b>${esc(p.name)}</b>${p.desig && p.desig !== CAD[p.cadre].label && p.desig !== p.cadre ? `<div class="faint">${esc(p.desig)}</div>` : ''}</td>
          <td>${esc(p.cadre)}</td><td>${esc(p.range)}${p.range === 'Range not matched' || (p.rawRange && p.rawRange !== p.range && p.range !== 'Div HQ') ? `<div class="faint">${esc(p.rawRange)}</div>` : ''}</td>
          <td>${esc(p.place)}</td><td><span class="pill ${st[1]}">${esc(st[0])}</span>${earlyPill(p)}</td></tr>`; }).join('') : '<tr><td colspan="5" class="faint" style="padding:22px">No one here with this filter.</td></tr>'}
      </tbody></table></div></div>`;
    $('#dlBtn').onclick = () => window.HR_DOWNLOAD.open(D);
    wireTasks(D, u);
    app.querySelectorAll('[data-range]').forEach(b => b.onclick = () => { H.range = b.dataset.range; drawHome(); });
    app.querySelectorAll('[data-cadre]').forEach(b => b.onclick = () => { H.cadre = b.dataset.cadre; drawHome(); });
    if ($('#earlyF')) $('#earlyF').onclick = () => { H.early = !H.early; drawHome(); };
    $('#q').oninput = e => { H.q = e.target.value; const at = e.target.selectionStart; drawHome(); const i = $('#q'); i.focus(); i.setSelectionRange(at, at); };
    app.querySelectorAll('[data-open]').forEach(el => {
      const open = e => { e.preventDefault(); openCadre(el.dataset.open); };
      el.onclick = open; el.onkeydown = e => { if (e.key === 'Enter') open(e); };
    });
  }
  /** One line above the cadre tiles: the division's Posting places to verify, or confirmed (header.js draws it). */
  const placesStrip = (D, u) => window.HR_HEADER && window.HR_HEADER.placesStrip ? window.HR_HEADER.placesStrip(D.places, u, D.division) : '';
  /* ---------------- the division's task tracker ---------------- */
  // per cadre: verified, sheet downloaded, signed (ticked by the division), mailed to APCCF, PMC (marked by the division, approved by an admin)
  const STEPS = [['ver', 'Verification done'], ['dl', 'Sheet downloaded'], ['sign', 'Signed'], ['mail', 'Mailed to APCCF, PMC']];
  const TK = { open: (() => { try { return localStorage.getItem('hr-tasks2') === 'open'; } catch (e) { return false; } })() };
  const stOf = (D, k, s) => (D.tasks || []).find(t => t.cadre === k && t.step === s);
  const placesDone = p => !!(p && p.confirmed && !p.check);
  function tasksHtml(D, u) {
    const mine = API.mayEdit('hr', D.circle, D.division), p = D.places;   // the division, an admin, or a circle account on its Circle HQ
    const cads = CADRES.filter(c => D.people.some(x => x.cadre === c.k));
    // "Verification done" is done by itself once every person of the cadre is verified
    const allVer = k => { const ps = D.people.filter(x => x.cadre === k); return ps.length > 0 && ps.every(x => isDone(x.status)); };
    const doneOf = (k, s) => { const t = stOf(D, k, s); return s === 'ver' && allVer(k) || !!t && (s === 'mail' ? t.state === 'Approved' : !!t.state); };
    const total = cads.length * STEPS.length + (p ? 1 : 0), done = cads.reduce((a, c) => a + STEPS.filter(([s]) => doneOf(c.k, s)).length, 0) + (placesDone(p) ? 1 : 0);
    const waiting = cads.filter(c => (stOf(D, c.k, 'mail') || {}).state === 'Sent').length;
    const who = t => t && t.by ? ` title="${esc(t.by.split(' (')[0] + ', ' + t.on.slice(0, 10) + (t.apBy ? ' · ' + t.state.toLowerCase() + ' by ' + t.apBy + ', ' + t.apOn.slice(0, 10) : ''))}"` : '';
    const cell = (c, s) => {
      const t = stOf(D, c.k, s), st = t ? t.state : '', dis = mine ? '' : ' disabled';
      if (s === 'ver' && !st && allVer(c.k)) return `<td><span class="tk-c done" title="Every person is verified, so this is done"><i>✓</i>All verified</span></td>`;
      if (s !== 'mail') return `<td><button class="tk-c${st ? ' done' : ''}" data-tk="${c.k}|${s}"${dis}${who(t)} aria-pressed="${!!st}"><i>${st ? '✓' : ''}</i>${st ? esc(t.on.slice(0, 5)) : ''}</button></td>`;
      if (st === 'Sent') return `<td><span class="tk-c sent"${who(t)}><i>…</i>Sent · awaiting admin</span>${u.isAdmin ? `<span class="tk-ap"><button class="btn sm good" data-ap="${c.k}|1">Approve</button><button class="btn sm" data-ap="${c.k}|0">Return</button></span>` : mine ? `<button class="tk-undo" data-tk="${c.k}|mail|0" title="Not sent after all">Undo</button>` : ''}</td>`;
      if (st === 'Approved') return `<td><button class="tk-c done ok" data-tk="${c.k}|mail"${u.isAdmin ? '' : ' disabled'}${who(t)}><i>✓</i>Approved</button></td>`;
      return `<td><button class="tk-c${st === 'Returned' ? ' ret' : ''}" data-tk="${c.k}|mail"${dis}${who(t)}><i>${st === 'Returned' ? '!' : ''}</i>${st === 'Returned' ? 'Returned · send again' : mine ? 'Mark as sent' : ''}</button></td>`;
    };
    const pl = !p ? '' : placesDone(p) ? `<a class="tk-pl ok" href="#/places${u.level === 'Division' && !u.isAdmin ? '' : '/' + enc(D.division)}"><i>✓</i><b>Posting places verified</b><span>${p.ranges} ranges, ${p.beats} beats, ${p.places} places · confirmed ${esc(String(p.confirmed.on).slice(0, 10))}</span></a>`
      : `<a class="tk-pl" href="#/places${u.level === 'Division' && !u.isAdmin ? '' : '/' + enc(D.division)}"><i>!</i><b>Posting places</b><span>${p.check ? `${p.check} to verify` : 'not yet confirmed'} · ${p.ranges} ranges, ${p.beats} beats, ${p.places} places</span><em>${mine ? 'Verify places' : 'View'} ›</em></a>`;
    // two strips, like the Posting places one: the places, then the cadres' steps left (the table opens under it)
    const cadLeft = cads.reduce((a, c) => a + STEPS.filter(([s]) => !doneOf(c.k, s)).length, 0), cadsLeft = cads.filter(c => STEPS.some(([s]) => !doneOf(c.k, s))).length;
    const ct = cadLeft ? `<button class="tk-pl tk-cad" id="tkToggle" aria-expanded="${TK.open}"><i>!</i><b>Cadres</b><span>${cadLeft} task${cadLeft === 1 ? '' : 's'} left in ${cadsLeft} of ${cads.length} cadres${waiting ? ` · ${waiting} awaiting admin approval` : ''}</span><em>${TK.open ? 'Hide tasks ▴' : 'Show tasks ▾'}</em></button>`
      : `<button class="tk-pl tk-cad ok" id="tkToggle" aria-expanded="${TK.open}"><i>✓</i><b>Cadres</b><span>all ${cads.length * STEPS.length} tasks done</span><em>${TK.open ? 'Hide ▴' : 'Show ▾'}</em></button>`;
    return `${pl}${cads.length ? ct : ''}
      <div class="tk-b"${TK.open ? '' : ' hidden'}>
        <div class="tscroll"><table class="tk-t"><thead><tr><th>Cadre</th>${STEPS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>
        ${cads.map(c => { const ps = D.people.filter(x => x.cadre === c.k), v = ps.filter(x => isDone(x.status)).length;
          return `<tr><th><b>${esc(SHORT[c.k] || c.k)}</b><small class="${v === ps.length ? 'ok' : ''}">${v} of ${ps.length} verified</small></th>${STEPS.map(([s]) => cell(c, s)).join('')}</tr>`; }).join('')}
        </tbody></table></div>
        <p class="tk-note">${mine ? 'Tick each step when it is done. “Mailed to APCCF, PMC” is approved by the admin.' : 'Ticked by the division.'} Point at a tick to see who and when.</p></div>`;
  }
  function wireTasks(D, u) {
    const el = $('#hrTasks'); if (!el) return;
    const redraw = () => { el.innerHTML = tasksHtml(D, u); wireTasks(D, u); };
    $('#tkToggle').onclick = () => { TK.open = !TK.open; try { localStorage.setItem('hr-tasks2', TK.open ? 'open' : 'closed'); } catch (e) {} redraw(); };
    const send = async (action, body, b) => {
      b.disabled = true;
      try { const r = await guard(() => API.call(action, Object.assign({ division: D.division }, body))); if (H.data === D) { D.tasks = r.tasks; redraw(); } }
      catch (e) { b.disabled = false; }
    };
    el.querySelectorAll('[data-tk]').forEach(b => b.onclick = () => {
      const [k, s, off] = b.dataset.tk.split('|'), t = stOf(D, k, s);
      const done = off === '0' ? false : !(t && t.state && t.state !== 'Returned');
      if (s === 'ver' && done) { const ps = D.people.filter(x => x.cadre === k), v = ps.filter(x => isDone(x.status)).length;
        if (v < ps.length && !confirm(`${v} of ${ps.length} ${SHORT[k] || k} are verified on AranyaHR. Mark the verification as done anyway?`)) return; }
      send('taskSet', { cadre: k, step: s, done }, b);
    });
    el.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => { const [k, a] = b.dataset.ap.split('|'); send('taskApprove', { cadre: k, approve: a === '1' }, b); });
  }
  /** Opens a cadre's page at this division, with the range chosen here (and the right tab on the CDL+BS page). */
  function openCadre(k) {
    const c = CAD[k], D = H.data;
    if (c.tab) try { localStorage.setItem(c.tab[0], c.tab[1]); } catch (e) {}
    if (H.range === 'all') API.setRange(null);
    else {
      // not FV: its list is saved as a whole, so it always shows the whole division
      const ids = { off: [], cdl: [] }, known = { off: [], cdl: [] };
      D.people.forEach(p => { if (!known[p.mod]) return; known[p.mod].push(p.id); if (p.range === H.range) ids[p.mod].push(p.id); });
      API.setRange({ division: D.division, range: H.range, divs: { off: D.own.off.division, cdl: D.own.cdl.division }, ids, known });
    }
    location.href = pageOf(c, D.own);
  }

  /* ---------------- picker and overview (admins, circle and state users) ---------------- */
  let OV = null;
  const loadOverview = async force => { if (!OV || force) OV = await guard(() => API.call('overview')); return OV; };
  const sumOf = (r, ks) => ks.reduce((a, k) => { const x = r.c[k]; if (x) { a.total += x.total; a.done += x.done; } return a; }, { total: 0, done: 0 });
  async function renderPicker(circle) {
    const seq = now(), u = API.user, circ = !u.isAdmin && u.level === 'Circle' ? u.circle : '';
    if (!OV) OV = await guard(() => window.HR_LOADING.run(app, { title: 'Opening the divisions…', sub: circ ? circ + ' circle, all cadres' : 'West Bengal, all cadres', key: circ ? 'C:' + circ : 'WB',
      only: ['circles', 'divisions', 'FR', 'DFR', 'FG', 'FV', 'BS', 'AS', 'DEO', 'CDL', 'CDLA'] }, API.call('overview'), x => window.HR_LOADING.fromOverview(x, circ)));
    const o = await loadOverview();
    if (left(seq)) return;
    const circles = [...new Set(o.rows.map(r => r.circle))];
    if (circles.length === 1) circle = circles[0];
    const tile = (title, sub, s, href) => `<a class="tile${s.total ? '' : ' empty'}" href="${href}" style="text-decoration:none"><div class="ring" style="--p:${pct(s.done, s.total)}"><i>${pct(s.done, s.total)}%</i></div>
      <div class="t"><b>${esc(title)}</b><span>${esc(sub)}</span><br><span class="num">${s.total} people · ${s.done} verified</span></div></a>`;
    const ks = CADRES.map(c => c.k);
    if (!circle) {
      app.innerHTML = `<div class="head"><div><h1 class="page-title">Choose a circle.</h1><p class="page-sub">Then a division to see all its people, in every cadre.</p></div></div>
        ${u.isAdmin && o.pendingUsers ? `<div class="notice attn" style="margin:0 0 16px"><a href="#/users">${o.pendingUsers} account${o.pendingUsers > 1 ? 's' : ''} waiting for your approval ›</a></div>` : ''}
        <div class="tiles">${circles.map(c => { const rs = o.rows.filter(r => r.circle === c); const s = rs.reduce((a, r) => { const x = sumOf(r, ks); a.total += x.total; a.done += x.done; return a; }, { total: 0, done: 0 });
          return tile(c, rs.length + (rs.length === 1 ? ' division' : ' divisions'), s, '#/c/' + enc(c)); }).join('')}</div>`;
      return;
    }
    app.innerHTML = `${circles.length > 1 ? `<div class="crumbs"><a href="#/">All circles</a><span class="sep">/</span><span>${esc(circle)}</span></div>` : ''}
      <div class="head"><div><h1 class="page-title">${esc(circle)} circle.</h1><p class="page-sub">Choose a division.</p></div></div>
      <div class="tiles">${o.rows.filter(r => r.circle === circle).map(r => tile(r.division, 'Division', sumOf(r, ks), '#/d/' + enc(r.division))).join('')}</div>`;
  }
  /* ---------------- admin: approvals ---------------- */
  async function renderApprovals() {
    app.innerHTML = loader('Collecting what is waiting…', 'Asking every cadre…');
    // two light calls: the overview (from the cache; its "appr" counts are what waits for an admin in each cadre) and the Tasks tab.
    // The cadres' own approval screens read their full lists only when opened.
    const seq = now(), [ov, tk] = await Promise.all([loadOverview(true), API.call('taskPending').catch(() => null)]);
    if (left(seq)) return;
    const n = ks => ov.rows.reduce((a, r) => a + ks.reduce((b, k) => b + ((r.c[k] && r.c[k].appr) || 0), 0), 0);
    const box = (title, count, sub, href) => `<a class="tile" href="${href}" style="text-decoration:none"><div class="t"><b>${esc(title)}</b><span>${sub}</span><br><span class="num hr-big">${count}</span> <span class="faint">waiting</span></div></a>`;
    app.innerHTML = `<div class="head"><div><h1 class="page-title">Approvals.</h1><p class="page-sub">What is waiting for an admin, cadre by cadre. Each opens that cadre’s own approval screen.</p></div></div>
      <div class="tiles">
        ${box('User accounts', ov.pendingUsers, 'New accounts waiting for approval' + (ov.pendingExtra ? ` · ${ov.pendingExtra} would be a 2nd or later user of their division` : ''), '#/users')}
        <div class="tile"><div class="t"><b>Mailed to APCCF, PMC</b><span>Staff lists the divisions say they have mailed. Approve on the division’s page.</span><br><span class="num hr-big">${tk ? tk.rows.length : '—'}</span> <span class="faint">waiting</span>
          ${tk && tk.rows.length ? `<div class="tk-list">${[...new Set(tk.rows.map(r => r.division))].map(dv => `<a href="#/d/${enc(dv)}">${esc(dv)} · ${tk.rows.filter(r => r.division === dv).map(r => esc(SHORT[r.cadre] || r.cadre)).join(', ')}</a>`).join('')}</div>` : ''}</div></div>
        ${box('FR, DR/Fr, FG', n(['FR', 'DFR', 'FG']), 'Officers with corrections or additions sent by divisions', 'officers.html#/admin')}
        ${box('DL / CDL and Ban Sahayak', n(['CDL', 'CDLA', 'BS']), 'New DLs / CDLs and removals', 'cdl.html#/approvals')}
        ${box('Aranya Sathi and DEO', n(['AS', 'DEO']), 'Removals', 'cdl.html?set=sathi#/approvals')}
        <a class="tile" href="fv.html#/admin" style="text-decoration:none"><div class="t"><b>Forest Volunteers</b><span>Saves go in directly; every change is in the change log.</span><br><span class="hr-open">Open the change log ›</span></div></a>
      </div>`;
  }

  /* ---------------- admin: users ---------------- */
  const U = { data: null, filter: 'Pending approval', level: '', q: '', show: {} };
  async function renderUsers(reload) {
    if (!U.data || reload) { const seq = now(); app.innerHTML = loader('Reading the users…'); const d = await guard(() => API.call('users')); if (left(seq)) return; U.data = d; }
    const rows = U.data.rows, q = U.q.toLowerCase();
    const count = s => rows.filter(r => !s || r.status === s).length;
    const list = rows.filter(r => (!U.filter || r.status === U.filter) && (!U.level || r.level === U.level) && (!q || (r.name + r.email + r.division + r.circle + r.phone).toLowerCase().includes(q)));
    const chip = (v, t) => `<button class="chip ${U.filter === v ? 'on' : ''}" data-f="${v}">${t}<span class="n">${count(v)}</span></button>`;
    const pill = s => `<span class="pill ${s === 'Active' ? 'verified' : s === 'Pending approval' ? 'pending' : 'unverified'}">${esc(s)}</span>`;
    // a Division account's place among its division's Active and Waiting users, with who came before it
    const nthOf = r => !r.nth ? '' : `<span class="pill ${r.nth > 1 ? 'pending' : 'verified'} hr-nth">${ordinal(r.nth)} user</span>`
      + (r.before && r.before.length ? `<div class="faint">Already: ${r.before.map(b => esc(b.name) + ' (' + (b.status === 'Active' ? 'Active' : 'Waiting') + ')').join(', ')}</div>` : '');
    const where = r => r.level === 'Admin' ? '<span class="pill partial">Admin</span><div class="faint">all divisions, approvals, users</div>' : r.level === 'Division' ? `${esc(r.division)} ${nthOf(r)}<div class="faint">${esc(r.circle)}</div>` : r.level === 'Circle' ? `${esc(r.circle)} circle<div class="faint">views the circle; changes its Circle HQ</div>` : 'State<div class="faint">view only</div>';
    const sup = API.user.isSuper, mine = r => r.level !== 'Admin' || sup;   // only the superadmin changes an admin's account
    app.innerHTML = `<div class="head"><div><h1 class="page-title">Users.</h1><p class="page-sub">Every new account waits for your approval here.</p></div>
        ${API.user.isSuper ? '<span class="sp"></span><button class="btn primary" id="uNew">+ Create user</button>' : ''}</div>
      <div class="toolbar"><div class="chips">${chip('Pending approval', 'Waiting')}${chip('Active', 'Active')}${chip('Disabled', 'Disabled')}${chip('Rejected', 'Rejected')}${chip('', 'Everyone')}</div>
        <select id="ul" class="hr-select"><option value="">All levels</option>${['Division', 'Circle', 'State', 'Admin'].map(l => `<option ${U.level === l ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="uq" type="search" placeholder="Search name, email, division" value="${esc(U.q)}"></label></div>
      <div class="tablecard"><div class="tscroll"><table class="hr-table"><thead><tr><th>Name</th><th>For</th><th>Email · Mobile</th><th>Status</th><th>Password</th><th></th></tr></thead><tbody>
        ${list.length ? list.map(r => `<tr><td><b>${esc(r.name)}</b><div class="faint">${esc(r.desig)} · signed up ${esc(r.on)}</div><a class="u-chg" href="#/changes/by/${enc(r.email)}/${enc(r.name || '')}" title="Every change ${esc(r.name || r.email)} has made, all dates">See changes ›</a></td><td>${where(r)}</td>
          <td>${esc(r.email)}<div class="faint">${esc(r.phone)}</div></td><td>${pill(r.status)}${r.approvedBy ? `<div class="faint">${esc(r.approvedBy)}, ${esc(r.approvedOn)}</div>` : ''}</td>
          <td>${!sup ? (r.hasPassword ? '<span class="faint">set · admins can reset it</span>' : '<span class="faint">set at next sign-in</span>') : r.password ? (U.show[r.email] ? `<code>${esc(r.password)}</code>` : `<button class="btn sm ghost" data-a="show" data-e="${esc(r.email)}">Show</button>`) : '<span class="faint">set at next sign-in</span>'}</td>
          <td><div class="hr-acts">${!mine(r) ? `<span class="faint">managed by the superadmin</span>` : `${r.status === 'Pending approval' ? `<button class="btn sm good" data-a="approve" data-e="${esc(r.email)}">Approve</button><button class="btn sm" data-a="reject" data-e="${esc(r.email)}">Reject</button>`
            : r.status === 'Active' ? `<button class="btn sm" data-a="disable" data-e="${esc(r.email)}">Disable</button>` : `<button class="btn sm" data-a="enable" data-e="${esc(r.email)}">Enable</button>`}
            <button class="btn sm ghost" data-a="pass" data-e="${esc(r.email)}">Set password</button>
            ${sup && r.status === 'Active' ? (r.level === 'Admin' ? `<button class="btn sm ghost" data-a="unadmin" data-e="${esc(r.email)}">Remove admin</button>` : `<button class="btn sm ghost" data-a="admin" data-e="${esc(r.email)}">Make admin</button>`) : ''}`}</div></td></tr>`).join('') : '<tr><td colspan="6" class="faint" style="padding:22px">No one here.</td></tr>'}
      </tbody></table></div></div>
      <div class="tablecard" style="margin-top:18px;padding:14px 16px"><b>Superadmin</b> <span class="faint">(makes users and admins here)</span>
        <div class="faint" style="margin-top:6px">${U.data.accounts.map(a => `${esc(a.username)} · ${esc(a.name)} · last sign-in ${esc(a.last || 'not yet')}`).join('<br>')}</div></div>`;
    app.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { U.filter = b.dataset.f; renderUsers(); });
    $('#ul').onchange = e => { U.level = e.target.value; renderUsers(); };
    $('#uq').oninput = e => { U.q = e.target.value; const at = e.target.selectionStart; renderUsers(); const i = $('#uq'); i.focus(); i.setSelectionRange(at, at); };
    app.querySelectorAll('[data-a]').forEach(b => b.onclick = () => userAct(b.dataset.a, b.dataset.e, b));
    if ($('#uNew')) $('#uNew').onclick = () => newUser();
  }
  /** Superadmin only: make an account that works at once. */
  function newUser(ff = { level: 'Division' }) {
    const circles = U.data.circles || [], circle = circles.find(c => c.circle === ff.circle);
    const pw = ff.password || Math.random().toString(36).slice(2, 6) + Math.floor(1000 + Math.random() * 9000);
    const old = $('#uNewDlg'); if (old) old.remove();
    const el = document.createElement('div'); el.className = 'scrim on'; el.id = 'uNewDlg';
    el.innerHTML = `<div class="dialog hr-dl" role="dialog" aria-modal="true" aria-label="Create a user">
      <div class="dhead"><div><h2>Create a user</h2><div class="sub">The account works at once. Tell them their email and password.</div></div><button class="x" aria-label="Close">×</button></div>
      <div class="dbody"><form class="form" id="nf" novalidate style="margin-top:0">
        <label>Account for<div class="seg hr-seg">${['Division', 'Circle', 'State', 'Admin'].map(l => `<button type="button" data-level="${l}" class="${l === ff.level ? 'on' : ''}">${l}</button>`).join('')}</div></label>
        ${ff.level === 'Admin' ? '<div class="notice info" style="margin:0">An admin sees every division and cadre, approves changes and new accounts, and manages users and ranges. Only you can create admins.</div>' : ''}
        ${ff.level === 'State' || ff.level === 'Admin' ? '' : `<label>Circle<select name="circle"><option value="">— Choose —</option>${circles.map(c => `<option ${c.circle === ff.circle ? 'selected' : ''}>${esc(c.circle)}</option>`).join('')}</select></label>`}
        ${ff.level === 'Division' ? `<label>Division<select name="division" ${circle ? '' : 'disabled'}><option value="">— Choose —</option>${circle ? circle.divisions.map(d => `<option ${d === ff.division ? 'selected' : ''}>${esc(d)}</option>`).join('') : ''}</select></label>` : ''}
        <label>Email <span class="faint">(they sign in with it)</span><input name="email" type="email" value="${esc(ff.email || '')}"></label>
        <label>Name<input name="name" value="${esc(ff.name || '')}"></label>
        <div class="hr-two"><label>Designation<input name="desig" value="${esc(ff.desig || '')}"></label><label>Mobile number<input name="phone" inputmode="numeric" value="${esc(ff.phone || '')}"></label></div>
        <label>Password <span class="faint">(8+ characters)</span><input name="password" value="${esc(pw)}"></label>
        <button class="btn primary" type="submit">Create the account</button><div id="ferr" class="hr-err" role="alert"></div></form></div></div>`;
    document.body.appendChild(el);
    const f = $('#nf'), keep = () => { ['circle', 'division', 'email', 'name', 'desig', 'phone', 'password'].forEach(k => { if (f[k]) ff[k] = f[k].value; }); };
    const close = () => el.remove();
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('.x')) close(); });
    f.querySelectorAll('[data-level]').forEach(b => b.onclick = () => { keep(); ff.level = b.dataset.level; newUser(ff); });
    if (f.circle) f.circle.onchange = () => { keep(); ff.division = ''; newUser(ff); };
    f.onsubmit = e => {
      e.preventDefault(); keep();
      submitting(f, 'Creating…', async () => {
        const seq = now(); U.data = await API.call('userCreate', ff);
        close(); if (left(seq)) return; toast('Account made for ' + ff.email + '. It works now.'); U.filter = 'Active'; renderUsers();
      });
    };
  }
  async function userAct(a, email, btn) {
    if (a === 'show') { U.show[email] = 1; renderUsers(); return; }
    let body = { email }, action = { approve: 'userDecide', reject: 'userDecide', disable: 'userStatus', enable: 'userStatus', pass: 'userPassword', admin: 'userRole', unadmin: 'userRole' }[a];
    if (a === 'admin' || a === 'unadmin') { body.admin = a === 'admin'; if (!confirm((a === 'admin' ? 'Make ' + email + ' an admin? They will see every division, approve changes and manage users.' : 'Remove admin from ' + email + '? They go back to their own account.') + ' They will be signed out.')) return; }
    if (a === 'approve' || a === 'reject') body.approve = a === 'approve';
    if (a === 'disable' || a === 'enable') body.active = a === 'enable';
    if (a === 'pass') { const pw = prompt('New password for ' + email + ' (8+ characters):'); if (!pw) return; body.password = pw; }
    if (a === 'reject' && !confirm('Reject the account of ' + email + '?')) return;
    btn.disabled = true;
    const seq = now();
    try {
      const r = await API.call(action, body);
      if (r && r.rows) U.data = r;
      if (left(seq)) return;
      toast({ approve: 'Approved. Tell them they can sign in now.', reject: 'Rejected', disable: 'Disabled; they are signed out', enable: 'Enabled', pass: 'Password set', admin: 'Now an admin', unadmin: 'No longer an admin' }[a]);
      renderUsers();
    } catch (e) { toast(e.message, true); btn.disabled = false; }
  }

  /* ---------------- admin: ranges ---------------- */
  async function renderRanges(division) {
    if (!division) {
      app.innerHTML = loader('Opening the divisions…');
      const seq = now(), d = await guard(() => API.call('ranges'));
      if (left(seq)) return;
      const by = {}; d.divisions.forEach(x => (by[x.circle] = by[x.circle] || []).push(x.division));
      app.innerHTML = `<div class="head"><div><h1 class="page-title">Ranges.</h1><p class="page-sub">Each cadre writes its range in its own way. Here every spelling is joined to one range, so the range filter works across cadres. The cadre sheets are not changed.</p></div></div>
        ${Object.keys(by).map(c => `<h3 style="margin:18px 0 8px">${esc(c)}</h3><div class="chips">${by[c].map(x => `<a class="chip" href="#/ranges/${enc(x)}" style="display:inline-flex;align-items:center;text-decoration:none">${esc(x)}</a>`).join('')}</div>`).join('')}`;
      return;
    }
    app.innerHTML = loader(`Reading the ranges of ${division}…`, 'Matching every cadre’s spelling…');
    const seq = now(), d = await guard(() => API.call('ranges', { division }));
    if (!left(seq)) drawRanges(d);
  }
  function drawRanges(d) {
    app.innerHTML = `<div class="crumbs"><a href="#/ranges">All divisions</a><span class="sep">/</span><span>${esc(d.division)}</span></div>
      <div class="head"><div><h1 class="page-title">${esc(d.division)}: ranges.</h1><p class="page-sub">${d.ranges.length} ranges. Join each spelling that did not match to its range, or make it a new range.</p></div></div>
      <div class="chips" style="margin-bottom:18px">${d.ranges.map(r => `<span class="chip" style="display:inline-flex;align-items:center;cursor:default">${esc(r)}</span>`).join('') || '<span class="faint">No ranges yet.</span>'}</div>
      <div class="tablecard"><div class="tscroll"><table class="hr-table"><thead><tr><th>Spelling that did not match</th><th class="num">People</th><th>Join it to</th><th></th></tr></thead><tbody>
        ${d.unmatched.length ? d.unmatched.map((x, i) => `<tr><td><b>${esc(x.value)}</b></td><td class="num">${x.count}</td>
          <td><select class="hr-select" id="r${i}">${d.ranges.map(r => `<option>${esc(r)}</option>`).join('')}<option value="__new">A new range: “${esc(x.value)}”</option></select></td>
          <td><button class="btn sm soft" data-i="${i}">Save</button></td></tr>`).join('') : '<tr><td colspan="4" class="faint" style="padding:22px">Every range in this division is matched.</td></tr>'}
      </tbody></table></div></div>`;
    app.querySelectorAll('[data-i]').forEach(b => b.onclick = async () => {
      const x = d.unmatched[+b.dataset.i], sel = $('#r' + b.dataset.i).value;
      b.disabled = true;
      const seq = now();
      try { const r = await API.call('rangeAlias', { division: d.division, range: sel === '__new' ? x.value : sel, value: x.value }); H.data = null; toast('Saved'); if (!left(seq)) drawRanges(r); }
      catch (e) { toast(e.message, true); b.disabled = false; }
    });
  }

  /* ---------------- router ---------------- */
  function start() { renderWho(); if (!location.hash || location.hash === '#/' || location.hash === '#/signup') { history.replaceState(null, '', '#/'); } route(); }
  async function route() {
    SEQ++;
    app.classList.toggle('hr-wide', /^#\/(progress|placesdash|outs)/.test(location.hash));   // Task progress: the whole screen width
    const scrim = document.getElementById('chWait'); if (scrim) scrim.remove();   // the Changes page's loading card, if it was left mid-load
    renderWho();
    const parts = location.hash.replace(/^#\/?/, '').split('?')[0].split('/').map(decodeURIComponent), u = API.user;
    try {
      if (!u) {
        if (parts[0] === 'signup') await renderSignup(); else if (parts[0] === 'forgot') renderForgot(); else renderSignin();
        return;
      }
      if (parts[0] === 'd' && parts[1]) await renderHome(parts[1]);
      else if (parts[0] === 'c' && parts[1]) await renderPicker(parts[1]);
      else if ((parts[0] === 'dash' || parts[0] === 'admin') && (u.isAdmin || u.level !== 'Division')) await window.HR_DASH.render(app);
      else if (u.isAdmin && parts[0] === 'approvals') await renderApprovals();
      else if (u.isAdmin && parts[0] === 'changes') await window.HR_CHANGES.render(app);   // changes.js
      else if (u.isAdmin && parts[0] === 'progress') await window.HR_PROGRESS.render(app);   // progress.js
      else if (u.isAdmin && parts[0] === 'wbfs') await window.HR_WBFS.render(app);   // wbfs.js
      else if (u.isAdmin && parts[0] === 'placesdash') await window.HR_PLACESDASH.render(app);   // placesdash.js
      else if (u.isAdmin && parts[0] === 'outs') await window.HR_OUTS.render(app);   // outs.js: released and removed, every cadre
      else if (u.isAdmin && parts[0] === 'users') await renderUsers(true);
      else if (u.isAdmin && parts[0] === 'ranges') await renderRanges(parts[1]);
      else if (parts[0] === 'explore') await window.HR_EXPLORE.render(app, parts.slice(1));
      else if (parts[0] === 'places') await window.HR_PLACES.render(app, parts[1] || '');
      else await renderHome('');
    } catch (e) { /* toast already shown */ }
    if (parts[0] !== 'explore') window.scrollTo(0, 0);
  }
  window.HR_SHELL = { esc, loader, guard, CAD, pageOf, now, left, toast };   // for the dashboard (dash.js) and posting places (places.js)   // for the dashboard (dash.js)
  window.addEventListener('hashchange', route);
  route();
})();
