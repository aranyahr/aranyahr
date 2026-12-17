// AranyaHR — Released and removed (#/outs), for admins (17-12-2026): everyone who has left a division, every cadre in one place.
// Released = out for now (transferred, absconding, suspended, not known…), can come back; removed = out for good (promoted, retired,
// deceased, resigned, terminated, duplicate…); waiting = a removal, a restore or a new reason the admin has not decided yet.
// Filters (cadre, circle, division, group, reason, time, month, name) work together; the charts and the division table set them too.
// Data: "outs" (Outs.gs), one call, kept 10 minutes on the server.
(function () {
  const API = window.HR_API, SH = () => window.HR_SHELL;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = encodeURIComponent, n = x => Number(x || 0).toLocaleString('en-IN'), pct = (a, b) => b ? Math.round(a * 100 / b) : 0;
  const CAD = [['FR', 'FR'], ['DFR', 'DR/Fr'], ['FG', 'FG/HFG'], ['FV', 'FV'], ['CDLD', 'DL/CDL (dept.)'], ['CDLA', 'DL/CDL (agency)'], ['BS', 'Ban Sahayak'], ['AS', 'Aranya Sathi'], ['DEO', 'DEO']];
  const CN = CAD.reduce((a, [k, l]) => (a[k] = l, a), {});
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const F = { cad: '', circle: '', div: '', grp: '', why: '', time: '', month: '', q: '', sk: 'on', sd: 1, open: '', limit: 100, allDivs: false };
  let app, data = null;

  const STYLE = `
  .oo-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 10px; }
  .oo-chip { font: inherit; font-size: 13px; padding: 5px 11px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface); cursor: pointer; color: var(--text-body); white-space: nowrap; }
  .oo-chip b { font-weight: 800; margin-left: 4px; color: var(--ink); font-variant-numeric: tabular-nums; } .oo-chip:hover { border-color: #2f5233; }
  .oo-chip.on { background: var(--ink); color: #fff; border-color: var(--ink); } .oo-chip.on b { color: #fff; } .oo-chip.z { opacity: .45; }
  .oo-k { cursor: pointer; } .oo-krel b { color: #a86a00; } .oo-kgone b { color: #b42318; } .oo-kwait b { color: #5144b8; } .oo-k.on { outline: 2px solid var(--ink); outline-offset: -2px; }
  .oo-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; margin: 14px 0; }
  @media (max-width: 900px) { .oo-two { grid-template-columns: 1fr; } }
  .oo-card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 14px 16px; min-width: 0; }
  .oo-card h2 { font-size: 15px; margin: 0 0 2px; } .oo-card > p { font-size: 12.5px; color: var(--text-subtle); margin: 0 0 10px; }
  .oo-bar { display: grid; grid-template-columns: 150px minmax(0, 1fr) 44px; gap: 10px; align-items: center; padding: 4px 6px; margin: 0 -6px; border-radius: 8px; cursor: pointer; font-size: 13px; }
  .oo-bar:hover { background: #f6f7f4; } .oo-bar.on { background: #eef2ec; } .oo-bar .l { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .oo-bar .c { text-align: right; font-weight: 800; font-variant-numeric: tabular-nums; }
  .oo-track { display: flex; height: 12px; border-radius: 4px; overflow: hidden; background: #f1f0ec; } .oo-track i { display: block; height: 100%; }
  .oo-rel { background: #d99a1e; } .oo-gone { background: #b42318; } .oo-wait { background: #6d5fd3; }
  .oo-leg { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--text-subtle); margin-top: 8px; } .oo-leg span::before { content: ''; display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 5px; vertical-align: -1px; background: var(--c); }
  .oo-months { display: flex; align-items: flex-end; gap: 6px; height: 120px; padding-top: 18px; }
  .oo-m { flex: 1; max-width: 90px; display: flex; flex-direction: column; justify-content: flex-end; align-items: stretch; height: 100%; cursor: pointer; position: relative; min-width: 18px; }
  .oo-m .s { display: flex; flex-direction: column-reverse; border-radius: 4px 4px 0 0; overflow: hidden; } .oo-m .s i { display: block; }
  .oo-m em { position: absolute; top: -16px; left: 0; right: 0; text-align: center; font-style: normal; font-size: 11px; font-weight: 800; color: var(--ink); }
  .oo-m:hover .s { filter: brightness(1.08); } .oo-m.on .s { outline: 2px solid var(--ink); }
  .oo-ml { display: flex; gap: 6px; margin-top: 4px; } .oo-ml span { flex: 1; max-width: 90px; min-width: 18px; text-align: center; font-size: 10.5px; color: var(--text-subtle); line-height: 1.2; }
  .oo-pill { display: inline-block; font-size: 11.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
  .oo-pill.rel { background: #fff1d6; color: #7a4f00; } .oo-pill.gone { background: #fdecea; color: #9b1c12; } .oo-pill.wait { background: #eeedfe; color: #3c3489; }
  .oo-cad { display: inline-block; font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 6px; background: #eef1ef; color: #3f4b44; white-space: nowrap; }
  .oo-table td small { display: block; font-size: 11.5px; color: var(--text-subtle); margin-top: 2px; }
  .oo-table tbody tr.p { cursor: pointer; } .oo-table tbody tr.p:hover { background: #fafaf8; } .oo-table tr.p.open { background: #f6f7f4; }
  .oo-table td.rm { max-width: 260px; } .oo-table td.rm span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 12.5px; color: var(--text-body); }
  .oo-det td { background: #f6f7f4; padding: 4px 14px 14px; } .oo-det dl { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 4px 14px; margin: 0; font-size: 13px; }
  .oo-det dt { color: var(--text-subtle); } .oo-det dd { margin: 0; overflow-wrap: anywhere; } .oo-det .acts { margin-top: 10px; display: flex; gap: 8px; flex-wrap: wrap; }
  .oo-mx td, .oo-mx th { text-align: right; } .oo-mx td:first-child, .oo-mx th:first-child { text-align: left; } .oo-mx td.z { color: #cfcdc7; }
  .oo-mx tbody tr { cursor: pointer; } .oo-mx tbody tr:hover { background: #fafaf8; } .oo-mx td.t b { font-weight: 800; }
  .oo-heat { display: inline-block; min-width: 26px; padding: 1px 6px; border-radius: 6px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .oo-note { background: #fff4dc; border-radius: 10px; padding: 10px 14px; font-size: 13px; color: #6e4a00; margin: 0 0 12px; }
  .oo-more { display: block; margin: 0 auto; }
  @media print { #hrTop, .ch-filters, .oo-chips, .head .btn, footer, .oo-more { display: none !important; } }`;
  const css = () => { if (!document.getElementById('ooCss')) { const s = document.createElement('style'); s.id = 'ooCss'; s.textContent = STYLE; document.head.appendChild(s); } };

  async function render(el, refresh) {
    app = el; css();
    const seq = SH().now();
    if (!data || refresh) app.innerHTML = SH().loader('Collecting everyone released or removed…', 'Every cadre, every division: FR, DR/Fr, FG/HFG, FV, DL/CDL, Ban Sahayak, Aranya Sathi and DEO');
    const d = await SH().guard(() => API.call('outs', refresh ? { refresh: true } : {}));
    if (SH().left(seq)) return;
    data = d; data.rows.forEach((r, i) => { r.k = r.cadre + '|' + r.id + '|' + i; r.wait = r.state === 'waiting' || r.restore || !!r.change; });
    draw();
  }

  // the filters: every one but `skip`, so each chip shows what choosing it would give
  const daysAgo = d => { const t = new Date(Date.now() - d * 864e5); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
  const monthOf = r => r.on ? r.on.slice(0, 7) : 'none';
  function pass(r, skip) {
    const q = F.q.trim().toLowerCase();
    if (skip !== 'cad' && F.cad && r.cadre !== F.cad) return false;
    if (skip !== 'circle' && F.circle && r.circle !== F.circle) return false;
    if (skip !== 'div' && F.div && r.division !== F.div) return false;
    if (skip !== 'grp' && F.grp && (F.grp === 'waiting' ? !r.wait : r.wait || r.group !== F.grp)) return false;
    if (skip !== 'why' && F.why && r.reason !== F.why) return false;
    if (skip !== 'time' && F.time) {
      if (F.time === 'none' ? !!r.on : !r.on) return false;
      if (F.time === '7' && r.on < daysAgo(7)) return false;
      if (F.time === '30' && r.on < daysAgo(30)) return false;
      if (F.time === 'month' && r.on.slice(0, 7) !== daysAgo(0).slice(0, 7)) return false;
    }
    if (skip !== 'month' && F.month && monthOf(r) !== F.month) return false;
    if (q && !(r.name + ' ' + r.hrms + ' ' + r.id + ' ' + r.reason + ' ' + r.remark + ' ' + r.division).toLowerCase().includes(q)) return false;
    return true;
  }
  const kind = r => r.wait ? 'wait' : r.group === 'released' ? 'rel' : 'gone';
  const tally = list => list.reduce((a, r) => (a[kind(r)]++, a.all++, a), { rel: 0, gone: 0, wait: 0, all: 0 });

  function sortVal(k) {
    return { name: r => r.name.toLowerCase(), cadre: r => CAD.findIndex(c => c[0] === r.cadre), div: r => (r.division + ' ' + r.circle).toLowerCase(), why: r => r.reason.toLowerCase(), on: r => r.on || '0' }[k];
  }
  const NAMES = { name: 'name', cadre: 'cadre', div: 'division', why: 'reason', on: 'date' };
  const sth = (k, label) => { const on = F.sk === k, asc = k !== 'on'; const arrow = !on ? '⇅' : ((F.sd === 1) === asc ? '▲' : '▼');
    return `<th class="tp-sorth${on ? ' on' : ''}" data-sk="${k}" title="Sort by ${NAMES[k]}">${label} <span class="tp-arr">${arrow}</span></th>`; };

  function draw() {
    const rows = data.rows, list = rows.filter(r => pass(r)), T = tally(list);
    const circles = [...new Set(rows.map(r => r.circle))].filter(Boolean).sort();
    const divs = [...new Set(rows.filter(r => !F.circle || r.circle === F.circle).map(r => r.division))].filter(Boolean).sort();
    const by = sortVal(F.sk), asc = F.sk !== 'on';
    list.sort((a, b) => { const x = by(a), y = by(b); const c = typeof x === 'string' ? x.localeCompare(y) : x - y; return (asc ? c : -c) * F.sd || a.name.localeCompare(b.name); });
    const kpi = (t, b, s, cls, grp) => `<div class="kpi dkpi oo-k ${cls}${grp && F.grp === grp ? ' on' : ''}" data-grp="${grp}" title="${grp ? 'Show only these' : 'Show everyone'}"><span>${t}</span><b>${n(b)}</b><small>${s}</small></div>`;
    const cadBase = rows.filter(r => pass(r, 'cad'));
    const cadN = k => cadBase.filter(r => r.cadre === k).length;
    const timeBase = rows.filter(r => pass(r, 'time'));
    const tN = t => timeBase.filter(r => { const s = F.time; F.time = t; const ok = pass(r); F.time = s; return ok; }).length;
    const sel = (id, v, opts, all) => `<select id="${id}" class="hr-select"><option value="">${all}</option>${opts.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    app.innerHTML = `<div class="head"><div><h1 class="page-title">Released and removed.</h1>
        <p class="page-sub">Everyone who has left a division, every cadre. Released can come back; removed is for good. As of ${esc(data.builtAt)}.</p></div>
        <span class="sp"></span><button class="btn sm" id="ooRefresh">↻ Refresh</button><button class="btn sm" id="ooPrint">⎙ Print</button><button class="btn sm" id="ooCsv">↓ CSV</button></div>
      ${(data.notes || []).length ? `<div class="oo-note"><b>Some lists could not be read:</b> ${data.notes.map(esc).join(' · ')}</div>` : ''}
      <div class="oo-chips" aria-label="Cadre">
        <button class="oo-chip${!F.cad ? ' on' : ''}" data-cad="">All cadres<b>${n(cadBase.length)}</b></button>
        ${CAD.map(([k, l]) => `<button class="oo-chip${F.cad === k ? ' on' : ''}${cadN(k) ? '' : ' z'}" data-cad="${k}">${l}<b>${n(cadN(k))}</b></button>`).join('')}
      </div>
      <div class="ch-filters">
        ${sel('ooC', F.circle, circles, 'All circles')}${sel('ooD', F.div, divs, 'All divisions')}
        <select id="ooT" class="hr-select">${[['', 'Any time'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['month', 'This month'], ['none', 'Date not known']].map(([k, l]) => `<option value="${k}" ${F.time === k ? 'selected' : ''}>${l}${k ? ' (' + n(tN(k)) + ')' : ''}</option>`).join('')}</select>
        <label class="search ch-q"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="ooQ" type="search" placeholder="Name, HRMS ID, reason or remark" value="${esc(F.q)}"></label>
        ${active() ? '<button class="btn sm" id="ooClear">✕ Clear filters</button>' : ''}
      </div>
      <div class="kpis hd-kpis">
        ${kpi('Out of the divisions', T.all - T.wait, 'released or removed, decided', 'muted', '')}
        ${kpi('Released', T.rel, 'out for now, can come back', 'oo-krel', 'released')}
        ${kpi('Removed', T.gone, 'out for good', 'oo-kgone', 'removed')}
        ${kpi('Waiting for the admin', T.wait, 'a removal, restore or new reason', T.wait ? 'oo-kwait' : 'good', 'waiting')}
      </div>
      <div class="oo-two">${cadreCard()}${reasonCard()}</div>
      ${monthCard()}
      ${divCard(list)}
      ${peopleCard(list)}`;
    wire(list);
  }
  const active = () => !!(F.cad || F.circle || F.div || F.grp || F.why || F.time || F.month || F.q);
  const track = t => `<span class="oo-track">${t.rel ? `<i class="oo-rel" style="width:${pct(t.rel, t.all)}%"></i>` : ''}${t.gone ? `<i class="oo-gone" style="width:${pct(t.gone, t.all)}%"></i>` : ''}${t.wait ? `<i class="oo-wait" style="width:${pct(t.wait, t.all)}%"></i>` : ''}</span>`;
  const legend = `<div class="oo-leg"><span style="--c:#d99a1e">Released</span><span style="--c:#b42318">Removed</span><span style="--c:#6d5fd3">Waiting for the admin</span></div>`;

  // by cadre: released, removed and waiting in one bar, scaled to the biggest cadre
  function cadreCard() {
    const base = data.rows.filter(r => pass(r, 'cad')), per = CAD.map(([k, l]) => ({ k, l, t: tally(base.filter(r => r.cadre === k)) })).filter(x => x.t.all);
    const max = Math.max(1, ...per.map(x => x.t.all));
    return `<div class="oo-card"><h2>By cadre</h2><p>Click a cadre to see only it.</p>
      ${per.map(x => `<div class="oo-bar${F.cad === x.k ? ' on' : ''}" data-cad="${x.k}" title="${esc(x.l)}: ${x.t.rel} released, ${x.t.gone} removed, ${x.t.wait} waiting"><span class="l">${esc(x.l)}</span>
        <span style="width:${Math.max(4, pct(x.t.all, max))}%">${track(x.t)}</span><span class="c">${n(x.t.all)}</span></div>`).join('') || '<p class="faint">No one with these filters.</p>'}${legend}</div>`;
  }
  // by reason, most first
  function reasonCard() {
    const base = data.rows.filter(r => pass(r, 'why')), by = {};
    base.forEach(r => { const x = by[r.reason] = by[r.reason] || { rel: 0, gone: 0, wait: 0, all: 0 }; x[kind(r)]++; x.all++; });
    const list = Object.keys(by).sort((a, b) => by[b].all - by[a].all || a.localeCompare(b)), max = Math.max(1, ...list.map(k => by[k].all));
    return `<div class="oo-card"><h2>By reason</h2><p>Click a reason to see only it.</p>
      ${list.slice(0, 12).map(k => `<div class="oo-bar${F.why === k ? ' on' : ''}" data-why="${esc(k)}" title="${esc(k)}: ${by[k].all}"><span class="l">${esc(k)}</span>
        <span style="width:${Math.max(4, pct(by[k].all, max))}%">${track(by[k])}</span><span class="c">${n(by[k].all)}</span></div>`).join('') || '<p class="faint">No one with these filters.</p>'}
      ${list.length > 12 ? `<p class="faint" style="margin:6px 0 0">${list.length - 12} more reasons, with fewer people each.</p>` : ''}</div>`;
  }
  // month by month: when they were taken out; those with no date ("before AranyaHR") first
  function monthCard() {
    const base = data.rows.filter(r => pass(r, 'month')), by = {};
    base.forEach(r => { const m = monthOf(r), x = by[m] = by[m] || { rel: 0, gone: 0, wait: 0, all: 0 }; x[kind(r)]++; x.all++; });
    const ms = Object.keys(by).sort((a, b) => a === 'none' ? -1 : b === 'none' ? 1 : a.localeCompare(b)), max = Math.max(1, ...ms.map(m => by[m].all));
    const lab = m => m === 'none' ? 'Before AranyaHR' : MON[+m.slice(5) - 1] + ' ' + m.slice(2, 4);
    const seg = (t, k, cls) => t[k] ? `<i class="${cls}" style="height:${Math.round(t[k] * 100 / max)}px"></i>` : '';
    return `<div class="oo-card"><h2>Month by month</h2><p>When they were marked out of the division. “Before AranyaHR”: removed in the first import, or the date is not known. Click a month to see only it.</p>
      ${ms.length ? `<div class="oo-months">${ms.map(m => `<div class="oo-m${F.month === m ? ' on' : ''}" data-month="${m}" title="${lab(m)}: ${by[m].all} (${by[m].rel} released, ${by[m].gone} removed, ${by[m].wait} waiting)"><em>${n(by[m].all)}</em><span class="s">${seg(by[m], 'gone', 'oo-gone')}${seg(by[m], 'rel', 'oo-rel')}${seg(by[m], 'wait', 'oo-wait')}</span></div>`).join('')}</div>
        <div class="oo-ml">${ms.map(m => `<span>${lab(m)}</span>`).join('')}</div>` : '<p class="faint">No one with these filters.</p>'}</div>`;
  }
  // division wise: divisions against cadres, busiest first; shaded by how many
  function divCard(list) {
    const per = {};
    list.forEach(r => { const x = per[r.division] = per[r.division] || { d: r.division, c: r.circle, by: {}, all: 0 }; x.by[r.cadre] = (x.by[r.cadre] || 0) + 1; x.all++; });
    const ds = Object.values(per).sort((a, b) => b.all - a.all || a.d.localeCompare(b.d)), cs = CAD.filter(([k]) => list.some(r => r.cadre === k));
    const max = Math.max(1, ...ds.map(x => Math.max(...Object.values(x.by)))), show = F.allDivs ? ds : ds.slice(0, 15);
    const heat = v => { const a = 0.12 + 0.7 * v / max; return `<span class="oo-heat" style="background:rgba(180,35,24,${a.toFixed(2)});color:${a > 0.5 ? '#fff' : '#5c140d'}">${n(v)}</span>`; };
    return `<div class="tablecard" style="margin-bottom:14px"><div class="tc-head" style="padding:12px 16px"><h2 style="font-size:15px;margin:0">Division wise</h2><span class="faint" style="font-size:12.5px">${n(ds.length)} division${ds.length === 1 ? '' : 's'} · busiest first · click a division to see only it</span></div>
      <div class="tscroll"><table class="hr-table oo-mx"><thead><tr><th>Division</th>${cs.map(([, l]) => `<th>${esc(l)}</th>`).join('')}<th>All</th></tr></thead>
      <tbody>${show.map(x => `<tr data-div="${esc(x.d)}" data-circle="${esc(x.c)}"><td><b>${esc(x.d)}</b><div class="faint">${esc(x.c)}</div></td>${cs.map(([k]) => x.by[k] ? `<td>${heat(x.by[k])}</td>` : '<td class="z">·</td>').join('')}<td class="t"><b>${n(x.all)}</b></td></tr>`).join('') || `<tr><td colspan="${cs.length + 2}" class="faint" style="padding:18px">No one with these filters.</td></tr>`}</tbody></table></div>
      ${ds.length > 15 ? `<div class="tfoot"><button class="btn sm" id="ooAllDivs">${F.allDivs ? 'Show the busiest 15' : 'Show all ' + n(ds.length) + ' divisions'}</button></div>` : ''}</div>`;
  }
  function peopleCard(list) {
    const show = list.slice(0, F.limit);
    return `<div class="tablecard"><div class="tc-head" style="padding:12px 16px"><h2 style="font-size:15px;margin:0">People <span class="faint">${n(list.length)}</span></h2><span class="faint" style="font-size:12.5px">click a person for everything recorded</span></div>
      <div class="tscroll"><table class="hr-table oo-table"><thead><tr>${sth('name', 'Name')}${sth('cadre', 'Cadre')}${sth('div', 'Division')}${sth('why', 'Why')}<th>Remark</th>${sth('on', 'Marked by, on')}</tr></thead>
      <tbody>${show.map(person).join('') || '<tr><td colspan="6" class="faint" style="padding:22px">No one with these filters.</td></tr>'}</tbody></table></div>
      <div class="tfoot"><span class="faint">Showing ${n(show.length)} of ${n(list.length)}</span>${list.length > show.length ? `<button class="btn sm oo-more" id="ooMore">Show ${n(Math.min(100, list.length - show.length))} more</button>` : ''}</div></div>`;
  }
  const date = s => s ? s.slice(8, 10) + '-' + s.slice(5, 7) + '-' + s.slice(0, 4) : '';
  const shortBy = s => String(s || '').split(' (')[0].split(',')[0].trim();
  function person(r) {
    const k = kind(r), open = F.open === r.k;
    const pill = `<span class="oo-pill ${r.group === 'released' ? 'rel' : 'gone'}">${esc(r.reason)}</span>`;
    const waits = (r.state === 'waiting' ? '<span class="oo-pill wait">Removal waiting</span>' : '') + (r.restore ? '<span class="oo-pill wait">Restore waiting</span>' : '') + (r.change ? `<span class="oo-pill wait" title="New reason asked: ${esc(r.change)}">New reason waiting</span>` : '');
    return `<tr class="p${open ? ' open' : ''}" data-k="${esc(r.k)}" tabindex="0"><td><b>${esc(r.name || '—')}</b><small>${[r.desig, r.hrms ? 'HRMS ' + r.hrms : ''].filter(Boolean).map(esc).join(' · ')}</small></td>
      <td><span class="oo-cad">${esc(CN[r.cadre] || r.cadre)}</span></td><td>${esc(r.division)}<small>${esc(r.circle)}</small></td>
      <td>${pill} ${waits}${r.to ? `<small>to ${esc(r.to)}</small>` : ''}</td><td class="rm"><span>${esc(r.remark) || '<span class="faint">—</span>'}</span></td>
      <td>${r.by ? esc(shortBy(r.by)) : '<span class="faint">Not recorded</span>'}<small>${r.on ? date(r.on) : 'Before AranyaHR'}</small></td></tr>
      ${open ? `<tr class="oo-det"><td colspan="6"><dl>
        <dt>Cadre</dt><dd>${esc(CN[r.cadre] || r.cadre)}</dd><dt>Division</dt><dd>${esc(r.division)}, ${esc(r.circle)} circle</dd>
        <dt>${r.group === 'released' ? 'Released' : 'Removed'}</dt><dd>${esc(r.reason)}${r.to ? ', to ' + esc(r.to) : ''} · ${r.group === 'released' ? 'out for now: the division can bring them back' : 'out for good: bringing them back needs the admin'}</dd>
        ${r.remark ? `<dt>Remark</dt><dd>${esc(r.remark)}</dd>` : ''}${r.change ? `<dt>New reason asked</dt><dd>${esc(r.change)}</dd>` : ''}
        <dt>Marked by</dt><dd>${esc(r.by) || 'Not recorded'}</dd><dt>On</dt><dd>${r.on ? date(r.on) + ' ' + r.on.slice(11) : 'Not recorded (before AranyaHR, or in the first import)'}</dd>
        ${r.wait ? `<dt>Waiting</dt><dd>${r.state === 'waiting' ? 'The removal waits for the admin’s approval. ' : ''}${r.restore ? 'Bringing them back waits for the admin. ' : ''}${r.change ? 'The new reason waits for the admin. ' : ''}</dd>` : ''}
        ${r.cadre === 'FV' ? '<dt>Note</dt><dd>A removed volunteer is deleted from the list: only who removed them and when are kept.</dd>' : ''}
        </dl><div class="acts">${links(r)}</div></td></tr>` : ''}`;
  }
  // where to go next: the cadre's own page for the division, its approvals when something waits, the division's home
  function links(r) {
    const d = enc(r.division), out = [];
    if (['CDLD', 'CDLA', 'BS'].includes(r.cadre)) out.push([`cdl.html#/d/${d}`, 'Open in the DL / CDL and Ban Sahayak list']);
    if (['AS', 'DEO'].includes(r.cadre)) out.push([`cdl.html?set=sathi#/d/${d}`, 'Open in the Aranya Sathi and DEO list']);
    if (['FR', 'DFR', 'FG'].includes(r.cadre)) out.push(['officers.html#/dash', 'Open the FR, DR/Fr, FG/HFG dashboard']);
    if (r.cadre === 'FV') out.push(['fv.html#/admin', 'Open the Forest Volunteers dashboard']);
    if (r.wait) out.push([['AS', 'DEO'].includes(r.cadre) ? 'cdl.html?set=sathi#/approvals' : ['FR', 'DFR', 'FG'].includes(r.cadre) ? 'officers.html#/admin' : 'cdl.html#/approvals', 'Approvals']);
    out.push([`index.html#/d/${d}`, 'The division’s home']);
    return out.map(([h, t]) => `<a class="btn sm" href="${h}">${esc(t)}</a>`).join('');
  }

  function wire(list) {
    const $ = s => app.querySelector(s), redraw = () => { F.limit = 100; F.open = ''; draw(); };
    $('#ooRefresh').onclick = () => render(app, true);
    $('#ooPrint').onclick = () => window.print();
    $('#ooCsv').onclick = () => csv(list);
    app.querySelectorAll('[data-cad]').forEach(b => b.onclick = () => { const k = b.dataset.cad; F.cad = F.cad === k && b.classList.contains('oo-bar') ? '' : k; redraw(); });
    app.querySelectorAll('[data-why]').forEach(b => b.onclick = () => { F.why = F.why === b.dataset.why ? '' : b.dataset.why; redraw(); });
    app.querySelectorAll('[data-month]').forEach(b => b.onclick = () => { F.month = F.month === b.dataset.month ? '' : b.dataset.month; redraw(); });
    app.querySelectorAll('[data-grp]').forEach(b => b.onclick = () => { F.grp = F.grp === b.dataset.grp ? '' : b.dataset.grp; redraw(); });
    app.querySelectorAll('.oo-mx tbody tr[data-div]').forEach(tr => tr.onclick = () => { if (F.div === tr.dataset.div) F.div = ''; else { F.div = tr.dataset.div; F.circle = tr.dataset.circle; } redraw(); });
    $('#ooC').onchange = e => { F.circle = e.target.value; if (F.div && !data.rows.some(r => r.division === F.div && (!F.circle || r.circle === F.circle))) F.div = ''; redraw(); };
    $('#ooD').onchange = e => { F.div = e.target.value; redraw(); };
    $('#ooT').onchange = e => { F.time = e.target.value; redraw(); };
    const qi = $('#ooQ'); qi.oninput = () => { F.q = qi.value; const at = qi.selectionStart; redraw(); const i = $('#ooQ'); i.focus(); i.setSelectionRange(at, at); };
    if ($('#ooClear')) $('#ooClear').onclick = () => { Object.assign(F, { cad: '', circle: '', div: '', grp: '', why: '', time: '', month: '', q: '' }); redraw(); };
    if ($('#ooAllDivs')) $('#ooAllDivs').onclick = () => { F.allDivs = !F.allDivs; draw(); };
    if ($('#ooMore')) $('#ooMore').onclick = () => { F.limit += 100; draw(); };
    app.querySelectorAll('[data-sk]').forEach(th => th.onclick = () => { const k = th.dataset.sk; if (F.sk !== k) { F.sk = k; F.sd = 1; } else F.sd = -F.sd; draw(); });
    app.querySelectorAll('tr.p').forEach(tr => { const go = () => { F.open = F.open === tr.dataset.k ? '' : tr.dataset.k; draw(); const t = app.querySelector(`tr.p[data-k="${CSS.escape(tr.dataset.k)}"]`); if (t) t.focus(); };
      tr.onclick = e => { if (!e.target.closest('a')) go(); }; tr.onkeydown = e => { if (e.key === 'Enter') go(); }; });
  }

  function csv(list) {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const head = ['Name', 'HRMS ID / ID', 'Designation', 'Cadre', 'Circle', 'Division', 'Released or removed', 'Reason', 'To', 'Remark', 'Marked by', 'Marked on', 'Waiting for the admin'];
    const lines = [head.map(q).join(',')].concat(list.map(r => [r.name, r.hrms || r.id, r.desig, CN[r.cadre] || r.cadre, r.circle, r.division, r.group === 'released' ? 'Released' : 'Removed', r.reason, r.to, r.remark, r.by, r.on ? date(r.on) + ' ' + r.on.slice(11) : '',
      [r.state === 'waiting' ? 'Removal' : '', r.restore ? 'Restore' : '', r.change ? 'New reason: ' + r.change : ''].filter(Boolean).join('; ')].map(q).join(',')));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' }));
    a.download = 'released-and-removed' + (F.div ? '-' + F.div : F.circle ? '-' + F.circle : '') + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  window.HR_OUTS = { render };
})();
