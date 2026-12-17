// AranyaHR — "Task progress" (#/progress), for admins: each division's progress at a glance.
// Signed up, posting places (confirmed, or how many to check), each cadre's verification (% verified, and whether the
// division has ticked "Verification done"), and at the end the division's mail to APCCF, PMC (sent / approved).
// The division's own task list is unchanged (it still has its four steps per cadre); this page only shows verification and the mail.
// Data: the "taskProgress" action, one call for every division.
(function () {
  const API = window.HR_API, SH = () => window.HR_SHELL;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = encodeURIComponent, n = x => Number(x || 0).toLocaleString('en-IN'), pct = (a, b) => b ? Math.round(a * 100 / b) : 0;
  const CADRES = [['FR', 'FR'], ['DFR', 'DR/Fr'], ['FG', 'FG/HFG'], ['FV', 'FV'], ['CDL', 'DL/CDL'], ['CDLA', 'CDL Ag.'], ['BS', 'BS'], ['AS', 'AS'], ['DEO', 'DEO']];
  const F = { circle: '', show: 'all', q: '', edit: false, sk: '', sd: 1 };   // sort: sk = column ('' circle order), sd = 1 highest / best first, -1 lowest first
  // a division's staff in every cadre, and how many of them are verified
  const staffOf = r => CADRES.reduce((a, [k]) => a + (has(r, k) ? r.c[k].total : 0), 0);
  const verOf = r => CADRES.reduce((a, [k]) => a + (has(r, k) ? r.c[k].done : 0), 0);
  let app, data = null;

  // Faster: the last copy this browser saw is shown at once (marked "updating…") while the latest is fetched.
  // fresh (the Refresh button): the server builds every number anew instead of using ones up to 2 minutes old.
  const KEEP = () => 'hr_tp|' + ((API.user && (API.user.email || API.user.username)) || '');
  let updating = false;
  async function render(el, fresh) {
    app = el;
    const seq = SH().now();
    let kept = null;
    if (!fresh) try { kept = JSON.parse(localStorage.getItem(KEEP()) || 'null'); } catch (e) {}
    if (kept && kept.rows) { data = kept; updating = true; draw(); }
    else app.innerHTML = SH().loader('Collecting every division’s tasks…', 'Posting places, and each cadre’s verification, sheet, signature and mail');
    if (fresh && data) { updating = true; draw(); }
    let d;
    try { d = await (kept ? API.call('taskProgress', { fresh: !!fresh }) : SH().guard(() => API.call('taskProgress', { fresh: !!fresh }))); }
    catch (e) { if (SH().left(seq)) return; updating = false; if (e.auth) { location.reload(); return; } if (kept || fresh) { draw(); SH().toast(e.message, true); } return; }
    if (SH().left(seq)) return;
    try { localStorage.setItem(KEEP(), JSON.stringify(d)); } catch (e) {}
    const q = document.activeElement && document.activeElement.id === 'tpQ' ? document.activeElement.selectionStart : null;
    data = d; updating = false; draw();
    if (q != null) { const i = app.querySelector('#tpQ'); if (i) { i.focus(); i.setSelectionRange(q, q); } }
    // the Contact pop-up's list, fetched now so the pop-up opens at once
    setTimeout(() => { if (window.HR_WBFS && window.HR_WBFS.load) window.HR_WBFS.load().catch(() => {}); }, 800);
  }

  // one task: done (green), sent and awaiting the admin (amber), returned (red), or not yet (grey)
  const stOf = (r, k, s) => r.tasks[k + '|' + s];
  const has = (r, k) => r.c[k] && r.c[k].total;
  // "Verification done" needs no tick once every person of the cadre is verified (100%): it counts as done by itself
  const allVer = (r, k) => !!has(r, k) && r.c[k].done >= r.c[k].total;
  const doneOf = (r, k, s) => { const t = stOf(r, k, s); return s === 'ver' && allVer(r, k) || !!t && (s === 'mail' ? t[0] === 'Approved' : true); };
  const placesDone = r => !!(r.places && r.places.confirmed && !r.places.check);
  // the division's mail: its cadres' "Mailed to APCCF, PMC", taken together (approved / sent, awaiting / returned / not yet)
  function mailOf(r, ks) {
    const st = ks.map(k => (stOf(r, k, 'mail') || [''])[0]), m = { all: ks.length, approved: st.filter(x => x === 'Approved').length, sent: st.filter(x => x === 'Sent').length, returned: st.filter(x => x === 'Returned').length };
    m.done = m.all > 0 && m.approved === m.all;
    return m;
  }
  function tally(r) {   // steps done / steps in all: posting places, each cadre's verification, and the mail
    const ks = CADRES.filter(([k]) => has(r, k)).map(([k]) => k), mail = mailOf(r, ks);
    const all = ks.length + (r.places ? 1 : 0) + (ks.length ? 1 : 0), done = ks.filter(k => doneOf(r, k, 'ver')).length + (placesDone(r) ? 1 : 0) + (mail.done ? 1 : 0);
    return { all, done, ks, mail };
  }
  const finished = r => { const t = tally(r); return t.all > 0 && t.done === t.all; };

  // a cadre: how much is verified, and green with a tick once verification is done (all verified, or ticked by the division)
  function cell(r, k) {
    if (!has(r, k)) return '<td class="tp-c none">·</td>';
    const x = r.c[k], v = pct(x.done, x.total), t = stOf(r, k, 'ver'), d = doneOf(r, k, 'ver');
    const tip = `${x.done} of ${x.total} verified` + (t ? ` · verification done ${t[1]}${t[2] ? ' by ' + t[2] : ''}` : d ? ' · all verified, so done' : ' · verification not marked done');
    return `<td class="tp-c ${d ? 'vdone' : ''}" title="${esc(tip)}"><b>${d ? '✓ ' : ''}${v}%</b><span class="tp-bar"><i style="width:${v}%"></i></span><small>${n(x.done)} / ${n(x.total)}</small></td>`;
  }
  // the division's mail to APCCF, PMC (last step)
  function mailCell(r) {
    const m = tally(r).mail;
    if (!m.all) return '<td class="tp-p none">·</td>';
    if (m.done) return '<td class="tp-p ok"><b>✓ Approved</b></td>';
    if (m.sent) return `<td class="tp-p wait"><b>Sent · awaiting approval</b><small><a href="#/approvals">approve ›</a>${m.approved ? ' · ' + m.approved + ' approved' : ''}</small></td>`;
    if (m.returned) return `<td class="tp-p todo"><b>Returned</b><small>to send again</small></td>`;
    if (m.approved) return `<td class="tp-p wait"><b>${m.approved} of ${m.all} approved</b></td>`;
    return '<td class="tp-p none2">Not sent</td>';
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
  // ---- the admins' follow-ups (Admin 1, Admin 2): steps set by the superadmin, ticked per division by that admin ----
  const FU = () => (data && data.fu) || { admins: [], marks: {}, mine: [] };
  const isoToday = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const dm = iso => iso ? +iso.slice(8, 10) + '/' + +iso.slice(5, 7) : '';
  const fuMark = (r, a, st) => (FU().marks[r.division] || {})[a.slot + '|' + st.id];
  const fuCount = (r, a) => a.steps.filter(st => fuMark(r, a, st)).length;
  function fuCell(r, a) {
    const may = FU().mine.indexOf(a.slot) >= 0, today = isoToday();
    return `<td class="tp-fu">${a.steps.map(st => { const m = fuMark(r, a, st), late = !m && st.due && st.due < today;
      const tip = m ? `Done ${m[0]}${m[1] ? ' by ' + m[1] : ''}` : (st.due ? 'Due ' + dm(st.due) : 'Not done') + (may ? ' · click to tick' : ' · only ' + a.name + ' ticks this');
      return `<button type="button" class="fu-chip${m ? ' d' : ''}${late ? ' late' : ''}${may ? '' : ' ro'}" data-fu="${a.slot}|${esc(st.id)}" title="${esc(tip)}">${m ? '✓ ' : ''}${esc(st.label)}${st.due ? ' <i>' + dm(st.due) + '</i>' : ''}</button>`; }).join('')}</td>`;
  }
  async function fuTick(btn) {
    const tr = btn.closest('tr[data-div]'), [slot, step] = btn.dataset.fu.split('|'), dv = tr.dataset.div;
    const a = FU().admins.find(x => String(x.slot) === slot);
    if (FU().mine.indexOf(+slot) < 0) { SH().toast('Only ' + a.name + ' (or the superadmin) can tick these.', true); return; }
    const done = !btn.classList.contains('d');
    btn.disabled = true; btn.classList.toggle('d', done);
    try { data.fu = await API.call('fuMark', { division: dv, slot: +slot, step, done }); draw(); }
    catch (e) { btn.classList.toggle('d', !done); btn.disabled = false; SH().toast(e.message, true); }
  }
  // superadmin: name each admin, link their sign-in, and set their steps
  function fuEditor() {
    const f = FU(), acc = f.accounts || [];
    const stepRow = st => `<div class="fu-step"><input class="hr-input" data-k="label" value="${esc(st.label)}" placeholder="Step, e.g. Follow up with DFO"><input class="hr-input" type="date" data-k="due" value="${esc(st.due || '')}" title="Due date (optional)"><input type="hidden" data-k="id" value="${esc(st.id || '')}"><button type="button" class="btn sm ghost" data-fu-del aria-label="Remove step">✕</button></div>`;
    return `<div class="card fu-edit" id="fuEdit"><div class="fu-cols">${f.admins.map(a => `<div class="fu-adm" data-slot="${a.slot}"><h3>Admin ${a.slot}</h3>
        <label>Name<input class="hr-input" data-a="name" value="${esc(a.name)}"></label>
        <label>Signs in as<select class="hr-select" data-a="account"><option value="">— only the superadmin can tick —</option>${acc.map(x => `<option value="${esc(x.id)}" ${x.id === a.account ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <div class="fu-steps">${a.steps.map(stepRow).join('')}</div><button type="button" class="btn sm" data-fu-add>+ Add step</button></div>`).join('')}</div>
      <div class="fu-act"><span class="faint">The same steps apply to every division. Renaming a step keeps its ticks; removing it drops them.</span><span class="sp"></span><button type="button" class="btn sm" id="fuCancel">Cancel</button><button type="button" class="btn sm primary" id="fuSave">Save steps</button></div></div>`;
  }
  function fuWire() {
    const box = app.querySelector('#fuEdit'); if (!box) return;
    const blank = '<div class="fu-step"><input class="hr-input" data-k="label" placeholder="Step, e.g. Follow up with DFO"><input class="hr-input" type="date" data-k="due" title="Due date (optional)"><input type="hidden" data-k="id" value=""><button type="button" class="btn sm ghost" data-fu-del aria-label="Remove step">✕</button></div>';
    box.addEventListener('click', e => {
      if (e.target.closest('[data-fu-del]')) e.target.closest('.fu-step').remove();
      if (e.target.closest('[data-fu-add]')) e.target.closest('.fu-adm').querySelector('.fu-steps').insertAdjacentHTML('beforeend', blank);
    });
    box.querySelector('#fuCancel').onclick = () => { F.edit = false; draw(); };
    box.querySelector('#fuSave').onclick = async e => {
      const admins = [...box.querySelectorAll('.fu-adm')].map(el => ({ name: el.querySelector('[data-a=name]').value, account: el.querySelector('[data-a=account]').value,
        steps: [...el.querySelectorAll('.fu-step')].map(x => ({ id: x.querySelector('[data-k=id]').value, label: x.querySelector('[data-k=label]').value, due: x.querySelector('[data-k=due]').value })) }));
      e.target.disabled = true;
      try { data.fu = await API.call('fuSave', { admins }); F.edit = false; draw(); SH().toast('Saved'); }
      catch (err) { e.target.disabled = false; SH().toast(err.message, true); }
    };
  }

  // total staff of a division (or of the divisions in view), with how many are verified
  const staffCell = (all, ver) => `<td class="r tp-st"><b>${n(all)}</b>${all ? '' : '<small>no staff listed</small>'}</td>`;
  // verified of the total staff, every cadre together, with % and a bar (07-12-2026)
  const verCell = (all, ver) => !all ? '<td class="tp-c none">·</td>' : `<td class="tp-c tp-ver"><b>${pct(ver, all)}%</b><span class="tp-bar"><i style="width:${pct(ver, all)}%"></i></span><small>${n(ver)} / ${n(all)}</small></td>`;
  // the number verified and the number not yet verified, every cadre together (17-12-2026); sorts by either
  const numCell = (all, ver) => !all ? '<td class="tp-c none">·</td>' : `<td class="r tp-num"><b>${n(ver)}</b><small>${n(all - ver)} not verified</small></td>`;
  // the last row: every division in view taken together
  function totalRow(list) {
    const T = list.map(tally), sum = f => list.reduce((a, r, i) => a + f(r, T[i]), 0);
    const signed = list.filter(r => r.accounts && r.accounts.active).length, withPl = list.filter(r => r.places).length, plDone = list.filter(placesDone).length;
    const withLists = T.filter(t => t.ks.length).length, mailOk = T.filter(t => t.mail.done).length;
    const cad = k => { const tot = sum(r => has(r, k) ? r.c[k].total : 0), dn = sum(r => has(r, k) ? r.c[k].done : 0), marked = list.filter(r => has(r, k) && doneOf(r, k, 'ver')).length, of = list.filter(r => has(r, k)).length;
      return !tot ? '<td class="tp-c none">·</td>' : `<td class="tp-c"><b>${pct(dn, tot)}%</b><span class="tp-bar"><i style="width:${pct(dn, tot)}%"></i></span><small>${n(dn)} / ${n(tot)}</small><small>${marked} / ${of} done</small></td>`; };
    return `<tfoot><tr class="tp-tot"><td class="tn"><b class="tp-dn">Total</b><div class="faint">${list.length} division${list.length === 1 ? '' : 's'}${F.circle ? ' · ' + esc(F.circle) : ''}</div></td>${staffCell(sum(staffOf), sum(verOf))}${verCell(sum(staffOf), sum(verOf))}${numCell(sum(staffOf), sum(verOf))}
      <td class="tp-p"><b>${signed} / ${list.length}</b><small>signed up</small></td><td class="tp-p"><b>${plDone} / ${withPl}</b><small>confirmed</small></td>${CADRES.map(([k]) => cad(k)).join('')}
      <td class="tp-p"><b>${mailOk} / ${withLists}</b><small>approved</small></td><td class="r num"><b>${sum((r, t) => t.done)}</b><small> / ${sum((r, t) => t.all)}</small></td>${FU().admins.map(() => '<td></td>').join('')}</tr></tfoot>`;
  }

  // sorting by any column: the value each division is ordered by (higher = first when sorted ▼); Division sorts by name
  function sortVal(k) {
    const MAIL = m => !m.all ? -1 : m.done ? 4 + m.approved / 100 : m.sent ? 3 : m.approved ? 2 : m.returned ? 1 : 0;
    if (k === 'div') return r => r.division;
    if (k === 'staff') return staffOf;
    if (k === 'ver') return r => { const a = staffOf(r); return a ? verOf(r) / a + verOf(r) / 1e7 : -1; };   // % verified, then more verified first
    if (k === 'vn') return r => staffOf(r) ? verOf(r) : -1;   // most verified first
    if (k === 'un') return r => staffOf(r) ? staffOf(r) - verOf(r) : -1;   // most not verified first
    if (k === 'signed') return r => { const a = r.accounts || {}; return (a.active || 0) * 1000 + (a.pending || 0); };
    if (k === 'places') return r => !r.places ? -1e9 : placesDone(r) ? 1e9 : (r.places.confirmed ? 0 : -0.5) - r.places.check;   // confirmed first, then fewest left to check
    if (k === 'mail') return r => MAIL(tally(r).mail);
    if (k === 'done') return r => { const t = tally(r); return t.all ? t.done / t.all + t.done / 1000 : -1; };
    if (k.indexOf('c:') === 0) { const c = k.slice(2); return r => !has(r, c) ? -1 : r.c[c].done / r.c[c].total + (doneOf(r, c, 'ver') ? 0.5 : 0) + r.c[c].total / 1e7; }   // % verified; marked done ahead
    if (k.indexOf('fu:') === 0) { const a = FU().admins.find(x => 'fu:' + x.slot === k); return r => a ? fuCount(r, a) : 0; }
    return null;
  }
  const sortName = k => k === 'div' ? 'division' : k === 'staff' ? 'total staff' : k === 'ver' ? 'staff verified (%)' : k === 'vn' ? 'number verified' : k === 'un' ? 'number not verified' : k === 'signed' ? 'signed up' : k === 'places' ? 'posting places' : k === 'mail' ? 'mail' : k === 'done' ? 'done'
    : k.indexOf('c:') === 0 ? (CADRES.find(([c]) => 'c:' + c === k) || [, k])[1] : k.indexOf('fu:') === 0 ? 'Admin ' + k.slice(3) : k;
  // a sortable heading, with ▼ / ▲ when it is the sort, else a faint ⇅
  const sth = (k, label, cls) => { const on = F.sk === k, arrow = !on ? '⇅' : (k === 'div' ? (F.sd === 1 ? '▲' : '▼') : (F.sd === 1 ? '▼' : '▲'));
    return `<th class="tp-sorth${on ? ' on' : ''}${cls ? ' ' + cls : ''}" data-sk="${esc(k)}" title="Sort by ${esc(sortName(k))}">${esc(label)} <span class="tp-arr">${arrow}</span></th>`; };

  // one heading, two sorts: by the number verified, or the number not verified
  const sthNum = () => { const a = k => { const on = F.sk === k; return `<span class="tp-sorth tp-sk2${on ? ' on' : ''}" data-sk="${k}" title="Sort by ${esc(sortName(k))}">${k === 'vn' ? 'Verified' : 'Not verified'} <span class="tp-arr">${!on ? '⇅' : F.sd === 1 ? '▼' : '▲'}</span></span>`; };
    return `<th class="r tp-numh">Staff verified (number)<div>${a('vn')} · ${a('un')}</div></th>`; };

  function draw() {
    const rows = data.rows, circles = [...new Set(rows.map(r => r.circle))];
    const inC = rows.filter(r => !F.circle || r.circle === F.circle), q = F.q.toLowerCase();
    const list = inC.filter(r => (F.show === 'all' || (F.show === 'nouser' ? !(r.accounts && r.accounts.active) : (F.show === 'done') === finished(r))) && (!q || (r.division + ' ' + r.circle).toLowerCase().includes(q)));
    const by = F.sk && sortVal(F.sk);
    if (by) list.sort((a, b) => { const x = by(a), y = by(b); return (typeof x === 'string' ? x.localeCompare(y) * F.sd : (y - x) * F.sd) || a.division.localeCompare(b.division); });
    // the numbers at the top, for the circle in view
    const lists = inC.reduce((a, r) => a + tally(r).ks.length, 0), verDone = inC.reduce((a, r) => a + tally(r).ks.filter(k => doneOf(r, k, 'ver')).length, 0);
    const people = inC.reduce((a, r) => a + tally(r).ks.reduce((b, k) => b + r.c[k].total, 0), 0), verified = inC.reduce((a, r) => a + tally(r).ks.reduce((b, k) => b + r.c[k].done, 0), 0);
    const withLists = inC.filter(r => tally(r).ks.length).length, mailOk = inC.filter(r => tally(r).mail.done).length, sent = inC.filter(r => tally(r).mail.sent).length;
    const withPl = inC.filter(r => r.places).length, plDone = inC.filter(placesDone).length, divDone = inC.filter(finished).length;
    const signed = inC.filter(r => r.accounts && r.accounts.active).length, waiting = inC.filter(r => r.accounts && !r.accounts.active && r.accounts.pending).length;
    const kpi = (title, big, small, p, cls) => `<div class="kpi dkpi ${cls || ''}"><span>${title}</span><b>${big}</b><small>${small}</small>${p == null ? '' : `<i class="kbar"><em style="width:${p}%"></em></i>`}</div>`;
    app.innerHTML = `<div class="head"><div><h1 class="page-title">Task progress.</h1>
        <p class="page-sub">Each division: signed up, posting places, each cadre’s verification, and at the end its mail to APCCF, PMC. As of ${esc(data.builtAt)}${updating ? ' <b class="tp-upd">· updating…</b>' : ''}.</p></div>
        <span class="sp"></span><button class="btn sm" id="tpRefresh">↻ Refresh</button>${API.user.isSuper ? '<button class="btn sm" id="tpFu">Follow-up steps</button>' : ''}<button class="btn sm" id="tpPdf">↓ PDF</button><button class="btn sm" id="tpCsv">↓ CSV</button></div>
      <div class="kpis hd-kpis">
        ${kpi('Signed up', `${signed}<small> / ${inC.length}</small>`, waiting ? `<a href="#/users">${waiting} more waiting for approval ›</a>` : 'divisions with a working account', pct(signed, inC.length), 'blue')}
        ${kpi('Divisions finished', `${divDone}<small> / ${inC.length}</small>`, 'every task done', pct(divDone, inC.length), 'good')}
        ${kpi('Posting places confirmed', `${plDone}<small> / ${withPl}</small>`, 'nothing left to check', pct(plDone, withPl), 'good')}
        ${kpi('Staff verified', pct(verified, people) + '%', `${n(verified)} of ${n(people)} people`, pct(verified, people), 'good')}
        ${kpi('Verification done', `${verDone}<small> / ${lists}</small>`, 'cadre lists done: all verified, or marked done', pct(verDone, lists), 'blue')}
        ${kpi('Mail approved', `${mailOk}<small> / ${withLists}</small>`, sent ? `<a href="#/approvals">${sent} division${sent === 1 ? '' : 's'} sent, awaiting approval ›</a>` : 'none awaiting approval', pct(mailOk, withLists), 'violet')}
      </div>
      <div class="tp-cstrip" aria-label="Staff verified, cadre by cadre">${CADRES.map(([k, l]) => { const tot = inC.reduce((a, r) => a + (has(r, k) ? r.c[k].total : 0), 0), dn = inC.reduce((a, r) => a + (has(r, k) ? r.c[k].done : 0), 0);
          if (!tot) return ''; const p = pct(dn, tot);
          return `<div class="tp-cs" title="${esc(l)}: ${n(dn)} of ${n(tot)} verified"><span>${esc(l)}</span><b>${p}%</b><small>${n(dn)} / ${n(tot)}</small><i class="kbar"><em style="width:${p}%"></em></i></div>`; }).join('')}</div>
      <div class="ch-filters">
        <select id="tpC" class="hr-select"><option value="">All circles</option>${circles.map(c => `<option ${c === F.circle ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <div class="seg hr-seg">${[['all', 'All'], ['nouser', 'Not signed up'], ['todo', 'Not finished'], ['done', 'Finished']].map(([k, l]) => `<button data-show="${k}" class="${F.show === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <label class="search ch-q"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="tpQ" type="search" placeholder="Division" value="${esc(F.q)}"></label>
        ${F.sk ? `<button class="btn sm" id="tpUnsort" title="Back to the circle order">✕ Sorted by ${esc(sortName(F.sk))}</button>` : ''}
        <span class="tp-legend"><b class="tp-lg vdone">✓</b> verification done: all verified, or marked done by the division</span>
      </div>
      ${F.edit && API.user.isSuper ? fuEditor() : ''}
      <div class="tablecard"><div class="tscroll"><table class="hr-table tp-table"><thead><tr>${sth('div', 'Division')}${sth('staff', 'Total staff', 'r')}${sth('ver', 'Staff verified (%)')}${sthNum()}${sth('signed', 'Signed up')}${sth('places', 'Posting places')}${CADRES.map(([k, l]) => sth('c:' + k, l)).join('')}${sth('mail', 'Mail to APCCF, PMC')}${sth('done', 'Done', 'r')}${FU().admins.map(a => sth('fu:' + a.slot, 'Admin ' + a.slot + ' · ' + a.name, 'tp-fuh')).join('')}</tr></thead><tbody>
        ${list.map(r => { const t = tally(r); return `<tr data-div="${esc(r.division)}" tabindex="0"><td class="tn"><b class="tp-dn">${esc(r.division)}</b><div class="faint">${esc(r.circle)}</div><button type="button" class="tp-ct" data-ct title="DFO and ADFO: call, WhatsApp, e-mail">☎ Contact</button></td>${staffCell(staffOf(r), verOf(r))}${verCell(staffOf(r), verOf(r))}${numCell(staffOf(r), verOf(r))}${signedCell(r)}${placesCell(r)}${CADRES.map(([k]) => cell(r, k)).join('')}${mailCell(r)}
          <td class="r num"><b class="${t.all && t.done === t.all ? 'tp-all' : ''}">${t.done}</b><small> / ${t.all}</small></td>${FU().admins.map(a => fuCell(r, a)).join('')}</tr>`; }).join('') || `<tr><td colspan="${CADRES.length + 8 + FU().admins.length}" class="faint" style="padding:22px">No division here with this filter.</td></tr>`}
      </tbody>${list.length ? totalRow(list) : ''}</table></div><div class="tfoot"><span class="faint">${list.length} division${list.length === 1 ? '' : 's'} · point at a cell for the numbers, when and by whom · click a division to open it</span></div></div>`;
    app.querySelector('#tpRefresh').onclick = () => render(app, true);
    app.querySelector('#tpCsv').onclick = () => csv(list);
    app.querySelector('#tpPdf').onclick = e => pdf(list, e.currentTarget);
    app.querySelector('#tpC').onchange = e => { F.circle = e.target.value; draw(); };
    // a heading: first click sorts it (best or highest first; Division A–Z), the second the other way, the third back to the circle order
    app.querySelectorAll('[data-sk]').forEach(th => th.onclick = () => { const k = th.dataset.sk;
      if (F.sk !== k) { F.sk = k; F.sd = 1; } else if (F.sd === 1) F.sd = -1; else F.sk = ''; draw(); });
    if (app.querySelector('#tpUnsort')) app.querySelector('#tpUnsort').onclick = () => { F.sk = ''; draw(); };
    app.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { F.show = b.dataset.show; draw(); });
    const qi = app.querySelector('#tpQ'); qi.oninput = () => { F.q = qi.value; const at = qi.selectionStart; draw(); const i = app.querySelector('#tpQ'); i.focus(); i.setSelectionRange(at, at); };
    if (app.querySelector('#tpFu')) app.querySelector('#tpFu').onclick = () => { F.edit = !F.edit; draw(); };
    fuWire();
    app.querySelectorAll('[data-fu]').forEach(b => b.onclick = e => { e.stopPropagation(); fuTick(b); });
    app.querySelectorAll('[data-ct]').forEach(b => b.onclick = e => { e.stopPropagation(); const tr = b.closest('tr[data-div]'); window.HR_WBFS.contact(tr.dataset.div); });   // wbfs.js
    app.querySelectorAll('tr[data-div]').forEach(tr => { const go = e => { if (e && e.target.closest('.tp-fu, [data-ct]')) return; location.hash = '#/d/' + enc(tr.dataset.div); }; tr.onclick = go; tr.onkeydown = e => { if (e.key === 'Enter') go(); }; });
  }

  function csv(list) {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const head = ['Circle', 'Division', 'Total staff', 'Total verified', 'Not verified', 'Verified %', 'Accounts working', 'Accounts waiting for approval', 'Posting places'].concat(...CADRES.map(([, l]) => [l + ' people', l + ' verified', l + ' verified %', l + ' verification done'])).concat(['Mail to APCCF, PMC', 'Steps done', 'Steps in all'], FU().admins.map(a => 'Admin ' + a.slot + ' (' + a.name + ')'));
    const lines = [head.map(q).join(',')].concat(list.map(r => {
      const t = tally(r), p = r.places;
      const pl = !p ? '' : placesDone(r) ? 'Confirmed ' + String(p.confirmed.on).slice(0, 10) : p.check ? p.check + ' to check' : 'Not confirmed';
      const a = r.accounts || { active: 0, pending: 0 };
      const m = t.mail, mail = !m.all ? '' : m.done ? 'Approved' : m.sent ? 'Sent, awaiting approval' : m.returned ? 'Returned' : m.approved ? m.approved + ' of ' + m.all + ' approved' : 'Not sent';
      return [r.circle, r.division, staffOf(r), verOf(r), staffOf(r) - verOf(r), pct(verOf(r), staffOf(r)), a.active, a.pending, pl].concat(...CADRES.map(([k]) => { if (!has(r, k)) return ['', '', '', '']; const v = stOf(r, k, 'ver');
        return [r.c[k].total, r.c[k].done, pct(r.c[k].done, r.c[k].total), v ? 'Done ' + v[1] : allVer(r, k) ? 'Done (all verified)' : '']; })).concat([mail, t.done, t.all], FU().admins.map(a => fuCount(r, a) + ' of ' + a.steps.length + (a.steps.length ? ': ' + a.steps.map(st => (fuMark(r, a, st) ? '✓ ' : '✗ ') + st.label).join('; ') : ''))).map(q).join(',');
    }));
    const sum = f => list.reduce((x, r) => x + f(r), 0), cadSum = (k, f) => sum(r => has(r, k) ? r.c[k][f] : 0);
    lines.push(['Total', list.length + ' divisions', sum(staffOf), sum(verOf), sum(staffOf) - sum(verOf), pct(sum(verOf), sum(staffOf)), sum(r => (r.accounts || {}).active || 0), sum(r => (r.accounts || {}).pending || 0), list.filter(placesDone).length + ' confirmed']
      .concat(...CADRES.map(([k]) => [cadSum(k, 'total'), cadSum(k, 'done'), pct(cadSum(k, 'done'), cadSum(k, 'total')), list.filter(r => has(r, k) && doneOf(r, k, 'ver')).length + ' done']))
      .concat([list.filter(r => tally(r).mail.done).length + ' approved', sum(r => tally(r).done), sum(r => tally(r).all)]).map(q).join(','));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' }));
    a.download = 'AranyaHR task progress' + (F.circle ? ' ' + F.circle : '') + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---- PDF: one compact landscape table, grouped by circle (the rows in view, with this page's filters) ----
  const LIBS = ['https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/pdfmake.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/vfs_fonts.min.js'];
  const loadLib = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load the PDF tool. Check the internet connection.')); document.head.appendChild(s); });
  const P = { g: '#1f4d3a', g2: '#e8f1ec', g3: '#2e7d5b', pill: '#d9eee2', zebra: '#f6f9f7', amb: '#b7791f', red: '#b4443a', grey: '#9aa3a0', ink: '#1b1b1b', line: '#cfdcd5', sub: '#cfe3d8' };
  const TICK = c => `<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><path d="M1.4 5.4 L3.9 7.9 L8.8 2.3" stroke="${c}" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  // a cell's line, centred, with a tick in front when done (pdfmake's font has no ✓)
  const line = (parts, tick, color) => tick
    ? { columns: [{ width: '*', text: '' }, { svg: TICK(color), width: 5.5, height: 5.5, margin: [0, 1, 2.5, 0] }, { width: 'auto', text: [{ text: ' ' }].concat(parts) }, { width: '*', text: '' }], columnGap: 0 }
    : { text: parts, alignment: 'center' };
  async function pdf(list, btn) {
    const was = btn.textContent; btn.disabled = true; btn.textContent = 'Making PDF…';
    try {
      if (!window.pdfMake || !window.pdfMake.vfs) for (const src of LIBS) await loadLib(src);
      const rows = list, circles = [...new Set(rows.map(r => r.circle))];
      const T = rows.map(tally), ks = T.reduce((a, t) => a + t.ks.length, 0);
      const people = rows.reduce((a, r, i) => a + T[i].ks.reduce((b, k) => b + r.c[k].total, 0), 0), verified = rows.reduce((a, r, i) => a + T[i].ks.reduce((b, k) => b + r.c[k].done, 0), 0);
      const verDone = rows.reduce((a, r, i) => a + T[i].ks.filter(k => doneOf(r, k, 'ver')).length, 0), withLists = T.filter(t => t.ks.length).length, mailOk = T.filter(t => t.mail.done).length;
      const withPl = rows.filter(r => r.places).length, plDone = rows.filter(placesDone).length, divDone = rows.filter(finished).length, signed = rows.filter(r => r.accounts && r.accounts.active).length;
      const kpis = [['Divisions finished', divDone, rows.length], ['Signed up', signed, rows.length], ['Posting places confirmed', plDone, withPl],
        ['Staff verified', verified, people, pct(verified, people) + '%'], ['Verification done (cadre lists)', verDone, ks], ['Mail to APCCF, PMC approved', mailOk, withLists]];
      const sm = (t, o) => Object.assign({ text: t, fontSize: 5.6, color: P.grey }, o || {});
      const c = (content, o) => Object.assign(typeof content === 'string' ? { text: content, alignment: 'center' } : content, o || {});
      const FA = FU().admins, today = isoToday(), NC = 15 + FA.length;
      const head = ['#', 'Division', 'Signed up', 'Posting places'].concat(CADRES.map(([, l]) => l), ['Mail to APCCF, PMC', 'Steps'], FA.map(a => a.name.split(' ')[0]))
        .map((h, i) => ({ text: h, bold: true, color: P.g, fontSize: 6.4, alignment: i === 1 ? 'left' : 'center', fillColor: P.g2, margin: [0, 1.5, 0, 1.5] }));
      const body = [head]; let i = 0;
      circles.forEach(cir => {
        const rs = rows.filter(r => r.circle === cir);
        body.push([{ text: [{ text: cir.toUpperCase(), bold: true }, { text: `   ·   ${rs.length} division${rs.length === 1 ? '' : 's'}`, color: P.grey }], colSpan: NC, color: P.g3, fontSize: 6.2, margin: [1, 2, 0, 0.5] }].concat(Array(NC - 1).fill('')));
        rs.forEach(r => {
          i++; const t = tally(r), a = r.accounts || { active: 0, pending: 0 }, p = r.places, m = t.mail, zebra = i % 2 === 0 ? P.zebra : null;
          const signedC = a.active ? line([{ text: `${a.active} user${a.active === 1 ? '' : 's'}`, bold: true, color: P.g3 }], true, P.g3)
            : a.pending ? c(`${a.pending} waiting`, { color: P.amb }) : c('No', { color: P.red });
          const placeC = !p ? c('—', { color: P.grey }) : placesDone(r) ? line([{ text: 'Confirmed', bold: true, color: P.g3 }], true, P.g3)
            : c(p.check ? n(p.check) + ' to check' : 'Not confirmed', { color: P.red });
          const cad = CADRES.map(([k]) => {
            if (!has(r, k)) return c('·', { color: '#c8cfcc' });
            const x = r.c[k], v = pct(x.done, x.total), d = doneOf(r, k, 'ver');
            const parts = [{ text: `${n(x.done)} / ${n(x.total)}`, bold: d, color: d ? P.g3 : x.done ? P.ink : P.grey }, { text: `  ${v}%`, fontSize: 5.4, color: d ? P.g3 : P.grey }];
            return Object.assign(line(parts, d, P.g3), d ? { fillColor: P.pill } : {});
          });
          const mailC = !m.all ? c('—', { color: P.grey }) : m.done ? line([{ text: 'Approved', bold: true, color: P.g3 }], true, P.g3)
            : m.sent ? c('Sent, awaiting approval', { color: P.amb }) : m.returned ? c('Returned', { color: P.red }) : m.approved ? c(`${m.approved} of ${m.all} approved`, { color: P.amb }) : c('Not sent', { color: P.grey });
          const all = t.all && t.done === t.all;
          const cells = [c(String(i), { color: P.grey, fontSize: 5.8 }), { text: r.division, color: P.ink }, signedC, placeC].concat(cad, [mailC, c(`${t.done}/${t.all}`, { bold: all, color: all ? P.g3 : '#444' })], FA.map(a => {
            const k = fuCount(r, a), late = a.steps.filter(st => !fuMark(r, a, st) && st.due && st.due < today).length, full = a.steps.length && k === a.steps.length;
            if (!a.steps.length) return c('—', { color: P.grey });
            if (full) return line([{ text: `${k}/${a.steps.length}`, bold: true, color: P.g3 }], true, P.g3);
            return { text: [{ text: `${k}/${a.steps.length}`, color: k ? P.ink : P.grey }].concat(late ? [{ text: `  ${late} late`, color: P.red, fontSize: 5.6 }] : []), alignment: 'center' };
          }));
          if (zebra) cells.forEach(x => { if (typeof x === 'object' && !x.fillColor) x.fillColor = zebra; });
          body.push(cells);
        });
      });
      const when = data.builtAt || '', title = 'Staff verification — task progress, division wise' + (F.circle ? ' · ' + F.circle : '');
      const kpiCols = kpis.map(([l, a, b, big]) => ({ width: 'auto', stack: [
        { text: [{ text: big || n(a), bold: true, fontSize: 10.5, color: P.g }, { text: big ? `  ${n(a)} / ${n(b)}` : ` / ${n(b)}`, fontSize: 7, color: P.g3 }] },
        { text: l, fontSize: 6, color: P.grey, margin: [0, 1, 0, 0] }] }));
      const doc = {
        pageSize: 'A4', pageOrientation: 'landscape', pageMargins: [22, 34, 22, 26],
        info: { title: 'Task progress' },
        background: () => ({ canvas: [{ type: 'rect', x: 0, y: 0, w: 842, h: 26, color: P.g }] }),
        header: () => ({ columns: [{ text: title, bold: true, fontSize: 10, color: '#ffffff' }, { text: 'Directorate of Forests, West Bengal  ·  as on ' + when, fontSize: 7, color: P.sub, alignment: 'right', margin: [0, 2, 0, 0] }], margin: [22, 8, 22, 0] }),
        footer: (pg, pages) => ({ columns: [
          { text: 'Each cadre: staff verified / staff in the list, and the %.  Green with a tick = verification done (all verified, or marked done by the division).  Steps = posting places + each cadre’s verification + mail, done / in all.  · = no staff of the cadre.' + (FA.length ? '  Last columns: each admin’s follow-up steps ticked / in all.' : ''), fontSize: 5.8, color: '#6b7672' },
          { text: `Page ${pg} of ${pages}`, fontSize: 6.5, color: '#6b7672', alignment: 'right', width: 60 }], margin: [22, 8, 22, 0] }),
        content: [
          { table: { widths: ['*'], body: [[{ columns: kpiCols, columnGap: 22, fillColor: '#f3f7f5', margin: [8, 5, 8, 4] }]] }, layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 }, margin: [0, 0, 0, 6] },
          { table: { headerRows: 1, dontBreakRows: true, widths: [12, '*', 44, 54].concat(Array(9).fill(FA.length ? 44 : 52), [68, 26], FA.map(() => 34)), body },
            layout: {
              hLineWidth: (k, node) => k === 1 ? 0.8 : (k > 1 && k < node.table.body.length && node.table.body[k][0].colSpan) ? 0.4 : 0,
              hLineColor: k => k === 1 ? P.g : P.line, vLineWidth: () => 0,
              paddingLeft: () => 1.5, paddingRight: () => 1.5, paddingTop: () => 1.2, paddingBottom: () => 0.9 } }],
        defaultStyle: { font: 'Roboto', fontSize: 6.5, color: P.ink, lineHeight: 1.05 },
      };
      const d = new Date(), p2 = x => String(x).padStart(2, '0');
      await new Promise(res => window.pdfMake.createPdf(doc).download(`Task progress${F.circle ? ' ' + F.circle : ''} ${p2(d.getDate())}-${p2(d.getMonth() + 1)}-${d.getFullYear()}.pdf`, res));
    } catch (e) { alert(e.message || String(e)); }
    finally { btn.disabled = false; btn.textContent = was; }
  }

  window.HR_PROGRESS = { render };
})();
