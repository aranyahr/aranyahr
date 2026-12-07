// AranyaHR — the admins' "Changes" page (#/changes): every change in every cadre's log, and in the posting places, newest first.
// Filters: when (today / 7 days / 30 days / all, or from–to), cadre, circle, division, kind of change, who made it, and any words. CSV of what matches.
// #/changes/by/<email>/<name> (the Users page's "Changes" link) opens one account's changes, all dates.
// Top: the tamper check (the "ledger" action, Ledger.gs).
// Data: the "changes" action, filtered on the server; rows are
// [when "yyyy-mm-dd hh:mm", cadre, circle, division, id, person, kind, action, field, old, new, by, status].
(function () {
  const API = window.HR_API, SH = () => window.HR_SHELL;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CADRES = [['FR', 'FR'], ['DFR', 'DR/Fr'], ['FG', 'FG/HFG'], ['FV', 'Forest Volunteers'], ['CDL', 'DL / CDL'], ['BS', 'Ban Sahayak'], ['AS', 'Aranya Sathi'], ['DEO', 'DEO'], ['PLACES', 'Posting places']];
  const CNAME = CADRES.reduce((a, [k, l]) => (a[k] = l, a), {});
  const KIND_CLS = { Verified: 'ok', Confirmed: 'ok', Approved: 'ok', Added: 'add', Edited: 'edit', Removed: 'rm', Rejected: 'rm', Unverified: 'rm' };
  const PAGE = 300;
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
  const show = w => w ? w.slice(8, 10) + '-' + w.slice(5, 7) + '-' + w.slice(0, 4) + ' ' + w.slice(11) : '';
  // opens on yesterday and today
  const F = { span: '2', from: ago(1), to: iso(new Date()), cadre: '', circle: '', division: '', kind: '', q: '', by: '', byEmail: '', byName: '' };
  const body = (offset, limit) => ({ from: F.from, to: F.to, cadre: F.cadre, circle: F.circle, division: F.division, kind: F.kind, q: F.q, by: F.by, byEmail: F.byEmail, byName: F.byName, offset, limit });
  const short = s => String(s || '').split(' (')[0].split(',')[0].trim();   // "Ramesh (Head Clerk, X)" -> "Ramesh"
  let app, data = null, rows = [], lists = null, seq = 0, typing = false, page = 0;
  // once the person has gone to another page, nothing that arrives late is drawn over it
  const gone = () => SH().left(page);

  async function render(el) {
    app = el; page = SH().now();
    // from the Users page: one account's changes, all dates; the plain Changes link clears it
    const p = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    if (p[1] === 'by' && p[2]) Object.assign(F, { byEmail: p[2], byName: p[3] || '', by: '', span: 'all', from: '', to: '' });
    else if (F.byEmail) Object.assign(F, { byEmail: '', byName: '' });
    app.innerHTML = SH().loader('Reading the change logs…', 'Officers, volunteers, DL / CDL and the rest, and posting places');
    if (!lists) { const l = (await SH().guard(() => API.call('lists'))).circles; lists = l; if (gone()) return; }
    await load(true);
  }
  // asks the server again (the list is cached there until the next save, so this is quick)
  async function load(first) {
    const my = ++seq;
    if (!first) wait(true);
    let d;
    try { d = await SH().guard(() => API.call('changes', body(0, PAGE))); } catch (e) { if (my === seq) wait(false); return; }
    if (gone()) { wait(false); return; }   // another page is open now
    if (my !== seq) return;   // a newer filter was chosen meanwhile
    data = d; rows = d.rows.slice(); draw(); wait(false);
  }
  // while a new choice of dates or filters loads: a loading card in front, the page dimmed behind it
  function wait(on) {
    let el = document.getElementById('chWait');
    if (!on || gone()) { if (el) el.remove(); return; }
    const when = F.from || F.to ? (F.from ? show(F.from + ' ').slice(0, 10) : 'the start') + ' to ' + (F.to ? show(F.to + ' ').slice(0, 10) : 'today') : 'all dates';
    if (!el) { el = document.createElement('div'); el.id = 'chWait'; el.className = 'ch-scrim'; document.body.appendChild(el); }
    el.innerHTML = `<div class="ch-wait" role="status" aria-live="polite"><span class="ch-spin" aria-hidden="true"></span><b>Fetching the changes…</b>
      <span>${esc(when)}${F.cadre ? ' · ' + esc(CNAME[F.cadre]) : ''}${F.division ? ' · ' + esc(F.division) : F.circle ? ' · ' + esc(F.circle) + ' circle' : ''}${F.byEmail ? ' · by ' + esc(F.byName || F.byEmail) : F.by ? ' · by “' + esc(F.by) + '”' : ''}</span>
      <small>The first load can take a little longer. Thank you for your patience.</small></div>`;
  }
  async function more() {
    const my = seq, btn = app.querySelector('#chMore'); btn.disabled = true; btn.textContent = 'Loading…';
    const d = await SH().guard(() => API.call('changes', body(rows.length, PAGE)));
    if (my !== seq || gone()) return;
    rows = rows.concat(d.rows); data.total = d.total; drawTable();
  }

  function draw() {
    const circ = lists.find(c => c.circle === F.circle), n = x => Number(x || 0).toLocaleString('en-IN');
    const span = [['1', 'Today'], ['2', 'Yesterday and today'], ['7', '7 days'], ['30', '30 days'], ['all', 'All']];
    const people = data.people || [], top = people.slice(0, 8);
    app.innerHTML = `<div class="head"><div><h1 class="page-title">${F.byEmail ? 'Changes by ' + esc(F.byName || F.byEmail) + '.' : 'Changes.'}</h1>
        <p class="page-sub">Every change in every cadre, and in the posting places: edits, verifications, additions, removals and approvals, newest first.
        ${data.oldest ? `The logs go back to ${esc(show(data.oldest).slice(0, 10))}.` : ''}</p></div>
        <span class="sp"></span><button class="btn soft" id="chCsv">↓ CSV of these ${n(data.total)}</button><button class="btn soft" id="chPdf"${data.total ? '' : ' disabled'}>↓ PDF</button></div>
      <div id="chLedger">${ledgerHtml()}</div>
      <div class="ch-filters">
        <div class="seg hr-seg">${span.map(([k, l]) => `<button data-span="${k}" class="${F.span === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <label class="ch-date">From <input type="date" id="chFrom" value="${esc(F.from)}"></label><label class="ch-date">To <input type="date" id="chTo" value="${esc(F.to)}"></label>
        <select id="chCircle" class="hr-select"><option value="">All circles</option>${lists.map(c => `<option ${c.circle === F.circle ? 'selected' : ''}>${esc(c.circle)}</option>`).join('')}</select>
        <select id="chDiv" class="hr-select" ${circ ? '' : 'disabled'}><option value="">${circ ? 'All divisions' : 'Division'}</option>${circ ? circ.divisions.map(d => `<option ${d === F.division ? 'selected' : ''}>${esc(d)}</option>`).join('') : ''}</select>
        ${F.byEmail ? '' : `<label class="search ch-by"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><input id="chBy" type="search" list="chPeople" placeholder="Changed by: name or email" value="${esc(F.by)}" aria-label="Changed by"></label>
          <datalist id="chPeople">${people.map(p => `<option value="${esc(p.email || short(p.name))}">${esc(short(p.name))}${p.email ? ' · ' + esc(p.email) : ''} · ${n(p.n)}</option>`).join('')}</datalist>`}
        <label class="search ch-q"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="chQ" type="search" placeholder="Name, HRMS / ID, field, who, value" value="${esc(F.q)}"></label>
      </div>
      ${F.byEmail ? `<div class="notice info ch-person"><span>Changes made by <b>${esc(F.byName || F.byEmail)}</b> · ${esc(F.byEmail)}${F.byName ? ' <span class="faint">(posting places changes are matched by name)</span>' : ''}</span>
          <button class="btn sm ghost" id="chByX">× Everyone</button></div>`
        : top.length > 1 || F.by ? `<div class="ch-row"><span class="ch-lab">By</span><div class="chips ch-ppl">${top.map(p => `<button class="chip" data-pe="${esc(p.email)}" data-pn="${esc(short(p.name))}" title="${esc(p.name)}${p.email ? ' · ' + esc(p.email) : ''}">${esc(short(p.name) || p.email)}<span class="n">${n(p.n)}</span></button>`).join('')}${people.length > top.length ? `<span class="faint ch-more">+${people.length - top.length} more: type in “Changed by”</span>` : ''}</div></div>` : ''}
      <div class="ch-row"><span class="ch-lab">Cadre</span><div class="chips ch-cads"><button class="chip ${F.cadre ? '' : 'on'}" data-cadre="">All<span class="n">${n(Object.values(data.byCadre).reduce((a, b) => a + b, 0))}</span></button>
        ${CADRES.map(([k, l]) => `<button class="chip${k === 'PLACES' ? ' ch-pl' : ''} ${F.cadre === k ? 'on' : ''}" data-cadre="${k}"${data.byCadre[k] || F.cadre === k ? '' : ' disabled'}>${k === 'PLACES' ? '<span aria-hidden="true">📍</span>' : ''}${esc(l)}<span class="n">${n(data.byCadre[k])}</span></button>`).join('')}</div></div>
      <div class="ch-row"><span class="ch-lab">Kind</span><div class="chips ch-kinds"><button class="chip ${F.kind ? '' : 'on'}" data-kind="">All kinds<span class="n">${n(Object.values(data.byKind).reduce((a, b) => a + b, 0))}</span></button>
        ${data.kinds.filter(k => data.byKind[k] || F.kind === k).map(k => `<button class="chip ${F.kind === k ? 'on' : ''}" data-kind="${k}"><i class="ck ${KIND_CLS[k] || ''}"></i>${k}<span class="n">${n(data.byKind[k])}</span></button>`).join('')}</div></div>
      <div id="chBody"></div>`;
    const set = (patch, keepSpan) => { Object.assign(F, patch); if (!keepSpan) F.span = ''; load(); };
    app.querySelectorAll('[data-span]').forEach(b => b.onclick = () => { const k = b.dataset.span; set({ span: k, from: k === 'all' ? '' : ago(+k - 1), to: k === 'all' ? '' : iso(new Date()) }, true); });
    app.querySelector('#chFrom').onchange = e => set({ from: e.target.value });
    app.querySelector('#chTo').onchange = e => set({ to: e.target.value });
    app.querySelectorAll('[data-cadre]').forEach(b => b.onclick = () => set({ cadre: b.dataset.cadre }, true));
    app.querySelector('#chCircle').onchange = e => set({ circle: e.target.value, division: '' }, true);
    app.querySelector('#chDiv').onchange = e => set({ division: e.target.value }, true);
    app.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => set({ kind: b.dataset.kind }, true));
    const pick = (email, name) => { const nm = short(name); if (email) location.hash = '#/changes/by/' + encodeURIComponent(email) + (nm ? '/' + encodeURIComponent(nm) : ''); else set({ by: nm }, true); };
    app.querySelectorAll('[data-pe]').forEach(b => b.onclick = () => pick(b.dataset.pe, b.dataset.pn));
    if (app.querySelector('#chByX')) app.querySelector('#chByX').onclick = () => { location.hash = '#/changes'; };
    const by = app.querySelector('#chBy'); let tb;
    if (by) by.oninput = () => { clearTimeout(tb); const v = by.value.trim(), hit = people.find(p => p.email && p.email === v.toLowerCase());
      if (hit) { pick(hit.email, hit.name); return; }
      tb = setTimeout(() => { typing = 'by'; set({ by: v }, true); }, 450); };
    const q = app.querySelector('#chQ'); let t;
    q.oninput = () => { clearTimeout(t); t = setTimeout(() => { typing = true; set({ q: q.value.trim() }, true); }, 450); };
    if (typing) { const i = typing === 'by' && by ? by : q; typing = false; i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    bindLedger();
    if (!led.state && !led.loading) loadLedger();
    app.querySelector('#chCsv').onclick = csv;
    app.querySelector('#chPdf').onclick = pdf;
    drawTable();
  }
  function drawTable() {
    const el = app.querySelector('#chBody');
    if (!rows.length) { el.innerHTML = '<div class="tablecard faint" style="padding:28px;text-align:center">No changes match. Widen the dates or clear a filter.</div>'; return; }
    const cut = s => { s = String(s || ''); return s.length > 140 ? esc(s.slice(0, 139)) + '…' : esc(s); };
    el.innerHTML = `<div class="tablecard"><div class="tscroll"><table class="hr-table ch-table"><thead><tr><th>When</th><th>Cadre</th><th>Division</th><th>Person / place</th><th>Change</th><th>Before → after</th><th>By</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td class="num ch-when">${esc(show(r[0]))}</td><td>${esc(CNAME[r[1]] || r[1])}</td><td>${esc(r[3])}<div class="faint">${esc(r[2])}</div></td>
        <td><b>${esc(r[5])}</b>${r[4] ? `<div class="faint num">${esc(r[4])}</div>` : ''}</td>
        <td><span class="ck-pill ${KIND_CLS[r[6]] || ''}">${esc(r[6])}</span>${r[8] ? `<div class="ch-field">${esc(r[8])}</div>` : r[7] && r[7] !== r[6] ? `<div class="ch-field">${esc(r[7])}</div>` : ''}${r[12] ? `<div class="faint">${esc(r[12])}</div>` : ''}</td>
        <td class="ch-val">${r[9] ? `<s>${cut(r[9])}</s>` : ''}${r[9] && r[10] ? ' → ' : ''}${cut(r[10])}</td><td>${r[11] || r[13] ? `<button class="ch-who" data-pe="${esc(r[13] || '')}" data-pn="${esc(short(r[11]))}" title="All changes by ${esc(r[11] || r[13])}">${esc(r[11] || r[13])}</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="tfoot"><span class="faint">Showing ${rows.length.toLocaleString('en-IN')} of ${data.total.toLocaleString('en-IN')}</span>${rows.length < data.total ? '<button class="btn sm" id="chMore">Show more</button>' : ''}</div></div>`;
    const m = el.querySelector('#chMore'); if (m) m.onclick = more;
    el.querySelectorAll('.ch-who').forEach(b => b.onclick = () => { const e = b.dataset.pe, nm = b.dataset.pn;
      if (e) location.hash = '#/changes/by/' + encodeURIComponent(e) + (nm ? '/' + encodeURIComponent(nm) : ''); else { F.by = nm; F.span = 'all'; F.from = F.to = ''; load(); } });
  }
  // CSV of every change that matches (up to 5,000 at a time)
  async function csv() {
    const b = app.querySelector('#chCsv'), was = b.textContent; b.disabled = true; b.textContent = 'Preparing…';
    try {
      const d = await API.call('changes', body(0, 5000));
      const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const lines = [['When', 'Cadre', 'Circle', 'Division', 'ID', 'Person / place', 'Kind', 'Action', 'Field', 'Before', 'After', 'By', 'Status', 'By (sign-in)'].map(q).join(',')]
        .concat(d.rows.map(r => [show(r[0]), CNAME[r[1]] || r[1]].concat(r.slice(2)).map(q).join(',')));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' }));
      a.download = 'AranyaHR changes' + (F.byEmail ? ' by ' + (F.byName || F.byEmail) : F.by ? ' by ' + F.by : '') + (F.division ? ' ' + F.division : F.circle ? ' ' + F.circle : '') + (F.cadre ? ' ' + (CNAME[F.cadre] || F.cadre) : '') + (F.from ? ' from ' + F.from : '') + '.csv';
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      if (d.total > d.rows.length) SH().toast('The CSV has the newest 5,000 of ' + d.total.toLocaleString('en-IN') + '. Narrow the dates for the rest.');
    } catch (e) { SH().toast(e.message, true); }
    b.disabled = false; b.textContent = was;
  }

  // PDF of every change that matches (up to 5,000): A4 landscape, what was asked for at the top, a count by kind, then the table.
  // The PDF tool (pdfmake, as the staff list's download.js) is loaded only when someone asks for one.
  const PDF_LIBS = ['https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/pdfmake.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/vfs_fonts.min.js'];
  const pdfLoaded = {};
  const script = src => pdfLoaded[src] || (pdfLoaded[src] = new Promise((ok, no) => { const el = document.createElement('script'); el.src = src; el.onload = ok;
    el.onerror = () => { delete pdfLoaded[src]; no(new Error('Could not load the PDF tool. Check the internet connection.')); }; document.head.appendChild(el); }));
  const C = { ink: '#191918', sub: '#76746e', line: '#dddbd5', head: '#2f3b2f', soft: '#f6f5f2', ok: '#1d6b31', add: '#0b5cad', edit: '#8a5a00', rm: '#b42318' };
  const KIND_COL = { ok: C.ok, add: C.add, edit: C.edit, rm: C.rm };
  /** What the list is: dates, cadre, place, kind, person, words. */
  function asked() {
    const d = x => show(x + ' 00:00').slice(0, 10);
    return [F.from || F.to ? (F.from ? d(F.from) : 'the start') + ' to ' + (F.to ? d(F.to) : 'today') : 'All dates',
      F.cadre ? CNAME[F.cadre] : 'All cadres', F.division ? F.division + ' (' + F.circle + ')' : F.circle ? F.circle + ' circle' : 'All circles',
      F.kind || '', F.byEmail ? 'By ' + (F.byName || F.byEmail) + ' (' + F.byEmail + ')' : F.by ? 'By "' + F.by + '"' : '', F.q ? 'Words: "' + F.q + '"' : ''].filter(Boolean);
  }
  async function pdf() {
    const b = app.querySelector('#chPdf'), was = b.textContent; b.disabled = true; b.textContent = 'Preparing…';
    try {
      const [d] = await Promise.all([API.call('changes', body(0, 5000)), (async () => { for (const src of PDF_LIBS) await script(src); })()]);
      b.textContent = 'Making the PDF…'; await new Promise(r => setTimeout(r, 0));
      const now = new Date(), p2 = x => String(x).padStart(2, '0'), stamp = `${p2(now.getDate())}-${p2(now.getMonth() + 1)}-${now.getFullYear()} ${p2(now.getHours())}:${p2(now.getMinutes())}`;
      const cut = (x, m) => { x = String(x || ''); return x.length > m ? x.slice(0, m - 1) + '…' : x; };
      const th = t => ({ text: t, bold: true, color: '#fff', fillColor: C.head, fontSize: 7.6 });
      const tbl = [['When', 'Cadre', 'Division', 'Person / place', 'Change', 'Before', 'After', 'By'].map(th)].concat(d.rows.map((r, i) => {
        const f = i % 2 ? C.soft : null, cell = (x, o) => Object.assign({ text: x, fillColor: f }, o || {});
        return [cell([{ text: show(r[0]).slice(0, 10) }, { text: '\n' + r[0].slice(11), color: C.sub }]), cell(CNAME[r[1]] || r[1]),
          cell([{ text: r[3] || '' }, r[2] ? { text: '\n' + r[2], color: C.sub, fontSize: 6.8 } : '']),
          cell([{ text: r[5] || '', bold: true }, r[4] ? { text: '\n' + r[4], color: C.sub, fontSize: 6.8 } : '']),
          cell([{ text: r[6], bold: true, color: KIND_COL[KIND_CLS[r[6]]] || C.ink }, r[8] || (r[7] && r[7] !== r[6]) ? { text: '\n' + (r[8] || r[7]), color: C.sub } : '', r[12] ? { text: '\n' + r[12], color: C.sub, fontSize: 6.8 } : '']),
          cell(cut(r[9], 220), { color: C.sub }), cell(cut(r[10], 220)),
          cell([{ text: r[11] || '' }, r[13] ? { text: '\n' + r[13], color: C.sub, fontSize: 6.8 } : ''])];
      }));
      const kinds = [].concat(...data.kinds.filter(k => d.byKind[k]).map(k => [{ text: '     ' + k + ' ', color: KIND_COL[KIND_CLS[k]] || C.ink, bold: true }, { text: Number(d.byKind[k]).toLocaleString('en-IN') }]));
      const title = F.byEmail ? 'Changes by ' + (F.byName || F.byEmail) : 'Changes';
      const doc = {
        pageSize: 'A4', pageOrientation: 'landscape', pageMargins: [28, 28, 28, 34],
        defaultStyle: { font: 'Roboto', fontSize: 7.4, color: C.ink, lineHeight: 1.12 },
        info: { title, author: 'Directorate of Forests, West Bengal' },
        content: [
          { text: 'Directorate of Forests, West Bengal', fontSize: 8, color: C.sub },
          { text: title, fontSize: 16, bold: true, margin: [0, 2, 0, 3] },
          { text: asked().join('  ·  '), fontSize: 8.5, margin: [0, 0, 0, 6] },
          { text: [{ text: Number(d.total).toLocaleString('en-IN') + ' change' + (d.total === 1 ? '' : 's'), bold: true }].concat(kinds), fontSize: 8.5, margin: [0, 0, 0, 4] },
          d.total > d.rows.length ? { text: `This PDF has the newest ${d.rows.length.toLocaleString('en-IN')} of ${d.total.toLocaleString('en-IN')}. Narrow the dates for the rest.`, color: C.rm, fontSize: 8, margin: [0, 0, 0, 4] } : '',
          { text: 'Newest first. Times are as recorded in each list (IST).', color: C.sub, fontSize: 7.5, margin: [0, 0, 0, 8] },
          { table: { headerRows: 1, dontBreakRows: true, widths: [52, 44, 70, 92, 78, '*', '*', 96], body: tbl },
            layout: { hLineWidth: (i, node) => i === 0 || i === 1 || i === node.table.body.length ? 0.6 : 0.3, vLineWidth: () => 0, hLineColor: () => C.line,
              paddingLeft: () => 4, paddingRight: () => 4, paddingTop: () => 3, paddingBottom: () => 3 } }],
        footer: (page, pages) => ({ margin: [28, 8, 28, 0], columns: [{ text: title + ' · ' + asked()[0] + ' · printed ' + stamp, fontSize: 7, color: C.sub },
          { text: `Page ${page} of ${pages}`, fontSize: 7, color: C.sub, alignment: 'right', width: 80 }] }),
      };
      const plain = x => String(x || '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
      const name = ['AranyaHR_changes', F.byEmail ? 'by_' + plain(F.byName || F.byEmail) : F.by ? 'by_' + plain(F.by) : '', plain(F.division || F.circle), F.cadre ? plain(CNAME[F.cadre]) : '',
        F.from ? 'from_' + F.from : '', F.to ? 'to_' + F.to : ''].filter(Boolean).join('_') + '.pdf';
      await new Promise(res => window.pdfMake.createPdf(doc).download(name, res));
    } catch (e) { SH().toast(e.message || 'Could not make the PDF.', true); }
    b.disabled = false; b.textContent = was;
  }

  // ---------------------------------------------------------------- tamper check (Ledger.gs)
  // Every change-log row is sealed in a hash chain every 10 minutes, and once a day the newest block's hash goes into the Bitcoin
  // blockchain (OpenTimestamps). "Check now" compares every sealed row with the logs as they are now.
  const led = { state: null, loading: false, check: null, checking: false };
  const ledShow = s => String(s || '').slice(0, 16);
  async function loadLedger() {
    led.loading = true;
    try { led.state = await API.call('ledger', {}); } catch (e) { led.state = { error: e.message }; }
    led.loading = false; redrawLedger();
  }
  function redrawLedger() { const el = app && app.querySelector('#chLedger'); if (!el || gone()) return; el.innerHTML = ledgerHtml(); bindLedger(); }
  function ledgerHtml() {
    const s = led.state, c = led.check, n = x => Number(x || 0).toLocaleString('en-IN'), pl = (x, w) => n(x) + ' ' + w + (x === 1 ? '' : 's');
    if (!s) return `<div class="ld-strip faint"><span class="ld-ic" aria-hidden="true">🔒</span> Reading the tamper check…</div>`;
    if (s.error) return `<div class="ld-strip faint"><span class="ld-ic" aria-hidden="true">🔒</span> Tamper check: ${esc(s.error)}</div>`;
    const total = Object.values(s.sealed || {}).reduce((a, b) => a + b, 0), an = (s.anchors || [])[0];
    const strip = `<div class="ld-strip"><span class="ld-ic" aria-hidden="true">🔒</span>
      <span><b>Tamper check.</b> ${s.blocks ? `${pl(total, 'change')} sealed in ${pl(s.blocks, 'block')} · last sealed ${esc(ledShow(s.lastSealed))}` : 'Nothing sealed yet: the first seal runs within 10 minutes.'}
      ${an ? ` · sent to Bitcoin ${esc(ledShow(an.at))} <button class="ld-link" data-ots="0" title="Download the proof. Check it on opentimestamps.org with the hash file.">↓ proof</button> <button class="ld-link" data-txt="0" title="The hash file the proof is for">↓ hash file</button>` : s.blocks ? ' · first Bitcoin stamp within a day' : ''}</span>
      <span class="sp"></span><button class="btn sm soft" id="ldCheck"${led.checking || !s.blocks ? ' disabled' : ''}>${led.checking ? 'Checking every row…' : 'Check now'}</button></div>`;
    if (!c) return strip;
    if (c.error) return strip + `<div class="notice removed ld-res"><b>Could not check.</b>${esc(c.error)}</div>`;
    const clean = !c.chain.length && !c.rowsFlagged;
    if (clean) return strip + `<div class="notice ok ld-res">✓ Checked ${esc(ledShow(c.verified))}: ${c.rowsChecked === 1 ? 'the 1 sealed change is' : 'all ' + n(c.rowsChecked) + ' sealed changes are'} exactly as sealed, and the chain of ${pl(c.blocks, 'block')} is unbroken.</div>`;
    return strip + `<div class="notice removed ld-res"><b>⚠ Changed outside the app.</b>
      <span>Checked ${esc(ledShow(c.verified))}. ${c.rowsFlagged ? `${n(c.rowsFlagged)} logged change${c.rowsFlagged === 1 ? ' was' : 's were'} edited or deleted in the sheet after ${c.rowsFlagged === 1 ? 'it was' : 'they were'} sealed.` : ''}
      ${c.chain.length ? ` The ledger itself was changed (${pl(c.chain.length, 'block')}).` : ''}
      What each row was before is in the sheet's version history (File › Version history). Many rows in a row usually mean rows were deleted, inserted or the log was sorted.</span></div>
      ${c.chain.length ? `<div class="tablecard"><div class="tscroll"><table class="hr-table"><thead><tr><th>Block</th><th>Sealed</th><th>Log</th><th>Problem</th></tr></thead><tbody>
        ${c.chain.map(x => `<tr><td class="num">${esc(x.no)}</td><td class="num">${esc(ledShow(x.at))}</td><td>${esc(x.log)}</td><td>${esc(x.what)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      ${c.rows.length ? `<div class="tablecard"><div class="tscroll"><table class="hr-table ch-table"><thead><tr><th>Log</th><th>Row</th><th>Problem</th><th>Sealed</th><th>The row now</th></tr></thead><tbody>
        ${c.rows.map(x => `<tr><td>${esc(x.log)}</td><td class="num">${esc(x.row)}</td><td><span class="ck-pill rm">${esc(x.what)}</span></td><td class="num">${esc(ledShow(x.sealedAt))}<div class="faint">block ${esc(x.block)}</div></td>
          <td>${x.now ? `${esc(show(x.now[0]))} · <b>${esc(x.now[1])}</b> ${esc(x.now[2])}<div class="faint">${esc([x.now[3], x.now[4] !== x.now[3] ? x.now[4] : ''].filter(Boolean).join(' · '))}${x.now[5] || x.now[6] ? ': ' + esc(x.now[5]) + ' → ' + esc(x.now[6]) : ''}</div>` : '<span class="faint">gone</span>'}</td></tr>`).join('')}
        </tbody></table></div>${c.rowsFlagged > c.rows.length ? `<div class="tfoot"><span class="faint">Showing the first ${n(c.rows.length)} of ${n(c.rowsFlagged)}</span></div>` : ''}</div>` : ''}`;
  }
  function bindLedger() {
    const b = app.querySelector('#ldCheck');
    if (b) b.onclick = async () => {
      led.checking = true; redrawLedger();
      try { led.check = await API.call('ledger', { verify: true }); led.state = Object.assign({}, led.state, led.check); } catch (e) { led.check = { error: e.message }; }
      led.checking = false; redrawLedger();
    };
    app.querySelectorAll('[data-ots],[data-txt]').forEach(x => x.onclick = () => proof(led.state.anchors[+(x.dataset.ots || x.dataset.txt)], 'ots' in x.dataset));
  }
  // The OpenTimestamps proof file: header, SHA-256 of the hash file, then the calendar's answer (opentimestamps.org upgrades it to Bitcoin).
  async function proof(a, ots) {
    const name = 'aranyahr-ledger-block-' + a.no + '.txt', text = new TextEncoder().encode(a.hash);
    let blob;
    if (!ots) blob = new Blob([text], { type: 'text/plain' });
    else {
      const magic = [0x00, ...new TextEncoder().encode('OpenTimestamps'), 0x00, 0x00, ...new TextEncoder().encode('Proof'), 0x00, 0xbf, 0x89, 0xe2, 0xe8, 0x84, 0xe8, 0x92, 0x94];
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', text)), body = Uint8Array.from(atob(a.ots), ch => ch.charCodeAt(0));
      blob = new Blob([new Uint8Array(magic), new Uint8Array([0x01, 0x08]), digest, body], { type: 'application/octet-stream' });
    }
    const el = document.createElement('a'); el.href = URL.createObjectURL(blob); el.download = name + (ots ? '.ots' : ''); el.click();
    setTimeout(() => URL.revokeObjectURL(el.href), 1000);
    if (ots) SH().toast('To check: open opentimestamps.org and drop both the proof and the hash file.');
  }

  window.HR_CHANGES = { render };
})();
