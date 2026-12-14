// CDL+BS dashboard (admins): one filter row (cadre, circle, division) that every figure below follows.
// In AranyaHR the same dashboard serves both pairs of the CDL+BS screens: DL / CDL with Ban Sahayaks (cdl.html),
// and Aranya Sathis with DEOs (cdl.html?set=sathi). DL/CDL is always shown as two, engaged directly and through an agency; only Ban Sahayaks have a fixed pay.
// Charts are plain HTML: thin bars, 2px gaps, a hover tooltip on every mark, a legend wherever two series meet.
(function () {
  const S = window.CDL_STORE;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = encodeURIComponent;
  const fmt = n => Math.round(n || 0).toLocaleString('en-IN');
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;

  // colours: two categorical slots (validated as a pair), the app's status colours, one blue sequential ramp
  // DL/CDL is always two: engaged directly (CDLD) and through an agency (CDLA); the whole list (CDL) only for its certificate
  const SET = /[?&]set=sathi\b/.test(location.search) ? ['AS', 'DEO'] : ['CDLD', 'CDLA', 'BS'];
  const COL = { AS: '#2a78d6', DEO: '#eb6834', CDLD: '#2a78d6', CDLA: '#8cb9ec', BS: '#eb6834' };
  const NAME = { CDLD: 'DL / CDL', CDLA: 'DL / CDL (Agency)', BS: 'Ban Sahayaks', AS: 'Aranya Sathis', DEO: 'DEOs' };
  const SHORTN = { CDLD: 'DL/CDL', CDLA: 'Agency', BS: 'BS', AS: 'AS', DEO: 'DEO' };
  const certOf = k => /^CDL/.test(k) ? 'CDL' : k;   // one certificate per DL/CDL list
  const isDL = k => /^CDL/.test(k);
  const X0 = { other: {}, place: {}, at: { HQ: 0, Range: 0, none: 0 }, years: {}, pay: {}, paySum: 0, payN: 0, mode: {}, miss: {}, vday: {}, changed: 0 };
  const xOf = (d, k) => (d.x && d.x[k]) || X0;   // a summary made before the split has no CDLD / CDLA yet
  const FIXED = { BS: S.BS_PAY };   // cadres with one fixed pay
  const varPay = cs => cs.filter(k => !FIXED[k]);
  const STATUS = [['confirmed', 'Verified', '#2f9e44'], ['ready', 'Ready to verify', '#9fd4a9'], ['missing', 'Missing info', '#d9731a'], ['problem', 'Problem', '#c2410c']];
  const SEQ = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'];
  const DUTY_SHORT = { 'Other Menial Office Works': 'Menial office', 'Rescued Animal Management': 'Rescued animals', 'IT Infrastructure Maintenance': 'IT maint.', 'Entry Ticket Issue': 'Entry tickets', 'Zoo Related Works': 'Zoo works', 'Clerical Works': 'Clerical', 'Electrician/Plumber': 'Electrician / plumber',
    'Cleaning/Sweeping/Maintenance': 'Cleaning / Maint.', 'Forest Protection and Patrolling': 'Protection & Patrol',
    'Human-Animal Conflict Management': 'Human-Animal Conflict', 'Night Guard/Security': 'Night Guard', 'Nursery Operations': 'Nursery', 'Mali/Gardener': 'Mali / Gardener' };
  const MISS = { name: 'Name', mode: 'Mode of engagement', date: 'Engagement date', district: 'District', range: 'Posted at / range', place: 'Place of work',
    duty: 'Main duty', pay: 'Monthly pay', details: 'Duty details (for Others)' };
  const PAY = ['<6k', '6-8k', '8-10k', '10-12k', '12-15k', '15-20k', '20k+'];
  const PAY_LABEL = { '<6k': 'Under 6,000', '6-8k': '6,000–8,000', '8-10k': '8,000–10,000', '10-12k': '10,000–12,000', '12-15k': '12,000–15,000', '15-20k': '15,000–20,000', '20k+': '20,000 and over' };

  const f = { cadre: 'both', circle: '', division: '', sort: 'verified', dir: 1 };
  let root = null;
  // released / removed from the division (07-12-2026): loaded when first opened; follows the cadre, circle and division filters above
  const RR = { open: false, rows: null, loading: false, err: '', grp: '', why: '', q: '' };
  const splitKey = p => p.cadre !== 'CDL' ? p.cadre : p.mode === 'Through agency' ? 'CDLA' : 'CDLD';
  async function rrLoad(force) {
    if (RR.loading || (RR.rows && !force)) return;
    if (!S.LIVE) {   // demo: from the people on this device
      RR.rows = S.all.filter(p => p.removal && (p.state === 'removed' || (p.state === 'add-pending' && p.removal.restore))).map(p => ({ id: p.id, cadre: splitKey(p), circle: p.circle, division: p.division, name: p.name, hrms: p.hrms || '',
        reason: p.removal.reason === 'Moved to another division' ? 'Transferred' : p.removal.reason, group: S.outGroup(p), to: p.removal.to || '', remark: p.removal.remark || '', by: p.removal.by || '', on: p.removal.on || '', restore: !!p.removal.restore }));
      return;
    }
    RR.loading = true; RR.err = ''; render();
    try { RR.rows = (await S.api.call('outList')).rows; } catch (e) { RR.err = e.message || 'Could not load the list.'; }
    RR.loading = false; render();
  }
  function rrPanel() {
    if (!RR.open) return '';
    if (RR.loading || !RR.rows) return card('Released / removed from the division', '', RR.err ? `<div class="banner bad">${esc(RR.err)} <button type="button" class="btn sm" data-d="rr-reload">Try again</button></div>` : '<p class="muted">Collecting the list…</p>', 'wide rr');
    const cs = cadres(), base = RR.rows.filter(r => cs.includes(r.cadre) && inScope(r));
    const q = RR.q.trim().toLowerCase();
    const pass = (r, skip) => (skip === 'grp' || !RR.grp || r.group === RR.grp) && (skip === 'why' || !RR.why || r.reason === RR.why)
      && (!q || (r.name + ' ' + r.hrms + ' ' + r.remark + ' ' + r.division).toLowerCase().includes(q));
    const list = base.filter(r => pass(r)).sort((a, b) => (a.group === b.group ? 0 : a.group === 'released' ? -1 : 1) || a.reason.localeCompare(b.reason) || a.division.localeCompare(b.division) || a.name.localeCompare(b.name));
    const g = base.filter(r => pass(r, 'grp')), w = base.filter(r => pass(r, 'why'));
    const ORDER = S.RELEASE.concat(S.GONE);
    const whys = [...new Set(w.map(r => r.reason))].sort((x, y) => ((ORDER.indexOf(x) + 1) || 99) - ((ORDER.indexOf(y) + 1) || 99));
    if (RR.why && !whys.includes(RR.why)) RR.why = '';
    const per = {}; list.forEach(r => { const k = r.division; (per[k] = per[k] || { c: r.circle, d: r.division, released: 0, removed: 0 })[r.group]++; });
    const perRows = Object.values(per).sort((x, y) => (y.released + y.removed) - (x.released + x.removed) || x.d.localeCompare(y.d));
    const explain = `<div class="rr-explain"><div class="rel"><b>Released</b> <small>out of the division for now</small><p>${S.RELEASE.map(esc).join(', ')}. The division restores them straight away; a transfer to a named division moves them there on approval.</p></div>
      <div class="gone"><b>Removed</b> <small>out for good</small><p>${S.GONE.map(esc).join(', ')}. Restoring needs the admin’s approval.</p></div></div>`;
    const chips = `<div class="rr-chips">${[['', 'All'], ['released', 'Released'], ['removed', 'Removed']].map(([k, l]) => `<button type="button" class="chip${RR.grp === k ? ' on' : ''}" data-d="rr-grp" data-v="${k}">${l}<span class="k">${fmt(g.filter(r => !k || r.group === k).length)}</span></button>`).join('')}
      <span class="rr-sep"></span>${whys.map(x => `<button type="button" class="chip sm${RR.why === x ? ' on' : ''}" data-d="rr-why" data-v="${esc(x)}"><span class="pill ${(w.find(r => r.reason === x) || {}).group === 'released' ? 'out-rel' : 'out-gone'}">${esc(x)}</span><span class="k">${fmt(w.filter(r => r.reason === x).length)}</span></button>`).join('')}
      <input type="search" class="rr-q" data-d="rr-q" placeholder="Name, HRMS ID, remark" value="${esc(RR.q)}"><button type="button" class="btn sm" data-d="rr-csv">↓ CSV</button><button type="button" class="btn sm ghost" data-d="rr-reload" title="Load the list again">↻</button></div>`;
    const table = list.length ? `<div class="rr-grid"><div style="overflow-x:auto"><table class="plain"><thead><tr><th>Name</th><th>Cadre</th><th>Division</th><th>Reason</th><th>Remark</th><th>Marked by</th></tr></thead><tbody>
      ${list.slice(0, 500).map(r => `<tr><td><b>${esc(r.name)}</b>${r.hrms ? `<div class="faint">HRMS ${esc(r.hrms)}</div>` : ''}</td><td>${esc(SHORTN[r.cadre] || r.cadre)}</td>
        <td><a href="#/d/${enc(r.division)}">${esc(r.division)}</a><div class="faint">${esc(r.circle)}</div></td>
        <td><span class="pill ${r.group === 'released' ? 'out-rel' : 'out-gone'}">${esc(r.reason)}</span>${r.to ? `<div class="faint">to ${esc(r.to)}</div>` : ''}${r.restore ? '<div><span class="pill added">Restore awaiting approval</span></div>' : ''}${r.change ? `<div><span class="pill added">New reason awaiting approval: ${esc(r.change)}</span></div>` : ''}</td>
        <td>${esc(r.remark)}</td><td class="faint">${esc(r.by)}<br>${esc((r.on || '').slice(0, 10))}</td></tr>`).join('')}</tbody></table>${list.length > 500 ? `<p class="faint">First 500 of ${fmt(list.length)}. Use the filters or the CSV for all.</p>` : ''}</div>
      <div><table class="plain rr-per"><thead><tr><th>Division</th><th class="num">Released</th><th class="num">Removed</th></tr></thead><tbody>
        ${perRows.map(x => `<tr><td><a href="#/d/${enc(x.d)}">${esc(x.d)}</a><div class="faint">${esc(x.c)}</div></td><td class="num">${x.released || '<span class="faint">—</span>'}</td><td class="num">${x.removed || '<span class="faint">—</span>'}</td></tr>`).join('')}</tbody></table></div></div>`
      : empty('No one released or removed here' + (RR.grp || RR.why || q ? ' with these filters.' : '.'));
    return card(`Released / removed from the division <span class="k">${fmt(base.length)}</span>`, 'Not counted anywhere above. Follows the cadre, circle and division filters.', explain + chips + table, 'wide rr');
  }
  function rrCsv() {
    const cs = cadres(), q = RR.q.trim().toLowerCase();
    const list = (RR.rows || []).filter(r => cs.includes(r.cadre) && inScope(r) && (!RR.grp || r.group === RR.grp) && (!RR.why || r.reason === RR.why) && (!q || (r.name + ' ' + r.hrms + ' ' + r.remark + ' ' + r.division).toLowerCase().includes(q)));
    const head = ['Name', 'HRMS ID', 'Cadre', 'Circle', 'Division', 'Released / removed', 'Reason', 'Moved to', 'Remark', 'Marked by', 'On', 'Restore awaiting approval'];
    const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = [head].concat(list.map(r => [r.name, r.hrms, NAME[r.cadre] || r.cadre, r.circle, r.division, r.group === 'released' ? 'Released' : 'Removed', r.reason, r.to, r.remark, r.by, r.on, r.restore ? 'Yes' : ''])).map(r => r.map(cell).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = 'released-removed.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ---------------------------------------------------------------- search everyone (09-12-2026) */
  // like the FR / DR/Fr dashboard's search: the whole list (every division, released / removed too) is fetched once, on the first
  // letters typed, then searched on this device. Follows the cadre, circle and division filters. A result opens the person.
  const FD = { q: '', rows: null, loading: false, err: '', shown: 50 };
  const FD_ST = { confirmed: ['Verified', 'confirmed'], ready: ['Ready to verify', 'ready'], missing: ['Missing info', 'missing'], problem: ['Problem', 'problem'],
    remove: ['Removal pending', 'remove'], added: ['New, awaiting approval', 'added'], released: ['Released', 'out-rel'], removed: ['Removed', 'out-gone'] };
  const fdRow = a => ({ id: a[0], cadre: a[1], circle: a[2], division: a[3], name: a[4], hrms: a[5], range: a[6], beat: a[7], place: a[8], duty: a[9], st: a[10], why: a[11], remarks: a[12], agency: a[13],
    s: [a[4], a[5], a[0], a[6], a[7], a[8], a[9], a[12], a[13], a[3]].join(' ').toLowerCase() });
  async function fdLoad() {
    if (FD.loading || FD.rows) return;
    if (!S.LIVE) {   // demo: from the people on this device
      FD.rows = S.all.map(p => { const out = !!p.removal && (p.state === 'removed' || (p.state === 'add-pending' && !!p.removal.restore));
        return fdRow([p.id, splitKey(p), p.circle, p.division, p.name, p.hrms || '', p.range || '', p.beat || '', p.placeName || '', p.duty || '',
          out ? S.outGroup(p) : p.state === 'add-pending' ? 'added' : S.status(p), out ? (p.removal.reason === 'Moved to another division' ? 'Transferred' : p.removal.reason) : '', p.remarks || '', p.agency || '']); });
      return;
    }
    FD.loading = true; FD.err = ''; drawFind();
    try { FD.rows = (await S.api.call('everyone', { cadres: [...new Set(SET.map(certOf))] })).rows.map(fdRow); }
    catch (e) { FD.err = e.message || 'Could not load the list.'; }
    FD.loading = false; drawFind();
  }
  function fdList() {
    const words = FD.q.trim().toLowerCase().split(/\s+/).filter(Boolean), q = words.join(' '), cs = cadres();
    const rank = r => { const n = r.name.toLowerCase(); return r.hrms.toLowerCase() === q || String(r.id).toLowerCase() === q ? 0 : n === q ? 1 : n.startsWith(q) ? 2 : n.includes(q) ? 3 : 4; };
    return (FD.rows || []).filter(r => cs.includes(r.cadre) && inScope(r) && words.every(w => r.s.includes(w)))
      .map(r => [rank(r), r]).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map(x => x[1]);
  }
  function findPanel() {
    if (FD.q.trim().length < 2) return '';
    const where = f.division || f.circle || 'every division';
    if (FD.err) return card('Search', '', `<div class="banner bad">${esc(FD.err)} <button type="button" class="btn sm" data-d="fd-reload">Try again</button></div>`, 'wide fd');
    if (!FD.rows) return card('Search', '', '<p class="muted">Collecting everyone from every division… the first search takes a few seconds.</p>', 'wide fd');
    const list = fdList(), rows = list.slice(0, FD.shown);
    // the remark is shown only when it is what matched
    const remHit = r => { const rest = [r.name, r.hrms, r.id, r.range, r.beat, r.place, r.duty, r.agency, r.division].join(' ').toLowerCase(), rem = r.remarks.toLowerCase();
      return FD.q.trim().toLowerCase().split(/\s+/).some(w => rem.includes(w) && !rest.includes(w)); };
    const hl = s => { let h = esc(s); FD.q.trim().split(/\s+/).filter(w => w.length > 1).forEach(w => { h = h.replace(new RegExp('(' + esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>'); }); return h; };
    const body = list.length ? `<div style="overflow-x:auto"><table class="plain fd-t"><thead><tr><th>Name</th><th>Cadre</th><th>Division</th><th>Range / beat / place</th><th>Main duty</th><th>Status</th></tr></thead><tbody>
      ${rows.map(r => { const st = FD_ST[r.st] || [r.st, ''];
        return `<tr data-d="fd-open" data-v="${esc(r.id)}" tabindex="0" title="Open ${esc(r.name)}">
        <td><b>${hl(r.name)}</b><div class="faint">${r.hrms ? 'HRMS ' + hl(r.hrms) : hl(r.id)}</div></td>
        <td>${esc(SHORTN[r.cadre] || r.cadre)}${r.agency ? `<div class="faint">${hl(r.agency)}</div>` : ''}</td>
        <td>${hl(r.division)}<div class="faint">${esc(r.circle)}</div></td>
        <td>${hl(r.range) || '<span class="faint">—</span>'}${r.beat || r.place ? `<div class="faint">${hl([r.beat, r.place].filter(Boolean).join(' · '))}</div>` : ''}</td>
        <td>${hl(r.duty) || '<span class="faint">—</span>'}</td>
        <td><span class="pill ${st[1]}">${esc(st[0])}</span>${r.why ? `<div class="faint">${esc(r.why)}</div>` : ''}${remHit(r) ? `<div class="faint fd-rem">${hl(r.remarks)}</div>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div>${list.length > rows.length ? `<div class="fd-more"><span class="faint">Showing ${fmt(rows.length)} of ${fmt(list.length)}</span><button type="button" class="btn sm" data-d="fd-more">Show ${fmt(Math.min(100, list.length - rows.length))} more</button></div>` : ''}`
      : empty(`No one matches “${FD.q.trim()}” in ${where}${f.cadre !== 'both' ? ' (' + NAME[f.cadre] + ' only)' : ''}.`);
    return card(`Search results <span class="k">${fmt(list.length)}</span>`, `In ${esc(where)}${f.cadre !== 'both' ? ', ' + NAME[f.cadre] + ' only' : ''}, released and removed people included. Click a person to open them in their division.`, body, 'wide fd');
  }
  function drawFind() { const box = root && root.querySelector('#dfind'); if (box) box.innerHTML = findPanel(); }

  /* ---------------------------------------------------------------- adding up */
  const cadres = () => f.cadre === 'both' ? SET.slice() : [f.cadre];
  const inScope = d => (!f.circle || d.circle === f.circle) && (!f.division || d.division === f.division);
  function counts(divs, cs = cadres()) {
    const o = { all: 0, active: 0, confirmed: 0, ready: 0, missing: 0, problem: 0, remove: 0, added: 0, early: 0 };   // early: verified in an earlier round only
    divs.forEach(d => cs.forEach(c => Object.keys(o).forEach(k => { o[k] += (d[c] && d[c][k]) || 0; })));
    return o;
  }
  /** Sums one map (e.g. duty) per cadre: {CDL: {key: n}, BS: {key: n}} */
  function maps(divs, get) {
    const o = {};
    cadres().forEach(c => { o[c] = {}; divs.forEach(d => { const m = get(d, c) || {}; Object.keys(m).forEach(k => { o[c][k] = (o[c][k] || 0) + m[k]; }); }); });
    return o;
  }
  const sumX = (divs, key) => cadres().reduce((a, c) => a + divs.reduce((b, d) => b + ((d.x && d.x[c] && d.x[c][key]) || 0), 0), 0);

  /* ---------------------------------------------------------------- pieces */
  // a mark's tooltip: title and rows of [colour, value, label]; read back with textContent only
  const tip = (title, rows) => `data-tip="${esc(JSON.stringify([title, rows]))}"`;
  const legend = cs => cs.length < 2 ? '' : `<div class="dlegend">${cs.map(c => `<span><i style="background:${COL[c]}"></i>${NAME[c]}</span>`).join('')}</div>`;
  const statusLegend = `<div class="dlegend">${STATUS.map(s => `<span><i style="background:${s[2]}"></i>${s[1]}</span>`).join('')}</div>`;
  const card = (title, sub, body, cls = '') => `<section class="dcard ${cls}"><div class="dhead"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${body}</section>`;
  const empty = text => `<p class="dempty">${esc(text)}</p>`;

  /** 100% stacked bars of status, one row each; rows: {label, sub, c (counts), pick} */
  function statusRows(rows) {
    return `<div class="srows">${rows.map(r => {
      const t = r.c.active || 0;
      const segs = STATUS.filter(s => r.c[s[0]]).map(s => `<i style="flex:${r.c[s[0]]};background:${s[2]}" ${tip(r.label, [[s[2], fmt(r.c[s[0]]) + ' (' + pct(r.c[s[0]], t) + '%)', s[1]]])}></i>`).join('');
      return `<div class="srow ${r.pick ? 'pick' : ''}" ${r.pick ? `data-d="${r.pick[0]}" data-v="${esc(r.pick[1])}" tabindex="0" role="button"` : ''}>
        <span class="sl">${esc(r.label)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>
        <span class="sbar">${t ? segs : '<i class="none"></i>'}</span>
        <span class="sv"><b>${pct(r.c.confirmed, t)}%</b> <small>of ${fmt(t)}</small></span></div>`;
    }).join('')}</div>`;
  }
  /** Horizontal bars, stacked by cadre; items: {label, v: {CDL, BS}, note} sorted by total */
  function hbars(items, opts = {}) {
    const cs = cadres(), tot = it => cs.reduce((a, c) => a + (it.v[c] || 0), 0);
    const list = items.filter(it => tot(it) > 0 || opts.keepZero).sort((a, b) => opts.keepOrder ? 0 : tot(b) - tot(a));
    if (!list.length) return empty(opts.empty || 'Nothing to show for this choice.');
    const max = Math.max(...list.map(tot), 1);
    return `<div class="hbars">${list.map(it => {
      const t = tot(it);
      const segs = cs.filter(c => it.v[c]).map(c => `<i style="width:${it.v[c] / max * 100}%;background:${opts.color || COL[c]}" ${tip(it.label,
        cs.filter(k => it.v[k]).map(k => [opts.color || COL[k], fmt(it.v[k]), cs.length > 1 ? NAME[k] : (opts.unit || 'people')]).concat(it.note ? [['', '', it.note]] : []))}></i>`).join('');
      return `<div class="hrow"><span class="hl" title="${esc(it.label)}">${esc(it.short || it.label)}</span><span class="hbar">${segs}<b>${fmt(t)}</b></span></div>`;
    }).join('')}</div>`;
  }
  /** Columns stacked by cadre; cats: [{key, label, v: {CDL, BS}}]; every Nth label shown */
  function columns(cats, opts = {}) {
    const cs = opts.cadres || cadres(), tot = k => cs.reduce((a, c) => a + (k.v[c] || 0), 0);
    if (!cats.some(k => tot(k))) return empty(opts.empty || 'Nothing to show for this choice.');
    const max = Math.max(...cats.map(tot), 1), nice = niceMax(max), every = opts.every || 1;
    const peak = cats.reduce((a, k) => tot(k) > tot(a) ? k : a, cats[0]);
    return `<div class="cols ${opts.cls || ''}" style="--n:${cats.length}">
      <div class="cgrid"><span style="bottom:100%">${fmt(nice)}</span><span style="bottom:50%">${fmt(nice / 2)}</span><span style="bottom:0">0</span></div>
      <div class="cplot">${cats.map((k, i) => {
        const t = tot(k);
        const segs = cs.filter(c => k.v[c]).map(c => `<i style="height:${k.v[c] / nice * 100}%;background:${opts.color || COL[c]}"></i>`).join('');
        return `<div class="col" ${tip(k.title || k.label, cs.filter(c => k.v[c]).map(c => [opts.color || COL[c], fmt(k.v[c]), cs.length > 1 ? NAME[c] : (opts.unit || 'people')]).concat(t ? [] : [['', '0', opts.unit || 'people']]))}>
          <div class="cstack">${k === peak && t && opts.peak ? `<em>${fmt(t)}</em>` : ''}${segs}</div>
          <span class="cx">${i % every === 0 || i === cats.length - 1 ? esc(k.label) : ''}</span></div>`;
      }).join('')}</div></div>`;
  }
  function niceMax(m) { const p = Math.pow(10, Math.floor(Math.log10(m))), r = m / p; return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p; }
  /** Heatmap: rows × duties, shaded by the share of the row's people with that main duty */
  function heat(rows, cols) {
    if (!rows.length) return empty('Nothing to show for this choice.');
    const step = s => s <= 0 ? null : SEQ[Math.min(SEQ.length - 1, Math.floor(s * 100 / 9))];
    return `<div class="heat" style="--cols:${cols.length + 1}">
      <div class="hh"></div>${cols.map(c => `<div class="hh" title="${esc(c)}"><span>${esc(DUTY_SHORT[c] || c)}</span></div>`).join('')}<div class="hh"><span><b>Total</b></span></div>
      ${rows.map(r => `<div class="hr" title="${esc(r.label)}">${esc(r.label)}</div>${cols.map(c => {
        const n = r.v[c] || 0, s = r.total ? n / r.total : 0, bg = step(s), dark = s * 100 >= 27;
        return `<div class="hc" style="${bg ? `background:${bg};color:${dark ? '#fff' : '#0b0b0b'}` : ''}" ${tip(r.label + ' · ' + c, [[bg || '#e1e0d9', fmt(n) + ' (' + Math.round(s * 100) + '%)', 'of ' + fmt(r.total) + ' with a main duty']])}>${n ? fmt(n) : ''}</div>`;
      }).join('')}<div class="hc" style="font-weight:800">${fmt(r.total)}</div>`).join('')}
    </div>
    <div class="heatkey"><span>Number of people; the shade is the share of the row</span>${SEQ.map((c, i) => `<i style="background:${c}" title="${i * 9}–${i * 9 + 9}%"></i>`).join('')}<span>0%</span><span>54%+</span></div>`;
  }
  /** A thin 100% bar of parts [[label, n, colour]] with its own legend */
  function split(parts) {
    const t = parts.reduce((a, p) => a + p[1], 0);
    if (!t) return '';
    return `<div class="split">${parts.filter(p => p[1]).map(p => `<i style="flex:${p[1]};background:${p[2]}" ${tip(p[0], [[p[2], fmt(p[1]) + ' (' + pct(p[1], t) + '%)', 'people']])}></i>`).join('')}</div>
      <div class="dlegend small">${parts.filter(p => p[1]).map(p => `<span><i style="background:${p[2]}"></i>${esc(p[0])} <b>${pct(p[1], t)}%</b></span>`).join('')}</div>`;
  }

  /* ---------------------------------------------------------------- the page */
  function render(el) {
    root = el || root;
    const all = S.dashData(), cs = cadres();
    const circles = [...new Set(all.map(d => d.circle))].sort();
    if (f.circle && !circles.includes(f.circle)) f.circle = '';
    const divsOfCircle = all.filter(d => !f.circle || d.circle === f.circle).map(d => d.division).sort();
    if (f.division && !divsOfCircle.includes(f.division)) f.division = '';
    const divs = all.filter(inScope), c = counts(divs);
    const where = f.division ? f.division : f.circle ? f.circle + ' circle' : 'all divisions';
    const noX = S.LIVE && all.length && !all.some(d => d.x && d.x[SET[0]] && (Object.keys(d.x[SET[0]].years).length || Object.keys(d.x[SET[0]].place).length));
    const y = scrollY;

    // headline figures
    const by = Object.fromEntries(SET.map(k => [k, counts(divs, [k])]));
    const lists = d => [...new Set(cs.filter(k => d[k] && d[k].active).map(certOf))];   // DL/CDL direct and agency are one list
    const listsWith = divs.reduce((a, d) => a + lists(d).length, 0);
    const certified = divs.reduce((a, d) => a + lists(d).filter(k => d.certs && d.certs[k]).length, 0);
    const bill = cs.reduce((a, k) => a + divs.reduce((b, d) => b + (FIXED[k] ? ((d[k] && d[k].active) || 0) * FIXED[k] : xOf(d, k).paySum), 0), 0);
    const pending = c.added + c.remove;
    const changed = cs.some(isDL) ? divs.reduce((a, d) => a + cs.filter(isDL).reduce((b, k) => b + xOf(d, k).changed, 0), 0) : null;   // only DL / CDL came from a return

    // progress rows: circles, or a circle's divisions, or one division's cadres
    let progRows, progTitle;
    if (f.division) { progTitle = 'Verification by cadre'; progRows = SET.map(k => ({ label: NAME[k], c: counts(divs, [k]) })).filter(r => r.c.active); }
    else if (f.circle) { progTitle = 'Verification by division'; progRows = divs.map(d => ({ label: d.division, c: counts([d]), pick: ['division', d.division] })); }
    else { progTitle = 'Verification by circle'; progRows = circles.map(ci => { const ds = all.filter(d => d.circle === ci); return { label: ci, sub: ds.length + ' divisions', c: counts(ds), pick: ['circle', ci] }; }); }
    progRows = progRows.filter(r => r.c.active).sort((a, b) => pct(b.c.confirmed, b.c.active) - pct(a.c.confirmed, a.c.active) || b.c.active - a.c.active);

    // duties
    const duty = maps(divs, (d, k) => d.duty && d.duty[k]), other = maps(divs, (d, k) => xOf(d, k).other);
    const blank = cs.reduce((a, k) => a + divs.reduce((b, d) => b + ((d.blank && d.blank[k]) || 0), 0), 0);
    const dutyItems = S.DUTIES.map(dt => ({ label: dt, short: DUTY_SHORT[dt] || dt, v: Object.fromEntries(cs.map(k => [k, duty[k][dt] || 0])),
      note: cs.reduce((a, k) => a + (other[k][dt] || 0), 0) ? '+' + fmt(cs.reduce((a, k) => a + (other[k][dt] || 0), 0)) + ' do it as an other duty' : '' }));
    // heatmap rows
    const heatRows = (f.circle || f.division ? divs.map(d => ({ label: d.division, ds: [d] })) : circles.map(ci => ({ label: ci, ds: all.filter(d => d.circle === ci) })))
      .map(r => { const v = {}; let total = 0; r.ds.forEach(d => cs.forEach(k => Object.keys((d.duty && d.duty[k]) || {}).forEach(dt => { v[dt] = (v[dt] || 0) + d.duty[k][dt]; total += d.duty[k][dt]; }))); return { label: r.label, v, total }; })
      .filter(r => r.total);
    // years
    const years = maps(divs, (d, k) => xOf(d, k).years);
    const ys = [...new Set(cs.flatMap(k => Object.keys(years[k])))].map(Number).sort((a, b) => a - b);
    const yearCats = [];
    if (ys.length) for (let yr = Math.min(ys[0], 2026); yr <= Math.max(ys[ys.length - 1], 2000); yr++) yearCats.push({ key: yr, label: String(yr), v: Object.fromEntries(cs.map(k => [k, years[k][yr] || 0])) });
    const engaged = cs.reduce((a, k) => a + Object.values(years[k]).reduce((b, n) => b + n, 0), 0);
    const since2017 = cs.reduce((a, k) => a + Object.keys(years[k]).filter(yr => +yr >= 2017).reduce((b, yr) => b + years[k][yr], 0), 0);
    // pay (not Ban Sahayaks: theirs is fixed)
    const vp = varPay(cs), pay = maps(divs, (d, k) => !FIXED[k] && xOf(d, k).pay);
    const payN = divs.reduce((a, d) => a + vp.reduce((b, k) => b + xOf(d, k).payN, 0), 0), paySum = divs.reduce((a, d) => a + vp.reduce((b, k) => b + xOf(d, k).paySum, 0), 0);
    // where they work
    const place = maps(divs, (d, k) => xOf(d, k).place);
    const at = ['HQ', 'Range', 'none'].map(k => cs.reduce((a, cd) => a + divs.reduce((b, d) => b + (xOf(d, cd).at[k] || 0), 0), 0));
    const mode = maps(divs, (d, k) => !FIXED[k] && xOf(d, k).mode), modeOf = m => vp.reduce((a, k) => a + ((mode[k] && mode[k][m]) || 0), 0);
    const placeItems = [...new Set(cs.flatMap(k => Object.keys(place[k])))].map(p => ({ label: p || 'Not filled', v: Object.fromEntries(cs.map(k => [k, place[k][p] || 0])) }));
    // missing
    const miss = maps(divs, (d, k) => xOf(d, k).miss);
    const missItems = Object.keys(MISS).map(m => ({ label: MISS[m], v: Object.fromEntries(cs.map(k => [k, miss[k][m] || 0])) }));
    // verifications per day, last 30 days
    const vday = maps(divs, (d, k) => xOf(d, k).vday), days = [];
    for (let i = 29; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 864e5), p2 = n => String(n).padStart(2, '0'), key = `${p2(dt.getDate())}-${p2(dt.getMonth() + 1)}-${dt.getFullYear()}`;
      days.push({ key, label: dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), title: dt.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }),
        v: Object.fromEntries(cs.map(k => [k, vday[k][key] || 0])) });
    }
    const last7 = days.slice(-7).reduce((a, k) => a + cs.reduce((b, cd) => b + (k.v[cd] || 0), 0), 0);

    root.innerHTML = `
      <div class="head"><div class="grow"><h1>Dashboard</h1><p class="muted">${SET.map(k => NAME[k]).join(', ').replace(/, ([^,]*)$/, ' and $1')}${S.LIVE ? '' : ' · demo'}</p></div></div>
      <div class="dfilters" role="toolbar" aria-label="Filters">
        <label class="fd-q"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" data-d="fq" placeholder="Search anyone: name, HRMS ID, range, beat, place, duty or remark" value="${esc(FD.q)}" autocomplete="off" aria-label="Search everyone"></label>
        <div class="seg">${[['both', 'All']].concat(SET.map(k => [k, NAME[k]])).map(([k, t]) => `<button type="button" data-d="cadre" data-v="${k}" class="${f.cadre === k ? 'on' : ''}">${t}</button>`).join('')}</div>
        <select data-d="circle" aria-label="Circle"><option value="">All circles</option>${circles.map(ci => `<option ${ci === f.circle ? 'selected' : ''}>${esc(ci)}</option>`).join('')}</select>
        <select data-d="division" aria-label="Division"><option value="">${f.circle ? 'All divisions of ' + esc(f.circle) : 'All divisions'}</option>${divsOfCircle.map(d => `<option ${d === f.division ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
        ${f.circle || f.division || f.cadre !== 'both' ? '<button type="button" class="linkbtn" data-d="clear">Clear filters</button>' : ''}
        <button type="button" class="chip rr-btn${RR.open ? ' on' : ''}" data-d="rr">Released / removed${RR.rows ? `<span class="k">${fmt(RR.rows.filter(r => cadres().includes(r.cadre) && inScope(r)).length)}</span>` : ''}</button>
        <span class="sp"></span>${f.division ? `<a class="btn sm" href="#/d/${enc(f.division)}">Open ${esc(f.division)} ›</a>` : ''}
      </div>
      ${noX ? '<div class="banner warn">Some charts are not available yet. Please try again later.</div>' : ''}
      <div id="dfind">${findPanel()}</div>
      ${rrPanel()}

      <div class="dtop">
        <div class="dhero"><span class="lab">People working · ${esc(where)}</span><span class="big">${fmt(c.active)}</span>
          ${cs.length > 1 ? split(cs.map(k => [NAME[k], by[k].active, COL[k]])) : `<span class="faint">${NAME[cs[0]]}</span>`}</div>
        <div class="dtiles">
          <div class="dtile"><span class="lab">Verified</span><span class="v">${fmt(c.confirmed)} <small>${pct(c.confirmed, c.active)}%</small></span><span class="meter"><i style="width:${pct(c.confirmed, c.active)}%"></i></span></div>
          ${c.early ? `<div class="dtile early"><span class="lab">Verified earlier only</span><span class="v">${fmt(c.early)} <small>${pct(c.early, c.active)}%</small></span><span class="faint">verified in an earlier round · verify again</span></div>` : ''}
          <div class="dtile"><span class="lab">Ready to verify</span><span class="v">${fmt(c.ready)}</span><span class="faint">all filled, not yet verified</span></div>
          <div class="dtile"><span class="lab">Missing info</span><span class="v warn">${fmt(c.missing)}</span><span class="faint">${pct(c.missing, c.active)}% still to fill</span></div>
          <div class="dtile"><span class="lab">Problems</span><span class="v bad">${fmt(c.problem)}</span><span class="faint">possible double entries</span></div>
          <div class="dtile"><span class="lab">Waiting for approval</span><span class="v">${fmt(pending)}</span><span class="faint"><a href="#/approvals">new people and removals</a></span></div>
          <div class="dtile"><span class="lab">Lists certified</span><span class="v">${fmt(certified)} <small>/ ${fmt(listsWith)}</small></span><span class="faint">by the approving officers</span></div>
          <div class="dtile"><span class="lab">Monthly pay bill</span><span class="v">${bill >= 1e7 ? 'Rs ' + (bill / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' cr' : 'Rs ' + (bill / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + ' lakh'}</span><span class="faint">${cs.includes('BS') ? 'Ban Sahayaks at Rs 12,000' : cs.some(isDL) ? 'as in the July 2026 returns' : 'as filled in'}</span></div>
          ${changed != null ? `<div class="dtile"><span class="lab">Changed from the return</span><span class="v">${fmt(changed)}</span><span class="faint">DL / CDL edited by divisions</span></div>` : ''}
        </div>
      </div>

      ${card(progTitle, f.division ? '' : 'Sorted by share verified. Click a row to look closer.', statusLegend + (progRows.length ? statusRows(progRows) : empty('No one here yet.')), 'wide')}

      <div class="dgrid">
        ${card('Main duty', 'What they do most' + (blank ? ` · <b>${fmt(blank)}</b> not filled yet` : '') + '. Point at a bar for those who do it as an other duty.', legend(cs) + hbars(dutyItems))}
        ${card('Duty mix', 'People in each ' + (f.circle || f.division ? 'division' : 'circle') + ' by main duty', heat(heatRows, S.DUTIES))}
        ${card('When they were engaged', engaged ? `<b>${pct(since2017, engaged)}%</b> engaged in 2017 or later` : '', legend(cs) + columns(yearCats, { every: 5, peak: true, empty: 'No engagement dates yet.' }))}
        ${card('Monthly pay', vp.length ? vp.map(k => NAME[k]).join(' and ') + (payN ? ` · average <b>Rs ${fmt(paySum / payN)}</b>` : '') + (cs.includes('BS') ? ' · Ban Sahayaks are fixed at Rs 12,000' : '') : 'Ban Sahayaks',
          vp.length ? legend(vp) + columns(PAY.map(b => ({ key: b, label: b.replace('-', '–'), title: 'Rs ' + PAY_LABEL[b], v: Object.fromEntries(vp.map(k => [k, pay[k][b] || 0])) })), { cadres: vp, cls: 'wide', empty: 'No pay filled yet.' })
            : empty('Every Ban Sahayak is paid a fixed Rs 12,000 a month.'))}
        ${card('Where they work', 'Posted at, then the place of work', split([['Range', at[1], '#1baf7a'], ['Division HQ', at[0], '#e87ba4'], ['Not filled', at[2], '#c3c2b7']]) +
          (vp.length ? `<p class="dsub">How ${vp.map(k => NAME[k]).join(' and ')} are engaged</p>` + split([['Direct', modeOf('Direct'), '#6250d6'], ['Through agency', modeOf('Through agency'), '#eda100'], ['Not filled', modeOf(''), '#c3c2b7']]) : '') +
          `<p class="dsub">Place of work</p>` + legend(cs) + hbars(placeItems))}
        ${card('What is still missing', 'People with each detail not filled. These are what divisions need to fill.', legend(cs) + hbars(missItems, { empty: 'Nothing missing. Everyone has every detail.' }))}
      </div>

      ${card('Verifications in the last 30 days', `<b>${fmt(last7)}</b> in the last 7 days · counted on the day of each verified person’s last save`, legend(cs) + columns(days, { every: 7, unit: 'verified', cls: 'days', empty: 'No verifications in the last 30 days.' }), 'wide')}

      ${card('Divisions', 'Click a heading to sort, a division to open it.', table(divs), 'wide')}
      <div class="dtipbox" role="tooltip" hidden></div>`;
    window.scrollTo(0, y);
  }

  function table(divs) {
    const cs = cadres();
    const key = s => { const m = /^(\d{2})-(\d{2})-(\d{4})\s*(.*)$/.exec(s || ''); return m ? m[3] + m[2] + m[1] + m[4] : ''; };
    const rows = divs.map(d => {
      const c = counts([d]);
      return { d, c, pct: pct(c.confirmed, c.active), last: SET.map(k => d.last && d.last[k]).filter(Boolean).sort((a, b) => key(b).localeCompare(key(a)))[0] || '' };
    }).filter(r => r.c.active || f.division);
    // [value, first click's direction]: names A–Z; numbers and dates largest first
    const val = { division: [r => r.d.division, 1], circle: [r => r.d.circle + r.d.division, 1], people: [r => r.c.active, -1], verified: [r => r.pct * 100000 + r.c.active, -1],
      missing: [r => r.c.missing, -1], problem: [r => r.c.problem, -1], last: [r => key(r.last), -1] };
    const [sv, nat] = val[f.sort] || val.verified;
    rows.sort((a, b) => { const x = sv(a), y = sv(b); return (x < y ? -1 : x > y ? 1 : 0) * nat * f.dir; });
    const th = (k, t) => `<th><button type="button" data-d="sort" data-v="${k}" class="${f.sort === k ? 'on' : ''}">${t}${f.sort === k ? (f.dir > 0 ? ' ↓' : ' ↑') : ''}</button></th>`;
    if (!rows.length) return empty('No one here yet.');
    return `<div style="overflow-x:auto"><table class="plain dtable"><thead><tr>${th('division', 'Division')}${th('circle', 'Circle')}${th('people', 'People')}${th('verified', 'Verified')}${th('missing', 'Missing')}${th('problem', 'Problems')}
      ${rows[0].d.users != null ? '<th>Users</th>' : ''}<th>Certified</th>${th('last', 'Last change')}</tr></thead><tbody>
      ${rows.map(r => `<tr data-d="open" data-v="${esc(r.d.division)}" tabindex="0">
        <td><a href="#/d/${enc(r.d.division)}"><b>${esc(r.d.division)}</b></a></td><td class="faint">${esc(r.d.circle)}</td>
        <td class="num">${fmt(r.c.active)}${cs.length > 1 ? `<div class="faint nw">${cs.filter(k => r.d[k] && r.d[k].active).map(k => fmt(r.d[k].active) + ' ' + SHORTN[k]).join(' · ')}</div>` : ''}</td>
        <td><span class="tm"><span class="meter"><i style="width:${r.pct}%"></i></span><b>${r.pct}%</b></span></td>
        <td class="num">${r.c.missing ? fmt(r.c.missing) : '<span class="faint">0</span>'}</td><td class="num">${r.c.problem ? `<span class="pill problem">${fmt(r.c.problem)}</span>` : '<span class="faint">0</span>'}</td>
        ${r.d.users != null ? `<td class="num">${r.d.users ? fmt(r.d.users) : '<span class="pill missing">none</span>'}</td>` : ''}
        <td>${[...new Set(cs.map(certOf))].map(k => r.d.certs && r.d.certs[k] ? `<span class="pill confirmed">${k === 'CDL' ? 'DL/CDL' : k} ✓</span>` : '').join(' ') || '<span class="faint">—</span>'}</td>
        <td class="faint num">${esc((r.last || '').slice(0, 10)) || '—'}</td></tr>`).join('')}</tbody></table></div>`;
  }

  /* ---------------------------------------------------------------- filters and hover */
  function onAct(t) {
    const a = t.dataset.d, v = t.dataset.v;
    if (a === 'cadre') f.cadre = v;
    else if (a === 'circle') { f.circle = v; f.division = ''; }
    else if (a === 'division') { f.division = v; if (v) f.circle = (S.dashData().find(d => d.division === v) || {}).circle || f.circle; }
    else if (a === 'clear') Object.assign(f, { cadre: 'both', circle: '', division: '' });
    else if (a === 'sort') { if (f.sort === v) f.dir = -f.dir; else { f.sort = v; f.dir = 1; } }
    else if (a === 'open') { location.hash = '#/d/' + enc(v); return; }
    else if (a === 'rr') { RR.open = !RR.open; if (RR.open) rrLoad(); }
    else if (a === 'rr-reload') { rrLoad(true); return; }
    else if (a === 'rr-grp') RR.grp = v;
    else if (a === 'rr-why') RR.why = RR.why === v ? '' : v;
    else if (a === 'rr-csv') { rrCsv(); return; }
    else if (a === 'fd-more') { FD.shown += 100; drawFind(); return; }
    else if (a === 'fd-reload') { FD.err = ''; FD.rows = null; fdLoad(); return; }
    else if (a === 'fd-open') { const r = (FD.rows || []).find(x => String(x.id) === v); if (r && window.CDL_OPEN) window.CDL_OPEN(r); return; }
    else return;
    render();
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-d]'); if (!t || !root || !root.contains(t) || t.tagName === 'SELECT') return;
    if (e.target.closest('a')) return;
    onAct(t);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target.closest && e.target.closest('[data-d][tabindex]'); if (!t || !root || !root.contains(t)) return;
    e.preventDefault(); onAct(t);
  });
  document.addEventListener('change', e => { const t = e.target; if (root && root.contains(t) && t.dataset.d && t.dataset.d !== 'rr-q' && t.dataset.d !== 'fq') { t.dataset.v = t.value; onAct(t); } });
  let fdT = 0;
  document.addEventListener('input', e => { const t = e.target; if (!root || !root.contains(t) || t.dataset.d !== 'fq') return;
    FD.q = t.value; FD.shown = 50; if (FD.q.trim().length >= 2) fdLoad();
    clearTimeout(fdT); fdT = setTimeout(drawFind, FD.rows ? 120 : 0); });
  document.addEventListener('input', e => { const t = e.target; if (!root || !root.contains(t) || t.dataset.d !== 'rr-q') return;
    RR.q = t.value; const at = t.selectionStart; render(); const n = root.querySelector('.rr-q'); if (n) { n.focus(); n.setSelectionRange(at, at); } });
  // one tooltip for every mark: value first, then what it is
  function showTip(m, x, y) {
    const box = root && root.querySelector('.dtipbox'); if (!box) return;
    let d; try { d = JSON.parse(m.dataset.tip); } catch (err) { return; }
    box.textContent = '';
    const h = document.createElement('div'); h.className = 'tt'; h.textContent = d[0]; box.appendChild(h);
    d[1].forEach(r => {
      const row = document.createElement('div'); row.className = 'tr';
      if (r[0]) { const k = document.createElement('i'); k.style.background = r[0]; row.appendChild(k); }
      const b = document.createElement('b'); b.textContent = r[1]; row.appendChild(b);
      const s = document.createElement('span'); s.textContent = r[2]; row.appendChild(s);
      box.appendChild(row);
    });
    box.hidden = false;
    const w = box.offsetWidth, hgt = box.offsetHeight;
    box.style.left = Math.max(8, Math.min(innerWidth - w - 8, x + 14)) + 'px';
    box.style.top = (y + hgt + 24 > innerHeight ? y - hgt - 12 : y + 16) + 'px';
  }
  document.addEventListener('pointermove', e => {
    if (!root) return;
    const m = e.target.closest && e.target.closest('[data-tip]');
    const box = root.querySelector('.dtipbox'); if (!box) return;
    if (m && root.contains(m)) { showTip(m, e.clientX, e.clientY); root.querySelectorAll('.lift').forEach(x => x !== m && x.classList.remove('lift')); m.classList.add('lift'); }
    else { box.hidden = true; root.querySelectorAll('.lift').forEach(x => x.classList.remove('lift')); }
  });
  document.addEventListener('scroll', () => { const box = root && root.querySelector('.dtipbox'); if (box) box.hidden = true; }, true);

  window.CDL_DASH = { render };
})();
