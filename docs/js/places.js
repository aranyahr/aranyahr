// AranyaHR — Posting places (#/places): a division's ranges, beats and places, as staff are posted to them.
// Outline on the left (Division HQ › ranges › beats › places, with search and "to check" / "nobody posted" filters), everything about the
// chosen one on the right. Entries that came from the staff lists ask one question: "Yes, it's a separate beat" or "Duplicate beat, same as …".
// The division keeps its own list; circle and state accounts view it; admins can change any. Changes show at once and save in the background.
(function () {
  const S = () => window.HR_SHELL, API = window.HR_API, $ = (s, el = document) => el.querySelector(s);
  const esc = s => S().esc(s), enc = encodeURIComponent;
  const P = { data: null, q: '', f: 'all', sel: 'hq', open: {}, adding: null, busy: 0, queue: Promise.resolve() };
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
      Object.assign(P, { data: d, q: '', f: 'all', sel: 'hq', open: {}, adding: null });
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
      } finally { P.busy--; status(); if (!byId(P.sel) && P.sel !== 'hq' && !(P.sel.startsWith('ro:') && byId(P.sel.slice(3)))) P.sel = 'hq'; if (!document.activeElement.closest('.pa-addrow, .pa-pop')) draw(); }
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
  // places to check count too (15-12-2026): a range or beat with one is marked, and the place shows the question
  const plCheck = (rg, bt) => rows().some(o => o.level === 'Place' && o.range === rg && (bt === undefined || o.beat === bt) && toCheck(o));
  // offices as units of their own (APM / GDD): a Range row of kind "Office"; a division with them has no Division HQ and no beats
  const isOfc = r => !!r && r.level === 'Range' && r.type === 'Office';
  const flat = () => ranges().some(isOfc);
  const unitWord = r => isOfc(r) ? 'office' : 'range';
  const unitsTxt = rs => { const o = rs.filter(isOfc).length, g = rs.length - o; return [o ? plural(o, 'office', 'offices') : '', g || !o ? plural(g, 'range', 'ranges') : ''].filter(Boolean).join(' and '); };
  const aliases = r => String(r.aliases || '').split(/\s*;\s*/).filter(Boolean);
  // staff, as the Explorer matches them: "range|beat" ("range|" is the range office, "Div HQ|" the Division HQ)
  const at = (rg, bt) => (P.data.at || {})[rg + '|' + (bt || '')] || 0;
  const inRange = rg => Object.keys(P.data.at || {}).filter(k => k.startsWith(rg + '|')).reduce((a, k) => a + P.data.at[k], 0);
  const hqStaff = () => at('Div HQ', '');
  const atPlace = r => (P.data.atPlace || {})[(r.range || 'Div HQ') + '|' + (r.beat || '') + '|' + String(r.name).toLowerCase()] || 0;
  const staffOf = r => r.level === 'Range' ? inRange(r.range) : r.level === 'Beat' ? at(r.range, r.beat) : atPlace(r);
  // never removed while staff are posted there (joined to another, or moved), nor while it still has beats or places
  const kidsOf = r => r.level === 'Range' ? beatsOf(r.range).length + placesAt(r.range, '').length : r.level === 'Beat' ? placesAt(r.range, r.beat).length : 0;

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
        <div class="pa-stats">${flat() ? `<span><b>${rs.filter(isOfc).length}</b>offices</span><span><b>${rs.filter(r => !isOfc(r)).length}</b>ranges</span>` : `<span><b>${rs.length}</b>ranges</span><span><b>${nB}</b>beats</span>`}<span><b>${nP}</b>places</span><span class="${nC ? 'c' : ''}"><b>${nC}</b>to check</span></div></div>
      <div class="pl-confirm ${D.confirmed ? 'done' : ''}">${D.confirmed ? `<span>✓ Confirmed correct by <b>${esc(D.confirmed.by)}</b> on ${esc(D.confirmed.on)}.</span>` : `<span><b>Not confirmed yet.</b> ${nC ? `Answer the ${plural(nC, 'question', 'questions')} under “To check”, then confirm.` : 'When the list is right, confirm it.'}</span>`}
        ${edit ? `<span class="pl-saving" id="plSaving" aria-live="polite">All changes saved</span><button class="btn sm ${D.confirmed ? 'ghost' : 'primary'}" id="plConfirm">${D.confirmed ? 'Confirm again' : 'The list is correct'}</button>` : ''}</div>
      ${D.unmatched && D.unmatched.length ? oddBox(D, rs, edit) : ''}
      <div class="pa"><div class="pa-tree"><div class="pa-th"><label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="plq" type="search" placeholder="Find a range, beat or place" value="${esc(P.q)}" autocomplete="off"></label>
          <div class="pa-f">${[['all', 'Everything'], ['check', `To check (${nC})`], ['empty', 'Nobody posted']].map(([k, l]) => `<button data-f="${k}" class="${P.f === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="pa-tb" id="paTree">${treeHtml(rs)}</div>
        ${edit ? `<div class="pa-tf"><button class="btn sm ghost" data-newrange>＋ Add ${flat() ? 'an office or a range' : 'a range'}</button></div>` : ''}</div>
      <div class="pa-det" id="paDet">${detailHtml(edit)}</div></div>`;
    wire();
  }

  function treeHtml(rs) {
    const q = P.q.trim().toLowerCase(), m = r => !q || [nameOf(r), r.aliases, r.type].join(' ').toLowerCase().includes(q);
    const pass = (r, n) => (P.f === 'all' || (P.f === 'check' && toCheck(r)) || (P.f === 'empty' && !n)) && m(r);
    const filtering = !!q || P.f !== 'all', out = [];
    const chk = P.f === 'check' && !q, plHit = p => (q && m(p)) || (P.f === 'check' && toCheck(p) && m(p));
    const plShow = (p, up) => chk ? toCheck(p) : (!q || m(p) || m(up));
    const node = (id, lv, name, sub, extra) => `<div class="pa-n lv${lv} ${P.sel === id ? 'sel' : ''}" data-sel="${esc(id)}">${extra.car != null ? `<span class="pa-car" data-tog="${esc(id)}">${extra.car}</span>` : '<span class="pa-car"></span>'}
      ${extra.ico ? `<span class="pa-ico">${extra.ico}</span>` : ''}<span class="nm">${esc(name)}</span>${extra.check ? '<span class="pa-dot" title="To check"></span>' : ''}${extra.hq ? '<span class="pa-pill hq">HQ</span>' : ''}<span class="pa-sub">${sub}</span></div>`;
    const hqPl = placesAt('', '');
    const noHq = flat() && !hqPl.length && !hqStaff();
    const hqOpen = P.open.hq || hqPl.some(plHit);
    if (!noHq && (chk ? hqPl.some(toCheck) : (!filtering || (P.f === 'empty' && !hqStaff() && !q) || hqPl.some(p => m(p))))) out.push(node('hq', 1, 'Division HQ', plural(hqPl.length, 'place', 'places'), { car: hqPl.length ? (hqOpen ? '▾' : '▸') : null, check: hqPl.some(toCheck) }));
    if (hqOpen) hqPl.filter(p => chk ? toCheck(p) : !q || m(p)).forEach(p => out.push(node(p.id, 2, p.name, '', { ico: ICON[p.type] || '•', check: toCheck(p) })));
    rs.forEach(rg => {
      const bs = beatsOf(rg.range), roPl = placesAt(rg.range, '');
      const kids = bs.filter(b => pass(b, at(rg.range, b.beat)) || placesAt(rg.range, b.beat).some(plHit));
      const self = pass(rg, inRange(rg.range)), any = bs.some(toCheck) || plCheck(rg.range);
      if (filtering && !self && !kids.length && !roPl.some(plHit)) return;
      const open = P.open[rg.id] || (filtering && (kids.length || roPl.some(plHit)));
      out.push(node(rg.id, 1, rg.range, flat() ? (isOfc(rg) ? 'Office' : 'Range') + ' · ' + plural(roPl.length, 'place', 'places') : plural(bs.length, 'beat', 'beats'), { ico: flat() ? (isOfc(rg) ? '🏢' : '🌳') : '', car: bs.length || roPl.length ? (open ? '▾' : '▸') : null, check: toCheck(rg) || any }));
      if (!open) return;
      if (flat() && !bs.length) { roPl.filter(p => plShow(p, rg)).forEach(p => out.push(node(p.id, 2, p.name, '', { ico: ICON[p.type] || '•', check: toCheck(p) }))); return; }
      if (roPl.length && (!filtering || roPl.some(plHit))) {
        const ro = P.open['ro:' + rg.id] || roPl.some(plHit);
        out.push(node('ro:' + rg.id, 2, 'Range office', plural(roPl.length, 'place', 'places'), { ico: '🏢', check: roPl.some(toCheck), car: chk && roPl.some(toCheck) ? '▾' : null }));
        if (chk && ro) roPl.filter(toCheck).forEach(p => out.push(node(p.id, 3, p.name, '', { ico: ICON[p.type] || '•', check: true })));
      }
      (filtering ? kids : bs).forEach(b => {
        const pl = placesAt(rg.range, b.beat), bo = P.open[b.id] || pl.some(plHit);
        out.push(node(b.id, 2, b.beat, plural(pl.length, 'place', 'places'), { car: pl.length ? (bo ? '▾' : '▸') : null, check: toCheck(b) || pl.some(toCheck), hq: isHq(b) }));
        if (bo) pl.filter(p => plShow(p, b)).forEach(p => out.push(node(p.id, 3, p.name, '', { ico: ICON[p.type] || '•', check: toCheck(p) })));
      });
    });
    return out.join('') || '<p class="faint pa-none">Nothing matches.</p>';
  }

  /* ---------------- the right side: a range as tiles (the range office and each beat), its places as small tiles inside ---------------- */
  const SHORT = { 'PA entry check post': 'Check post', 'Forest check post (IFA)': 'Check post', 'Forest rest house': 'Rest house', 'Nature interpretation centre': 'Interpretation centre',
    'Ecotourism centre / camp': 'Ecotourism', 'Wild animal rescue centre': 'Rescue centre', 'Entry ticket counter': 'Ticket counter' };
  const TINT = { 'Protection tower': '#eef2fb', 'Protection camp': '#eef6ec', 'Floating camp': '#eaf5f8', 'Forest check post (IFA)': '#fff4dc', 'PA entry check post': '#fff4dc', 'Forest rest house': '#f7efe6',
    'Nursery': '#eaf6e6', 'Timber depot': '#f5ece2', 'Office': '#eef1f4', 'Nature interpretation centre': '#eef2fb', 'Ecotourism centre / camp': '#eaf5f8', 'Wild animal rescue centre': '#f1eef8', 'Entry ticket counter': '#fdeeee' };
  const staffTxt = n => n ? `<b>${n}</b> staff posted` : 'Nobody posted';
  const nStaff = n => n ? n + ' staff' : 'no staff';
  const rangeOf = r => r && r.range ? rows().find(o => o.level === 'Range' && o.range === r.range) : null;
  // what the right side shows: a range (or the division), and the tile to point at
  function view() {
    const s = P.sel;
    if (s === 'hq') return {};
    if (s.startsWith('ro:')) { const rg = byId(s.slice(3)); return rg ? { rg, hi: s } : {}; }
    const r = byId(s); if (!r) return {};
    if (r.level === 'Range') return { rg: r };
    const rg = rangeOf(r); return rg ? { rg, hi: r.id } : { hi: r.id };
  }
  function detailHtml(edit) {
    const v = view(), D = P.data;
    if (!v.rg && flat() && !placesAt('', '').length && !hqStaff()) {
      const rs = ranges(), tiles = l => l.map(rg => { const np = rows().filter(o => o.level === 'Place' && o.range === rg.range).length;
        return `<button class="pa-rt ${toCheck(rg) || plCheck(rg.range) ? 'check' : ''}" data-sel="${esc(rg.id)}"><b>${esc(rg.range)}</b><span>${plural(np, 'place', 'places')}</span><small>${nStaff(inRange(rg.range))}</small></button>`; }).join('');
      return `<div class="pa-kick">Division</div><div class="pa-name"><h2>${esc(D.division)}</h2></div><div class="pa-path">${unitsTxt(rs)}</div>
        <h4 class="pa-h4">Offices</h4><div class="pa-rgs">${tiles(rs.filter(isOfc)) || '<span class="faint">No offices yet.</span>'}</div>
        <h4 class="pa-h4">Ranges</h4><div class="pa-rgs">${tiles(rs.filter(r => !isOfc(r))) || '<span class="faint">No ranges yet.</span>'}</div>`;
    }
    if (!v.rg) {
      const rs = ranges();
      return `<div class="pa-kick">Division</div><div class="pa-name"><h2>${esc(D.division)}</h2></div><div class="pa-path">The Division HQ and its ${plural(rs.length, 'range', 'ranges')}</div>
        <p class="pa-staff">${staffTxt(hqStaff())} at the Division HQ</p>
        <h4 class="pa-h4">Places at the Division HQ</h4><div class="pa-bt office">${placesHtml('', '', edit, v.hi)}</div>
        <h4 class="pa-h4">Ranges</h4><div class="pa-rgs">${rs.map(rg => { const bs = beatsOf(rg.range), np = rows().filter(o => o.level === 'Place' && o.range === rg.range).length;
          return `<button class="pa-rt ${toCheck(rg) || bs.some(toCheck) || plCheck(rg.range) ? 'check' : ''}" data-sel="${esc(rg.id)}"><b>${esc(rg.range)}</b><span>${plural(bs.length, 'beat', 'beats')} · ${plural(np, 'place', 'places')}</span><small>${nStaff(inRange(rg.range))}</small></button>`; }).join('') || '<span class="faint">No ranges yet.</span>'}</div>`;
    }
    const r = v.rg, bs = beatsOf(r.range), np = rows().filter(o => o.level === 'Place' && o.range === r.range).length, n = inRange(r.range);
    return `<div class="pa-rh"><div><div class="pa-kick">${isOfc(r) ? 'Office' : 'Range'} · ${esc(D.division)}</div><div class="pa-name"><h2>${esc(r.range)}</h2>${toCheck(r) ? '<span class="pa-pill c">To check</span>' : ''}</div>
        ${aliases(r).length ? `<div class="pa-aka">Also written as ${aliases(r).map(a => `<span class="pa-chip">${esc(a)}</span>`).join('')}</div>` : ''}</div>
        ${edit ? `<button class="pa-more" data-menu="${esc(r.id)}"><span class="pa-key">⋯</span> Change this ${unitWord(r)}</button>` : ''}</div>
      ${checkBox(r, edit, ranges().filter(o => o !== r))}
      <div class="pa-nums">${flat() ? '' : `<span><b>${bs.length}</b>beats</span>`}<span><b>${np}</b>places</span></div>
      <p class="pa-staff">${staffTxt(n)}${n && !flat() ? ' · ' + at(r.range, '') + ' at the range office' : ''}</p>
      <div class="pa-beats">${beatTile(r, null, edit, v.hi)}${bs.map(b => beatTile(r, b, edit, v.hi)).join('')}
        ${edit && !flat() ? (P.adding === 'beat|' + r.range ? `<div class="pa-bt form"><div class="pa-bh"><span class="pa-bi">🌳</span><span class="pa-bn"><b>A new beat</b></span><button class="pa-mm" data-addoff title="Close">✕</button></div>${addRow('Beat', 'Name of the beat', { range: r.range })}</div>`
          : `<button class="pa-bt new" data-adding="beat|${esc(r.range)}"><span>＋</span>Add a beat</button>`) : ''}</div>
      ${edit ? '<p class="pa-foot"><span class="pa-key">⋯</span> on any range, beat or place: rename it, move it, join it to a duplicate (merge) or remove it.</p>' : ''}`;
  }
  function beatTile(r, b, edit, hi) {
    const bt = b ? b.beat : '', pl = placesAt(r.range, bt), n = at(r.range, bt), id = b ? b.id : 'ro:' + r.id;
    return `<div class="pa-bt ${b ? '' : 'office'} ${(b && toCheck(b)) || pl.some(toCheck) ? 'check' : ''} ${hi === id ? 'hi' : ''}" data-tile="${esc(id)}">
      <div class="pa-bh"><span class="pa-bi">${b ? '🌳' : '🏢'}</span><span class="pa-bn" ${b ? `data-sel="${esc(b.id)}"` : ''}><b>${esc(b ? b.beat : isOfc(r) ? r.range + ' (the office itself)' : 'Range office')}</b>${b && isHq(b) ? ' <span class="pa-pill hq">HQ</span>' : ''}${b && toCheck(b) ? ' <span class="pa-pill c">To check</span>' : ''}
        <small>${plural(pl.length, 'place', 'places')} · ${nStaff(n)}</small></span>${b && edit ? `<button class="pa-mm" data-menu="${esc(b.id)}" title="Rename, move, join to a duplicate or remove" aria-label="${esc(b.beat)}: options">⋯</button>` : ''}</div>
      ${b ? checkBox(b, edit, beatsOf(r.range).filter(o => o !== b), true) : ''}
      ${placesHtml(r.range, bt, edit, hi)}</div>`;
  }
  function placesHtml(rg, bt, edit, hi) {
    const pl = placesAt(rg, bt), k = 'pl|' + rg + '|' + bt;
    const peers = p => rows().filter(o => o.level === 'Place' && o.range === rg && o !== p);
    return `<div class="pa-pls">${pl.map(p => placeTile(p, edit, hi)).join('')}${!edit ? (pl.length ? '' : '<span class="pa-np">No places listed</span>')
      : P.adding === k ? `<div class="pa-pt form">${addRow('Place', 'Name of the place', { range: rg, beat: bt })}<button class="pa-x" data-addoff title="Close">✕</button></div>`
      : `<button class="pa-pt add" data-adding="${esc(k)}"><span>＋</span>Add a place</button>`}</div>${pl.filter(toCheck).map(p => checkBox(p, edit, peers(p), true)).join('')}`;
  }
  function placeTile(p, edit, hi) {
    const n = atPlace(p);
    return `<button class="pa-pt ${hi === p.id ? 'hi' : ''} ${toCheck(p) ? 'check' : ''}" ${edit ? `data-menu="${esc(p.id)}"` : `data-sel="${esc(p.id)}"`} data-tile="${esc(p.id)}" title="${esc(p.name)} · ${esc(p.type || 'Place')} · ${nStaff(n)}${edit ? ' · click for options' : ''}"
      aria-label="${esc(p.name)}${edit ? ': options' : ''}"><span class="ic" style="--bg:${TINT[p.type] || '#f1f3ef'}">${ICON[p.type] || '📍'}</span><span class="nm">${esc(p.name)}</span><span class="ty">${esc(SHORT[p.type] || p.type || '')}</span>${toCheck(p) ? '<span class="ck">To check</span>' : ''}${edit ? '<span class="dots" aria-hidden="true">⋯</span><span class="hint">Rename · move · merge</span>' : ''}</button>`;
  }
  // "to check": Yes, it's a separate beat / Duplicate beat, same as … (the likely ones first)
  function checkBox(r, edit, others, mini) {
    if (!toCheck(r)) return '';
    const what = r.level.toLowerCase(), sorted = others.slice().sort((a, b) => alike(r, b) - alike(r, a));
    const place = r.level === 'Place';
    return `<div class="pa-why ${mini ? 'mini' : ''}${place ? ' pl' : ''}"><div><b>${place ? `Is “${esc(r.name)}” (${esc(r.type || 'place')}) a separate place?` : `Is it a separate ${what}?`}</b>${place ? '<div style="margin-top:2px">It came from the staff lists. If its name or type is wrong, click it above to rename it or change its type.</div>' : ''}</div>
      ${edit ? `<div class="pa-wa"><button class="btn sm primary" data-ok="${esc(r.id)}">Yes, it’s a separate ${what}</button>
        <select class="hr-select" data-merge="${esc(r.id)}"><option value="">Duplicate ${what}, same as…</option>${sorted.map(o => `<option value="${esc(o.id)}">${esc(nameOf(o))}${alike(r, o) ? '  · looks alike' : ''}</option>`).join('')}</select></div>` : '<div class="faint" style="margin-top:6px">The division will answer this.</div>'}</div>`;
  }
  function addRow(level, ph, a) {
    const types = COMMON.concat(P.data.types.filter(t => !COMMON.includes(t)));
    return `<form class="pa-addrow" data-level="${level}" data-range="${esc(a.range || '')}" data-beat="${esc(a.beat || '')}" autocomplete="off">
      ${level === 'Range' && flat() ? '<select class="hr-select" name="kind" aria-label="Office or range"><option>Office</option><option>Range</option></select>' : ''}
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
    const nr = $('[data-newrange]'); if (nr) nr.onclick = () => { P.sel = 'hq'; draw(); const f = $('#paDet'); f.insertAdjacentHTML('afterbegin', `<div class="pa-sec" style="margin-top:0"><h4>${flat() ? 'A new office or range' : 'A new range'}</h4>${addRow('Range', flat() ? 'Name of the office or range' : 'Name of the range', {})}</div>`); wireAdd(); $('.pa-addrow [name=name]').focus(); };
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
    // tiles: open a beat or range; ⋯ (and a place tile) opens its menu; ＋ opens an add form in place
    app.querySelectorAll('.pa-det [data-menu]').forEach(b => b.onclick = e => { e.stopPropagation(); const id = b.dataset.menu, x = byId(id);
      if (x && x.level === 'Place') { P.sel = id; $('#paTree').innerHTML = treeHtml(ranges()); wireTree(); app.querySelectorAll('.pa-det .hi').forEach(h => h.classList.remove('hi')); b.classList.add('hi'); }
      pop(b, id); });
    app.querySelectorAll('[data-adding]').forEach(b => b.onclick = () => { P.adding = b.dataset.adding; draw(); const i = $('.pa-det .pa-addrow [name=name]'); if (i) i.focus(); });
    app.querySelectorAll('[data-addoff]').forEach(b => b.onclick = () => { P.adding = null; draw(); });
    app.querySelectorAll('.pa-det .pa-addrow [name=name]').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Escape') { P.adding = null; draw(); } }));
    wireAdd();
  }
  function join(r, into) {
    const from = r; P.sel = into.id; P.data.rows = rows().filter(o => o !== from);
    if (from.level === 'Beat') rows().forEach(o => { if (o.level === 'Place' && o.range === from.range && o.beat === from.beat) { o.range = into.range; o.beat = into.beat; } });
    if (from.level === 'Range') rows().forEach(o => { if (o.range === from.range) o.range = into.range; });
    into.aliases = aliases(into).concat(nameOf(from)).join('; '); draw();
    send('merge', { row: { id: from.id, into: into.id }, withStaff: true }, `“${nameOf(from)}” joined to “${nameOf(into)}”: its staff${from.level === 'Place' ? '' : ' and ' + (from.level === 'Range' ? 'beats' : 'places')} are there now.`);
  }

  /* ---------------- the ⋯ menu of a range, a beat or a place: rename · type · move · join to a duplicate · remove ---------------- */
  function pop(anchor, id) {
    const r = byId(id); if (!r) return;
    let box = $('#paPop');
    if (!box) { document.body.insertAdjacentHTML('beforeend', '<div class="pa-pop" id="paPop" role="dialog"></div>'); box = $('#paPop'); box.onclick = e => e.stopPropagation();
      document.addEventListener('click', () => box.classList.remove('on')); document.addEventListener('keydown', e => { if (e.key === 'Escape') box.classList.remove('on'); });
      window.addEventListener('hashchange', () => box.classList.remove('on')); }
    const lv = r.level.toLowerCase(), n = staffOf(r), kids = kidsOf(r);
    const why = n ? `${n === 1 ? '1 person is' : n + ' staff are'} posted here. Join it to another ${lv} instead, so they move with it.` : kids ? `It still has ${r.level === 'Range' ? 'beats or places' : plural(kids, 'place', 'places')}. Move or join ${kids === 1 ? 'it' : 'them'} first.` : '';
    const peers = (r.level === 'Range' ? ranges() : r.level === 'Beat' ? beatsOf(r.range) : rows().filter(o => o.level === 'Place' && o.range === r.range)).filter(o => o !== r).sort((a, b) => alike(r, b) - alike(r, a));
    const peerName = o => o.level === 'Place' ? o.name + ' (' + (o.beat || (o.range ? 'range office' : 'Division HQ')) + ')' : nameOf(o);
    const main = () => `<div class="ph"><span class="pk">${esc(r.level)}</span><b>${esc(nameOf(r))}</b><small>${r.level === 'Place' ? esc(r.type || '') + ' · ' : ''}${nStaff(n)}</small></div>
      <button data-a="ren">✎ Rename<small>${r.level === 'Place' ? 'Give it its proper name' : 'The old name is kept as another spelling'}</small></button>
      ${r.level === 'Place' ? '<button data-a="type">◧ Change its type</button><button data-a="det">✎ Where exactly<small>Details or coordinates (optional)</small></button>' : ''}
      ${r.level !== 'Range' ? `<button data-a="move">↦ Move to another ${r.level === 'Beat' ? 'range' : 'beat'}<small>${r.level === 'Beat' ? 'Its places and staff go with it' : 'Or to the range office'}</small></button>` : ''}
      <button data-a="join">⇄ Duplicate — join it to another ${lv}<small>${r.level === 'Place' ? 'Its staff move there' : r.level === 'Beat' ? 'Its places and staff move there' : 'Its beats, places and staff move there'}; this name becomes another spelling</small></button>
      <hr><button data-a="rm" class="${why ? 'dis' : 'red'}" ${why ? 'aria-disabled="true"' : ''}>🗑 Remove this ${lv}<small>${why ? 'Not possible: ' + esc(why) : 'Nobody is posted here and it is empty.'}</small></button>`;
    const sub = (title, body) => `<div class="ph"><button class="bk" data-a="back" aria-label="Back">‹</button><b>${title}</b></div>${body}`;
    const close = () => box.classList.remove('on');
    const show = html => { box.innerHTML = html; box.querySelectorAll('[data-a]').forEach(b => b.onclick = e => { e.preventDefault(); act(b.dataset.a); });
      const f = box.querySelector('form'); if (f) { f.onsubmit = e => { e.preventDefault(); act(f.dataset.go); }; const i = f.querySelector('input, select'); if (i) { i.focus(); if (i.select) i.select(); } } };
    const form = (go, field, btn) => `<form class="pf" data-go="${go}">${field}<button class="btn sm primary">${btn}</button></form>`;
    function act(a) {
      if (a === 'back') return show(main());
      if (a === 'ren') return show(sub('Rename ' + lv, form('doRen', `<input class="pa-in" name="v" value="${esc(nameOf(r))}" aria-label="New name">`, 'Save')));
      if (a === 'type') return show(sub('Change its type', form('doType', `<select class="hr-select" name="v">${P.data.types.map(t => `<option ${t === r.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`, 'Save')));
      if (a === 'det') return show(sub('Where exactly', form('doDet', `<input class="pa-in" name="v" value="${esc(r.detail || '')}" placeholder="Where exactly, coordinates…">`, 'Save')));
      if (a === 'move') return show(sub('Move to another ' + (r.level === 'Beat' ? 'range' : 'beat'), r.level === 'Beat'
        ? form('doMove', `<select class="hr-select" name="v">${ranges().filter(o => o.range !== r.range).map(o => `<option>${esc(o.range)}</option>`).join('')}</select>`, 'Move') + '<p class="pn">Its places and staff go with it.</p>'
        : form('doMove', `<select class="hr-select" name="v"><option value="|">Division HQ</option>${ranges().map(o => `<optgroup label="${esc(o.range)}"><option value="${esc(o.range)}|">${esc(o.range)} · Range office</option>${beatsOf(o.range).map(b => `<option value="${esc(o.range + '|' + b.beat)}" ${o.range === r.range && b.beat === r.beat ? 'disabled' : ''}>${esc(b.beat)}</option>`).join('')}</optgroup>`).join('')}</select>`, 'Move')));
      if (a === 'join') return show(sub('Join to another ' + lv, peers.length ? form('doJoin', `<select class="hr-select" name="v">${peers.map(o => `<option value="${esc(o.id)}">${esc(peerName(o))}${alike(r, o) ? '  · looks alike' : ''}</option>`).join('')}</select>`, 'Join')
        + `<p class="pn">“${esc(nameOf(r))}” stops being a separate ${lv}: ${n ? n + ' staff' : 'its staff'}${r.level !== 'Place' ? ` and ${r.level === 'Range' ? 'beats and places' : plural(kids, 'place', 'places')}` : ''} move to the one you choose, and “${esc(nameOf(r))}” is kept there as another spelling.</p>`
        : `<p class="pn">There is no other ${lv} here to join it to.</p>`));
      if (a === 'rm') { if (why) return; return show(sub('Remove this ' + lv + '?', `<p class="pn">“${esc(nameOf(r))}” is empty and nobody is posted there. You can undo it straight after.</p><div class="pf"><button class="btn sm danger-fill" data-a="doRm">Yes, remove</button><button class="btn sm ghost" data-a="back">Cancel</button></div>`)); }
      const f = box.querySelector('form'), v = f && f.v ? f.v.value : '';
      close();
      if (a === 'doRen') rename(r, v.trim());
      if (a === 'doType' && v !== r.type) { r.type = v; draw(); send('edit', { row: { id: r.id, type: v } }, 'Saved.'); }
      if (a === 'doDet') { r.detail = v.trim(); draw(); send('edit', { row: { id: r.id, detail: r.detail } }, 'Saved.'); }
      if (a === 'doMove' && r.level === 'Beat') { const old = r.range; rows().forEach(o => { if (o.level === 'Place' && o.range === old && o.beat === r.beat) o.range = v; }); r.range = v; draw(); send('edit', { row: { id: r.id, range: v, beat: r.beat } }, `${r.beat} moved to ${v}.`); }
      if (a === 'doMove' && r.level === 'Place') { const [rg, bt] = v.split('|'); r.range = rg; r.beat = bt; draw(); send('edit', { row: { id: r.id, range: rg, beat: bt } }, `Moved to ${bt || (rg ? rg + ' Range office' : 'the Division HQ')}.`); }
      if (a === 'doJoin') { const into = byId(v); if (into) join(r, into); }
      if (a === 'doRm') remove(r);
    }
    show(main());
    box.classList.add('on');
    const b = anchor.getBoundingClientRect(), w = box.offsetWidth, top = b.bottom + window.scrollY + 6;
    box.style.top = top + 'px'; box.style.left = Math.max(8, Math.min(b.left + window.scrollX, window.scrollX + document.documentElement.clientWidth - w - 12)) + 'px';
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
    P.sel = id; P.adding = null; const x = byId(id), rg = x && rangeOf(x); if (rg) P.open[rg.id] = true; if (x && x.level === 'Place' && x.beat) { const bt = rows().find(o => o.level === 'Beat' && o.range === x.range && o.beat === x.beat); if (bt) P.open[bt.id] = true; }
    $('#paTree').innerHTML = treeHtml(ranges()); wireTree();
    $('#paDet').innerHTML = detailHtml(P.data.canEdit); wire();
    const h = $('.pa-det .hi'), d = $('#paDet');
    if (h) h.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); else if (d && d.getBoundingClientRect().top < 0) d.scrollIntoView({ block: 'start', behavior: 'smooth' });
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
        const list = fresh.map(n => lv === 'Range' ? Object.assign({ level: 'Range', range: n }, f.kind && f.kind.value === 'Office' ? { type: 'Office' } : {}) : lv === 'Beat' ? { level: 'Beat', range: rg, beat: n } : { level: 'Place', range: rg, beat: bt, type, name: n });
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
