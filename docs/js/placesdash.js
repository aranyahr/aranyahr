// AranyaHR — Posting places dashboard (#/placesdash), for the superadmin and admins (12-12-2026): every office's posting places at a glance.
// Figures for the circle in view, places by type, a table of every office (status, ranges, beats, places, to check, staff whose range matches no
// range, last change) that opens the office's Posting places page, the range names in the staff lists that match nothing, and the latest changes.
// Data: "placesDash" (posting places, quick), then "placesDash" {part: 'staff'} (every cadre's staff, slower the first time).
(function () {
  const API = window.HR_API, SH = () => window.HR_SHELL;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = encodeURIComponent, n = x => Number(x || 0).toLocaleString('en-IN'), pct = (a, b) => b ? Math.round(a * 100 / b) : 0;
  const plural = (k, a, b) => n(k) + ' ' + (k === 1 ? a : b);
  const F = { circle: '', show: 'all', q: '', sk: '', sd: 1 };
  const ICON = { 'Protection tower': '🗼', 'Protection camp': '⛺', 'Floating camp': '🛶', 'Forest check post (IFA)': '🚧', 'PA entry check post': '🚧', 'Forest rest house': '🏠',
    'Nursery': '🌱', 'Timber depot': '🪵', 'Nature interpretation centre': 'ℹ️', 'Ecotourism centre / camp': '🏞️', 'Wild animal rescue centre': '🐘', 'Entry ticket counter': '🎫',
    'Training camp': '🎓', 'Training hostel': '🎓', 'Office': '🏢', 'Other': '📍' };
  const CADRE = { FR: 'FR', DFR: 'DR/Fr', FG: 'FG', FV: 'FV', CDL: 'DL/CDL', BS: 'BS', AS: 'AS', DEO: 'DEO' };
  let app, data = null, staff = null, staffErr = '', staffBusy = false;

  const CSS = `
  .pd-st { display: inline-block; font-size: 11.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
  .pd-st.ok { background: #e3f1e8; color: #1d6b31; } .pd-st.check { background: #fdecea; color: #b42318; } .pd-st.open { background: #fff4d6; color: #7a5b00; } .pd-st.none { background: #f1f0ee; color: #8a877f; }
  .pd-table td.r, .pd-table th.r { text-align: right; } .pd-table td small { display: block; font-size: 11px; color: var(--text-subtle); margin-top: 2px; white-space: nowrap; }
  .pd-table td.z { color: #c9c7c1; } .pd-table td.bad b { color: #b42318; }
  .pd-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; margin-top: 16px; }
  @media (max-width: 900px) { .pd-two { grid-template-columns: 1fr; } }
  .pd-card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 14px 16px; min-width: 0; }
  .pd-card h2 { font-size: 15px; margin: 0 0 2px; } .pd-card > p { font-size: 12.5px; color: var(--text-subtle); margin: 0 0 8px; }
  .pd-li { display: flex; gap: 10px; align-items: baseline; padding: 7px 0; border-top: 1px solid var(--line); font-size: 13px; text-decoration: none; color: inherit; }
  .pd-li:hover { background: #fafaf8; } .pd-li .w { flex: 1; min-width: 0; } .pd-li .w small { display: block; color: var(--text-subtle); font-size: 11.5px; margin-top: 1px; overflow-wrap: anywhere; }
  .pd-li .c { font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; } .pd-li .t { font-size: 11.5px; color: var(--text-subtle); white-space: nowrap; }
  .pd-list { max-height: 420px; overflow: auto; }
  .pd-act { display: inline-block; font-size: 11px; font-weight: 700; padding: 0 6px; border-radius: 5px; background: #eef1ef; color: #44514b; margin-right: 4px; }
  .pd-act.Added { background: #e3f1e8; color: #1d6b31; } .pd-act.Removed { background: #fdecea; color: #b42318; } .pd-act.Confirmed { background: #e7eefb; color: #2a4f9a; }
  .pd-wait { font-size: 12px; color: var(--text-subtle); } .pd-wait b { color: #7a5b00; }
  .pd-types .tp-cs b { color: var(--ink); } .pd-types .tp-cs span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  @media print { #hrTop, .ch-filters, .head .btn, footer { display: none !important; } .pd-list { max-height: none; } }`;
  const css = () => { if (!document.getElementById('pdCss')) { const s = document.createElement('style'); s.id = 'pdCss'; s.textContent = CSS; document.head.appendChild(s); } };

  async function render(el, refresh) {
    app = el; css();
    const seq = SH().now();
    if (!data || refresh) app.innerHTML = SH().loader('Collecting every office’s posting places…', 'Ranges, beats, places, what is left to check, and the latest changes');
    const d = await SH().guard(() => API.call('placesDash', refresh ? { refresh: true } : {}));
    if (SH().left(seq)) return;
    data = d; if (refresh) staff = null;
    draw(); loadStaff(refresh);
  }
  // every cadre's staff, second: slower the first time; the dashboard is drawn without it meanwhile
  async function loadStaff(refresh) {
    if (staff || staffBusy) return;
    staffBusy = true; staffErr = '';
    try { staff = await API.call('placesDash', Object.assign({ part: 'staff' }, refresh ? { refresh: true } : {})); }
    catch (e) { staffErr = e.message || 'Could not count the staff.'; }
    staffBusy = false;
    if (app && /^#\/placesdash/.test(location.hash)) draw();
  }

  const stOf = r => !(r.ranges + r.beats + r.places) ? 'none' : r.check ? 'check' : !r.confirmed ? 'open' : 'ok';
  const ST = { ok: 'Confirmed', check: 'To check', open: 'Not confirmed', none: 'Not listed' };
  const sOf = r => staff && staff.by[r.division] || null;
  const oddOf = r => { const s = sOf(r); return s && s.unmatched ? s.unmatched.reduce((a, x) => a + x.count, 0) : 0; };

  function sortVal(k) {
    const RANK = { ok: 3, open: 2, check: 1, none: 0 };
    return { div: r => r.division, st: r => RANK[stOf(r)] * 1e4 - r.check, ranges: r => r.ranges, beats: r => r.beats, places: r => r.places, check: r => r.check,
      staff: r => (sOf(r) || {}).staff || 0, odd: oddOf, last: r => r.last ? toTime(r.last.on) : 0, week: r => r.week }[k];
  }
  const toTime = s => { const m = /^(\d{2})-(\d{2})-(\d{4})(?:\s+(\d{2}):(\d{2}))?/.exec(s || ''); return m ? new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime() : 0; };
  const NAMES = { div: 'office', st: 'status', ranges: 'ranges', beats: 'beats', places: 'places', check: 'to check', staff: 'staff', odd: 'staff not matched', last: 'last change', week: 'changes in 7 days' };
  const sth = (k, label, cls) => { const on = F.sk === k, arrow = !on ? '⇅' : (k === 'div' ? (F.sd === 1 ? '▲' : '▼') : (F.sd === 1 ? '▼' : '▲'));
    return `<th class="tp-sorth${on ? ' on' : ''}${cls ? ' ' + cls : ''}" data-sk="${k}" title="Sort by ${NAMES[k]}">${esc(label)} <span class="tp-arr">${arrow}</span></th>`; };

  function draw() {
    const rows = data.rows, circles = [...new Set(rows.map(r => r.circle))], q = F.q.trim().toLowerCase();
    const inC = rows.filter(r => !F.circle || r.circle === F.circle);
    const SHOW = { all: () => true, none: r => stOf(r) === 'none', check: r => stOf(r) === 'check', open: r => stOf(r) === 'open', ok: r => stOf(r) === 'ok', odd: r => oddOf(r) > 0 };
    const list = inC.filter(r => SHOW[F.show](r) && (!q || (r.division + ' ' + r.circle).toLowerCase().includes(q)));
    const by = F.sk && sortVal(F.sk);
    if (by) list.sort((a, b) => { const x = by(a), y = by(b); return (typeof x === 'string' ? x.localeCompare(y) * F.sd : (y - x) * F.sd) || a.division.localeCompare(b.division); });
    const sum = (a, f) => a.reduce((t, r) => t + f(r), 0), cnt = s => inC.filter(r => stOf(r) === s).length;
    const listed = inC.length - cnt('none'), ok = cnt('ok'), checkN = sum(inC, r => r.check), checkOffices = inC.filter(r => r.check).length;
    const odd = sum(inC, oddOf), oddOffices = inC.filter(r => oddOf(r)).length, staffAll = sum(inC, r => (sOf(r) || {}).staff || 0);
    const week = sum(inC, r => r.week), weekOffices = inC.filter(r => r.week).length;
    const kpi = (t, b, s, p, cls, show) => `<div class="kpi dkpi ${cls || ''}${show && F.show === show ? ' on' : ''}"${show ? ` data-kshow="${show}" title="Show these offices"` : ''}><span>${t}</span><b>${b}</b><small>${s}</small>${p == null ? '' : `<i class="kbar"><em style="width:${p}%"></em></i>`}</div>`;
    const staffWait = staffBusy ? 'counting the staff…' : staffErr ? 'not counted: ' + esc(staffErr) : '';
    // places by type, for the circle in view
    const types = {}; inC.forEach(r => Object.keys(r.types || {}).forEach(t => types[t] = (types[t] || 0) + r.types[t]));
    const typeList = Object.keys(types).sort((a, b) => types[b] - types[a]);
    const totalPlaces = sum(inC, r => r.places);
    app.innerHTML = `<div class="head"><div><h1 class="page-title">Posting places.</h1>
        <p class="page-sub">Every office’s ranges, beats and places: what is confirmed, what is left to check, and staff whose range matches none. As of ${esc(data.builtAt)}${staff ? '' : ` · <span class="pd-wait">${staffWait ? `<b>${staffWait}</b>` : ''}</span>`}.</p></div>
        <span class="sp"></span><button class="btn sm" id="pdRefresh">↻ Refresh</button><button class="btn sm" id="pdPrint">⎙ Print</button><button class="btn sm" id="pdCsv">↓ CSV</button></div>
      <div class="kpis hd-kpis">
        ${kpi('Lists confirmed', `${ok}<small> / ${listed}</small>`, 'confirmed, nothing left to check', pct(ok, listed), 'good', 'ok')}
        ${kpi('Offices with a list', `${listed}<small> / ${inC.length}</small>`, `${cnt('none')} with no posting places`, pct(listed, inC.length), 'blue', 'none')}
        ${kpi('Entries to check', n(checkN), `in ${plural(checkOffices, 'office', 'offices')}`, null, checkN ? 'violet' : 'muted', 'check')}
        ${kpi('Not confirmed yet', cnt('open'), 'nothing to check, not confirmed', null, 'muted', 'open')}
        ${kpi('Ranges · beats', `${n(sum(inC, r => r.ranges))}<small> · ${n(sum(inC, r => r.beats))}</small>`, 'ranges and beats listed', null, 'muted')}
        ${kpi('Places', n(totalPlaces), 'camps, towers, check posts, offices…', null, 'muted')}
        ${kpi('Staff, range not matched', staff ? n(odd) : '…', staff ? `of ${n(staffAll)} staff · in ${plural(oddOffices, 'office', 'offices')}` : staffWait, staff ? pct(staffAll - odd, staffAll) : null, odd ? 'violet' : 'good', staff ? 'odd' : '')}
        ${kpi('Changes, last 7 days', n(week), `in ${plural(weekOffices, 'office', 'offices')}`, null, 'muted')}
      </div>
      ${typeList.length ? `<div class="tp-cstrip pd-types" aria-label="Places by type">${typeList.map(t => `<div class="tp-cs" title="${esc(t)}: ${n(types[t])} of ${n(totalPlaces)} places"><span>${ICON[t] || '📍'} ${esc(t)}</span><b>${n(types[t])}</b><small>${pct(types[t], totalPlaces)}% of places</small></div>`).join('')}</div>` : ''}
      <div class="ch-filters">
        <select id="pdC" class="hr-select"><option value="">All circles</option>${circles.map(c => `<option ${c === F.circle ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <div class="seg hr-seg">${[['all', 'All'], ['none', 'Not listed'], ['check', 'To check'], ['open', 'Not confirmed'], ['ok', 'Confirmed'], ['odd', 'Staff not matched']].map(([k, l]) => `<button data-show="${k}" class="${F.show === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <label class="search ch-q"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="pdQ" type="search" placeholder="Office or circle" value="${esc(F.q)}"></label>
        ${F.sk ? `<button class="btn sm" id="pdUnsort" title="Back to the circle order">✕ Sorted by ${NAMES[F.sk]}</button>` : ''}
      </div>
      <div class="tablecard"><div class="tscroll"><table class="hr-table tp-table pd-table"><thead><tr>${sth('div', 'Office')}${sth('st', 'Status')}${sth('ranges', 'Ranges', 'r')}${sth('beats', 'Beats', 'r')}${sth('places', 'Places', 'r')}${sth('check', 'To check', 'r')}${sth('staff', 'Staff', 'r')}${sth('odd', 'Staff, range not matched', 'r')}${sth('last', 'Last change')}${sth('week', '7 days', 'r')}</tr></thead>
        <tbody>${list.map(row).join('') || '<tr><td colspan="10" class="faint" style="padding:22px">No office here with this filter.</td></tr>'}</tbody>
        ${list.length ? `<tfoot><tr class="tp-tot"><td class="tn"><b class="tp-dn">Total</b><div class="faint">${plural(list.length, 'office', 'offices')}${F.circle ? ' · ' + esc(F.circle) : ''}</div></td>
          <td><small>${list.filter(r => stOf(r) === 'ok').length} confirmed</small></td>${['ranges', 'beats', 'places', 'check'].map(k => `<td class="r num"><b>${n(sum(list, r => r[k]))}</b></td>`).join('')}
          <td class="r num"><b>${staff ? n(sum(list, r => (sOf(r) || {}).staff || 0)) : '…'}</b></td><td class="r num"><b>${staff ? n(sum(list, oddOf)) : '…'}</b></td><td></td><td class="r num"><b>${n(sum(list, r => r.week))}</b></td></tr></tfoot>` : ''}
      </table></div><div class="tfoot"><span class="faint">${plural(list.length, 'office', 'offices')} · click an office to open its posting places · point at a cell for more</span></div></div>
      <div class="pd-two">${oddCard(list)}${recentCard()}</div>`;
    wire();
  }

  function row(r) {
    const st = stOf(r), s = sOf(r), o = oddOf(r), num = (v, cls) => `<td class="r num${v ? '' : ' z'}${cls && v ? ' ' + cls : ''}"><b>${v ? n(v) : '·'}</b></td>`;
    const stTip = st === 'ok' ? `Confirmed by ${r.confirmed.by} on ${r.confirmed.on}` : st === 'check' ? `${r.check} entr${r.check === 1 ? 'y' : 'ies'} the office is asked to check` + (r.confirmed ? ` (confirmed earlier by ${r.confirmed.by} on ${r.confirmed.on})` : '') : st === 'open' ? 'Nothing to check, but the office has not confirmed its list' : 'No posting places listed';
    const oddTip = s && s.unmatched && s.unmatched.length ? s.unmatched.map(x => `"${x.value}": ${x.count} (${x.cadres.map(c => CADRE[c] || c).join(', ')})`).join('\n') : '';
    return `<tr data-div="${esc(r.division)}" tabindex="0"><td class="tn"><b class="tp-dn">${esc(r.division)}</b><div class="faint">${esc(r.circle)}</div></td>
      <td><span class="pd-st ${st}" title="${esc(stTip)}">${ST[st]}${st === 'check' ? ' · ' + r.check : ''}</span>${st === 'ok' ? `<small>${esc(String(r.confirmed.on).slice(0, 10))}</small>` : ''}</td>
      ${num(r.ranges)}${num(r.beats)}${num(r.places)}${num(r.check, 'bad')}
      <td class="r num">${!staff ? '<span class="faint">…</span>' : s && s.error ? '<span class="faint" title="' + esc(s.error) + '">?</span>' : `<b>${n((s || {}).staff || 0)}</b>`}</td>
      <td class="r num${o ? ' bad' : ' z'}" title="${esc(oddTip)}">${!staff ? '<span class="faint">…</span>' : o ? `<b>${n(o)}</b><small>${plural(s.unmatched.length, 'name', 'names')}</small>` : '<b>·</b>'}</td>
      <td>${r.last ? `<span class="pd-act ${esc(r.last.action)}">${esc(r.last.action)}</span><small title="${esc(r.last.what)}">${esc(String(r.last.on).slice(0, 10))} · ${esc(short(r.last.by))}</small>` : '<span class="faint">—</span>'}</td>
      ${num(r.week)}</tr>`;
  }
  const short = s => String(s || '').split(' (')[0].split(',')[0].trim();

  // the range names in the staff lists that match no range, office by office, most people first
  function oddCard(list) {
    const items = [];
    if (staff) list.forEach(r => ((sOf(r) || {}).unmatched || []).forEach(x => items.push({ r, x })));
    items.sort((a, b) => b.x.count - a.x.count || a.r.division.localeCompare(b.r.division));
    return `<div class="pd-card"><h2>Range names that match no range</h2><p>As written in the staff lists of the offices in view. Open the office to join each to a range, or add it as one.</p>
      <div class="pd-list">${!staff ? `<p class="faint">${staffBusy ? 'Counting the staff…' : esc(staffErr || '—')}</p>` : items.length ? items.map(({ r, x }) => `<a class="pd-li" href="#/places/${enc(r.division)}">
        <span class="w"><b>“${esc(x.value)}”</b><small>${esc(r.division)} · ${esc(r.circle)} · ${esc(x.cadres.map(c => CADRE[c] || c).join(', '))}</small></span><span class="c">${n(x.count)}</span></a>`).join('')
        : '<p class="faint">None: every staff member’s range matches a range.</p>'}</div></div>`;
  }
  function recentCard() {
    const rs = data.recent.filter(r => !F.circle || r[2] === F.circle).slice(0, 25);
    return `<div class="pd-card"><h2>Latest changes</h2><p>The newest changes to posting places${F.circle ? ' in ' + esc(F.circle) + ' circle' : ''}.</p>
      <div class="pd-list">${rs.length ? rs.map(r => `<a class="pd-li" href="#/places/${enc(r[3])}" title="${esc([r[6] && 'Before: ' + r[6], r[7] && 'After: ' + r[7]].filter(Boolean).join('\n'))}">
        <span class="w"><span class="pd-act ${esc(r[4])}">${esc(r[4])}</span>${esc(r[5] || '')}<small>${esc(r[3])} · ${esc(short(r[1]))}</small></span><span class="t">${esc(String(r[0]).slice(0, 16))}</span></a>`).join('')
        : '<p class="faint">No changes yet.</p>'}</div></div>`;
  }

  function wire() {
    const $ = s => app.querySelector(s);
    $('#pdRefresh').onclick = () => render(app, true);
    $('#pdPrint').onclick = () => window.print();
    $('#pdCsv').onclick = () => csv();
    $('#pdC').onchange = e => { F.circle = e.target.value; draw(); };
    app.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { F.show = b.dataset.show; draw(); });
    app.querySelectorAll('[data-kshow]').forEach(b => b.onclick = () => { F.show = F.show === b.dataset.kshow ? 'all' : b.dataset.kshow; draw(); });
    app.querySelectorAll('[data-sk]').forEach(th => th.onclick = () => { const k = th.dataset.sk;
      if (F.sk !== k) { F.sk = k; F.sd = 1; } else if (F.sd === 1) F.sd = -1; else F.sk = ''; draw(); });
    if ($('#pdUnsort')) $('#pdUnsort').onclick = () => { F.sk = ''; draw(); };
    const qi = $('#pdQ'); qi.oninput = () => { F.q = qi.value; const at = qi.selectionStart; draw(); const i = $('#pdQ'); i.focus(); i.setSelectionRange(at, at); };
    app.querySelectorAll('tr[data-div]').forEach(tr => { const go = () => { location.hash = '#/places/' + enc(tr.dataset.div); };
      tr.onclick = go; tr.onkeydown = e => { if (e.key === 'Enter') go(); }; });
  }

  function csv() {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [['Circle', 'Office', 'Status', 'Confirmed by', 'Confirmed on', 'Ranges', 'Beats', 'Places', 'To check', 'Staff', 'Staff, range not matched', 'Range names not matched', 'Last change', 'Last change by', 'Changes in 7 days'].concat(data.types).map(q).join(',')];
    data.rows.filter(r => !F.circle || r.circle === F.circle).forEach(r => { const s = sOf(r) || {};
      lines.push([r.circle, r.division, ST[stOf(r)], r.confirmed ? r.confirmed.by : '', r.confirmed ? r.confirmed.on : '', r.ranges, r.beats, r.places, r.check,
        staff ? s.staff || 0 : '', staff ? oddOf(r) : '', (s.unmatched || []).map(x => x.value + ' (' + x.count + ')').join('; '), r.last ? r.last.on + ' ' + r.last.action + ': ' + r.last.what : '', r.last ? r.last.by : '', r.week]
        .concat(data.types.map(t => (r.types || {})[t] || 0)).map(q).join(',')); });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' }));
    a.download = 'AranyaHR posting places' + (F.circle ? ' ' + F.circle : '') + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  window.HR_PLACESDASH = { render };
})();
