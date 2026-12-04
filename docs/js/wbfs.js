// AranyaHR — "WBFS officers" (#/wbfs), for the superadmin and admins only: each division's DFO and ADFO(s), circle by circle,
// with their phones and e-mails, from the WBFS civil list. Officers posted outside the divisions come last, under "Other posts".
// Data: the "wbfs" action (Wbfs.gs), which the server gives to admins only.
(function () {
  const API = window.HR_API, SH = () => window.HR_SHELL;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const F = { circle: '', show: 'staffed', q: '' };
  const OTHER = 'Other posts';
  // heads of the office first, then ADFO / AFD / AWLW, then the rest
  const HEAD = /^(DFO|DM|DCF|Director|Deputy Director)/, ASST = /^(ADFO|AFD|AWLW|Asst)/;
  const rank = r => HEAD.test(r.role) ? 0 : ASST.test(r.role) ? 1 : 2;
  let app, data = null;

  const CSS = `
  .wb-sec { margin: 0 0 18px; }
  .wb-sec h2 { font-size: 16px; margin: 0 0 8px; display: flex; align-items: baseline; gap: 10px; }
  .wb-sec h2 small { font-weight: 500; font-size: 12.5px; color: var(--text-subtle); }
  .wb-t td { padding: 8px 12px; } .wb-t th { padding: 8px 12px; }
  .wb-t td.dv { font-weight: 700; min-width: 150px; background: #fafaf8; border-right: 1px solid var(--line); }
  .wb-t tr.first td { border-top: 1px solid #dcdad4; }
  .wb-role { display: inline-block; font-size: 11.5px; font-weight: 700; padding: 1px 7px; border-radius: 6px; background: #eef1ef; color: #44514b; white-space: nowrap; }
  .wb-role.h { background: #e3f1e8; color: #1d6b31; } .wb-role.a { background: #e7eefb; color: #2a4f9a; }
  .wb-t a { color: inherit; text-decoration: none; border-bottom: 1px dotted #9aa3a0; } .wb-t a:hover { color: #1d6b31; }
  .wb-ph { white-space: nowrap; font-variant-numeric: tabular-nums; } .wb-ph a + a { margin-left: 8px; }
  .wb-note { display: block; font-size: 11.5px; color: #b7791f; margin-top: 2px; }
  .wb-none { color: var(--text-faint); font-style: italic; }
  .wb-post { display: block; font-size: 11.5px; color: var(--text-subtle); margin-top: 2px; max-width: 360px; }
  .wb-wa { border-bottom: 0 !important; display: inline-flex; align-items: center; gap: 3px; font-size: 11.5px; font-weight: 700; color: #0f6e56 !important; background: #e6f5ee; border: 1px solid #b6e0cc !important; border-radius: 6px; padding: 0 6px; margin-left: 5px; }
  .wb-wa:hover { background: #d3eee1; }
  .wb-scrim { position: fixed; inset: 0; z-index: 90; background: rgba(20, 24, 20, .4); display: grid; place-items: center; padding: 16px; }
  .wb-box { background: #fff; border-radius: 16px; box-shadow: 0 16px 50px rgba(0,0,0,.2); width: 100%; max-width: 660px; max-height: calc(100vh - 32px); overflow: auto; padding: 18px 20px 14px; }
  .wb-bh { display: flex; align-items: flex-start; gap: 10px; margin-bottom: 4px; } .wb-bh div { flex: 1; } .wb-bh b { font-size: 17px; } .wb-bh small { display: block; font-size: 12.5px; color: var(--text-subtle); margin-top: 2px; }
  .wb-x { font: inherit; font-size: 18px; line-height: 1; border: 0; background: transparent; cursor: pointer; color: var(--text-subtle); padding: 4px 6px; border-radius: 6px; } .wb-x:hover { background: #f1f0ee; }
  .wb-o { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 12px 0; border-top: 1px solid var(--line); }
  .wb-o .who { flex: 1 1 260px; min-width: 0; } .wb-o .who b { font-size: 14.5px; } .wb-o .who small { display: block; font-size: 12.5px; color: var(--text-subtle); margin-top: 3px; overflow-wrap: anywhere; }
  .wb-acts { display: flex; flex-wrap: wrap; gap: 6px; }
  .wb-btn { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 600; padding: 5px 10px; border-radius: 8px; border: 1px solid #d6d3cc; background: #fff; color: var(--ink); text-decoration: none; white-space: nowrap; } .wb-btn:hover { border-color: #9c998f; }
  .wb-btn.wa { border-color: #b6e0cc; background: #e6f5ee; color: #0f6e56; } .wb-btn.wa:hover { background: #d3eee1; }
  .wb-foot { border-top: 1px solid var(--line); padding-top: 10px; font-size: 12px; color: var(--text-subtle); }
  @media print { #hrTop, .ch-filters, .head .btn, footer { display: none !important; } .wb-sec { break-inside: avoid; } }`;

  const css = () => { if (!document.getElementById('wbCss')) { const s = document.createElement('style'); s.id = 'wbCss'; s.textContent = CSS; document.head.appendChild(s); } };
  // the list is fetched once per page load (it changes only when a new civil list is deployed)
  let got = null;
  const load = () => got || (got = API.call('wbfs').catch(e => { got = null; throw e; }));
  // WhatsApp: a mobile number (10 digits) opens a chat to +91 that number: WhatsApp Web on a computer, the app on a phone
  const isMobile = x => /^[6-9]\d{9}$/.test(x);
  const waUrl = x => (matchMedia('(pointer: coarse)').matches ? 'https://wa.me/91' : 'https://web.whatsapp.com/send?phone=91') + x;

  async function render(el) {
    app = el;
    css();
    const seq = SH().now();
    app.innerHTML = SH().loader('Collecting the WBFS officers…', 'DFO and ADFO of every division, with phone and e-mail');
    const d = await SH().guard(load);
    if (SH().left(seq)) return;
    data = d; draw();
  }

  // circles in the app's order, each with its divisions and the officers posted there; then the officers outside the divisions
  function groups() {
    const by = {};
    data.rows.forEach(r => (by[r.division || ''] = by[r.division || ''] || []).push(r));
    Object.values(by).forEach(a => a.sort((x, y) => rank(x) - rank(y) || x.sl - y.sl));
    const out = [], seen = {};
    data.divs.forEach(d => {
      seen[d.division] = 1;
      let c = out.find(x => x.circle === d.circle); if (!c) out.push(c = { circle: d.circle, divs: [] });
      c.divs.push({ division: d.division, people: by[d.division] || [] });
    });
    // officers whose division the app does not have, and posts outside the divisions
    const other = Object.keys(by).filter(k => !seen[k]).reduce((a, k) => a.concat(by[k]), []).sort((x, y) => x.sl - y.sl);
    if (other.length) out.push({ circle: OTHER, divs: other.map(p => ({ division: p.division || p.post, people: [p], other: true })) });
    return out;
  }
  const hit = (p, dv, q) => !q || [p.name, p.role, p.email, p.phones.join(' '), p.post, dv].join(' ').toLowerCase().includes(q);

  function draw() {
    const all = groups(), q = F.q.trim().toLowerCase();
    const realDivs = all.filter(c => c.circle !== OTHER).reduce((a, c) => a.concat(c.divs), []);
    const withHead = realDivs.filter(d => d.people.some(p => rank(p) === 0)).length, withAny = realDivs.filter(d => d.people.length).length;
    const adfo = data.rows.filter(p => p.division && rank(p) === 1).length;
    const kpi = (t, b, s) => `<div class="kpi dkpi"><span>${t}</span><b>${b}</b><small>${s}</small></div>`;
    const shown = all.filter(c => !F.circle || c.circle === F.circle).map(c => ({ circle: c.circle,
      divs: c.divs.map(d => Object.assign({}, d, { people: d.people.filter(p => hit(p, d.division + ' ' + c.circle, q)) }))
        .filter(d => d.people.length || (F.show === 'all' && !q)) })).filter(c => c.divs.length);
    const roleTag = p => `<span class="wb-role ${rank(p) === 0 ? 'h' : rank(p) === 1 ? 'a' : ''}" title="${esc(p.post)}">${esc(p.role)}</span>`;
    const phones = p => p.phones.map(x => `<span><a href="tel:${esc(x.replace(/-/g, ''))}">${esc(x)}</a>${isMobile(x) ? `<a class="wb-wa" href="${waUrl(x)}" target="_blank" rel="noopener" title="WhatsApp ${esc(x)}">WhatsApp</a>` : ''}</span>`).join('<br>') || '<span class="wb-none">—</span>';
    const table = c => `<div class="tablecard"><div class="tscroll"><table class="hr-table wb-t"><thead><tr><th>${c.circle === OTHER ? 'Post' : 'Division'}</th><th>Officer</th><th>Post</th><th>Phone</th><th>E-mail</th></tr></thead><tbody>
      ${c.divs.map(d => !d.people.length
        ? `<tr class="first"><td class="dv">${esc(d.division)}</td><td colspan="4" class="wb-none">No WBFS officer in the list</td></tr>`
        : d.people.map((p, i) => `<tr class="${i ? '' : 'first'}">${i ? '' : `<td class="dv" rowspan="${d.people.length}">${d.other ? `<span style="font-weight:500">${esc(d.division)}</span>` : esc(d.division)}</td>`}
            <td><b>${esc(p.name)}</b>${p.note ? `<span class="wb-note">${esc(p.note)}</span>` : ''}</td>
            <td>${roleTag(p)}${d.other ? '' : `<span class="wb-post">${esc(p.post)}</span>`}</td>
            <td class="wb-ph">${phones(p)}</td>
            <td>${p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : '<span class="wb-none">—</span>'}</td></tr>`).join('')).join('')}
      </tbody></table></div></div>`;
    app.innerHTML = `<div class="head"><div><h1 class="page-title">WBFS officers.</h1>
        <p class="page-sub">DFO and ADFO of each division, circle wise, with phone and e-mail. From the WBFS civil list as on ${esc(data.asOn || '—')}. Admins only.</p></div>
        <span class="sp"></span><button class="btn sm" id="wbPrint">⎙ Print</button><button class="btn sm" id="wbCsv">↓ CSV</button></div>
      <div class="kpis hd-kpis">
        ${kpi('Officers in the list', data.rows.length, `${data.rows.filter(p => !p.division).length} posted outside the divisions`)}
        ${kpi('Divisions with a DFO', `${withHead}<small> / ${realDivs.length}</small>`, 'DFO, DM, Director or DCF in the list')}
        ${kpi('ADFO, AFD and AWLW', adfo, 'in the divisions')}
        ${kpi('Divisions with no officer', realDivs.length - withAny, 'mostly Circle HQs')}
      </div>
      <div class="ch-filters">
        <select id="wbC" class="hr-select"><option value="">All circles</option>${all.map(c => `<option ${c.circle === F.circle ? 'selected' : ''}>${esc(c.circle)}</option>`).join('')}</select>
        <div class="seg hr-seg">${[['staffed', 'Divisions with officers'], ['all', 'Every division']].map(([k, l]) => `<button data-show="${k}" class="${F.show === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <label class="search ch-q"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="wbQ" type="search" placeholder="Name, division, phone or e-mail" value="${esc(F.q)}"></label>
      </div>
      ${shown.map(c => `<section class="wb-sec"><h2>${esc(c.circle)}${c.circle === OTHER ? '' : ' circle'} <small>${c.circle === OTHER ? 'outside the divisions · ' : `${c.divs.filter(d => d.people.length).length} division${c.divs.filter(d => d.people.length).length === 1 ? '' : 's'} · `}${c.divs.reduce((a, d) => a + d.people.length, 0)} officer${c.divs.reduce((a, d) => a + d.people.length, 0) === 1 ? '' : 's'}</small></h2>${table(c)}</section>`).join('')
        || '<p class="faint" style="padding:22px">Nobody here with this filter.</p>'}`;
    app.querySelector('#wbC').onchange = e => { F.circle = e.target.value; draw(); };
    app.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { F.show = b.dataset.show; draw(); });
    const qi = app.querySelector('#wbQ'); qi.oninput = () => { F.q = qi.value; const at = qi.selectionStart; draw(); const i = app.querySelector('#wbQ'); i.focus(); i.setSelectionRange(at, at); };
    app.querySelector('#wbPrint').onclick = () => window.print();
    app.querySelector('#wbCsv').onclick = () => csv(shown);
  }

  function csv(shown) {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [['Circle', 'Division', 'Officer', 'Role', 'Post (civil list)', 'Phone', 'E-mail', 'Note'].map(q).join(',')];
    shown.forEach(c => c.divs.forEach(d => d.people.length
      ? d.people.forEach(p => lines.push([c.circle, d.other ? '' : d.division, p.name, p.role, p.post, p.phones.join(', '), p.email, p.note].map(q).join(',')))
      : lines.push([c.circle, d.division, '', '', '', '', '', 'No WBFS officer in the list'].map(q).join(','))));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' }));
    a.download = 'AranyaHR WBFS officers' + (F.circle ? ' ' + F.circle : '') + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /** The Contact pop-up (Task progress): a division's DFO, then its ADFOs and the rest, each with Call, WhatsApp and E-mail. */
  async function contact(division) {
    css();
    document.querySelectorAll('.wb-scrim').forEach(x => x.remove());
    const sc = document.createElement('div'); sc.className = 'wb-scrim';
    sc.innerHTML = `<div class="wb-box" role="dialog" aria-modal="true" aria-label="${esc(division)} contacts"><div class="wb-bh"><div><b>${esc(division)}</b><small>Loading the officers…</small></div><button class="wb-x" aria-label="Close">✕</button></div></div>`;
    const close = () => { sc.remove(); document.removeEventListener('keydown', key); };
    const key = e => { if (e.key === 'Escape') close(); };
    sc.addEventListener('click', e => { if (e.target === sc || e.target.closest('.wb-x')) close(); });
    document.addEventListener('keydown', key);
    document.body.appendChild(sc);
    let d; try { d = await load(); } catch (e) { sc.querySelector('small').textContent = e.message; return; }
    if (!sc.isConnected) return;
    const dv = d.divs.find(x => x.division === division), people = d.rows.filter(p => p.division === division).sort((x, y) => rank(x) - rank(y) || x.sl - y.sl);
    const btns = p => p.phones.map(x => `<a class="wb-btn" href="tel:${esc(x.replace(/-/g, ''))}" title="Call ${esc(x)}">☎ Call${p.phones.length > 1 ? ' ' + esc(x.slice(-4)) : ''}</a>${isMobile(x) ? `<a class="wb-btn wa" href="${waUrl(x)}" target="_blank" rel="noopener" title="WhatsApp ${esc(x)}">WhatsApp</a>` : ''}`).join('')
      + (p.email ? `<a class="wb-btn" href="mailto:${esc(p.email)}" title="${esc(p.email)}">✉ E-mail</a>` : '');
    sc.querySelector('.wb-box').innerHTML = `<div class="wb-bh"><div><b>${esc(division)}</b><small>${dv ? esc(dv.circle) + ' circle · ' : ''}WBFS civil list as on ${esc(d.asOn || '—')}</small></div><button class="wb-x" aria-label="Close">✕</button></div>
      ${people.map(p => `<div class="wb-o"><div class="who"><b>${esc(p.name)}</b> <span class="wb-role ${rank(p) === 0 ? 'h' : rank(p) === 1 ? 'a' : ''}" title="${esc(p.post)}">${esc(p.role)}</span>
          <small>${esc(p.phones.join(', ') || 'No phone in the list')}${p.email ? ' · ' + esc(p.email) : ''}</small>${p.note ? `<span class="wb-note">${esc(p.note)}</span>` : ''}</div>
        <div class="wb-acts">${btns(p)}</div></div>`).join('') || '<div class="wb-o"><span class="wb-none">No WBFS officer for this division in the civil list.</span></div>'}
      <div class="wb-foot">WhatsApp opens a chat to that number, ready to type. <a href="#/wbfs">All WBFS officers ›</a></div>`;
    sc.querySelector('.wb-foot a').onclick = close;
  }

  window.HR_WBFS = { render, contact, load };
})();
