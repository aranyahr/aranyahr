// AranyaHR — "Task progress" (#/progress), for admins: each division's tasks at a glance.
// Posting places (confirmed, or how many to check), and for each cadre the four tasks of the division's tracker:
// V verification done · D sheet downloaded · S signed · M mailed to APCCF, PMC (approved by an admin).
// Data: the "taskProgress" action (Tasks.gs), one call for every division.
(function () {
  const API = window.HR_API, SH = () => window.HR_SHELL;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = encodeURIComponent, n = x => Number(x || 0).toLocaleString('en-IN'), pct = (a, b) => b ? Math.round(a * 100 / b) : 0;
  const CADRES = [['FR', 'FR'], ['DFR', 'DR/Fr'], ['FG', 'FG/HFG'], ['FV', 'FV'], ['CDL', 'DL/CDL'], ['CDLA', 'CDL Ag.'], ['BS', 'BS'], ['AS', 'AS'], ['DEO', 'DEO']];
  const STEPS = [['ver', 'V', 'Verification done'], ['dl', 'D', 'Sheet downloaded'], ['sign', 'S', 'Signed'], ['mail', 'M', 'Mailed to APCCF, PMC']];
  const F = { circle: '', show: 'all', q: '' };
  let app, data = null;

  async function render(el) {
    app = el;
    const seq = SH().now();
    app.innerHTML = SH().loader('Collecting every division’s tasks…', 'Posting places, and each cadre’s verification, sheet, signature and mail');
    const d = await SH().guard(() => API.call('taskProgress'));
    if (SH().left(seq)) return;
    data = d; draw();
  }

  // one task: done (green), sent and awaiting the admin (amber), returned (red), or not yet (grey)
  const stOf = (r, k, s) => r.tasks[k + '|' + s];
  const doneOf = (r, k, s) => { const t = stOf(r, k, s); return !!t && (s === 'mail' ? t[0] === 'Approved' : true); };
  const has = (r, k) => r.c[k] && r.c[k].total;
  const placesDone = r => !!(r.places && r.places.confirmed && !r.places.check);
  function tally(r) {   // tasks done / tasks in all, for the division (posting places count as one)
    const ks = CADRES.filter(([k]) => has(r, k)).map(([k]) => k);
    const all = ks.length * STEPS.length + (r.places ? 1 : 0), done = ks.reduce((a, k) => a + STEPS.filter(([s]) => doneOf(r, k, s)).length, 0) + (placesDone(r) ? 1 : 0);
    return { all, done, ks };
  }
  const finished = r => { const t = tally(r); return t.all > 0 && t.done === t.all; };

  function cell(r, k) {
    if (!has(r, k)) return '<td class="tp-c none">·</td>';
    const x = r.c[k], v = pct(x.done, x.total);
    const dots = STEPS.map(([s, l, name]) => { const t = stOf(r, k, s), cls = !t ? '' : s !== 'mail' ? 'ok' : t[0] === 'Approved' ? 'ok' : t[0] === 'Sent' ? 'sent' : t[0] === 'Returned' ? 'ret' : '';
      return `<i class="tp-d ${cls}" title="${esc(name + ': ' + (t ? t[0] + (t[1] ? ', ' + t[1] : '') + (t[2] ? ' by ' + t[2] : '') : 'not yet'))}">${l}</i>`; }).join('');
    return `<td class="tp-c"><span class="tp-ds">${dots}</span><small class="${v === 100 ? 'ok' : ''}">${v}% verified</small></td>`;
  }
  function placesCell(r) {
    const p = r.places;
    if (!p) return '<td class="tp-p none" title="No posting places listed">—</td>';
    if (placesDone(r)) return `<td class="tp-p ok" title="${esc('Confirmed by ' + p.confirmed.by + ' on ' + p.confirmed.on)}"><b>✓ Confirmed</b><small>${esc(String(p.confirmed.on).slice(0, 10))}</small></td>`;
    return `<td class="tp-p todo"><b>${p.check ? n(p.check) + ' to check' : 'Not confirmed'}</b><small>${n(p.ranges)} ranges · ${n(p.beats)} beats</small></td>`;
  }

  // signed up: green with the number of accounts; amber when only waiting for approval; red when nobody
  function signedCell(r) {
    const a = r.accounts || { active: 0, pending: 0 };
    if (a.active) return `<td class="tp-p ok"><b>✓ ${a.active} user${a.active === 1 ? '' : 's'}</b>${a.pending ? `<small>${a.pending} waiting for approval</small>` : ''}</td>`;
    if (a.pending) return `<td class="tp-p wait"><b>Waiting</b><small><a href="#/users">${a.pending} to approve ›</a></small></td>`;
    return '<td class="tp-p todo"><b>Not signed up</b></td>';
  }
  function draw() {
    const rows = data.rows, circles = [...new Set(rows.map(r => r.circle))];
    const inC = rows.filter(r => !F.circle || r.circle === F.circle), q = F.q.toLowerCase();
    const list = inC.filter(r => (F.show === 'all' || (F.show === 'nouser' ? !(r.accounts && r.accounts.active) : (F.show === 'done') === finished(r))) && (!q || (r.division + ' ' + r.circle).toLowerCase().includes(q)));
    // the numbers at the top, for the circle in view
    const lists = inC.reduce((a, r) => a + tally(r).ks.length, 0), stepN = s => inC.reduce((a, r) => a + tally(r).ks.filter(k => doneOf(r, k, s)).length, 0);
    const sent = inC.reduce((a, r) => a + tally(r).ks.filter(k => (stOf(r, k, 'mail') || [])[0] === 'Sent').length, 0);
    const withPl = inC.filter(r => r.places).length, plDone = inC.filter(placesDone).length, divDone = inC.filter(finished).length;
    const signed = inC.filter(r => r.accounts && r.accounts.active).length, waiting = inC.filter(r => r.accounts && !r.accounts.active && r.accounts.pending).length;
    const kpi = (title, big, small, p, cls) => `<div class="kpi dkpi ${cls || ''}"><span>${title}</span><b>${big}</b><small>${small}</small>${p == null ? '' : `<i class="kbar"><em style="width:${p}%"></em></i>`}</div>`;
    app.innerHTML = `<div class="head"><div><h1 class="page-title">Task progress.</h1>
        <p class="page-sub">Each division’s tasks: its posting places, and for each cadre <b>V</b> verification done, <b>D</b> sheet downloaded, <b>S</b> signed, <b>M</b> mailed to APCCF, PMC. As of ${esc(data.builtAt)}.</p></div>
        <span class="sp"></span><button class="btn sm" id="tpRefresh">↻ Refresh</button><button class="btn sm" id="tpCsv">↓ CSV</button></div>
      <div class="kpis hd-kpis">
        ${kpi('Signed up', `${signed}<small> / ${inC.length}</small>`, waiting ? `<a href="#/users">${waiting} more waiting for approval ›</a>` : 'divisions with a working account', pct(signed, inC.length), 'blue')}
        ${kpi('Divisions finished', `${divDone}<small> / ${inC.length}</small>`, 'every task done', pct(divDone, inC.length), 'good')}
        ${kpi('Posting places confirmed', `${plDone}<small> / ${withPl}</small>`, 'nothing left to check', pct(plDone, withPl), 'good')}
        ${kpi('Verification done', `${stepN('ver')}<small> / ${lists}</small>`, 'cadre lists ticked', pct(stepN('ver'), lists), 'blue')}
        ${kpi('Sheets signed', `${stepN('sign')}<small> / ${lists}</small>`, `${stepN('dl')} downloaded`, pct(stepN('sign'), lists), 'blue')}
        ${kpi('Mailed, approved', `${stepN('mail')}<small> / ${lists}</small>`, sent ? `<a href="#/approvals">${sent} awaiting approval ›</a>` : 'none awaiting approval', pct(stepN('mail'), lists), 'violet')}
      </div>
      <div class="ch-filters">
        <select id="tpC" class="hr-select"><option value="">All circles</option>${circles.map(c => `<option ${c === F.circle ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <div class="seg hr-seg">${[['all', 'All'], ['nouser', 'Not signed up'], ['todo', 'Not finished'], ['done', 'Finished']].map(([k, l]) => `<button data-show="${k}" class="${F.show === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <label class="search ch-q"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="tpQ" type="search" placeholder="Division" value="${esc(F.q)}"></label>
        <span class="tp-legend"><i class="tp-d ok">V</i>done <i class="tp-d sent">M</i>sent, awaiting approval <i class="tp-d ret">M</i>returned <i class="tp-d">S</i>not yet</span>
      </div>
      <div class="tablecard"><div class="tscroll"><table class="hr-table tp-table"><thead><tr><th>Division</th><th>Signed up</th><th>Posting places</th>${CADRES.map(([, l]) => `<th>${l}</th>`).join('')}<th class="r">Done</th></tr></thead><tbody>
        ${list.map(r => { const t = tally(r); return `<tr data-div="${esc(r.division)}" tabindex="0"><td class="tn">${esc(r.division)}<div class="faint">${esc(r.circle)}</div></td>${signedCell(r)}${placesCell(r)}${CADRES.map(([k]) => cell(r, k)).join('')}
          <td class="r num"><b class="${t.all && t.done === t.all ? 'tp-all' : ''}">${t.done}</b><small> / ${t.all}</small></td></tr>`; }).join('') || `<tr><td colspan="${CADRES.length + 4}" class="faint" style="padding:22px">No division here with this filter.</td></tr>`}
      </tbody></table></div><div class="tfoot"><span class="faint">${list.length} division${list.length === 1 ? '' : 's'} · point at a letter for when and by whom · click a division to open it</span></div></div>`;
    app.querySelector('#tpRefresh').onclick = () => render(app);
    app.querySelector('#tpCsv').onclick = () => csv(list);
    app.querySelector('#tpC').onchange = e => { F.circle = e.target.value; draw(); };
    app.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { F.show = b.dataset.show; draw(); });
    const qi = app.querySelector('#tpQ'); qi.oninput = () => { F.q = qi.value; const at = qi.selectionStart; draw(); const i = app.querySelector('#tpQ'); i.focus(); i.setSelectionRange(at, at); };
    app.querySelectorAll('tr[data-div]').forEach(tr => { const go = () => { location.hash = '#/d/' + enc(tr.dataset.div); }; tr.onclick = go; tr.onkeydown = e => { if (e.key === 'Enter') go(); }; });
  }

  function csv(list) {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const head = ['Circle', 'Division', 'Accounts working', 'Accounts waiting for approval', 'Posting places'].concat(...CADRES.map(([, l]) => [l + ' people', l + ' verified %'].concat(STEPS.map(([, , name]) => l + ': ' + name)))).concat(['Tasks done', 'Tasks in all']);
    const lines = [head.map(q).join(',')].concat(list.map(r => {
      const t = tally(r), p = r.places;
      const pl = !p ? '' : placesDone(r) ? 'Confirmed ' + String(p.confirmed.on).slice(0, 10) : p.check ? p.check + ' to check' : 'Not confirmed';
      const a = r.accounts || { active: 0, pending: 0 };
      return [r.circle, r.division, a.active, a.pending, pl].concat(...CADRES.map(([k]) => has(r, k) ? [r.c[k].total, pct(r.c[k].done, r.c[k].total)].concat(STEPS.map(([s]) => { const x = stOf(r, k, s); return x ? x[0] + (x[1] ? ' ' + x[1] : '') : ''; })) : ['', '', '', '', '', ''])).concat([t.done, t.all]).map(q).join(',');
    }));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' }));
    a.download = 'AranyaHR task progress' + (F.circle ? ' ' + F.circle : '') + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  window.HR_PROGRESS = { render };
})();
