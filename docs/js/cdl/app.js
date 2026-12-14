// CDL+BS Verification and Update: screens. Data and rules are in store.js (CDL_STORE).
(function () {
  const S = window.CDL_STORE;
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#app'), drawer = $('#drawer'), scrim = $('#scrim'), modal = $('#modal');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = encodeURIComponent;
  // on a Circle HQ's page its own office reads "Circle HQ" (the saved value stays S.HQ, "Division HQ")
  const hqShow = r => r === 'Division HQ' && /Circle HQ$/i.test(ui.div || '') ? 'Circle HQ' : r;
  const STATUS = { missing: 'Missing info', ready: 'Ready to verify', problem: 'Problem', confirmed: 'Verified', remove: 'Removal pending', removed: 'Removed' };
  const SHORT = { 'Cleaning/Sweeping/Maintenance': 'Cleaning / Maint.', 'Forest Protection and Patrolling': 'Protection & Patrolling',
    'Human-Animal Conflict Management': 'Human-Animal Conflict', 'Night Guard/Security': 'Night Guard / Security' };
  const short = d => SHORT[d] || d;

  // cdl.html shows DL / CDL and Ban Sahayaks; cdl.html?set=sathi shows Aranya Sathis and DEOs (the same screens and columns).
  // Everyone but DL / CDL is added by the division and counts straight away; only Ban Sahayaks have a fixed pay.
  const SET = /[?&]set=sathi\b/.test(location.search) ? ['AS', 'DEO'] : ['CDL', 'BS'];
  // the tabs: DL/CDL always as two parts, engaged directly (CDLD) and through an agency (CDLA)
  const TABS = SET.includes('CDL') ? ['CDLD', 'CDLA'].concat(SET.filter(c => c !== 'CDL')) : SET.slice();
  const TAB_NAME = { CDLD: 'DL / CDL', CDLA: 'DL / CDL (Agency)' };
  const NAMES = { CDL: ['person', 'people', 'DL / CDL', 'a person'], BS: ['Ban Sahayak', 'Ban Sahayaks', 'Ban Sahayaks', 'a Ban Sahayak'],
    AS: ['Aranya Sathi', 'Aranya Sathis', 'Aranya Sathis', 'an Aranya Sathi'], DEO: ['DEO', 'DEOs', 'DEOs', 'a DEO'] };
  const CKEY = SET[0] === 'AS' ? 'cdl-cadre-sathi' : 'cdl-cadre';
  if (SET[0] === 'AS') { document.title = 'Aranya Sathi, DEO · AranyaHR'; $('#setName').textContent = 'Aranya Sathi and DEO'; }

  // view state for the division page
  // keep: people edited under the current filter stay in view until the filter changes
  // edit: the row being edited in the table { id, d: draft, newRange }
  // cadre: the tab in view (DL / CDL or Ban Sahayak); track: show what changed from the return (off unless switched on)
  const ui = { div: '', filter: 'all', range: '', mode: '', part: '', q: '', edit: null, keep: new Set(), steps: true, cadre: SET[0], track: false };
  // a tab: CDLD / CDLA are the DL/CDL list seen in part (ui.cadre CDL, ui.part, and the mode picker set to it)
  function setTab(t) {
    if (t === 'CDLD' || t === 'CDLA') Object.assign(ui, { cadre: 'CDL', part: t, mode: t === 'CDLD' ? 'Direct' : 'agency' });
    else Object.assign(ui, { cadre: t, part: '', mode: '' });
  }
  const tabOf = () => ui.cadre === 'CDL' && ui.part ? ui.part : ui.cadre;
  try {
    ui.steps = localStorage.getItem('cdl-steps') !== 'off';
    setTab(TABS.includes(localStorage.getItem(CKEY)) ? localStorage.getItem(CKEY) : TABS[0]);
    ui.track = localStorage.getItem('cdl-track') === 'on';
  } catch (e) { /* keep defaults */ }
  if (ui.cadre === 'CDL' && !ui.part) setTab('CDLD');
  const remember = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* fine */ } };
  const isBS = () => ui.cadre === 'BS';
  const direct = () => ui.cadre !== 'CDL';   // added by the division
  // who certifies a list (14-12-2026): in a division the DFO / DCF; in a Circle HQ the CF / CCF or the DFO / DCF
  const isChq = d => /Circle HQ$/i.test(d || ''), certBy = d => isChq(d) ? 'CF / CCF or DFO / DCF' : 'DFO / DCF';
  const people = n => NAMES[ui.cadre][n === 1 ? 0 : 1];
  // DL / CDL | Ban Sahayak tabs; inScope picks the divisions counted (all, one circle, one division)
  function tabs(inScope) {
    const n = c => S.divisions(c).filter(inScope).reduce((a, d) => a + d.counts.active, 0);
    return `<div class="tabs" role="tablist">${TABS.map(c => [c, TAB_NAME[c] || NAMES[c][2]]).map(([c, t]) =>
      `<button role="tab" aria-selected="${tabOf() === c}" class="tab ${tabOf() === c ? 'on' : ''}" data-act="cadre" data-v="${c}">${t}<span class="k">${n(c).toLocaleString('en-IN')}</span></button>`).join('')}</div>`;
  }

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600);
  }
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthOf = s => { const m = /(\d{2})-(\d{2})-(\d{4})/.exec(s || ''); return m ? MON[+m[2] - 1] + ' ' + m[3] : ''; };
  // verified in an earlier round, not yet in this one: "Last verified Nov 2026", in yellow
  const earlier = p => p && p.prevVer ? ` <span class="pill earlier" title="${esc('Verified in an earlier round' + (p.prevOn ? ' on ' + p.prevOn : '') + (p.prevBy ? ' by ' + p.prevBy : '') + '. Verify again for this round.')}">Last verified${monthOf(p.prevOn) ? ' ' + esc(monthOf(p.prevOn)) : ' earlier'}</span>` : '';
  const pill = (s, p) => `<span class="pill ${s}">${STATUS[s]}</span>${p && p.term && s !== 'remove' ? ` <span class="pill term" title="${esc(p.term.reason)}">${esc(S.MARKS[p.term.kind] || S.RECOMMEND)}</span>` : ''}${s !== 'confirmed' && s !== 'removed' ? earlier(p) : ''}${p && p.state === 'add-pending' ? ' <span class="pill added">New · awaiting approval</span>' : ''}`;
  function bar(c) {
    const t = c.active || 1, w = n => (n / t * 100).toFixed(1) + '%';
    return `<div class="bar"><i class="c" style="width:${w(c.confirmed)}"></i><i class="r" style="width:${w(c.ready)}"></i><i class="m" style="width:${w(c.missing)}"></i><i class="p" style="width:${w(c.problem)}"></i></div>`;
  }
  const legend = `<div class="legend"><span><i style="background:var(--good)"></i>Verified</span><span><i style="background:#9fd4a9"></i>Ready to verify</span><span><i style="background:var(--warn)"></i>Missing info</span><span><i style="background:var(--bad)"></i>Problem</span></div>`;

  // requests waiting for the admin, for this page's two cadres only
  const setPending = () => S.LIVE ? S.dashData().reduce((a, d) => a + SET.reduce((b, c) => b + ((d[c] && (d[c].added + d[c].remove)) || 0), 0), 0) : S.pending().filter(p => SET.includes(p.cadre)).length;
  /* ------------------------------------------------------------ header */
  function header() {
    const u = S.user, h = location.hash;
    $('#nav').innerHTML = u && u.role === 'admin' ? [
      ['#/', 'Dashboard', h === '#/' || h === ''], ['#/divisions', 'Divisions', h.startsWith('#/divisions') || h.startsWith('#/d/') || h.startsWith('#/c/')],
      ['#/approvals', 'Approvals' + (setPending() ? `<span class="count">${setPending()}</span>` : ''), h === '#/approvals'],
      ['index.html#/users', 'Users', false], ['#/log', 'Changes', h === '#/log']].map(([href, t, on]) => `<a href="${href}" class="${on ? 'on' : ''}">${t}</a>`).join('') : '';
    $('#who').innerHTML = u ? `<button class="menu-btn" data-act="menu"><span class="av">${esc(u.name.split(' ').map(w => w[0]).join('').slice(0, 2))}</span><span class="hide-sm">${esc(u.name)}</span></button>` : '';
  }
  function menu() {
    const u = S.user, m = $('#who .menu');
    if (m) { m.remove(); return; }
    $('#who').insertAdjacentHTML('beforeend', `<div class="menu"><div class="who-line"><b>${esc(u.name)}</b>${u.role === 'admin' ? 'Admin' : u.division ? esc(u.division) : 'Division operator'}${S.LIVE ? '' : ' · demo'}</div>
      ${S.LIVE ? '' : '<button data-act="reset">Reset the demo</button>'}<button data-act="signout">Sign out</button></div>`);
  }

  /* ------------------------------------------------------------ login */
  function login() {
    if (S.LIVE) { location.href = 'index.html'; return; }   // AranyaHR signs in
    app.innerHTML = `<div class="login card">
      <h1>Sign in</h1><p class="muted">DL / CDL and Ban Sahayak details and duties, division by division.</p>
      <div class="banner info">This is the demo: the names are made up and changes stay in this browser. Choose how you want to see it.</div>
      <div class="role">
        <button class="btn primary block" data-act="as-op">Try as a division operator</button>
        <button class="btn block" data-act="as-admin">Try as an admin (Aranya Bhawan)</button>
      </div></div>`;
  }

  /* ------------------------------------------------------------ division picker */
  function divCard(d) {
    const k = d.counts;
    return `<a class="div-card" href="#/d/${enc(d.division)}"><h3>${esc(d.division)}</h3>
      ${!k.all && direct() ? '<div class="muted">No ' + NAMES[ui.cadre][1] + ' added yet</div><div class="bar"></div><div class="faint">Open to add them</div>' : `
      <div class="muted">${k.active} ${people(k.active)} · <b style="color:var(--ink)">${k.confirmed}</b> verified</div>${bar(k)}
      <div class="faint">${d.certified ? '✔ Certified by ' + esc(d.certified.name) + ' on ' + esc(d.certified.on.slice(0, 10)) : k.missing + ' missing info · ' + k.ready + ' ready · ' + k.problem + ' problem'}</div>`}</a>`;
  }
  const sum = ds => ds.reduce((a, d) => { Object.keys(d.counts).forEach(k => { a[k] = (a[k] || 0) + d.counts[k]; }); return a; }, {});
  function picker() {
    const ds = S.divisions(tabOf()), byC = {}, t = sum(ds);
    ds.forEach(d => (byC[d.circle] = byC[d.circle] || []).push(d));
    const mine = S.user.division;
    app.innerHTML = `<div class="head"><div class="grow"><h1>${mine ? 'All divisions' : 'Choose your division'}</h1><p class="muted">${ds.length} divisions · ${(t.active || 0).toLocaleString('en-IN')} ${people(t.active)}.</p></div>${legend}</div>
      ${mine ? `<a class="mine-link card" href="#/d/${enc(mine)}">Your division: <b>${esc(mine)}</b> ›</a>` : ''}
      ${tabs(() => true)}` +
      Object.keys(byC).map(c => `<section class="circle"><h2><a href="#/c/${enc(c)}">${esc(c)} circle ›</a></h2><div class="divs">${byC[c].map(divCard).join('')}</div></section>`).join('');
  }
  function circlePage(c) {
    const ds = S.divisions(tabOf()).filter(d => d.circle === c);
    if (!ds.length) { app.innerHTML = '<p>Circle not found. <a href="#/">Back</a></p>'; return; }
    const t = sum(ds);
    app.innerHTML = `<div class="crumbs"><a href="#/${S.user.role === 'admin' ? 'divisions' : ''}">All divisions</a> › ${esc(c)} circle</div>
      <div class="head"><div class="grow"><h1>${esc(c)} circle</h1><p class="muted">${ds.length} divisions</p></div>${legend}</div>
      ${tabs(d => d.circle === c)}
      <div class="kpis">
        <div class="kpi"><div class="v num">${(t.active || 0).toLocaleString('en-IN')}</div><div class="l">${direct() ? NAMES[ui.cadre][1] : 'People working'}</div></div>
        <div class="kpi"><div class="v num" style="color:var(--good-ink)">${t.confirmed || 0}</div><div class="l">Verified</div></div>
        <div class="kpi"><div class="v num" style="color:var(--warn-ink)">${t.missing || 0}</div><div class="l">Missing info</div></div>
        <div class="kpi"><div class="v num" style="color:var(--bad-ink)">${t.problem || 0}</div><div class="l">Problems</div></div>
        <div class="kpi"><div class="v num">${ds.filter(d => d.certified).length} / ${ds.length}</div><div class="l">Divisions certified</div></div></div>
      ${t.active ? `<div class="card" style="margin-bottom:18px">${bar(t)}</div>` : ''}
      <div class="divs">${ds.map(divCard).join('')}</div>`;
  }

  /* ------------------------------------------------------------ division page */
  const agencyOf = p => String(p.agency || '').trim() || 'Agency not named';
  const modeOk = p => !ui.mode || p.cadre === 'BS' || (ui.mode === 'Direct' ? p.mode !== 'Through agency' : p.mode === 'Through agency' && (ui.mode === 'agency' || ui.mode === 'agency:' + agencyOf(p)));
  function visible() {
    const q = ui.q.trim().toLowerCase();
    return S.people(ui.div, ui.cadre).filter(p => {
      const s = S.status(p);
      if (ui.keep.has(p.id)) return true;
      if (ui.filter === 'added' ? p.state !== 'add-pending' : ui.filter === 'changed' ? !S.changed(p).length : ui.filter === 'early' ? !S.earlyOnly(p, s) : ui.filter !== 'all' && s !== ui.filter) return false;
      if (ui.range && p.range !== ui.range) return false;
      if (!modeOk(p)) return false;
      if (q && !(p.name.toLowerCase().includes(q) || (p.beat || '').toLowerCase().includes(q))) return false;
      return true;
    });
  }
  function division(div) {
    if (ui.div !== div) Object.assign(ui, { div, filter: 'all', range: '', mode: ui.part === 'CDLD' ? 'Direct' : ui.part === 'CDLA' ? 'agency' : '', q: '', edit: null, keep: new Set() });
    const info = S.divisions().find(d => d.division === div);
    if (!info) { app.innerHTML = '<p>Division not found. <a href="#/">Back</a></p>'; return; }
    const all = S.people(div, ui.cadre).filter(p => window.HR_API.inRange('cdl', p.id, div)), bs = direct();
    const partOk = p => !ui.part || (ui.part === 'CDLA') === (p.mode === 'Through agency');
    const c = S.counts(all.filter(partOk)), cert = S.certifiedBy(div, ui.cadre), mine = canEdit(div), lock = !!cert || !mine;
    const addBtn = lock ? '' : `<button class="btn soft" data-act="add">${bs ? '+ Add ' + NAMES[ui.cadre][3] : '+ Add a person not in the list'}</button>`;
    const rc = S.counts(all.filter(p => (!ui.range || p.range === ui.range) && modeOk(p)));
    // Direct / Through agency, and each agency by name (not for Ban Sahayaks, who have no mode)
    const inRg = all.filter(p => !ui.range || p.range === ui.range), ag = inRg.filter(p => p.mode === 'Through agency');
    const agencies = [...new Set(ag.map(agencyOf))].sort();
    const modeSel = ui.part !== 'CDLA' ? '' : `<select data-act="mode" aria-label="Agency"><option value="agency" ${ui.mode === 'agency' ? 'selected' : ''}>All agencies (${ag.length})</option>
      ${agencies.map(a => `<option value="agency:${esc(a)}" ${ui.mode === 'agency:' + a ? 'selected' : ''}>${esc(a)} (${ag.filter(p => agencyOf(p) === a).length})</option>`).join('')}</select>`;
    const ranges = [...new Set(all.map(p => p.range).filter(Boolean))].sort();
    const list = visible();
    const readyHere = list.filter(p => S.status(p) === 'ready');
    const chips = [['all', 'All'], ['missing', 'Missing info'], ['ready', 'Ready to verify'], ['problem', 'Problem'], ['confirmed', 'Verified'], ['early', 'Verified earlier only'], ['remove', 'Removal pending'], ['added', 'New'], ['changed', 'Changed']]
      .filter(([k]) => k === 'all' || (k === 'changed' ? ui.track && rc[k] : rc[k]) || ui.filter === k)
      .map(([k, t]) => `<button class="chip${k === 'early' ? ' early' : ''} ${ui.filter === k ? 'on' : ''}" data-act="filter" data-v="${k}">${t}<span class="k">${rc[k === 'all' ? 'all' : k]}</span></button>`).join('');

    app.innerHTML = `
      <div class="crumbs"><a href="#/${S.user.role === 'admin' ? 'divisions' : ''}">All divisions</a> › <a href="#/c/${enc(info.circle)}">${esc(info.circle)} circle</a></div>
      <div class="head"><div class="grow"><h1>${esc(div)}</h1><p class="muted">${c.active} ${bs ? people(c.active) : 'people working'} · ${ranges.length} ranges</p></div>
        <div class="prog card"><div class="row" style="justify-content:space-between"><div><span class="big num">${c.confirmed}</span> <span class="muted">of ${c.active} verified</span></div>
          ${lock ? '' : `<button class="btn sm ${S.canCertify(div, ui.cadre) ? 'good' : ''}" data-act="certify" ${S.canCertify(div, ui.cadre) ? '' : 'disabled title="Verify everyone first"'}>Certify list</button>`}</div>${bar(c)}${legend}</div></div>
      ${tabs(d => d.division === div)}
      ${window.HR_API.rangeBar('cdl', div)}
      ${mine ? '' : S.user.viewOnly || S.user.level === 'Circle' ? `<div class="banner info" style="margin-bottom:14px">You are looking at ${esc(div)}. Your account can only view${S.user.level === 'Circle' && S.user.hq ? ' here; you can change ' + esc(S.user.hq.division) : ''}; the division makes the changes.</div>`
        : `<div class="banner info" style="margin-bottom:14px">You are looking at ${esc(div)}. You can change only <a href="#/d/${enc(S.user.division)}">${esc(S.user.division)}</a>, your own division.</div>`}
      ${cert ? `<div class="cert" style="margin-bottom:14px">✔ Certified by ${esc(cert.name)}, ${esc(cert.desig)} on ${esc(cert.on)}. The list is locked.
          <div class="row" style="margin-top:8px"><button class="btn sm" data-act="print">Print certified list</button>${S.user.role === 'admin' ? '<button class="btn sm ghost" data-act="reopen">Reopen for changes</button>' : ''}</div></div>` : ''}
      ${ui.steps && !lock ? `<div class="steps">
        ${bs ? '<div class="step"><b><span class="n">1</span>Add your ' + NAMES[ui.cadre][1] + '</b>“+ Add ' + NAMES[ui.cadre][3] + '”. “Add &amp; next” keeps the form open for the next one.</div>'
          : '<div class="step"><b><span class="n">1</span>Pick a range</b>Work one range at a time.</div>'}
        <div class="step"><b><span class="n">2</span>Fill what is orange</b>Press ✎ (or the name) to open the form, fill it, then Save.</div>
        <div class="step"><b><span class="n">3</span>Verify</b>Press Verify on the row. It works once everything is filled.</div>
        <div class="step"><b><span class="n">4</span>Certify</b>When everyone is verified, the ${certBy(div)} certifies the list. <a href="#" data-act="hide-steps">Hide tips</a></div></div>` : ''}
      <div class="tools">
        <select data-act="range" aria-label="Range"><option value="">All ranges (${c.all})</option>${ranges.map(r => `<option ${r === ui.range ? 'selected' : ''} value="${esc(r)}">${esc(hqShow(r))} (${all.filter(p => p.range === r).length})</option>`).join('')}</select>
        ${modeSel}
        <input type="search" data-act="q" placeholder="Search name or beat" value="${esc(ui.q)}">
        ${bs ? '' : `<label class="switch"><input type="checkbox" data-act="track" ${ui.track ? 'checked' : ''}><span class="sl"></span>Track changes</label>`}
        <span class="sp"></span>
        ${addBtn}
      </div>
      <div class="chips">${chips}${ui.track && !bs ? `<span class="chg-key"><i></i>${rc.changed ? 'Changed from the return — point at it to see the old value' : 'Nothing changed from the return yet'}</span>` : ''}</div>
      <div class="tbl-wrap"><table class="people"><thead><tr>
        <th>Name</th>${lock ? '' : '<th class="acts-col"></th>'}${ui.cadre === 'BS' ? '' : '<th>Mode</th>'}<th>Engaged</th><th>District</th><th>${flatL() ? 'Range / Office' : 'Range / Beat'}</th><th>Place of work</th><th>Main duty</th><th>Other duties</th><th style="text-align:right">Pay (Rs)</th><th>Remarks</th></tr></thead>
        <tbody>${list.length ? list.map(p => rowHtml(p, lock)).join('') : `<tr><td colspan="12" class="empty-row">${bs && !all.length ? 'No ' + NAMES[ui.cadre][1] + ' added yet. Press “+ Add ' + NAMES[ui.cadre][3] + '”.' : 'No one here with this filter.'}</td></tr>`}</tbody></table></div>
      <div class="below"><div class="row">${addBtn}<span class="faint">${list.length} shown. Click a name to open all the details.</span></div>
        ${!lock && readyHere.length ? `<button class="btn good" data-act="confirm-ready">Verify all ${readyHere.length} ready${ui.range ? ' in ' + esc(ui.range) : ''}</button>` : ''}</div>
      ${outSection(div, lock)}
      `;
  }
  // Range picker: the division's ranges, or (last) add a new one; a new name goes into Posting places when the person is saved
  function rangeCtl(attr, ranges, val, isNew, dis = '') {
    return isNew || (val && !ranges.includes(val))
      ? `<input type="text" ${attr} value="${esc(val)}" placeholder="Name of the new range" ${dis}>`
      : `<select ${attr} ${dis}><option value="">— Choose —</option>${ranges.map(r => `<option ${r === val ? 'selected' : ''}>${esc(r)}</option>`).join('')}<option value="__new">＋ Add a new range…</option></select>`;
  }
  // the same for a beat or the name of a place: the division's list, the person's own value, and (last) add a new one
  function listCtl(f, list, val, isNew, none, add, ph, dis = '') {
    const all = H.merge(list, val ? [val] : []);
    return isNew || !all.length
      ? `<input type="text" data-f="${f}" value="${esc(val)}" placeholder="${ph}" autocomplete="off" ${dis}>`
      : `<select data-f="${f}" ${dis}><option value="">${none}</option>${all.map(x => `<option ${x === val ? 'selected' : ''}>${esc(x)}</option>`).join('')}<option value="__new">${add}</option></select>`;
  }
  // "New": a name the division's Posting places do not have yet (it is added when the person is saved)
  const newNote = (L, list, val) => L && L.canEdit && val && !H.inList(list, val) ? '<div class="new-note">New: added to Posting places when you save</div>' : '';
  /** After a save: a range, beat or place written for this person that the list does not have goes into Posting places. */
  function learnFrom(d) {
    if (!H.learn || !d || !d.range) return;
    const hq = d.range === S.HQ;
    H.learn('cdl', '', d.division || ui.div, { hq, range: hq ? '' : d.range, beat: hq ? '' : d.beat, kind: d.place, name: d.place && d.place !== 'Beat' && d.place !== 'Office' ? d.placeName : '' })
      .then(n => { if (n) { toast(n === 1 ? 'Also added to Posting places' : `Also added ${n} names to Posting places`); if (dr) drawRerender(); else render(); } })
      .catch(e => toast('Posting places: ' + e.message));
  }
  const ICON = {
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    save: '<path d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4z"/><path d="M8 4v5h7V4"/><rect x="8" y="13" width="8" height="5"/>',
    tick: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    cancel: '<path d="M6 6l12 12M18 6L6 18"/>' };
  // icon button; the label shows on hover
  const ibtn = (icon, tip, attrs, cls = '') => `<button type="button" class="ib ${cls}" data-tip="${esc(tip)}" aria-label="${esc(tip)}" ${attrs}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[icon]}</svg></button>`;
  const DATE_OK = /^(\d{2}-\d{2}-\d{4}|\d{4})$/;
  const canVerify = (p, d) => !p.flag && !S.missing(d).length && !(d._dateRaw && !DATE_OK.test(d._dateRaw));

  // released / removed from the division (07-12-2026): not counted; released come back straight away, removed through the admin
  function outSection(div, lock) {
    const out = S.outOf(div, ui.cadre); if (!out.length) return '';
    const row = p => { const back = p.state === 'add-pending', rel = S.outGroup(p) === 'released';
      return `<tr><td><b>${esc(p.name)}</b>${p.hrms ? `<div class="sub">HRMS ${esc(p.hrms)}</div>` : ''}</td><td><span class="pill ${rel ? 'out-rel' : 'out-gone'}">${esc(p.removal.reason === 'Moved to another division' ? 'Transferred' : p.removal.reason)}</span>${p.removal.to ? `<div class="sub">to ${esc(p.removal.to)}</div>` : ''}</td>
        <td>${esc(p.removal.remark || '')}</td><td class="faint">${esc(p.removal.by || '')}<br>${esc((p.removal.on || '').slice(0, 10))}</td>
        <td>${back ? '<span class="pill added">Restore awaiting approval</span>' : p.removal.change ? `<span class="pill added" title="${esc('Asked by ' + p.removal.change.by + ' on ' + p.removal.change.on)}">New reason awaiting approval: ${esc(p.removal.change.reason)}${p.removal.change.to ? ' to ' + esc(p.removal.change.to) : ''}</span>` : lock ? ''
          : `<div class="row" style="flex-wrap:nowrap;gap:6px"><button class="btn sm" data-act="restore" data-id="${esc(p.id)}" title="${rel ? 'Back in the list straight away' : 'The admin approves it'}">↺ Restore</button><button class="btn sm ghost" data-act="reason" data-id="${esc(p.id)}" title="Correct the reason">✎ Reason</button></div>`}</td></tr>`; };
    const grp = (g, title, note) => { const l = out.filter(p => S.outGroup(p) === g); if (!l.length) return '';
      return `<div class="out-grp ${g}"><div class="out-h"><b>${title}</b> <span class="k">${l.length}</span> <span class="faint">${note}</span></div>
        <div class="tbl-wrap"><table class="plain"><thead><tr><th>Name</th><th>Reason</th><th>Remark</th><th>Marked by</th><th></th></tr></thead><tbody>${l.map(row).join('')}</tbody></table></div></div>`; };
    return `<section class="out-sec"><h3>Released / removed from the division <span class="k">${out.length}</span> <span class="faint">not counted above</span></h3>
      ${grp('released', 'Released', 'out for now: transferred, absconding, not known… Restore brings them back straight away.')}
      ${grp('removed', 'Removed', 'out for good: terminated, resigned, deceased, regularised, duplicate… Restore needs the admin’s approval.')}</section>`;
  }
  function rowHtml(p, lock) {
    const ed = ui.edit && ui.edit.id === p.id ? ui.edit : null;
    if (ed) return rowEditHtml(p, ed);
    const s = S.status(p), m = S.missing(p), fill = f => m.includes(f) ? '<span class="fill">Fill</span>' : '';
    const gone = s === 'remove', id = esc(p.id);
    const date = p.date ? esc(p.date) + (/^\d{4}$/.test(p.date) ? ' <span class="sub">(year)</span>' : '') : fill('date');
    const vOk = s === 'ready';
    const acts = lock ? '' : `<td class="acts-col">${gone ? '' : `<div class="racts">
        ${ibtn('edit', 'Edit', `data-act="r-edit" data-id="${id}"`)}
        ${p.ver ? ibtn('tick', 'Verified', 'disabled', 'on') : ibtn('tick', vOk ? 'Verify' : p.flag ? 'Verify — resolve the problem first' : 'Verify — fill everything first', `data-act="r-verify" data-id="${id}" ${vOk ? '' : 'disabled'}`, 'verify')}</div>`}</td>`;
    // a cell whose fields differ from the return is marked; pointing at it shows the old value and who changed it
    const chg = ui.track ? S.changed(p) : [], o = S.original(p.id), bs = p.cadre === 'BS';
    const td = (fs, inner, cls = '', st = '') => {
      const f = fs.filter(x => chg.includes(x)), e = f.length && S.lastEdit(p.id, f[0]);
      const tip = f.map(x => `${S.LABEL[x]} was: ${S.show(x, o[x]) || '(blank)'}`).join('\n') + (e ? `\nChanged by ${e.by} on ${e.on}` : '');
      return `<td class="${cls}${f.length ? ' chg' : ''}"${f.length ? ` title="${esc(tip)}"` : ''}${st ? ` style="${st}"` : ''}>${inner}</td>`;
    };
    return `<tr data-id="${id}" class="${gone ? 'gone' : p.term ? 'term' : ''}">
      ${td(['name'], `<button class="nm linkish" data-act="open" data-id="${id}">${esc(p.name)}</button>${pill(s, p)}`)}${acts}
      ${bs ? '' : td(['mode', 'agency'], `${p.mode ? esc(p.mode) : fill('mode')}${p.agency ? `<div class="sub">${esc(p.agency)}</div>` : ''}`)}${td(['date'], date, 'num')}${td(['district'], p.district ? esc(p.district) : fill('district'))}
      ${td(['range', 'beat'], `${p.range ? esc(hqShow(p.range)) : fill('range')}${flatL() ? '' : `<div class="sub">${esc(p.beat)}</div>`}`)}
      ${td(['place', 'placeName'], `${p.place ? esc(placeLabel(p.place)) : fill('place')}${p.placeName ? `<div class="sub">${esc(p.placeName)}</div>` : m.includes('placeName') ? ' ' + fill('placeName') : ''}`)}
      ${td(['duty', 'details'], `${p.duty ? esc(short(p.duty)) : fill('duty')}${p.duty === 'Others' ? (m.includes('details') ? '<div class="sub" style="color:var(--warn-ink)">Write the duty details</div>' : `<div class="sub">${esc(p.details)}</div>`) : ''}`)}
      ${td(['other'], (p.other || []).map(x => `<span class="tag">${esc(short(x))}</span>`).join(''))}
      ${td(['pay'], p.pay != null ? Number(p.pay).toLocaleString('en-IN') : fill('pay'), 'num', 'text-align:right')}
      ${td(['remarks'], p.remarks ? `<div class="rmk">${esc(p.remarks)}</div>` : '')}</tr>`;
  }
  // The row in edit mode: every field right in the table
  function rowEditHtml(p, ed) {
    const d = ed.d, m = S.missing(d), id = esc(p.id), mc = f => m.includes(f) ? 'miss' : '';
    const all = S.people(ui.div, null), L = locs(ui.div);
    const ranges = pick(L && L.ranges, all.map(x => x.range).filter(r => r && r !== S.HQ), d.range !== S.HQ && d.range);
    const beats = pick(L && L.beats(d.range), all.filter(x => x.range === d.range).map(x => x.beat).filter(Boolean), d.beat);
    const at = atOf(d, ed);
    const sel = (f, opts, ph = '— Choose —') => `<select data-r="${f}" class="${mc(f)}"><option value="">${ph}</option>${opts.map(o => `<option value="${esc(o)}" ${o === d[f] ? 'selected' : ''}>${esc(f === 'place' ? placeLabel(o) : o)}</option>`).join('')}</select>`;
    const inp = (f, ph, extra = '') => `<input type="text" data-r="${f}" value="${esc(d[f])}" placeholder="${ph}" class="${mc(f)}" ${extra}>`;
    return `<tr data-id="${id}" class="editing">
      <td><button class="nm linkish" data-act="open" data-id="${id}" disabled>${esc(p.name)}</button>${pill(S.status(p), p)}</td>
      <td class="acts-col"><div class="racts">
        ${ibtn('cancel', 'Cancel', 'data-act="r-cancel"')}
        ${ibtn('save', 'Save', `data-act="r-save" data-id="${id}"`, 'save')}
        ${ibtn('tick', 'Save and verify', `data-act="r-verify" data-id="${id}" ${canVerify(p, d) ? '' : 'disabled'}`, 'verify')}</div></td>
      ${p.cadre === 'BS' ? '' : `<td>${sel('mode', S.MODES)}${d.mode === 'Through agency' ? inp('agency', 'Agency name') : ''}</td>`}
      <td><input type="text" data-r="date" value="${esc(d._dateRaw != null ? d._dateRaw : d.date)}" placeholder="dd-mm-yyyy or yyyy" class="${mc('date')}" size="11"></td>
      <td>${sel('district', S.DISTRICTS)}</td>
      ${flatL() ? `<td>${flatSel(d, mc('range'))}</td>` : `<td><select data-r="at" class="${mc('range')}"><option value="">— Posted at —</option>${['Division HQ', 'Range'].map(o => `<option value="${o}" ${o === at ? 'selected' : ''}>${esc(hqShow(o))}</option>`).join('')}</select>
        ${at === 'Range' ? `${rangeCtl(`data-r="range" class="${mc('range')}"`, ranges, d.range, ed.newRange)}${inp('beat', 'Beat (if any)', 'list="dl-rbeat"')}<datalist id="dl-rbeat">${beats.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}</td>`}
      <td>${L && d.range ? placePicker(L, d, ed, 'data-r') : ''}${sel('place', placesOf(d.range, at))}${!L && d.place && d.place !== 'Beat' ? inp('placeName', 'Name of the place', 'list="dl-rplace"') + opts('dl-rplace', placeNames(L, d)) : ''}</td>
      <td>${sel('duty', S.DUTIES, '— Main duty —')}${d.duty === 'Others' ? inp('details', 'Write the actual work') : ''}</td>
      <td>${(d.other || []).map(o => `<span class="tag">${esc(short(o))}</span>`).join('')}<div class="sub">Change in the full details</div></td>
      <td class="num" style="text-align:right">${p.cadre === 'BS' ? S.BS_PAY.toLocaleString('en-IN') + '<div class="sub">fixed</div>' : `<input type="number" data-r="pay" value="${d.pay == null ? '' : esc(d.pay)}" class="${mc('pay')}" min="0" style="width:90px;text-align:right">`}</td>
      <td><input type="text" data-r="remarks" class="optional" value="${esc(d.remarks)}" placeholder="${REMARK_HINT}" title="Optional" style="min-width:220px"></td></tr>`;
  }
  // Posted at: Division HQ is kept as the range value; "Range" waits for a range to be picked
  const atOf = (d, h) => d.range === S.HQ ? 'Division HQ' : d.range || h.at === 'Range' ? 'Range' : '';
  // APM / GDD: offices and ranges side by side, no Division HQ and no beats. An office's own staff have "Office" as place of work.
  const flatL = () => { const L = locs(ui.div); return L && L.flat ? L : null; };
  const isOff = r => { const L = flatL(); return !!(L && r && r !== S.HQ && L.isOffice(r)); };
  const FLAT_PLACES = S.RANGE_PLACES.filter(x => x !== 'Beat');
  const placesOf = (range, at) => isOff(range) ? ['Office'] : flatL() && range && range !== S.HQ ? FLAT_PLACES : range === S.HQ ? S.DIV_PLACES : at === 'Range' ? S.RANGE_PLACES : S.PLACES;
  // the division's posting places offered in the range, beat and place fields; typing a new name still works
  const H = window.HR_API, locs = div => H && H.places ? H.places('cdl', '', div, () => { if (dr) drawRerender(); else render(); }) : null;
  const opts = (id, list) => `<datalist id="${id}">${list.map(x => `<option value="${esc(x)}">`).join('')}</datalist>`;
  function placeNames(L, d) {   // the beat's places first, then the rest of the range (or the Division HQ's)
    if (!L) return [];
    const rg = d.range === S.HQ ? '' : d.range, a = rg && d.beat ? L.places(rg, d.beat) : [];
    return a.concat(L.places(rg, '').filter(x => !a.includes(x)));
  }
  // the division's own list when it has one (plus what the person already has); else what others in the division have
  const pick = (fromList, fromPeople, current) => fromList && fromList.length ? H.merge(fromList, current ? [current] : []) : H.merge(fromPeople, []);
  /** "Find the place": one pick fills Posted at, range, beat, place of work and the name of the place. */
  function fillFromList(d, h, label) {
    const L = locs(d.division || ui.div), o = L && L.option(label); if (!o) return false;
    const fit = (k, list) => list.includes(k) ? k : 'Other';
    if (o.kind === 'hq') Object.assign(d, { range: S.HQ, beat: '', place: 'Division office', placeName: '' });
    else if (!o.range) Object.assign(d, { range: S.HQ, beat: '', place: o.type === 'Office' ? 'Division office' : fit(L.placeOf(o.type), S.DIV_PLACES), placeName: o.name });
    else if (o.kind === 'range') Object.assign(d, { range: o.range, beat: '', place: L.isOffice && L.isOffice(o.range) ? 'Office' : 'Range office', placeName: L.isOffice && L.isOffice(o.range) ? L.canon(o.range) : '' });
    else if (o.kind === 'beat') Object.assign(d, { range: o.range, beat: o.beat, place: 'Beat', placeName: '' });
    else Object.assign(d, { range: o.range, beat: o.beat, place: o.type === 'Office' ? 'Range office' : fit(L.placeOf(o.type), S.RANGE_PLACES), placeName: o.name });
    if (d.place === 'Range office' || d.place === 'Division office') d.placeName = d.placeName && o.type !== 'Office' ? d.placeName : o.kind === 'place' ? o.name : '';
    h.at = d.range === S.HQ ? '' : 'Range'; h.newRange = h.newBeat = h.newPlace = false;
    return true;
  }
  const findBox = (L, dis, id) => L ? `<div class="field find-place"><label>Find the place <span class="faint">— type a few letters, then pick</span></label>
    <input type="search" data-find="${id}" list="dl-find-${id}" placeholder="e.g. Dobanki, Sukna Range HQ, Division HQ" autocomplete="off" ${dis}>${opts('dl-find-' + id, L.options())}
    <div class="faint find-hint">Fills Posted at, range, beat and place below. A place not in the list can still be written in by hand.</div></div>` : '';
  /* Place: after the range and beat, every place right there (in the beat, else at the Range HQ, else at the Division HQ), "at the beat
     itself", or a new place. Picking one fills the place of work from its kind; a new place asks for its kind. */
  const atKind = d => d.range === S.HQ ? 'Division office' : d.beat ? 'Beat' : isOff(d.range) ? 'Office' : 'Range office';
  const atLabel = d => d.range === S.HQ ? placeLabel('Division office') : d.beat ? 'Beat office' : isOff(d.range) ? d.range + ' (the office itself)' : 'Range office';
  // "Beat" as a place of work is the beat office (kept as "Beat" in the sheet)
  // the stored value stays "Division office"; in a Circle HQ it reads "Circle HQ Office" (as hqShow does for the range)
  const placeLabel = k => k === 'Beat' ? 'Beat office' : k === 'Division office' && /Circle HQ$/i.test(ui.div || '') ? 'Circle HQ Office' : k;
  const whereLabel = d => d.range === S.HQ ? 'at the Division HQ' : d.beat ? 'in ' + d.beat : isOff(d.range) ? 'at ' + d.range : 'at the Range HQ of ' + d.range;
  const choices = (L, d) => L ? L.at(d.range === S.HQ ? '' : d.range, d.range === S.HQ ? '' : d.beat) : [];
  function placePicker(L, d, h, attr, dis = '') {
    if (h.newPlace) return `<input type="text" ${attr}="placeName" value="${esc(d.placeName)}" placeholder="Name of the new place" autocomplete="off" ${dis}>
      <button type="button" class="linkish pl-back" data-pickback="1">← back to the list</button>`;
    const list = choices(L, d), same = x => String(x).toLowerCase() === String(d.placeName || '').toLowerCase();
    const cur = d.placeName && !list.some(x => same(x.name)) ? [{ name: d.placeName, type: '', own: true }] : [];
    const v = d.place === 'Office' && isOff(d.range) ? '__at' : d.placeName ? 'p:' + d.placeName : d.place === atKind(d) ? '__at' : '';
    return `<select ${attr}="pick" ${dis}><option value="">— Choose the place —</option><option value="__at" ${v === '__at' ? 'selected' : ''}>${atLabel(d)}</option>
      ${list.concat(cur).map(x => `<option value="p:${esc(x.name)}" ${v === 'p:' + x.name || (x.own && d.placeName) && v === 'p:' + x.name ? 'selected' : ''}>${esc(x.name)}${x.type ? ' — ' + esc(x.type) : x.own ? ' — as written now' : ''}</option>`).join('')}
      <option value="__new">＋ Add a new place ${esc(whereLabel(d))}…</option></select>`;
  }
  function applyPick(d, h, v) {
    if (v === '__at') Object.assign(d, { place: atKind(d), placeName: isOff(d.range) ? d.range : '' });
    else if (v === '__new') { h.newPlace = true; d.placeName = ''; if (['Beat', 'Range office', 'Division office', 'Office'].includes(d.place)) d.place = ''; return; }
    else if (v.indexOf('p:') === 0) { d.placeName = v.slice(2); d.place = ''; kindFromList(d); if (!d.place) d.place = 'Other'; }
    else Object.assign(d, { place: '', placeName: '' });
    h.newPlace = false;
  }
  // the row editor's "Posted at" in a division of offices and ranges: one list, no Division HQ, no beat
  function flatSel(d, cls) {
    const L = flatL(), og = (t, l) => l.length ? `<optgroup label="${t}">${l.map(r => `<option value="${esc(r)}" ${r === L.canon(d.range) ? 'selected' : ''}>${esc(r)}</option>`).join('')}</optgroup>` : '';
    const own = d.range && d.range !== S.HQ && !L.ranges.includes(L.canon(d.range)) ? `<option value="${esc(d.range)}" selected>${esc(d.range)} — as written now</option>` : '';
    return `<select data-r="range" class="${cls}"><option value="">— Posted at —</option>${og('Offices', L.ranges.filter(L.isOffice))}${og('Ranges', L.ranges.filter(r => !L.isOffice(r)))}${own}</select>`;
  }
  /* ---- "Posted at" (locpick.js, the dropdowns): Posted at → Beat → Place, each with "＋ Add …"; Place of work follows ---- */
  /** The person's range, beat, place of work and place name → the picker's value. */
  function lpValue(d, L) {
    const hit = d.placeName && L.place(d.range === S.HQ ? '' : d.range, d.placeName), type = hit ? hit.type : '';
    if (d.range === S.HQ) return { at: 'hq', range: '', beat: '', name: ['Division office', ''].includes(d.place) ? '' : d.placeName, type };
    if (!d.range) return { at: '', range: '', beat: '', name: '', type: '' };
    if (d.beat) return d.placeName && d.place !== 'Beat' ? { at: 'place', range: d.range, beat: d.beat, name: d.placeName, type } : d.place === 'Beat' ? { at: 'beatoffice', range: d.range, beat: d.beat, name: '', type: '' } : { at: '', range: d.range, beat: d.beat, name: '', type: '' };
    if (d.placeName && d.place !== 'Range office' && d.place !== 'Office') return { at: 'place', range: d.range, beat: '', name: d.placeName, type };
    return d.place === 'Range office' || d.place === 'Office' ? { at: 'rangehq', range: d.range, beat: '', name: '', type: '' } : { at: '', range: d.range, beat: '', name: '', type: '' };
  }
  /** A pick → the person's fields: Place of work from the kind of place (a tower is a Watch tower; an office is the Range or Division office). */
  function lpApply(d, h, v, L) {
    const kind = (type, hq) => type === 'Office' ? (hq ? 'Division office' : 'Range office') : ((k, ok) => ok.includes(k) ? k : 'Other')(L.placeOf(type), hq ? S.DIV_PLACES : S.RANGE_PLACES);
    if (v.at === 'hq') Object.assign(d, { range: S.HQ, beat: '', place: v.name ? kind(v.type, true) : 'Division office', placeName: v.name || '' });
    else if (v.at === 'rangehq') Object.assign(d, { range: v.range, beat: '', place: L.isOffice && L.isOffice(v.range) ? 'Office' : 'Range office', placeName: L.isOffice && L.isOffice(v.range) ? L.canon(v.range) : '' });
    else if (v.at === 'beatoffice') Object.assign(d, { range: v.range, beat: v.beat, place: 'Beat', placeName: '' });
    else if (v.at === 'place') Object.assign(d, { range: v.range, beat: v.beat, place: v.type ? kind(v.type, false) : d.place || 'Other', placeName: v.name });
    else Object.assign(d, { range: v.range, beat: v.beat, place: '', placeName: '' });
    h.at = d.range === S.HQ ? '' : d.range ? 'Range' : '';
  }
  function mountLp() {
    const box = $('#lpBox', drawer); if (!box || !dr) return;
    const d = dr.draft, L = locs(d.division); if (!L) return;
    const p = d.id ? S.find(dr.id) : null, lock = S.locked(d.division, d.cadre) || (p && p.state === 'remove-pending') || !canEdit(d.division);
    dr.lpst = dr.lpst || { step: '', q: '' };
    const v = lpValue(d, L);
    window.HR_LOCPICK.mountSelects(box, { L, value: v, st: dr.lpst, dis: lock ? 'disabled' : '', missing: false, kind: window.HR_LOCPICK.done(v) ? placeLabel(d.place) : '',
      mod: 'cdl', circle: '', division: d.division, toast,
      pick: nv => { lpApply(d, dr, nv, locs(d.division)); drawRerender(); }, redraw: () => drawRerender(), added: () => {} });
  }
  /** A new beat or range: the place starts again from "at the beat itself". */
  function placeReset(d, h, rangeChanged) {
    const L = locs(d.division || ui.div);
    if (rangeChanged && d.beat && (!L || !H.inList(L.beats(d.range), d.beat))) d.beat = '';   // a beat of another range goes
    h.newPlace = false; h.newBeat = h.newBeat && !rangeChanged; d.placeName = ''; d.place = d.range && d.range !== S.HQ ? atKind(d) : d.place;
    if (d.place === 'Office' && isOff(d.range)) d.placeName = L ? L.canon(d.range) : d.range;   // "Office: WBSFDA"
  }
  /** A place picked from the list sets its kind ("Dobanki Watch Tower" → Watch tower). */
  function kindFromList(d) {
    const L = locs(d.division || ui.div), x = L && d.placeName && L.place(d.range === S.HQ ? '' : d.range, d.placeName);
    if (x) {
      const k = x.type === 'Office' ? (d.range === S.HQ ? 'Division office' : isOff(d.range) ? 'Office' : 'Range office') : L.placeOf(x.type);
      if (placesOf(d.range, d.range === S.HQ ? 'Division HQ' : 'Range').includes(k)) d.place = k;
    }
  }
  function setAt(d, h, v) {
    if (v === 'Division HQ') { d.range = S.HQ; d.beat = ''; h.at = ''; }
    else { if (d.range === S.HQ) d.range = ''; h.at = v; }
    if (d.place && !placesOf(d.range, atOf(d, h)).includes(d.place)) d.place = '';
  }
  function readRow(t) {
    const d = ui.edit.d, f = t.dataset.r, v = t.value;
    if (f === 'at') setAt(d, ui.edit, v);
    else if (f === 'date') { const x = v.trim(); d._dateRaw = x; d.date = DATE_OK.test(x) ? x : ''; }
    else if (f === 'pay') d.pay = v === '' ? null : Number(v);
    else if (f === 'duty') { d.duty = v; d.other = (d.other || []).filter(o => o !== v); }
    else { d[f] = v; if (f === 'placeName') kindFromList(d); }
  }
  function rowVerifyState() {
    const b = $('tr.editing [data-act=r-verify]'); if (b) b.disabled = !canVerify(S.find(ui.edit.id), ui.edit.d);
  }
  const FIELDS = ['name', 'hrms', 'mode', 'agency', 'date', 'district', 'range', 'beat', 'place', 'placeName', 'duty', 'other', 'details', 'pay', 'remarks'];
  const REMARK_HINT = 'Add if you want to add anything here, otherwise leave it blank';
  function saveRow(thenVerify) {
    const ed = ui.edit, d = ed.d, id = ed.id;
    if (d._dateRaw && !DATE_OK.test(d._dateRaw)) { toast('Engaged date: write it as dd-mm-yyyy, or just the year'); return; }
    const ch = {}; FIELDS.forEach(f => { ch[f] = d[f]; });
    if (d.cadre === 'BS') Object.assign(ch, { mode: 'Direct', pay: S.BS_PAY });
    if (ch.mode !== 'Through agency') ch.agency = '';
    if (ch.place === 'Beat' || !ch.place) ch.placeName = '';
    if (ch.range) ch.range = ch.range.trim();
    const n = S.update(id, ch); ui.edit = null; ui.keep.add(id);
    learnFrom(Object.assign({ division: ui.div }, ch));
    if (thenVerify) { verifyOne(id); return; }
    render(); toast(n ? 'Saved' : 'No changes');
    if (S.status(S.find(id)) === 'ready') askVerify(id);
  }
  function verifyOne(id) {
    ui.keep.add(id); const r = S.confirm([id]);
    toast(r.done ? 'Verified' : 'Saved. Fill everything to verify'); render();
  }
  function askVerify(id) {
    const p = S.find(id);
    openModal(`<h2>Verify ${esc(p.name)}?</h2><p class="muted">All the details are filled. Verify them now if they are correct.</p>
      <div class="acts"><button class="btn" data-act="mclose">Not now</button><button class="btn good" data-act="av-yes" data-id="${esc(id)}">Verify</button></div>`);
  }

  /* ------------------------------------------------------------ person drawer */
  let dr = null;   // { id | null (new), draft, list: ids for prev/next }
  function openPerson(id, list) {
    const p = S.find(id); if (!p) return;
    dr = { id, draft: JSON.parse(JSON.stringify(p)), list: list || visible().map(x => x.id) };
    drawRender(); drawer.classList.add('on'); scrim.classList.add('on'); drawer.setAttribute('aria-hidden', 'false');
  }
  function openNew() {
    const info = S.divisions().find(x => x.division === ui.div), near = S.people(ui.div, null).find(x => x.district) || {};
    dr = { id: null, list: [], draft: { cadre: ui.cadre, name: '', circle: info.circle, division: ui.div, mode: isBS() || ui.part === 'CDLD' ? 'Direct' : ui.part === 'CDLA' ? 'Through agency' : '', agency: '', date: '', district: near.district || '',
      range: ui.range || '', beat: '', place: '', placeName: '', duty: '', other: [], details: '', pay: isBS() ? S.BS_PAY : null, remarks: '' } };
    drawRender(); drawer.classList.add('on'); scrim.classList.add('on'); drawer.setAttribute('aria-hidden', 'false');
    setTimeout(() => { const n = $('[data-f=name]', drawer); n && n.focus(); }, 260);
  }
  function closeDrawer() { dr = null; drawer.classList.remove('on'); scrim.classList.remove('on'); drawer.setAttribute('aria-hidden', 'true'); }

  function drawRender() { drawRender0(); mountLp(); }
  function drawRender0() {
    const d = dr.draft, p = dr.id ? S.find(dr.id) : null, s = p ? S.status(Object.assign({}, p, d, { ver: p.ver })) : 'missing';
    const bs = d.cadre === 'BS', certified = S.locked(d.division, d.cadre);
    const lock = certified || (p && p.state === 'remove-pending') || !canEdit(d.division);
    const m = S.missing(d), miss = f => m.includes(f) ? 'miss' : '';
    const req = f => (bs ? S.REQUIRED_BS : S.REQUIRED).includes(f) ? ' <span class="req">*</span>' : '';
    const dis = lock ? 'disabled' : '';
    const i = dr.list.indexOf(dr.id);
    const yearOnly = /^\d{4}$/.test(d.date || '');
    const isoDate = /^(\d{2})-(\d{2})-(\d{4})$/.exec(d.date || '');
    const L = locs(d.division), ranges = pick(L && L.ranges, S.people(d.division, null).map(x => x.range).filter(r => r && r !== S.HQ), d.range !== S.HQ && d.range);
    const at = atOf(d, dr), o = p && S.original(p.id), chg = p && ui.track ? S.changed(Object.assign({}, p, d)) : [];
    const was = f => chg.includes(f) ? `<div class="was">Was: ${esc(S.show(f, o[f]) || '(blank)')}</div>` : '';
    const beats = pick(L && L.beats(d.range), S.people(d.division, null).filter(x => x.range === d.range).map(x => x.beat).filter(Boolean), d.beat);
    const sim = !p ? S.similar(d.division, d.name, d.cadre) : [];
    const field = (f, inner, extra = '') => `<div class="field ${miss(f)}"><label>${S.LABEL[f]}${req(f)}</label>${inner}${extra}${was(f)}</div>`;
    const text = (f, list) => `<input type="text" data-f="${f}" value="${esc(d[f])}" ${dis} ${list ? `list="dl-${f}"` : ''}>${list ? `<datalist id="dl-${f}">${list.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}`;
    const sel = (f, opts) => `<select data-f="${f}" ${dis}><option value="">— Choose —</option>${opts.map(o => `<option value="${esc(o)}" ${o === d[f] ? 'selected' : ''}>${esc(f === 'place' ? placeLabel(o) : o)}</option>`).join('')}</select>`;

    drawer.innerHTML = `
      <div class="dr-head"><div style="flex:1;min-width:0"><h2>${p ? esc(p.name) : 'Add ' + NAMES[d.cadre][3]}</h2>
        <div class="row" style="gap:6px;margin-top:3px">${d.cadre !== 'CDL' ? '<span class="pill bs">' + NAMES[d.cadre][0] + '</span>' : ''}${p ? pill(s, p) : d.cadre !== 'CDL' ? '' : '<span class="pill added">New person</span>'}${p && p.updOn ? `<span class="faint">Last change ${esc(p.updOn)} by ${esc(p.updBy)}</span>` : ''}</div></div>
        ${p ? `<button class="btn sm ghost" data-act="prev" ${i <= 0 ? 'disabled' : ''} aria-label="Previous">‹</button><button class="btn sm ghost" data-act="next" ${i < 0 || i >= dr.list.length - 1 ? 'disabled' : ''} aria-label="Next">›</button>` : ''}
        <button class="btn sm ghost" data-act="close" aria-label="Close">✕</button></div>
      <div class="dr-body">
        ${p && p.flag ? `<div class="banner bad"><b>Problem:</b> ${esc(p.flag)}<div class="row"><button class="btn sm" data-act="flag-keep">They are different people</button><button class="btn sm danger" data-act="flag-dup">This one is the duplicate — remove</button></div></div>` : ''}
        ${p && p.state === 'remove-pending' ? `<div class="banner warn"><b>${S.outGroup(p) === 'released' ? 'Released from the division' : 'Removed'}:</b> ${esc(p.removal.reason)}${p.removal.to ? ' to ' + esc(p.removal.to) : ''}${p.removal.remark ? ' — ' + esc(p.removal.remark) : ''}. Waiting for admin approval.
          ${certified ? '' : '<div class="row"><button class="btn sm" data-act="undo-remove">Undo — still working</button></div>'}</div>` : ''}
        ${p && p.term && p.state === 'active' ? `<div class="banner term"><b>${esc(S.MARKS[p.term.kind] || S.RECOMMEND)}:</b> ${esc(p.term.reason)} <span class="faint">· ${esc(p.term.by)}, ${esc(p.term.on)}</span>
          <div class="muted">Stays in the list and is still verified.</div>${lock ? '' : '<div class="row"><button class="btn sm" data-act="term-undo">Take the mark off</button></div>'}</div>` : ''}
        ${p && p.state === 'add-pending' ? '<div class="banner info">Added by the division. The admin approves new people before they count.</div>' : ''}
        ${certified ? '<div class="banner good">This list is certified. Details are locked.</div>' : ''}
        <div class="banner warn" id="drMiss" ${m.length && !lock ? '' : 'hidden'}>Still to fill: ${m.map(f => S.LABEL[f]).join(', ')}.</div>

        <div class="sec"><h3>Person</h3>
          ${field('name', text('name'), sim.length ? `<div class="sim banner warn">Already in this division? ${sim.slice(0, 4).map(x => `<b>${esc(x.name)}</b> (${esc(x.range)}${x.beat ? ', ' + esc(x.beat) : ''}, ${esc(x.date || 'date not known')})`).join('; ')}</div>` : '')}
          ${field('hrms', text('hrms'))}
          ${bs ? '' : `<div class="field ${miss('mode')}"><span class="lab">${S.LABEL.mode}${req('mode')}</span><div class="seg">${S.MODES.map(o => `<button type="button" data-set="mode" data-v="${o}" class="${d.mode === o ? 'on' : ''}" ${dis}>${o}</button>`).join('')}</div>${was('mode')}</div>
          ${d.mode === 'Through agency' ? field('agency', text('agency')) : ''}`}
          <div class="field ${miss('date')}" id="drDate"><label>${S.LABEL.date}${req('date')}</label>
            ${yearOnly ? `<input type="number" data-f="year" min="1970" max="2026" value="${esc(d.date)}" placeholder="Year, e.g. 2009" ${dis}>` : `<input type="date" data-f="isodate" max="2026-12-31" value="${isoDate ? `${isoDate[3]}-${isoDate[2]}-${isoDate[1]}` : ''}" ${dis}>`}
            <div class="faint" id="drDateHint" ${d.date || lock ? 'hidden' : ''}>Not filled yet${yearOnly ? '' : ' (a grey date is only a hint)'}. ${yearOnly ? 'Write the year.' : 'Pick the date, or tick “Only the year is known” and write the year.'}</div>
            <label class="check"><input type="checkbox" data-act="yearonly" ${yearOnly ? 'checked' : ''} ${dis}> Only the year is known</label></div>
        </div>

        <div class="sec"><h3>Place of work</h3>
          ${field('district', sel('district', S.DISTRICTS))}
          ${L ? `<div class="field lp-field ${miss('range') || miss('place')}"><span class="lab">Posted at${req('range')} <span class="faint">— ${L.flat ? 'office or range, and place' : 'range, beat and place'}</span></span>
            <div id="lpBox"></div>${was('range')}${was('beat')}${was('placeName')}</div>` : `          ${findBox(L, dis, 'dr')}
          <div class="field ${miss('range')}"><span class="lab">Posted at${req('range')}</span><div class="seg">${['Division HQ', 'Range'].map(x => `<button type="button" data-act="at" data-v="${x}" class="${at === x ? 'on' : ''}" ${dis}>${x}</button>`).join('')}</div>${at !== 'Range' ? was('range') : ''}</div>
          ${at === 'Range' ? `<div class="two">${field('range', rangeCtl('data-f="range"', ranges, d.range, dr.newRange, dis), newNote(L, L && L.ranges, d.range && L ? L.canon(d.range) : ''))}
            ${field('beat', L ? listCtl('beat', L.beats(d.range), d.beat, dr.newBeat, '— No beat (Range Office) —', '＋ Add a new beat…', 'Name of the new beat', dis) : text('beat', beats), newNote(L, L && L.beats(d.range), d.beat))}</div>` : ''}
          ${at && L && d.range ? `<div class="field place-pick ${miss('placeName')}"><label>Place <span class="faint">— ${esc(whereLabel(d))}</span></label>
            ${placePicker(L, d, dr, 'data-f', dis)}${dr.newPlace ? newNote(L, [], d.placeName || ' ') : ''}</div>` : ''}
          ${at ? `<div class="two">${field('place', sel('place', placesOf(d.range, at)), L && d.placeName && !dr.newPlace ? '<div class="faint autofill">Filled from the place chosen above; change it if it is not right.</div>' : dr.newPlace ? '<div class="faint autofill">What kind of place is the new one?</div>' : '')}
            ${!L && d.place && d.place !== 'Beat' ? field('placeName', text('placeName', placeNames(L, d))) : ''}</div>` : ''}
`}
        </div>

        <div class="sec duty-sec"><h3>Nature of duty</h3>
          <div class="field ${miss('duty')}"><span class="lab">${S.LABEL.duty}${req('duty')} <span class="faint">— the work they do most</span></span>
            ${d.duty && !dr.openDuty ? `<div class="picked"><span class="chosen">✓ ${esc(d.duty)}</span>${lock ? '' : '<button type="button" class="linkbtn" data-act="duty-open">Change</button>'}</div>`
              : `<div class="tiles">${S.DUTIES.map(o => `<button type="button" class="tile ${d.duty === o ? 'on' : ''}" data-set="duty" data-v="${esc(o)}" ${dis}>${esc(o)}</button>`).join('')}</div>`}</div>
          ${d.duty ? `<div class="field"><span class="lab">${S.LABEL.other} <span class="faint">— only if they also do other work</span></span>
            <div class="toggles">${(d.other || []).map(o => `<span class="tog on">${esc(o)}${lock ? '' : ` <button type="button" class="x" data-tog="${esc(o)}" aria-label="Remove ${esc(o)}">×</button>`}</span>`).join('')}
              ${lock || dr.openOther ? '' : `<button type="button" class="tog add" data-act="other-open">+ Add${(d.other || []).length ? ' more' : ''}</button>`}</div>
            ${dr.openOther && !lock ? `<div class="other-pick"><div class="toggles">${S.DUTIES.filter(o => o !== d.duty && !(d.other || []).includes(o)).map(o => `<button type="button" class="tog" data-tog="${esc(o)}">+ ${esc(o)}</button>`).join('')}</div>
              <button type="button" class="linkbtn" data-act="other-done">Done</button></div>` : ''}</div>` : ''}
          ${d.duty === 'Others' || d.details ? field('details', `<textarea data-f="details" ${dis} placeholder="${d.duty === 'Others' ? 'Write the actual work, e.g. Citronella oil extraction at the unit' : 'Optional'}">${esc(d.details)}</textarea>`,
            d.duty === 'Others' ? '<div class="err">Required for “Others”. Words like “various”, “misc” or “do” are not accepted.</div>' : '') : ''}
        </div>

        <div class="sec"><h3>Pay</h3>${bs ? `<div class="fixed-pay">Rs ${S.BS_PAY.toLocaleString('en-IN')} a month <span class="faint">— fixed for Ban Sahayaks</span></div>` : field('pay', `<input type="number" data-f="pay" min="0" step="1" value="${d.pay == null ? '' : esc(d.pay)}" ${dis} placeholder="e.g. 8580">`)}</div>

        <div class="sec"><h3>Remarks</h3>
          <div class="field"><label>Remarks <span class="opt">optional</span></label>
            <textarea data-f="remarks" class="optional" rows="2" placeholder="${REMARK_HINT}" ${dis}>${esc(d.remarks)}</textarea>${was('remarks')}</div></div>
        ${d.cadre === 'DEO' ? `<details class="sec xtra" open><summary><h3>Additional details</h3><span class="faint">${S.XTRA.filter(([k]) => d[k]).length} of ${S.XTRA.length} filled · from the DEO list as on 22.04.2026 · optional, not needed to verify</span></summary>
          <div class="xtra-grid">${S.XTRA.map(([k, l]) => `<div class="field"><label>${esc(l)} <span class="opt">optional</span></label>${(d[k] || '').length > 60
            ? `<textarea data-f="${k}" class="optional" rows="3" ${dis}>${esc(d[k] || '')}</textarea>` : `<input type="text" data-f="${k}" class="optional" value="${esc(d[k] || '')}" ${dis}>`}</div>`).join('')}</div></details>` : ''}
      </div>
      <div class="dr-foot">
        ${lock ? '<button class="btn" data-act="close">Close</button>' : p ? `
          ${p.state === 'active' || p.state === 'add-pending' ? '<button class="btn danger sm" data-act="not-working">Mark as not working</button>' : ''}
          <span class="sp"></span>
          ${p.ver ? '<button class="btn ghost" data-act="unconfirm">Undo verify</button>' : ''}
          <button class="btn" data-act="save">Save</button>
          ${p.ver ? '' : `<button class="btn good" data-act="save-confirm" ${m.length || p.flag ? `disabled title="${p.flag ? 'Resolve the problem first' : 'Fill the orange fields first'}"` : ''}>Save &amp; verify ›</button>`}`
        : `<span class="sp"></span><button class="btn" data-act="close">Cancel</button>${bs ? `<button class="btn" data-act="add-save" data-v="next" ${d.name.trim().length < 3 ? 'disabled' : ''}>Add &amp; next</button>` : ''}<button class="btn primary" data-act="add-save" ${d.name.trim().length < 3 ? 'disabled' : ''}>${bs ? 'Add' : 'Add person'}</button>`}
      </div>`;
  }
  // keeps "Save & verify" in step while typing, without redrawing the panel
  function drawFootState() {
    const m = S.missing(dr.draft), b = $('[data-act=save-confirm]', drawer), p = dr.id && S.find(dr.id); if (b && p) b.disabled = !!(m.length || p.flag);
    // what is typed or picked shows at once: the "Still to fill" line and the date field (no redraw, so the field keeps the cursor)
    const bn = $('#drMiss', drawer); if (bn && !(bn.hidden && !m.length)) { bn.textContent = 'Still to fill: ' + m.map(f => S.LABEL[f]).join(', ') + '.'; bn.hidden = !m.length; }
    const dt = $('#drDate', drawer); if (dt) dt.classList.toggle('miss', m.includes('date'));
    const h = $('#drDateHint', drawer); if (h && !$('#drDate [disabled]', drawer)) h.hidden = !!dr.draft.date;
  }
  function drawRerender() { const b = $('.dr-body', drawer), y = b ? b.scrollTop : 0; drawRender(); const nb = $('.dr-body', drawer); if (nb) nb.scrollTop = y; }
  function changes() {
    const p = S.find(dr.id), d = dr.draft, ch = {};
    FIELDS.forEach(f => { ch[f] = d[f]; });
    if (p.cadre === 'DEO') S.XTRA.forEach(([k]) => { if ((d[k] || '') !== (p[k] || '')) ch[k] = (d[k] || '').trim(); });   // additional details: only what was changed
    if (p.cadre === 'BS') Object.assign(ch, { mode: 'Direct', pay: S.BS_PAY });
    if (ch.mode !== 'Through agency') ch.agency = p.agency && ch.mode === p.mode ? p.agency : '';
    if (ch.place === 'Beat' || !ch.place) ch.placeName = '';
    return ch;
  }
  function saveDrawer(andConfirm) {
    ui.keep.add(dr.id);
    const n = S.update(dr.id, changes());
    learnFrom(Object.assign({}, dr.draft));
    let msg = n ? 'Saved' : 'No changes';
    if (andConfirm && !S.find(dr.id).ver) { const r = S.confirm([dr.id]); msg = r.done ? 'Verified' : 'Saved — fill the missing fields to verify'; }
    toast(msg);
    if (andConfirm) {   // jump to the next person in this view who is not verified yet
      const i = dr.list.indexOf(dr.id), next = dr.list.slice(i + 1).find(id => { const x = S.find(id); return x && !x.ver && x.state !== 'remove-pending'; });
      render(); next ? openPerson(next, dr.list) : closeDrawer();
    } else { render(); openPerson(dr.id, dr.list); if (S.status(S.find(dr.id)) === 'ready') askVerify(dr.id); }
  }

  /* ------------------------------------------------------------ modals */
  function openModal(html) { modal.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`; modal.classList.add('on'); }
  function closeModal() { modal.classList.remove('on'); modal.innerHTML = ''; }
  function help() {
    openModal(`<h2>How it works</h2><p class="muted">Each division checks its DLs / CDLs and enters its Ban Sahayaks. The DL / CDL list is already filled from the July 2026 returns; Ban Sahayaks are added by the division (pay is fixed at Rs 12,000).</p>
      <ol><li><b>Pick your division, then a range.</b></li>
      <li><b>Orange means missing.</b> Press <b>✎</b> or the name to open the form, fill it, then <b>Save</b>.</li>
      <li><b>Verify.</b> Press <b>Verify</b> on the row. It works only when everything is filled. A range not in the list can be added with “+ New range”.</li>
      <li><b>Someone no longer working?</b> Open them and “Mark as not working”; the admin approves it. <b>A DL / CDL missing?</b> “Add a person”; the admin approves it too. Ban Sahayaks you add count straight away.</li>
      <li><b>Track changes</b> (DL / CDL tab) colours every cell changed from the return.</li>
      <li><b>Problem</b> (red) means a possible double entry. Say whether they are different people.</li>
      <li><b>Certify.</b> When everyone is verified, the ${certBy(ui.div || S.user.division)} certifies the list and it is locked.</li></ol>
      <div class="acts"><button class="btn primary" data-act="mclose">OK</button></div>`);
  }
  // not working in the division (07-12-2026): released (out for now) or removed (out for good), both approved by the admin; or a red mark, staying in the list
  const NW_HINT = { Transferred: 'Now working in another division', Absconding: 'Unauthorised absence', 'Not known': 'Nobody in the division knows this person',
    'Other (for now)': 'Write the details in the remark', Terminated: 'Services ended by the division', Resigned: 'Left the work', Deceased: 'Died',
    Regularised: 'Now a regular employee', 'Duplicate entry': 'Listed twice', 'Other (for good)': 'Write the details in the remark' };
  function notWorking() {
    const p = S.find(dr.id), canMark = p && p.state === 'active' && !p.term, div = dr.draft.division;
    const opt = r => `<option value="${esc(r)}" title="${esc(NW_HINT[r] || '')}">${esc(r)}${NW_HINT[r] ? ' — ' + esc(NW_HINT[r]) : ''}</option>`;
    const divOpts = S.divisions().filter(d => d.division !== div).sort((a, b) => a.circle.localeCompare(b.circle) || a.division.localeCompare(b.division));
    const byCircle = [...new Set(divOpts.map(d => d.circle))].map(c => `<optgroup label="${esc(c)}">${divOpts.filter(d => d.circle === c).map(d => `<option>${esc(d.division)}</option>`).join('')}</optgroup>`).join('');
    openModal(`<h2>Not working in ${esc(div)}?</h2>
      <div class="nw-key"><div class="rel"><b>Released</b> out of the division for now. Press Restore to bring them back straight away.</div>
        <div class="gone"><b>Removed</b> out for good. Bringing them back needs the admin’s approval.</div></div>
      <p class="muted" style="margin:8px 0 0">Both are approved by the admin. ${canMark ? '<b>Recommended for termination</b> and <b>Not fit for service</b> keep the person in the list, marked red, with no approval.' : ''}</p>
      <div class="field"><label>Reason <span class="req">*</span></label><select id="nwReason"><option value="">— Choose —</option>
        <optgroup label="Released: out of the division for now">${S.RELEASE.map(opt).join('')}</optgroup>
        <optgroup label="Removed: out for good">${S.GONE.map(opt).join('')}</optgroup>
        ${canMark ? `<optgroup label="Stays in the list, marked red">${Object.keys(S.MARKS).map(k => `<option value="mark:${k}">${esc(S.MARKS[k])}</option>`).join('')}</optgroup>` : ''}</select></div>
      <div class="field" id="nwToRow" hidden><label>Moved to <span class="req">*</span></label><select id="nwTo"><option value="">— Choose the division —</option><option>Not known</option>${byCircle}</select>
        <div class="faint" style="margin-top:4px">Once the admin approves, the person moves to that division with all the details, to be verified there.</div></div>
      <div class="field"><label>Remark <span class="req" id="nwReq" hidden>*</span></label><input type="text" id="nwRemark" placeholder="e.g. left in June 2026"></div>
      <div class="acts"><button class="btn" data-act="mclose">Cancel</button><button class="btn danger" data-act="nw-ok">Send to the admin</button></div>`);
    const sel = $('#nwReason'), btn = $('[data-act=nw-ok]');
    sel.onchange = () => { const v = sel.value, mark = /^mark:/.test(v), k = v.slice(5);
      $('#nwReq').hidden = !(mark || /^Other/.test(v)); $('#nwToRow').hidden = v !== 'Transferred';
      btn.textContent = mark ? 'Mark as ' + S.MARKS[k].toLowerCase() : 'Send to the admin';
      $('#nwRemark').placeholder = k === 'unfit' ? 'Why, e.g. not fit for duty as per the DFO' : mark ? 'Reason, e.g. not fit for work as per the DFO' : v === 'Transferred' ? 'e.g. order no. and date' : 'e.g. left in June 2026'; };
  }
  // correct the reason of a released / removed person (07-12-2026)
  function reasonModal(id) {
    const p = S.find(id); if (!p || !p.removal) return;
    const was = p.removal.reason === 'Moved to another division' ? 'Transferred' : p.removal.reason;
    const opt = r => `<option value="${esc(r)}" ${r === was ? 'selected' : ''}>${esc(r)}${r === was ? ' (now)' : NW_HINT[r] ? ' — ' + esc(NW_HINT[r]) : ''}</option>`;
    const divOpts = S.divisions().filter(d => d.division !== p.division).sort((a, b) => a.circle.localeCompare(b.circle) || a.division.localeCompare(b.division));
    const byCircle = [...new Set(divOpts.map(d => d.circle))].map(c => `<optgroup label="${esc(c)}">${divOpts.filter(d => d.circle === c).map(d => `<option ${d.division === p.removal.to ? 'selected' : ''}>${esc(d.division)}</option>`).join('')}</optgroup>`).join('');
    openModal(`<h2>Change the reason: ${esc(p.name)}</h2>
      <p class="muted">Now: <b>${esc(was)}</b>${p.removal.to ? ' to ' + esc(p.removal.to) : ''}${p.removal.remark ? ' — ' + esc(p.removal.remark) : ''}. A change between released reasons is saved straight away. A change to or from Removed, or a transfer to a named division (the person then moves there), goes to the admin.</p>
      <div class="field"><label>New reason <span class="req">*</span></label><select id="rcReason">
        <optgroup label="Released: out of the division for now">${S.RELEASE.map(opt).join('')}</optgroup>
        <optgroup label="Removed: out for good">${S.GONE.map(opt).join('')}</optgroup></select></div>
      <div class="field" id="rcToRow" ${was === 'Transferred' ? '' : 'hidden'}><label>Moved to <span class="req">*</span></label><select id="rcTo"><option value="">— Choose the division —</option><option ${p.removal.to === 'Not known' ? 'selected' : ''}>Not known</option>${byCircle}</select></div>
      <div class="field"><label>Remark <span class="req" id="rcReq" hidden>*</span></label><input type="text" id="rcRemark" value="${esc(p.removal.remark || '')}" placeholder="e.g. order no. and date"></div>
      <div class="acts"><span class="faint" id="rcAsk" style="margin-right:auto"></span><button class="btn" data-act="mclose">Cancel</button><button class="btn primary" data-act="rc-ok" data-id="${esc(p.id)}">Save</button></div>`);
    const sel = $('#rcReason'), to = $('#rcTo');
    const upd = () => { const v = sel.value, t = v === 'Transferred' ? to.value : '';
      $('#rcToRow').hidden = v !== 'Transferred'; $('#rcReq').hidden = !/^Other/.test(v);
      const ok = S.needsOk(was, v, t); $('#rcAsk').textContent = ok ? 'Goes to the admin for approval' : 'Saved straight away';
      $('[data-act=rc-ok]').textContent = ok ? 'Send to the admin' : 'Save'; };
    sel.onchange = upd; to.onchange = upd; upd();
  }
  function certifyModal() {
    const c = S.counts(S.people(ui.div, ui.cadre));
    openModal(`<h2>Certify ${esc(ui.div)} — ${direct() ? NAMES[ui.cadre][1] : 'DLs / CDLs'}</h2><p class="muted">${c.confirmed} ${people(c.confirmed)} verified. After this the list is locked; only the admin can reopen it.</p>
      <div class="field"><label>Name of the approving officer <span class="req">*</span></label><input type="text" id="cName">
        <div class="faint" style="margin-top:4px">${isChq(ui.div) ? 'The CF / CCF or the DFO / DCF of the Circle HQ.' : 'The DFO / DCF of the division.'}</div></div>
      <div class="field"><label>Designation <span class="req">*</span></label><input type="text" id="cDesig" placeholder="${isChq(ui.div) ? 'e.g. CF, ' + esc(ui.div.replace(/\s*HQ$/i, '')) : 'e.g. DFO, ' + esc(ui.div)}"></div>
      <label class="check"><input type="checkbox" id="cOk"> I certify that the details of the ${direct() ? NAMES[ui.cadre][1] : 'DLs / CDLs'} of this ${isChq(ui.div) ? 'Circle HQ' : 'division'} are correct.</label>
      <div class="acts"><button class="btn" data-act="mclose">Cancel</button><button class="btn good" data-act="cert-ok">Certify</button></div>`);
  }
  function printList() {
    const what = direct() ? NAMES[ui.cadre][1] : 'DLs / CDLs';
    const cert = S.certifiedBy(ui.div, ui.cadre), list = S.people(ui.div, ui.cadre).filter(p => p.state !== 'remove-pending').sort((a, b) => (a.range + a.name).localeCompare(b.range + b.name));
    const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups to print'); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(ui.div)} — ${what}</title><style>body{font:12px Arial,sans-serif;margin:24px}h1{font-size:17px;margin:0}
      table{border-collapse:collapse;width:100%;margin-top:12px}th,td{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}.sig{margin-top:40px;text-align:right}</style></head><body>
      <h1>${what} of ${esc(ui.div)} division (${esc(list[0] ? list[0].circle : '')} circle)</h1><div>Directorate of Forests, West Bengal · ${list.length} people</div>
      <table><tr><th>#</th><th>Name</th><th>Mode</th><th>Engaged</th><th>District</th><th>${flatL() ? 'Range / Office' : 'Range'}</th>${flatL() ? '' : '<th>Beat</th>'}<th>Place of work</th><th>Main duty</th><th>Other duties</th><th>Pay (Rs)</th><th>Remarks</th></tr>
      ${list.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${esc(p.mode)}</td><td>${esc(p.date)}</td><td>${esc(p.district)}</td><td>${esc(p.range)}</td>${flatL() ? '' : `<td>${esc(p.beat)}</td>`}<td>${esc(placeLabel(p.place))}${p.placeName ? ' (' + esc(p.placeName) + ')' : ''}</td><td>${esc(p.duty)}${p.details ? ': ' + esc(p.details) : ''}</td><td>${esc((p.other || []).join(', '))}</td><td>${p.pay != null ? p.pay : ''}</td><td>${esc(p.remarks)}</td></tr>`).join('')}</table>
      <div class="sig">Certified on ${esc(cert ? cert.on : '')}<br><br><b>${esc(cert ? cert.name : '')}</b><br>${esc(cert ? cert.desig : '')}</div><script>print()<\/script></body></html>`);
    w.document.close();
  }

  /* ------------------------------------------------------------ loading animation (as in UPMC): a tree that draws itself, a moving bar, rotating messages and tips */
  const TREE = `<svg class="tree" viewBox="0 0 64 64" aria-hidden="true">
    <path class="canopy" d="M32 7c-8 0-14 6-14 13.5 0 1.6.3 3 .8 4.4C14.2 27 11 31.3 11 36.5 11 43.4 16.8 49 24 49h16c7.2 0 13-5.6 13-12.5 0-5.2-3.2-9.5-7.8-11.6.5-1.4.8-2.8.8-4.4C46 13 40 7 32 7Z"/>
    <path class="trunk" d="M32 57V30M32 42l-7-6M32 37l6-5"/>
    <path class="ground" d="M17 57h30"/></svg>`;
  const TIPS = [
    'Tip: press ✏️ on a row to edit it right in the table, then 💾 to save.',
    'Tip: ✓ verifies a person. It works once everything is filled.',
    'Tip: “Missing info” shows only the people who still need something filled.',
    'Tip: Ban Sahayaks you add count straight away; their pay is fixed at Rs 12,000.',
    'Tip: “Posted at” comes first: Division HQ or a range. The places of work follow from it.',
    'Tip: when everyone is verified, the approving officer (DFO / DCF, or CF / CCF in a Circle HQ) certifies the list and it is locked.',
  ];
  const STEPS = {
    circles: ['Opening the divisions…', 'Counting DLs / CDLs and Ban Sahayaks…', 'Checking what has been verified…', 'Almost there…'],
    division: ['Opening the division…', 'Reading each person’s details…', 'Arranging them range by range…', 'Almost there…'],
    admin: ['Collecting from all divisions…', 'Putting it in order…', 'Almost there…'],
    signup: ['Getting the list of divisions…', 'Almost there…'],
  };
  function loaderHtml(kind, title) {
    const st = STEPS[kind] || STEPS.circles;
    // a page loading: the loading checklist (loading.js), with the division's own numbers on a division's page
    const dm = /^\/d\/(.+)$/.exec(decodeURIComponent(location.hash.slice(1) || ''));
    if (window.HR_LOADING) return window.HR_LOADING.html(title || st[0], st[1] || '', dm ? { key: 'D:' + dm[1] } : {});
    return `<div class="loader" data-kind="${kind}">${TREE}
      <b class="ld-title">${esc(title || st[0])}</b>
      <div class="ibar"><i></i></div>
      <p class="ld-step">${esc(st[1] || '')}</p>
      <p class="ld-tip">${esc(TIPS[Math.floor(Math.random() * TIPS.length)])}</p>
      <p class="ld-slow faint"></p></div>`;
  }
  const skeleton = kind => kind === 'division' ? `<div class="sk-rows">${'<div class="skeleton row"></div>'.repeat(8)}</div>`
    : kind === 'admin' ? `<div class="sk-rows">${'<div class="skeleton row"></div>'.repeat(5)}</div>` : `<div class="divs">${'<div class="skeleton"></div>'.repeat(6)}</div>`;
  /** Rotates the messages of the loader on screen; stops by itself when the loader is gone. */
  function animateLoader(root) {
    const el = root.querySelector('.loader'); if (!el) return;
    const steps = STEPS[el.dataset.kind] || STEPS.circles, t0 = Date.now();
    let i = 1, tip = Math.floor(Math.random() * TIPS.length);
    const timer = setInterval(() => {
      if (!document.body.contains(el)) return clearInterval(timer);
      const secs = (Date.now() - t0) / 1000;
      if (i < steps.length - 1) { i++; swapText(el.querySelector('.ld-step'), steps[i]); }
      if (Math.round(secs) % 6 < 3) { tip = (tip + 1) % TIPS.length; swapText(el.querySelector('.ld-tip'), TIPS[tip]); }
      if (secs > 8) el.querySelector('.ld-slow').textContent = 'The first visit after a quiet spell can take up to 20 seconds. Thank you for waiting.';
    }, 2600);
  }
  function swapText(node, text) {
    if (!node || node.textContent === text) return;
    node.classList.add('out');
    setTimeout(() => { node.textContent = text; node.classList.remove('out'); }, 220);
  }

  /* ------------------------------------------------------------ who may change what (sign-in and users are in AranyaHR) */
  // circle and state accounts of AranyaHR only view
  const canEdit = div => !S.user || (!S.user.viewOnly && (S.user.isAdmin || !S.user.division || S.user.division === div));
  /* ------------------------------------------------------------ admin screens */
  // the admin dashboard lives in dash.js
  function dashboard() { window.CDL_DASH.render(app); }
  function approvals() {
    const list = S.pending().filter(p => SET.includes(p.cadre));
    app.innerHTML = `<div class="head"><div class="grow"><h1>Approvals</h1><p class="muted">Divisions' edits save straight away. Only new people and removals wait here.</p></div>
      ${list.length > 1 ? `<button class="btn good" data-act="approve-all">Approve all ${list.length}</button>` : ''}</div>
      <div class="card">${list.length ? `<div style="overflow-x:auto"><table class="plain"><thead><tr><th>Request</th><th>Person</th><th>Division</th><th>Details</th><th>By</th><th></th></tr></thead><tbody>
        ${list.map(p => `<tr><td>${p.state === 'removed' && p.removal && p.removal.change ? '<span class="pill remove">Change reason</span>' : p.state === 'add-pending' ? (p.removal && p.removal.restore ? '<span class="pill added">Restore</span>' : '<span class="pill added">Add new person</span>') : `<span class="pill remove">${S.outGroup(p) === 'released' ? 'Release' : 'Remove'}</span>`}${p.cadre !== 'CDL' ? ' <span class="pill bs">' + NAMES[p.cadre][0] + '</span>' : ''}</td>
          <td><b>${esc(p.name)}</b><div class="faint">${esc(p.range)}${p.beat ? ', ' + esc(p.beat) : ''}</div></td><td>${esc(p.division)}</td>
          <td>${p.state === 'removed' && p.removal && p.removal.change ? esc(p.removal.reason) + ' → <b>' + esc(p.removal.change.reason) + '</b>' + (p.removal.change.to ? ' to <b>' + esc(p.removal.change.to) + '</b>' + (p.removal.change.to !== 'Not known' ? ' <span class="faint">(moves there on approval)</span>' : '') : '') + (p.removal.change.remark ? ' — ' + esc(p.removal.change.remark) : '')
            : p.state === 'add-pending' && p.removal && p.removal.restore ? 'Back from: ' + esc(p.removal.reason) : p.state === 'add-pending' ? esc(p.duty || 'Duty not filled') + (p.pay != null ? ' · Rs ' + esc(p.pay) : '') : esc(p.removal.reason) + (p.removal.to ? ' to <b>' + esc(p.removal.to) + '</b>' + (p.removal.to !== 'Not known' ? ' <span class="faint">(moves there on approval)</span>' : '') : '') + (p.removal.remark ? ' — ' + esc(p.removal.remark) : '')}</td>
          <td class="faint">${esc(p.removal && p.removal.change ? p.removal.change.by : p.state === 'add-pending' ? (p.removal && p.removal.restore ? p.removal.restore.by : p.updBy) : p.removal.by)}<br>${esc(p.removal && p.removal.change ? p.removal.change.on : p.state === 'add-pending' ? (p.removal && p.removal.restore ? p.removal.restore.on : p.updOn) : p.removal.on)}</td>
          <td><div class="row" style="flex-wrap:nowrap"><button class="btn sm good" data-act="approve" data-id="${esc(p.id)}">Approve</button><button class="btn sm" data-act="reject" data-id="${esc(p.id)}">Reject</button></div></td></tr>`).join('')}
        </tbody></table></div>` : '<p class="muted" style="margin:0">Nothing waiting. Try it: as an operator, mark someone as not working or add a person.</p>'}</div>`;
  }
  function changeLog() {
    const l = S.log.slice(0, 300);
    app.innerHTML = `<div class="head"><div class="grow"><h1>Changes</h1><p class="muted">Every edit, verification and approval, newest first. In the real app this is the Change Log sheet.</p></div></div>
      <div class="card">${l.length ? `<div style="overflow-x:auto"><table class="plain"><thead><tr><th>When</th><th>By</th><th>Division</th><th>Person</th><th>What</th><th>Old</th><th>New</th></tr></thead><tbody>
        ${l.map(x => `<tr><td class="faint num" style="white-space:nowrap">${esc(x.on)}</td><td>${esc(x.by)}</td><td>${esc(x.division)}</td><td>${esc(x.name)}${x.cadre && x.cadre !== 'CDL' && x.name ? ' <span class="pill bs">' + x.cadre + '</span>' : ''}</td><td><b>${esc(x.type)}</b>${x.field ? ' · ' + esc(x.field) : ''}</td>
          <td style="color:var(--bad-ink);text-decoration:${x.old ? 'line-through' : 'none'}">${esc(x.old)}</td><td style="color:var(--good-ink)">${esc(x.new)}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="muted" style="margin:0">No changes yet.</p>'}</div>`;
  }

  // from the dashboard's search: go to the person's division and tab, with the filters cleared, and open them there
  let waiting = null;
  window.CDL_OPEN = r => {
    if (TABS.includes(r.cadre)) { setTab(r.cadre); remember(CKEY, r.cadre); }
    ui.div = ''; waiting = { id: String(r.id), division: r.division };
    const to = '#/d/' + enc(r.division);
    if (location.hash === to) render(); else location.hash = to;
  };
  function openWaiting(div) {
    if (!waiting || waiting.division !== div) return;
    const p = S.all.find(x => String(x.id) === waiting.id);
    if (!p && !S.isLoaded(div)) return;   // still loading: tried again on the next render
    waiting = null; if (p) openPerson(p.id); else toast('Not found in ' + div + ' any more');
  }

  /* ------------------------------------------------------------ router */
  const route = () => decodeURIComponent(location.hash.slice(1) || '/');
  // live: shows the loading animation until what the page needs has come from the API (once); later visits refresh in the background
  function need(ready, load, label, kind) {
    if (ready) return false;
    app.innerHTML = loaderHtml(kind || 'circles', label) + skeleton(kind);
    animateLoader(app);
    load().then(render, err => {
      if (err.auth) { S.signOut(); render(); return; }
      app.innerHTML = `<div class="card"><h2>Could not load</h2><p class="muted">${esc(err.message)}</p><button class="btn primary" data-act="retry">Try again</button></div>`;
    });
    return true;
  }
  function render() {
    header();
    const h = route();
    $('#flag').hidden = S.LIVE;
    if (!S.user) { login(); return; }
    if (S.LIVE) {
      const div = h.startsWith('/d/') ? h.slice(3) : '';
      // a division and the summary are fetched together
      if (div && need(S.meta && S.isLoaded(div), () => Promise.all([S.meta ? null : S.loadMeta(), S.isLoaded(div) ? null : S.loadDivision(div)]), `Opening ${div}…`, 'division')) return;
      if (need(!!S.meta, S.loadMeta, 'Opening the divisions…', 'circles')) return;
      if (h === '/approvals' && need(S.pendingLoaded, S.loadPending, 'Collecting the requests…', 'admin')) return;
      if (h === '/log' && need(S.logLoaded, S.loadLog, 'Reading the change log…', 'admin')) return;
      refresh();
    }
    if (h.startsWith('/d/')) { division(h.slice(3)); openWaiting(h.slice(3)); }
    else if (h.startsWith('/c/')) circlePage(h.slice(3));
    else if (S.user.role === 'admin' && h === '/divisions') picker();
    else if (S.user.role === 'admin' && h === '/approvals') approvals();
    else if (S.user.role === 'admin' && h === '/log') changeLog();
    else if (S.user.role === 'admin') dashboard();
    else picker();
  }
  // live: fetches again in the background what is more than a minute old (or came from this device), then redraws if nothing is being edited.
  // force (on changing page): the admin lists too
  const inflight = {};
  function refresh(force) {
    const h = route(), at = location.hash, old = t => Date.now() - t > 60000;
    const again = () => { if (location.hash === at && !ui.edit && !dr && !S.saving && !modal.classList.contains('on')) render(); };
    const bg = (key, fn) => { if (inflight[key]) return; inflight[key] = 1; fn().then(again, () => {}).finally(() => { delete inflight[key]; }); };
    if (h.startsWith('/d/')) { const div = h.slice(3); if (old(S.loadedAt(div))) bg('d|' + div, () => S.loadDivision(div)); }
    else if (old(S.metaAt)) bg('meta', S.loadMeta);
    if (force && h === '/approvals') bg('pending', S.loadPending);
    if (force && h === '/log') bg('log', S.loadLog);
  }
  window.addEventListener('hashchange', () => { closeDrawer(); window.scrollTo(0, 0); if (S.LIVE && S.user && S.meta) refresh(true); render(); });
  // live: a refused save brings the division back as the sheet has it; an expired sign-in goes back to the sign-in page
  S.onError(err => {
    if (err.auth) { S.signOut(); closeDrawer(); render(); toast('Please sign in again.'); return; }
    ui.edit = null; closeDrawer(); render();
    toast(err.conflict ? err.message : 'Not saved: ' + err.message);
  });
  S.onBusy(n => {
    const el = $('#sync'); if (!el) return;
    clearTimeout(el.t); el.hidden = false;
    el.textContent = n ? 'Saving…' : 'All changes saved'; el.className = 'sync' + (n ? ' on' : '');
    if (!n) el.t = setTimeout(() => { el.hidden = true; }, 2500);
  });
  window.addEventListener('beforeunload', e => { if (S.saving) { e.preventDefault(); e.returnValue = ''; } });

  /* ------------------------------------------------------------ events */
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-act],[data-set],[data-tog]');
    if (!t) {
      const row = e.target.closest('table.people tbody tr[data-id]');
      if (row && !(ui.edit && ui.edit.id === row.dataset.id)) openPerson(row.dataset.id);
      if (!e.target.closest('.who')) { const m = $('#who .menu'); m && m.remove(); }
      return;
    }
    if (t.dataset.set) { dr.draft[t.dataset.set] = t.dataset.v; if (t.dataset.set === 'duty') dr.openDuty = false, dr.draft.other = (dr.draft.other || []).filter(x => x !== t.dataset.v); drawRerender(); return; }
    if (t.dataset.tog) { const o = dr.draft.other || [], v = t.dataset.tog; dr.draft.other = o.includes(v) ? o.filter(x => x !== v) : o.concat(v); drawRerender(); return; }
    const a = t.dataset.act, id = t.dataset.id;
    switch (a) {
      case 'duty-open': dr.openDuty = true; drawRerender(); break;
      case 'at': setAt(dr.draft, dr, t.dataset.v); drawRerender(); break;
      case 'other-open': dr.openOther = true; drawRerender(); break;
      case 'other-done': dr.openOther = false; drawRerender(); break;
      case 'menu': menu(); break;
      case 'help': help(); break;
      case 'mclose': closeModal(); break;
      case 'reset': S.reset(); ui.div = ''; toast('All changes reset'); render(); break;
      case 'signout': S.signOut(); location.hash = '#/'; render(); break;
      case 'retry': render(); break;
      case 'as-op': S.signIn({ role: 'operator', name: 'Demo Operator' }); location.hash = '#/'; render(); break;
      case 'as-admin': S.signIn({ role: 'admin', name: 'Demo Admin' }); location.hash = '#/'; render(); break;
      case 'cadre': if (tabOf() !== t.dataset.v) { setTab(t.dataset.v); remember(CKEY, t.dataset.v); Object.assign(ui, { filter: 'all', range: '', q: '', edit: null, keep: new Set() }); render(); } break;
      case 'filter': ui.filter = t.dataset.v; ui.edit = null; ui.keep.clear(); render(); break;
      case 'hide-steps': e.preventDefault(); ui.steps = false; try { localStorage.setItem('cdl-steps', 'off'); } catch (x) { /* fine */ } render(); break;
      case 'r-edit': {   // the pencil opens the full form (the pop-up), as clicking the name does
        if (ui.edit && ui.edit.id !== id) { toast('Save or cancel the row you are editing first'); break; }
        ui.edit = null; ui.keep.add(id); openPerson(id); break;
      }
      case 'r-cancel': ui.edit = null; render(); break;
      case 'r-save': saveRow(false); break;
      case 'r-verify': if (ui.edit && ui.edit.id === id) saveRow(true); else verifyOne(id); break;
      case 'av-yes': { const vid = t.dataset.id; closeModal(); verifyOne(vid); if (dr && dr.id === vid) openPerson(vid, dr.list); break; }
      case 'confirm-ready': { const ids = visible().filter(p => S.status(p) === 'ready').map(p => p.id); ids.forEach(x => ui.keep.add(x)); const r = S.confirm(ids); toast(`${r.done} verified`); render(); break; }
      case 'open': if (!(ui.edit && ui.edit.id === id)) openPerson(id); break;
      case 'range-new': dr.newRange = true; dr.at = 'Range'; dr.draft.range = ''; drawRerender(); { const n = $('[data-f=range]', drawer); n && n.focus(); } break;
      case 'add': openNew(); break;
      case 'certify': certifyModal(); break;
      case 'cert-ok': {
        const n = $('#cName').value.trim(), d = $('#cDesig').value.trim();
        if (!n || !d || !$('#cOk').checked) { toast('Fill the name and designation, and tick the box'); break; }
        S.certify(ui.div, ui.cadre, n, d); closeModal(); toast('List certified'); render(); break;
      }
      case 'reopen': S.reopen(ui.div, ui.cadre); toast('Reopened for changes'); render(); break;
      case 'print': printList(); break;
      case 'close': closeDrawer(); break;
      case 'prev': case 'next': { const i = dr.list.indexOf(dr.id) + (a === 'next' ? 1 : -1); if (dr.list[i]) openPerson(dr.list[i], dr.list); break; }
      case 'yearonly': { const d = dr.draft; d.date = t.checked ? (/(\d{4})$/.exec(d.date || '') || [, ''])[1] : ''; drawRerender(); break; }
      case 'save': saveDrawer(false); break;
      case 'save-confirm': saveDrawer(true); break;
      case 'unconfirm': S.unconfirm(dr.id); toast('Verification removed'); render(); openPerson(dr.id, dr.list); break;
      case 'not-working': notWorking(); break;
      case 'term-undo': S.recommend(dr.id, ''); toast('Mark taken off'); render(); openPerson(dr.id, dr.list); break;
      case 'nw-ok': { const r = $('#nwReason').value, rem = $('#nwRemark').value.trim(); if (!r) { toast('Choose a reason'); break; }
        if (/^mark:/.test(r)) { const k = r.slice(5); if (rem.length < 5) { toast('Write the reason in the remark'); break; }
          S.update(dr.id, changes()); S.recommend(dr.id, rem, k); closeModal(); toast('Marked as ' + S.MARKS[k].toLowerCase()); render(); openPerson(dr.id, dr.list); break; }
        if (/^Other/.test(r) && rem.length < 3) { toast('Write the details in the remark'); break; }
        const to = r === 'Transferred' ? $('#nwTo').value : ''; if (r === 'Transferred' && !to) { toast('Choose the division (or Not known)'); break; }
        S.update(dr.id, changes()); S.markNotWorking(dr.id, r, rem, false, to); closeModal(); toast('Sent to the admin for approval'); render(); openPerson(dr.id, dr.list); break; }
      case 'reason': reasonModal(t.dataset.id); break;
      case 'rc-ok': { const v = $('#rcReason').value, rem = $('#rcRemark').value.trim(), to = v === 'Transferred' ? $('#rcTo').value : '';
        if (v === 'Transferred' && !to) { toast('Choose the division (or Not known)'); break; }
        if (/^Other/.test(v) && rem.length < 3) { toast('Write the details in the remark'); break; }
        const q = S.find(t.dataset.id); if (!q) break;
        if (v === (q.removal.reason === 'Moved to another division' ? 'Transferred' : q.removal.reason) && to === (q.removal.to || '') && rem === (q.removal.remark || '')) { toast('Nothing was changed'); break; }
        const r = S.changeReason(q.id, v, rem, to); closeModal(); toast(r === 'approval' ? 'New reason sent to the admin' : 'Reason changed'); render(); break; }
      case 'restore': { const q = S.find(t.dataset.id); if (!q) break; const rel = S.outGroup(q) === 'released';
        if (!confirm(rel ? `Bring ${q.name} back to ${q.division}? They are in the list again straight away, to be verified.` : `Restore ${q.name}? The admin approves it first.`)) break;
        S.restore(q.id); toast(rel ? q.name + ' is back in the list' : 'Restore sent to the admin'); render(); break; }
      case 'undo-remove': S.undoRemoval(dr.id); render(); openPerson(dr.id, dr.list); break;
      case 'flag-keep': S.resolveFlag(dr.id, false); toast('Marked as different people'); render(); openPerson(dr.id, dr.list); break;
      case 'flag-dup': S.resolveFlag(dr.id, true); toast('Sent to the admin for removal'); render(); openPerson(dr.id, dr.list); break;
      case 'add-save': {
        const d = dr.draft; if (d.name.trim().length < 3) break;
        const p = S.addPerson({ cadre: d.cadre, circle: d.circle, division: d.division, name: d.name.trim(), hrms: (d.hrms || '').trim(), mode: d.mode, agency: d.mode === 'Through agency' ? d.agency : '', date: d.date, district: d.district,
          range: d.range, beat: d.beat, place: d.place, placeName: d.place && d.place !== 'Beat' ? d.placeName : '', duty: d.duty, other: d.other, details: d.details, remarks: (d.remarks || '').trim(), pay: d.pay === '' || d.pay == null ? null : Number(d.pay) });
        ui.keep.add(p.id); learnFrom(Object.assign({}, d));
        if (d.cadre === 'CDL') { toast('Added. The admin will approve it.'); render(); openPerson(p.id, [p.id]); break; }
        toast(`${p.name} added`); render();
        if (t.dataset.v === 'next') openNew(); else { openPerson(p.id, [p.id]); if (S.status(p) === 'ready') askVerify(p.id); }
        break;
      }
      case 'approve': case 'reject': S.decide(id, a === 'approve'); toast(a === 'approve' ? 'Approved' : 'Rejected'); render(); break;
      case 'approve-all': S.pending().filter(p => SET.includes(p.cadre)).forEach(p => S.decide(p.id, true)); toast('All approved'); render(); break;
      default: break;
    }
  });
  scrim.addEventListener('click', closeDrawer);
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (modal.classList.contains('on')) closeModal(); else if (dr) closeDrawer(); } });

  document.addEventListener('click', e => {
    if (!e.target.closest('[data-pickback]')) return;
    if (dr && drawer.contains(e.target)) { dr.newPlace = false; drawRerender(); } else if (ui.edit) { ui.edit.newPlace = false; render(); }
  });
  document.addEventListener('change', e => {
    const t = e.target, a = t.dataset.act;
    if (t.dataset.find && dr) { if (fillFromList(dr.draft, dr, t.value)) { drawRerender(); toast('Filled from ' + t.value.split(' — ')[0]); } return; }
    if (a === 'track') { ui.track = t.checked; remember('cdl-track', ui.track ? 'on' : 'off'); if (!ui.track && ui.filter === 'changed') ui.filter = 'all'; render(); return; }
    if (a === 'range') { ui.range = t.value; ui.edit = null; ui.keep.clear(); render(); return; }
    if (a === 'mode') { ui.mode = t.value; ui.edit = null; ui.keep.clear(); render(); return; }
    if (ui.edit && t.dataset.r) {   // selects change what the row shows; typed fields are read on input
      if (t.dataset.r === 'range' && t.value === '__new') { ui.edit.newRange = true; ui.edit.at = 'Range'; ui.edit.d.range = ''; render(); const n = $('tr.editing [data-r=range]'); n && n.focus(); return; }
      if (t.dataset.r === 'pick') { applyPick(ui.edit.d, ui.edit, t.value); render(); if (ui.edit.newPlace) { const n = $('tr.editing [data-r=placeName]'); n && n.focus(); } return; }
      if (t.dataset.r === 'range' || t.dataset.r === 'beat') { readRow(t); placeReset(ui.edit.d, ui.edit, t.dataset.r === 'range'); render(); return; }
      readRow(t); if (t.tagName === 'SELECT' || t.dataset.r === 'placeName') render(); return;
    }
    if (dr && t.dataset.f) {
      if (t.dataset.f === 'range' && t.value === '__new') { dr.newRange = true; dr.at = 'Range'; dr.draft.range = ''; drawRerender(); const n = $('[data-f=range]', drawer); n && n.focus(); return; }
      if ((t.dataset.f === 'beat' || t.dataset.f === 'placeName') && t.value === '__new') {
        dr[t.dataset.f === 'beat' ? 'newBeat' : 'newPlace'] = true; dr.draft[t.dataset.f] = ''; drawRerender(); const n = $(`[data-f=${t.dataset.f}]`, drawer); n && n.focus(); return;
      }
      if (t.dataset.f === 'pick') { applyPick(dr.draft, dr, t.value); drawRerender(); if (dr.newPlace) { const n = $('[data-f=placeName]', drawer); n && n.focus(); } return; }
      if (t.dataset.f === 'range') { dr.newBeat = false; readField(t); placeReset(dr.draft, dr, true); drawRerender(); return; }
      if (t.dataset.f === 'beat') { readField(t); placeReset(dr.draft, dr); drawRerender(); return; }
      readField(t); if (t.tagName === 'SELECT' || t.type === 'checkbox' || t.dataset.f === 'placeName') drawRerender(); else drawFootState();
    }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.act === 'q') { ui.q = t.value; const pos = t.selectionStart; render(); const n = $('[data-act=q]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } return; }
    if (ui.edit && t.dataset.r) { readRow(t); rowVerifyState(); return; }
    if (dr && t.dataset.f) {
      readField(t); drawFootState();
      if (t.dataset.f === 'name' && !dr.id) {   // live "already listed?" check and the Add button
        const y = $('.dr-body', drawer).scrollTop; drawRender(); $('.dr-body', drawer).scrollTop = y;
        const n = $('[data-f=name]', drawer); n.focus(); n.setSelectionRange(n.value.length, n.value.length);
      }
    }
  });
  function readField(t) {
    const d = dr.draft, f = t.dataset.f, v = t.value;
    if (f === 'isodate') { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); d.date = m ? `${m[3]}-${m[2]}-${m[1]}` : ''; }
    else if (f === 'year') d.date = /^\d{4}$/.test(v) ? v : '';
    else if (f === 'pay') d.pay = v === '' ? null : Number(v);
    else { d[f] = v; if (f === 'placeName') kindFromList(d); }
  }

  render();
})();
