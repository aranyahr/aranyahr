// AranyaHR — Posting places (#/places): a division's ranges, beats and places, as staff are posted to them. Server: Locations.gs.
// Outline on the left (Division HQ › ranges › beats › places, with search and "to check" / "nobody posted" filters), everything about the
// chosen one on the right. Entries that came from the staff lists ask one question: "Yes, it's a separate beat" or "Duplicate beat, same as …".
// The division keeps its own list; circle and state accounts view it; admins can change any. Changes show at once and save in the background.
(function () {
  const S = () => window.HR_SHELL, API = window.HR_API, $ = (s, el = document) => el.querySelector(s);
  const esc = s => S().esc(s), enc = encodeURIComponent;
  const P = { data: null, q: '', f: 'all', sel: 'hq', open: {}, renaming: false, busy: 0, queue: Promise.resolve() };
  const COMMON = ['Protection camp', 'Protection tower', 'Forest check post (IFA)', 'Forest rest house', 'Nursery', 'Timber depot', 'Office'];
  const ICON = { 'Protection tower': '🗼', 'Protection camp': '⛺', 'Floating camp': '🛶', 'Forest check post (IFA)': '🚧', 'PA entry check post': '🚧', 'Forest rest house': '🏠', 'Nursery': '🌱',
    'Timber depot': '🪵', 'Nature interpretation centre': 'ℹ️', 'Ecotourism centre / camp': '🏞️', 'Wild animal rescue centre': '🐘', 'Entry ticket counter': '🎫', 'Training camp': '🎓', 'Training hostel': '🎓', 'Office': '🏢', 'Other': '•' };
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);

  async function render(app, division) {
    const u = API.user, sh = S();
    if (!division && (u.isAdmin || u.level !== 'Division')) return picker(app);
    if (!P.data || P.data.division !== (division || u.division)) {
      app.innerHTML = sh.loader(`Opening the posting places${division ? ' of ' + division : ''}…`, 'Reading ranges, beats and places, and where staff are posted…');
      const seq = sh.now(), d = await sh.guard(() => API.call('locations', { division, withStaff: true }));
      if (sh.left(seq)) return;
      Object.assign(P, { data: d, q: '', f: 'all', sel: 'hq', open: {}, renaming: false });
    }
    P.app = app; draw();
  }
  async function picker(app) {
    const sh = S();
    app.innerHTML = sh.loader('Opening the divisions…');
    const seq = sh.now(), d = await sh.guard(() => API.call('locations', {}));
    if (sh.left(seq)) return;
    const by = {}; d.divisions.forEach(x => (by[x.circle] = by[x.circle] || []).push(x.division));
    app.innerHTML = `<div class="head"><div><h1 class="page-title">Posting places.</h1><p class="page-sub">Each division’s ranges, beats and places. Choose a division.</p></div></div>
      ${Object.keys(by).map(c => `<h3 style="margin:18px 0 8px">${esc(c)}</h3><div class="chips">${by[c].map(x => `<a class="chip" href="#/places/${enc(x)}" style="display:inline-flex;align-items:center;text-decoration:none">${esc(x)}</a>`).join('')}</div>`).join('')}`;
  }

  /* ---------------- saving: shown at once, sent one after another ---------------- */
  const tempId = () => 'tmp-' + Math.random().toString(36).slice(2, 9);
  function send(op, payload, msg) {
    const D = P.data, body = Object.assign({ division: D.division, circle: D.circle, op }, payload);
    P.busy++; status();
    P.queue = P.queue.then(async () => {
      try {
        const d = await API.call('locSave', body);
        // keep what a quick save does not send back (staff counts, staff spellings)
        if (!d.unmatched) { d.unmatched = P.data.unmatched; d.staff = P.data.staff; d.at = P.data.at; d.atPlace = P.data.atPlace; }
        P.data = d; if (msg) S().toast(msg);
      } catch (e) {
        S().toast(e.message, true);
        try { P.data = Object.assign(await API.call('locations', { division: D.division, circle: D.circle }), { unmatched: P.data.unmatched, staff: P.data.staff, at: P.data.at, atPlace: P.data.atPlace }); } catch (e2) { /* keep */ }
      } finally { P.busy--; status(); if (!byId(P.sel) && P.sel !== 'hq') P.sel = 'hq'; if (!P.renaming && !document.activeElement.closest('.pa-addrow')) draw(); }
    });
    return P.queue;
  }
  function status() { const el = $('#plSaving'); if (el) { el.textContent = P.busy ? 'Saving…' : 'All changes saved'; el.classList.toggle('on', !!P.busy); } }
  function undoToast(text, fn) {
    const t = $('#toast');
    t.innerHTML = `${esc(text)} <button class="btn sm ghost pl-undo">Undo</button>`; t.className = 'toast on';
    clearTimeout(t._t); t._t = setTimeout(() => t.className = 'toast', 7000);
    t.querySelector('.pl-undo').onclick = () => { t.className = 'toast'; fn(); };
  }

  /* ---------------- the list ---------------- */
  const rows = () => P.data.rows;
  const byId = id => rows().find(r => r.id === id);
  const ranges = () => rows().filter(r => r.level === 'Range').sort((a, b) => a.range.localeCompare(b.range));
  const beatsOf = rg => rows().filter(r => r.level === 'Beat' && r.range === rg).sort((a, b) => (isHq(b) - isHq(a)) || a.beat.localeCompare(b.beat));
  const placesAt = (rg, bt) => rows().filter(r => r.level === 'Place' && r.range === rg && r.beat === bt).sort((a, b) => a.name.localeCompare(b.name));
  const isHq = b => / HQ Beat$/.test(b.beat) || /^The range's HQ beat/.test(b.note || '');
  const toCheck = r => /please check|from the staff lists|not in the location mapping|officers' list|staff are posted here/i.test(r.note || '');
  const nameOf = r => r.level === 'Range' ? r.range : r.level === 'Beat' ? r.beat : r.name;
  const aliases = r => String(r.aliases || '').split(/\s*;\s*/).filter(Boolean);
  // staff, as the Explorer matches them: "range|beat" ("range|" is the range office, "Div HQ|" the Division HQ)
  const at = (rg, bt) => (P.data.at || {})[rg + '|' + (bt || '')] || 0;
  const inRange = rg => Object.keys(P.data.at || {}).filter(k => k.startsWith(rg + '|')).reduce((a, k) => a + P.data.at[k], 0);
  const hqStaff = () => at('Div HQ', '');
  const atPlace = r => (P.data.atPlace || {})[(r.range || 'Div HQ') + '|' + (r.beat || '') + '|' + String(r.name).toLowerCase()] || 0;
  const staffOf = r => r.level === 'Range' ? inRange(r.range) : r.level === 'Beat' ? at(r.range, r.beat) : atPlace(r);
  // never removed while staff are posted there: joined to another, or moved
  const rmBtn = (r, kids, kidsWhat) => { const n = staffOf(r), why = n ? `${n} staff posted here: join it to another or move it instead` : kids ? `Move or remove its ${kidsWhat} first` : '';
    return `<button class="btn sm ghost danger" data-rm="${esc(r.id)}" ${why ? `disabled title="${esc(why)}"` : ''}>Remove ${r.level.toLowerCase()}</button>${n ? `<span class="faint pa-norm">Staff are posted here, so it cannot be removed.</span>` : ''}`; };
  const joinSel = (r, others) => others.length ? `<select class="hr-select" data-merge="${esc(r.id)}"><option value="">Duplicate, join to…</option>${others.slice().sort((a, b) => alike(r, b) - alike(r, a)).map(o => `<option value="${esc(o.id)}">${esc(nameOf(o))}${alike(r, o) ? '  · looks alike' : ''}</option>`).join('')}</select>` : '';

  // names that may be the same (the rules the import uses): same letters, same sound, one letter off, one starts the other
  const key = s => String(s).toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/\b(beat|range|hq)\b/g, ' ').replace(/[^a-z0-9]/g, '');
  const bone = k => k.replace(/h/g, '').replace(/(.)\1+/g, '$1').replace(/(?!^)[aeiouy]/g, '');
  const lev1 = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1); };
  const like = (a, b) => { const x = key(a), y = key(b); if (!x || !y || x.replace(/\D/g, '') !== y.replace(/\D/g, '')) return false;
    return x === y || (Math.min(x.length, y.length) >= 4 && bone(x) === bone(y)) || (Math.min(x.length, y.length) >= 6 && lev1(x, y)) || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x))); };
  const alike = (r, o) => [nameOf(o)].concat(aliases(o)).some(n => like(nameOf(r), n)) ||
    (r.level === 'Beat' && isHq(o) && [r.range].concat(aliases(rows().find(x => x.level === 'Range' && x.range === r.range) || {})).some(n => key(n) === key(r.beat)));

  /* ---------------- the page ---------------- */
  function draw() {
    const app = P.app, D = P.data, u = API.user, edit = D.canEdit, rs = ranges();
    const nB = rows().filter(r => r.level === 'Beat').length, nP = rows().filter(r => r.level === 'Place').length, nC = rows().filter(toCheck).length;
    app.innerHTML = `${u.level === 'Division' && !u.isAdmin ? '' : `<div class="crumbs"><a href="#/places">All divisions</a><span class="sep">/</span><span>${esc(D.circle)}</span><span class="sep">/</span><span>${esc(D.division)}</span></div>`}
      <div class="pa-lede"><div><h1 class="page-title">${esc(D.division)}</h1><p class="page-sub">Posting places · choose a range, beat or place on the left; everything about it is on the right${edit ? '' : ' · view only'}</p></div>
        <div class="pa-stats"><span><b>${rs.length}</b>ranges</span><span><b>${nB}</b>beats</span><span><b>${nP}</b>places</span><span class="${nC ? 'c' : ''}"><b>${nC}</b>to check</span></div></div>
      <div class="pl-confirm ${D.confirmed ? 'done' : ''}">${D.confirmed ? `<span>✓ Confirmed correct by <b>${esc(D.confirmed.by)}</b> on ${esc(D.confirmed.on)}.</span>` : `<span><b>Not confirmed yet.</b> ${nC ? `Answer the ${plural(nC, 'question', 'questions')} under “To check”, then confirm.` : 'When the list is right, confirm it.'}</span>`}
        ${edit ? `<span class="pl-saving" id="plSaving" aria-live="polite">All changes saved</span><button class="btn sm ${D.confirmed ? 'ghost' : 'primary'}" id="plConfirm">${D.confirmed ? 'Confirm again' : 'The list is correct'}</button>` : ''}</div>
      ${D.unmatched && D.unmatched.length ? oddBox(D, rs, edit) : ''}
      <div class="pa"><div class="pa-tree"><div class="pa-th"><label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="plq" type="search" placeholder="Find a range, beat or place" value="${esc(P.q)}" autocomplete="off"></label>
          <div class="pa-f">${[['all', 'Everything'], ['check', `To check (${nC})`], ['empty', 'Nobody posted']].map(([k, l]) => `<button data-f="${k}" class="${P.f === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="pa-tb" id="paTree">${treeHtml(rs)}</div>
        ${edit ? '<div class="pa-tf"><button class="btn sm ghost" data-newrange>＋ Add a range</button></div>' : ''}</div>
      <div class="pa-det" id="paDet">${detailHtml(edit)}</div></div>`;
    wire();
  }

  function treeHtml(rs) {
    const q = P.q.trim().toLowerCase(), m = r => !q || [nameOf(r), r.aliases, r.type].join(' ').toLowerCase().includes(q);
    const pass = (r, n) => (P.f === 'all' || (P.f === 'check' && toCheck(r)) || (P.f === 'empty' && !n)) && m(r);
    const filtering = !!q || P.f !== 'all', out = [];
    const node = (id, lv, name, sub, extra) => `<div class="pa-n lv${lv} ${P.sel === id ? 'sel' : ''}" data-sel="${esc(id)}">${extra.car != null ? `<span class="pa-car" data-tog="${esc(id)}">${extra.car}</span>` : '<span class="pa-car"></span>'}
      ${extra.ico ? `<span class="pa-ico">${extra.ico}</span>` : ''}<span class="nm">${esc(name)}</span>${extra.check ? '<span class="pa-dot" title="To check"></span>' : ''}${extra.hq ? '<span class="pa-pill hq">HQ</span>' : ''}<span class="pa-sub">${sub}</span></div>`;
    const hqPl = placesAt('', '');
    if (!filtering || (P.f === 'empty' && !hqStaff() && !q) || hqPl.some(p => m(p))) out.push(node('hq', 1, 'Division HQ', plural(hqPl.length, 'place', 'places'), { car: hqPl.length ? (P.open.hq ? '▾' : '▸') : null }));
    if (P.open.hq || (q && hqPl.some(m))) hqPl.filter(p => !q || m(p)).forEach(p => out.push(node(p.id, 2, p.name, '', { ico: ICON[p.type] || '•' })));
    rs.forEach(rg => {
      const bs = beatsOf(rg.range), roPl = placesAt(rg.range, '');
      const kids = bs.filter(b => pass(b, at(rg.range, b.beat)) || placesAt(rg.range, b.beat).some(p => q && m(p)));
      const self = pass(rg, inRange(rg.range)), any = bs.some(toCheck);
      if (filtering && !self && !kids.length && !(q && roPl.some(m))) return;
      const open = P.open[rg.id] || (filtering && (kids.length || (q && roPl.some(m))));
      out.push(node(rg.id, 1, rg.range, plural(bs.length, 'beat', 'beats'), { car: bs.length || roPl.length ? (open ? '▾' : '▸') : null, check: toCheck(rg) || any }));
      if (!open) return;
      if (roPl.length && (!filtering || roPl.some(p => q && m(p)))) out.push(node('ro:' + rg.id, 2, 'Range office', plural(roPl.length, 'place', 'places'), { ico: '🏢' }));
      (filtering ? kids : bs).forEach(b => {
        const pl = placesAt(rg.range, b.beat), bo = P.open[b.id] || (q && pl.some(m));
        out.push(node(b.id, 2, b.beat, plural(pl.length, 'place', 'places'), { car: pl.length ? (bo ? '▾' : '▸') : null, check: toCheck(b), hq: isHq(b) }));
        if (bo) pl.filter(p => !q || m(p) || m(b)).forEach(p => out.push(node(p.id, 3, p.name, '', { ico: ICON[p.type] || '•' })));
      });
    });
    return out.join('') || '<p class="faint pa-none">Nothing matches.</p>';
  }

  /* ---------------- the right side ---------------- */
  function detailHtml(edit) {
    const s = P.sel;
    if (s === 'hq') return head('Division', 'Division HQ', esc(P.data.division), null, edit) + staffSec(hqStaff()) +
      placesSec('', '', edit, 'Offices and places at the Division HQ') + (edit ? '' : '');
    if (s.startsWith('ro:')) { const rg = byId(s.slice(3)); return rg ? head('Range office', rg.range + ' Range office', esc(P.data.division) + ' › ' + esc(rg.range), null, edit) + staffSec(at(rg.range, '')) + placesSec(rg.range, '', edit, 'Places at the Range office') : ''; }
    const r = byId(s); if (!r) return '';
    if (r.level === 'Range') {
      const bs = beatsOf(r.range);
      return head('Range', r.range, esc(P.data.division), r, edit) + checkBox(r, edit, ranges().filter(o => o !== r)) +
        staffSec(inRange(r.range), `${at(r.range, '')} at the Range office`) + akaSec(r) +
        `<div class="pa-sec"><h4>Beats (${bs.length})</h4><div class="pa-kids">${bs.map(b => `<div class="pa-kid" data-sel="${esc(b.id)}"><span class="nm">${esc(b.beat)}</span>${toCheck(b) ? '<span class="pa-dot"></span>' : ''}${isHq(b) ? '<span class="pa-pill hq">HQ</span>' : ''}<span class="pa-sub">${plural(placesAt(r.range, b.beat).length, 'place', 'places')}</span></div>`).join('') || '<span class="faint">No beats yet.</span>'}</div>
          ${edit ? addRow('Beat', `Add a beat to ${r.range}`, { range: r.range }) : ''}</div>` +
        placesSec(r.range, '', edit, 'Places at the Range office') +
        (edit ? `<div class="pa-acts">${toCheck(r) ? '' : joinSel(r, ranges().filter(o => o !== r))}${rmBtn(r, bs.length, 'beats')}</div>` : '');
    }
    if (r.level === 'Beat') {
      const others = beatsOf(r.range).filter(o => o !== r);
      return head('Beat', r.beat, `${esc(P.data.division)} › ${esc(r.range)}`, r, edit) + checkBox(r, edit, others) + staffSec(at(r.range, r.beat)) + akaSec(r) +
        placesSec(r.range, r.beat, edit, 'Places in this beat') +
        (edit ? `<div class="pa-acts"><select class="hr-select" id="paMoveBeat"><option value="">Move to another range…</option>${ranges().filter(o => o.range !== r.range).map(o => `<option>${esc(o.range)}</option>`).join('')}</select>
          ${toCheck(r) ? '' : joinSel(r, others)}${rmBtn(r, placesAt(r.range, r.beat).length, 'places')}</div>` : '');
    }
    // a place
    const where = r.range ? `${esc(r.range)}${r.beat ? ' › ' + esc(r.beat) : ' › Range office'}` : 'Division HQ';
    return head(r.type || 'Place', r.name, `${esc(P.data.division)} › ${where}`, r, edit) +
      staffSec(atPlace(r)) + `<div class="pa-sec"><h4>Kind of place</h4>${edit ? `<select class="hr-select" id="paType">${P.data.types.map(t => `<option ${t === r.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : esc(r.type)}</div>
      <div class="pa-sec"><h4>Details</h4>${edit ? `<input class="pa-in" id="paDetail" value="${esc(r.detail || '')}" placeholder="Where exactly, coordinates… (optional)">` : esc(r.detail || '—')}</div>` +
      (edit ? `<div class="pa-acts"><select class="hr-select" id="paMovePlace"><option value="">Move to…</option><option value="|">Division HQ</option>${ranges().map(o => `<optgroup label="${esc(o.range)}"><option value="${esc(o.range)}|">${esc(o.range)} · Range office</option>${beatsOf(o.range).map(b => `<option value="${esc(o.range + '|' + b.beat)}">${esc(b.beat)}</option>`).join('')}</optgroup>`).join('')}</select>
        ${joinSel(r, rows().filter(o => o !== r && o.level === 'Place' && o.range === r.range))}${rmBtn(r, 0, '')}</div>` : '');
  }
  function head(kick, name, path, r, edit) {
    const ren = P.renaming && r;
    return `<div class="pa-kick">${esc(kick)}</div><div class="pa-name">${ren ? `<form class="pa-ren"><input class="pa-in big" name="v" value="${esc(name)}" aria-label="New name"><button class="btn sm primary">Save</button><button class="btn sm ghost" type="button" data-cancel>Cancel</button></form>`
      : `<h2>${esc(name)}</h2>${r && toCheck(r) ? '<span class="pa-pill c">To check</span>' : ''}${r && r.level === 'Beat' && isHq(r) ? '<span class="pa-pill hq">Range HQ beat</span>' : ''}${edit && r ? '<button class="btn sm ghost" data-ren>✎ Rename</button>' : ''}`}</div>
      <div class="pa-path">${path}</div>`;
  }
  // "to check": Yes, it's a separate beat / Duplicate beat, same as … (the likely ones first)
  function checkBox(r, edit, others) {
    if (!toCheck(r)) return '';
    const what = r.level.toLowerCase(), n = r.level === 'Range' ? inRange(r.range) : at(r.range, r.beat);
    const why = r.level === 'Beat' ? `Staff wrote “${esc(r.beat)}” as their beat; the location mapping does not have it.` : esc(String(r.note || '').replace(/[:;]?\s*please check.*$/i, '') || 'Not in the location mapping.');
    const sorted = others.slice().sort((a, b) => alike(r, b) - alike(r, a));
    return `<div class="pa-why"><div>⚑ ${why} Staff posted here: ${n}.<br><b>Is it a separate ${what}?</b></div>
      ${edit ? `<div class="pa-wa"><button class="btn primary" data-ok="${esc(r.id)}">Yes, it’s a separate ${what}</button>
        <select class="hr-select" data-merge="${esc(r.id)}"><option value="">Duplicate ${what}, same as…</option>${sorted.map(o => `<option value="${esc(o.id)}">${esc(nameOf(o))}${alike(r, o) ? '  · looks alike' : ''}</option>`).join('')}</select></div>` : '<div class="faint" style="margin-top:6px">The division will answer this.</div>'}</div>`;
  }
  const staffSec = (n, more) => `<div class="pa-sec"><h4>Staff posted</h4><span class="pa-ppl"><b>${n}</b> ${n === 1 ? 'person' : 'people'}${more ? ' · ' + esc(more) : ''}</span></div>`;
  const akaSec = r => `<div class="pa-sec"><h4>Also written as</h4><div class="pa-chips">${aliases(r).map(a => `<span class="pa-chip">${esc(a)}</span>`).join('') || '<span class="faint">No other spellings. Names written differently join here when you mark them as duplicates.</span>'}</div></div>`;
  function placesSec(rg, bt, edit, title) {
    const pl = placesAt(rg, bt);
    return `<div class="pa-sec"><h4>${esc(title)} (${pl.length})</h4><div class="pa-kids">${pl.map(p => `<div class="pa-kid" data-sel="${esc(p.id)}"><span class="pa-ico">${ICON[p.type] || '•'}</span><span class="nm">${esc(p.name)}<small>${esc(p.type || '')}</small></span></div>`).join('') || '<span class="faint">None yet.</span>'}</div>
      ${edit ? addRow('Place', 'Name of the place', { range: rg, beat: bt }) : ''}</div>`;
  }
  function addRow(level, ph, a) {
    const types = COMMON.concat(P.data.types.filter(t => !COMMON.includes(t)));
    return `<form class="pa-addrow" data-level="${level}" data-range="${esc(a.range || '')}" data-beat="${esc(a.beat || '')}" autocomplete="off">
      ${level === 'Place' ? `<select class="hr-select" name="type" aria-label="Kind of place">${types.map(t => `<option ${t === (P.lastType || 'Protection camp') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}
      <input class="pa-in" name="name" placeholder="${esc(ph)}" aria-label="${esc(ph)}"><button class="btn sm primary">Add</button><div class="pa-sim"></div></form>`;
  }
  function oddBox(D, rs, edit) {
    return `<div class="pl-odd"><div class="pl-h"><div class="pl-t"><b>${plural(D.unmatched.length, 'range name', 'range names')} in the staff lists ${D.unmatched.length === 1 ? 'is' : 'are'} not in this list</b>
      <div class="faint">${edit ? 'Say which range each one is, or add it as a new range. The staff posted there then show under it.' : 'The division will say which range each one is.'}</div></div></div>
      <div class="pl-oddlist">${D.unmatched.map((x, i) => `<div class="pl-oddrow"><div><b>${esc(x.value)}</b><div class="faint">${plural(x.count, 'person', 'people')} · ${esc(x.cadres.join(', '))}</div></div>
        ${edit ? `<select class="hr-select" data-odd="${i}" aria-label="Which range is ${esc(x.value)}"><option value="">Which range is it?</option>${rs.map(r => `<option>${esc(r.range)}</option>`).join('')}<option value="__new">➕ A new range: “${esc(x.value)}”</option></select>` : ''}</div>`).join('')}</div></div>`;
  }

  // a question under a control, answered in the page: ask(el, text, yes-label, onYes)
  function ask(el, text, yes, onYes, onNo) {
    const old = $('.pa-ask'); if (old) old.remove();
    el.insertAdjacentHTML('afterend', `<div class="pa-ask"><span>${text}</span><button class="btn sm primary">${esc(yes)}</button><button class="btn sm ghost">Cancel</button></div>`);
    const box = $('.pa-ask'), [y, n] = box.querySelectorAll('button');
    y.onclick = () => { box.remove(); onYes(); }; n.onclick = () => { box.remove(); if (onNo) onNo(); }; y.focus();
  }
  /* ---------------- what each control does ---------------- */
  function wire() {
    const app = P.app, D = P.data, r = byId(P.sel);
    $('#plq').oninput = e => { P.q = e.target.value; const p = e.target.selectionStart; $('#paTree').innerHTML = treeHtml(ranges()); wireTree(); const i = $('#plq'); i.focus(); i.setSelectionRange(p, p); };
    app.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { P.f = b.dataset.f; draw(); });
    wireTree();
    app.querySelectorAll('.pa-det [data-sel]').forEach(k => k.onclick = () => { if (r) P.open[r.id] = true; select(k.dataset.sel); });
    const nr = $('[data-newrange]'); if (nr) nr.onclick = () => { P.sel = 'hq'; draw(); const f = $('#paDet'); f.insertAdjacentHTML('afterbegin', `<div class="pa-sec" style="margin-top:0"><h4>A new range</h4>${addRow('Range', 'Name of the range', {})}</div>`); wireAdd(); $('.pa-addrow [name=name]').focus(); };
    if ($('#plConfirm')) $('#plConfirm').onclick = () => {
      const n = rows().filter(toCheck).length;
      ask($('.pl-confirm'), (n ? `<b>${n} ${n === 1 ? 'entry is' : 'entries are'} still marked “to check”.</b> ` : '') + `Confirm that the list of ranges, beats and places of ${esc(D.division)} is correct?`, 'Yes, it is correct',
        () => { D.confirmed = { by: API.user.name, on: 'now' }; draw(); send('confirm', {}, 'Thank you. The list is confirmed.'); });
    };
    app.querySelectorAll('[data-odd]').forEach(s => s.onchange = () => {
      const x = D.unmatched[+s.dataset.odd], v = s.value; if (!v) return;
      D.unmatched = D.unmatched.filter(y => y !== x); draw();
      send('alias', { row: { range: v === '__new' ? x.value : v, value: x.value }, withStaff: true }, v === '__new' ? 'Added the range ' + x.value + '.' : '“' + x.value + '” is now read as ' + v + '.');
    });
    // the "to check" answers
    app.querySelectorAll('[data-ok]').forEach(b => b.onclick = () => { const o = byId(b.dataset.ok); o.note = ''; draw(); send('ok', { row: { id: o.id } }, `Kept ${nameOf(o)} as a separate ${o.level.toLowerCase()}.`); });
    app.querySelectorAll('[data-merge]').forEach(mg => mg.onchange = () => { const r = byId(mg.dataset.merge), into = byId(mg.value); if (!r || !into) return;
      ask(mg.closest('.pa-wa, .pa-acts'), `Join <b>${esc(nameOf(r))}</b> to <b>${esc(nameOf(into))}</b>? Its ${r.level === 'Range' ? 'beats, places and staff' : r.level === 'Beat' ? 'places and staff' : 'staff'} move there, and “${esc(nameOf(r))}” is kept as another way of writing it.`, 'Join them', () => join(r, into), () => { mg.value = ''; });
    });
    function join(r, into) {
      const from = r; P.sel = into.id; P.open[into.id] = true; P.data.rows = rows().filter(o => o !== from); draw();
      if (from.level === 'Beat') rows().forEach(o => { if (o.level === 'Place' && o.range === from.range && o.beat === from.beat) { o.range = into.range; o.beat = into.beat; } });
      if (from.level === 'Range') rows().forEach(o => { if (o.range === from.range) o.range = into.range; });
      into.aliases = aliases(into).concat(nameOf(from)).join('; ');
      send('merge', { row: { id: from.id, into: into.id }, withStaff: true }, `“${nameOf(from)}” joined to “${nameOf(into)}”: its staff and places are there now.`);
    }
    // rename in place
    const rb = $('[data-ren]'); if (rb) rb.onclick = () => { P.renaming = true; draw(); const i = $('.pa-ren [name=v]'); i.focus(); i.select(); };
    const rf = $('.pa-ren'); if (rf) { rf.onsubmit = e => { e.preventDefault(); P.renaming = false; rename(r, rf.v.value.trim()); }; $('[data-cancel]').onclick = () => { P.renaming = false; draw(); }; rf.v.onkeydown = e => { if (e.key === 'Escape') { P.renaming = false; draw(); } }; }
    // a place: kind, details, move
    const ty = $('#paType'); if (ty) ty.onchange = () => { r.type = ty.value; draw(); send('edit', { row: { id: r.id, type: ty.value } }, 'Saved.'); };
    const dt = $('#paDetail'); if (dt) dt.onchange = () => { r.detail = dt.value.trim(); send('edit', { row: { id: r.id, detail: r.detail } }, 'Saved.'); };
    const mp = $('#paMovePlace'); if (mp) mp.onchange = () => { if (!mp.value) return; const [rg, bt] = mp.value.split('|'); r.range = rg; r.beat = bt; draw(); send('edit', { row: { id: r.id, range: rg, beat: bt } }, `Moved to ${bt || (rg ? rg + ' Range office' : 'the Division HQ')}.`); };
    const mb = $('#paMoveBeat'); if (mb) mb.onchange = () => { if (!mb.value) return; const old = r.range; rows().forEach(o => { if (o.level === 'Place' && o.range === old && o.beat === r.beat) o.range = mb.value; }); r.range = mb.value; draw(); send('edit', { row: { id: r.id, range: mb.value, beat: r.beat } }, `${r.beat} moved to ${mb.value}.`); };
    app.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { if (!b.disabled) remove(byId(b.dataset.rm)); });
    wireAdd();
  }
  function wireTree() {
    P.app.querySelectorAll('#paTree [data-sel]').forEach(n => n.onclick = e => {
      const id = n.dataset.sel;
      if (e.target.closest('[data-tog]') || P.sel === id) { P.open[id] = !P.open[id]; if (P.sel === id) { $('#paTree').innerHTML = treeHtml(ranges()); wireTree(); return; } }
      else if (!P.open[id]) P.open[id] = true;
      select(id);
    });
  }
  function select(id) {
    P.sel = id; P.renaming = false;
    $('#paTree').innerHTML = treeHtml(ranges()); wireTree();
    $('#paDet').innerHTML = detailHtml(P.data.canEdit); wire();
    const d = $('#paDet'); if (d && d.getBoundingClientRect().top < 0) d.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  function wireAdd() {
    P.app.querySelectorAll('.pa-addrow').forEach(f => {
      const lv = f.dataset.level, rg = f.dataset.range, bt = f.dataset.beat, inp = f.name;
      const have = () => lv === 'Range' ? ranges().map(r => r.range) : lv === 'Beat' ? beatsOf(rg).flatMap(b => [b.beat].concat(aliases(b))) : rows().filter(r => r.level === 'Place' && r.range === rg).map(r => r.name);
      inp.oninput = () => { const s = inp.value.trim().length > 2 ? have().filter(n => like(inp.value, n)) : [];
        f.querySelector('.pa-sim').innerHTML = s.length ? `Already in the list: ${s.slice(0, 4).map(x => `<b>${esc(x)}</b>`).join(', ')}. Is it one of these?` : ''; f.querySelector('.pa-sim').classList.toggle('on', !!s.length); };
      f.onsubmit = e => {
        e.preventDefault();
        const names = inp.value.split(/\n|,(?=\s*[A-Z])/).map(x => x.trim()).filter(Boolean); if (!names.length) return;
        const exact = have().map(n => n.toLowerCase()), fresh = [...new Set(names)].filter(n => !exact.includes(n.toLowerCase()));
        if (!fresh.length) { S().toast('Already in the list.', true); return; }
        const type = f.type ? f.type.value : ''; if (type) P.lastType = type;
        const list = fresh.map(n => lv === 'Range' ? { level: 'Range', range: n } : lv === 'Beat' ? { level: 'Beat', range: rg, beat: n } : { level: 'Place', range: rg, beat: bt, type, name: n });
        list.forEach(x => rows().push(Object.assign({ id: tempId(), detail: '', aliases: '', note: '', range: '', beat: '', type: '', name: '' }, x)));
        if (lv === 'Range') { P.sel = rows()[rows().length - 1].id; }
        inp.value = ''; draw(); const again = $(`.pa-addrow[data-level="${lv}"] [name=name]`); if (again && lv !== 'Range') again.focus();
        send(list.length === 1 ? 'add' : 'addMany', list.length === 1 ? { row: list[0] } : { rows: list }, list.length === 1 ? `Added ${fresh[0]}${lv === 'Range' ? ' (with its HQ beat, if it is a territorial range)' : ''}.` : `Added ${list.length}.`);
      };
    });
  }
  function rename(r, v) {
    const k = r.level === 'Range' ? 'range' : r.level === 'Beat' ? 'beat' : 'name', old = r[k];
    if (!v || v === old) { draw(); return; }
    if (r.level === 'Range') rows().forEach(o => { if (o.range === old) o.range = v; });
    else if (r.level === 'Beat') rows().forEach(o => { if (o.level === 'Place' && o.range === r.range && o.beat === old) o.beat = v; });
    r[k] = v; if (r.level !== 'Place') r.aliases = aliases(r).concat(old).join('; ');
    draw();
    send('edit', { row: r.level === 'Range' ? { id: r.id, range: v } : r.level === 'Beat' ? { id: r.id, range: r.range, beat: v } : { id: r.id, name: v } }, `Renamed to ${v}.${r.level !== 'Place' ? ' The old name is kept as another spelling.' : ''}`);
  }
  function remove(r) {
    const name = nameOf(r), back = { level: r.level, range: r.range, beat: r.beat, type: r.type, name: r.name, detail: r.detail };
    P.data.rows = rows().filter(o => o !== r); P.sel = r.level === 'Place' ? (r.beat ? (rows().find(o => o.level === 'Beat' && o.range === r.range && o.beat === r.beat) || {}).id || 'hq' : r.range ? 'ro:' + ((rows().find(o => o.level === 'Range' && o.range === r.range) || {}).id) : 'hq')
      : r.level === 'Beat' ? (rows().find(o => o.level === 'Range' && o.range === r.range) || {}).id || 'hq' : 'hq';
    draw();
    send('remove', { row: { id: r.id } }).then(() => undoToast('Removed ' + name + '.', () => { rows().push(Object.assign({}, r, { id: tempId() })); draw(); send('add', { row: back }, 'Put back ' + name + '.'); }));
  }

  window.HR_PLACES = { render };
})();
