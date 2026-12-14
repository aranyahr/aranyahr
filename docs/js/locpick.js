// AranyaHR — "Posted at": where a person is posted, picked one level at a time from the division's Posting places.
//   1. Division HQ, or a range            (Division HQ ends here)
//   2. the Range Office, or a beat             (Range Office ends here)
//   3. the Beat office, or a place in it
// Each level ends with "＋ Add …", which opens a pop-up (Division › Range › Beat › kind › name) that lists similar names already in the
// division, so the same place is not added twice. Similarity is a plain formula (no AI): generic words left out, common spelling
// variations evened out, then letter pairs and edit distance compared. A search box jumps straight to any range, beat or place.
// Used by the DL / BS / AS / DEO form (cdl/app.js) and the FV form (fv/app.js); each maps the chosen place to its own fields.
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COMMON = ['Protection camp', 'Protection tower', 'Floating camp', 'Forest check post (IFA)', 'Forest rest house', 'Nursery', 'Timber depot', 'Office'];
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  const lc = x => String(x || '').toLowerCase();

  /* ---------------- similar names (a formula, not AI) ---------------- */
  const GENERIC = /\b(camp|camps|beat|range|ranges|tower|watch|protection|forest|check|post|checkpost|office|floating|frh|rest|house|bungalow|nursery|depot|timber|hq|head|quarters?|the|of|at|and|no|nos|squad|sf|wl|wls|point|centre|center|garden|satellite|surface|new|old|central|main)\b/g;
  // the same name written in different ways: aa/a, ee/i, oo/u, ph/f, sh/s, w/v, z/j, y/i, doubled letters, a final "a"
  const even = s => s.replace(/aa/g, 'a').replace(/ee|ii/g, 'i').replace(/oo|ou/g, 'u').replace(/ph/g, 'f').replace(/sh|ss/g, 's').replace(/w/g, 'v')
    .replace(/z/g, 'j').replace(/y/g, 'i').replace(/kh/g, 'k').replace(/gh/g, 'g').replace(/th/g, 't').replace(/dh/g, 'd').replace(/bh/g, 'b')
    .replace(/([a-z])\1+/g, '$1').replace(/([a-z]{3,})a\b/g, '$1');
  function core(s) {
    const t = lc(s).replace(/[^a-z0-9 ]+/g, ' ');
    const c = even(t.replace(GENERIC, ' ')).replace(/\s+/g, ' ').trim();
    return c || even(t).replace(/\s+/g, ' ').trim();
  }
  function lev(a, b) {
    if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
    // edit distance where two neighbouring letters swapped ("Dobnaki" / "Dobanki") counts as one change
    const d = [Array.from({ length: b.length + 1 }, (_, i) => i)];
    for (let i = 1; i <= a.length; i++) {
      d[i] = [i];
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }
  const pairs = s => { const x = s.replace(/ /g, ''), o = []; for (let i = 0; i < x.length - 1; i++) o.push(x.slice(i, i + 2)); return o; };
  function dice(a, b) {
    const A = pairs(a), B = pairs(b); if (!A.length || !B.length) return a === b ? 1 : 0;
    const m = {}; A.forEach(p => m[p] = (m[p] || 0) + 1); let n = 0; B.forEach(p => { if (m[p]) { m[p]--; n++; } });
    return 2 * n / (A.length + B.length);
  }
  /** How alike two names are, 0 to 1 (1: the same once generic words and spelling variations are left aside). */
  function score(a, b) {
    const x = core(a), y = core(b); if (!x || !y) return 0;
    if (x === y) return 1;
    const l = 1 - lev(x.replace(/ /g, ''), y.replace(/ /g, '')) / Math.max(x.replace(/ /g, '').length, y.replace(/ /g, '').length);
    let s = Math.max(l, dice(x, y));
    if (x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x))) s = Math.max(s, 0.86);
    return s;
  }
  /** The names in `list` ([{name, ...}]) most like `name`, best first. */
  const similar = (name, list, min = 0.72) => !core(name) ? [] : list.map(o => Object.assign({ s: score(name, o.name) }, o)).filter(o => o.s >= min).sort((a, b) => b.s - a.s).slice(0, 6);

  /* ---------------- what is where ---------------- */
  function index(L) {
    const rows = L.rows, ranges = rows.filter(r => r.level === 'Range').sort((a, b) => a.range.localeCompare(b.range));
    const beatsOf = rg => rows.filter(r => r.level === 'Beat' && L.inRange(r, rg)).sort((a, b) => a.beat.localeCompare(b.beat));
    const k = x => lc(x).replace(/\bbeat\b/g, '').replace(/[^a-z0-9]/g, '');
    const placesAt = (rg, bt) => rows.filter(r => r.level === 'Place' && (rg ? L.inRange(r, rg) : !r.range) && k(r.beat) === k(rg ? bt : '')).sort((a, b) => a.name.localeCompare(b.name));
    const placesIn = rg => rows.filter(r => r.level === 'Place' && L.inRange(r, rg));
    return { ranges, beatsOf, placesAt, placesIn, k };
  }

  /* ---------------- the picker ---------------- */
  // value: { at: 'hq' | 'rangehq' | 'beatoffice' | 'place' | '', range, beat, name, type }   st: { step, q } (kept by the form between redraws)
  function done(v) { return v.at === 'hq' || (v.range && (v.at === 'rangehq' || (v.at === 'beatoffice' && v.beat) || (v.at === 'place' && v.name))); }
  function stepOf(v, st) { return st.step || (done(v) ? '' : !v.range ? 'range' : !v.beat ? 'beat' : 'place'); }
  const ICON = { hq: '🏢', range: '🌳', rangehq: '🏠', beat: '🧭', beatoffice: '🏠', place: '📍', add: '＋' };

  function html(cfg) {
    const { L, value: v, st, dis } = cfg, X = index(L), step = stepOf(v, st), q = (st.q || '').trim();
    const inList = v.range && L.ranges.some(r => lc(r) === lc(L.canon(v.range)));
    const crumb = (label, to, cur) => `<button type="button" class="lp-crumb ${cur ? 'cur' : ''}" data-lp="goto" data-v="${to}" ${dis}>${esc(label)}</button>`;
    const trail = [crumb(L.division, 'range', step === 'range')]
      .concat(v.at === 'hq' ? [crumb(L.hqName, 'range', false)] : v.range ? [crumb(L.canon(v.range), 'beat', step === 'beat')] : [])
      .concat(v.range && v.at !== 'hq' && (v.beat || step === 'place') ? [crumb(v.beat || '…', 'place', step === 'place')] : [])
      .join('<span class="lp-sep">›</span>');
    const tile = (act, val, title, meta, extra = '', cls = '') => `<button type="button" class="lp-tile ${cls}" data-lp="${act}" data-v="${esc(val)}" ${extra} ${dis}>
      <span class="lp-ic" aria-hidden="true">${ICON[act] || '📍'}</span><span class="lp-tt"><b>${esc(title)}</b>${meta ? `<small>${esc(meta)}</small>` : ''}</span></button>`;
    const addTile = (level, label) => L.canEdit ? `<button type="button" class="lp-tile lp-add" data-lp="add" data-v="${level}" ${dis}><span class="lp-ic" aria-hidden="true">＋</span><span class="lp-tt"><b>${esc(label)}</b><small>opens a form; similar names are shown</small></span></button>` : '';

    let body = '';
    if (q) body = searchHtml(L, X, q, tile);
    else if (step === 'range') body = `<div class="lp-ask">Posted at</div><div class="lp-grid">
        ${tile('hq', '', L.hqName, L.hqName === 'Circle HQ' ? 'Circle office' : 'Division office')}
        ${X.ranges.map(r => { const b = X.beatsOf(r.range).length, p = X.placesIn(r.range).length; return tile('range', r.range, r.range, `${plural(b, 'beat', 'beats')} · ${plural(p, 'place', 'places')}`); }).join('')}
        ${addTile('Range', 'Add a range')}</div>`;
    else if (step === 'beat') {
      const rg = L.canon(v.range), hqPlaces = X.placesAt(rg, '');
      body = `<div class="lp-ask">Posted at <span>· ${esc(rg)}</span></div><div class="lp-grid">
        ${tile('rangehq', '', 'Range Office', L.canon(v.range))}
        ${X.beatsOf(rg).map(b => tile('beat', b.beat, b.beat, plural(X.placesAt(rg, b.beat).length, 'place', 'places'))).join('')}
        ${addTile('Beat', 'Add a beat')}</div>
        ${hqPlaces.length ? `<div class="lp-ask lp-ask2">At the Range Office</div><div class="lp-grid">${hqPlaces.map(p => tile('place', p.name, p.name, p.type, 'data-b=""')).join('')}</div>` : ''}`;
    } else if (step === 'place') {
      const rg = L.canon(v.range);
      body = `<div class="lp-ask">Posted at <span>· ${esc(v.beat)}</span></div><div class="lp-grid">
        ${tile('beatoffice', '', 'Beat office', v.beat)}
        ${X.placesAt(rg, v.beat).map(p => tile('place', p.name, p.name, p.type, `data-b="${esc(v.beat)}"`)).join('')}
        ${addTile('Place', 'Add a place')}</div>`;
    }
    const sum = step ? '' : summary(cfg, v, inList);
    return `<div class="lp ${cfg.missing ? 'lp-miss' : ''}">
      <div class="lp-head"><span class="lp-pin" aria-hidden="true">📍</span><nav class="lp-trail" aria-label="Where">${trail}</nav></div>
      ${sum}
      ${step || q ? `<label class="lp-search"><input type="search" data-lp-q placeholder="Search a range, beat or place in ${esc(L.division)}" value="${esc(st.q || '')}" autocomplete="off" ${dis}></label>` : ''}
      ${body}
      ${v.range && !inList && v.at !== 'hq' ? `<div class="lp-warn">“${esc(v.range)}” is not a range in the Posting places of ${esc(L.division)}. Choose the range it is, or add it.</div>` : ''}</div>`;
  }
  function summary(cfg, v, inList) {
    const L = cfg.L;
    const title = v.at === 'hq' ? L.hqName : v.at === 'rangehq' ? 'Range Office' : v.at === 'beatoffice' ? 'Beat office' : v.name;
    const where = v.at === 'hq' ? L.division : [v.beat, L.canon(v.range)].filter(Boolean).join(', ') + (v.at === 'place' && !v.beat ? ' (Range Office)' : '');
    return `<div class="lp-done"><span class="lp-ok" aria-hidden="true">✓</span><div class="lp-dt"><b>${esc(title)}</b>${v.type ? ` <span class="lp-type">${esc(v.type)}</span>` : ''}
        <small>${esc(where)}</small>${cfg.kind ? `<small class="lp-kind">Place of work: <b>${esc(cfg.kind)}</b></small>` : ''}</div>
      <button type="button" class="btn sm" data-lp="goto" data-v="${v.at === 'hq' ? 'range' : v.at === 'rangehq' ? 'beat' : v.beat ? 'place' : 'beat'}" ${cfg.dis}>Change</button></div>`;
  }
  function searchHtml(L, X, q, tile) {
    const hits = [];
    const push = (act, o, title, meta, extra, text) => { const s = Math.max(lc(text).includes(lc(q)) ? 1 : 0, score(q, text)); if (s >= 0.7) hits.push({ s, h: tile(act, o, title, meta, extra) }); };
    push('hq', '', L.hqName, L.division, '', 'Division HQ Circle HQ ' + L.division);
    X.ranges.forEach(r => push('range', r.range, r.range, 'Range', '', r.range + ' ' + (r.aliases || '')));
    L.rows.filter(r => r.level === 'Beat').forEach(b => push('beat', b.beat, b.beat, 'Beat · ' + b.range, `data-r="${esc(b.range)}"`, b.beat));
    L.rows.filter(r => r.level === 'Place').forEach(p => push('place', p.name, p.name, `${p.type} · ${[p.beat, p.range || L.hqName].filter(Boolean).join(', ')}`, `data-r="${esc(p.range)}" data-b="${esc(p.beat)}"`, p.name));
    hits.sort((a, b) => b.s - a.s);
    return hits.length ? `<div class="lp-ask">Found</div><div class="lp-grid lp-found">${hits.slice(0, 18).map(x => x.h).join('')}</div>`
      : `<p class="lp-none">Nothing like “${esc(q)}” in ${esc(L.division)}. Clear the search and add it where it belongs.</p>`;
  }

  /** Draws the picker in `el` and handles it. cfg: { L, value, st, dis, missing, kind, pick(value), redraw(), mod, circle, division } */
  function mount(el, cfg) {
    el.innerHTML = html(cfg);
    const v = cfg.value, st = cfg.st, L = cfg.L;
    const q = el.querySelector('[data-lp-q]');
    if (q) q.oninput = () => { st.q = q.value; const at = q.selectionStart; cfg.redraw(); const n = el.querySelector('[data-lp-q]'); if (n) { n.focus(); n.setSelectionRange(at, at); } };
    el.querySelectorAll('[data-lp]').forEach(b => b.onclick = () => {
      const a = b.dataset.lp, val = b.dataset.v, fromSearch = !!st.q;
      st.q = '';
      const rg = b.dataset.r != null ? b.dataset.r : L.canon(v.range);
      if (a === 'goto') { st.step = val; cfg.redraw(); return; }
      if (a === 'add') { addDialog(cfg, val); return; }
      st.step = '';
      if (a === 'hq') cfg.pick({ at: 'hq', range: '', beat: '', name: '', type: '' });
      else if (a === 'range') { st.step = 'beat'; cfg.pick({ at: '', range: val, beat: '', name: '', type: '' }); }
      else if (a === 'rangehq') cfg.pick({ at: 'rangehq', range: rg, beat: '', name: '', type: '' });
      else if (a === 'beat') { st.step = 'place'; cfg.pick({ at: '', range: fromSearch ? b.dataset.r : rg, beat: val, name: '', type: '' }); }
      else if (a === 'beatoffice') cfg.pick({ at: 'beatoffice', range: rg, beat: v.beat, name: '', type: '' });
      else if (a === 'place') {
        const p = L.rows.find(r => r.level === 'Place' && r.name === val && (fromSearch ? r.range === b.dataset.r && r.beat === b.dataset.b : L.inRange(r, rg) && X_k(r.beat) === X_k(b.dataset.b || '')));
        if (p && !p.range) cfg.pick({ at: 'hq', range: '', beat: '', name: p.name, type: p.type });
        else cfg.pick({ at: 'place', range: p ? p.range : rg, beat: p ? p.beat : b.dataset.b || '', name: val, type: p ? p.type : '' });
      }
    });
  }
  const X_k = x => lc(x).replace(/\bbeat\b/g, '').replace(/[^a-z0-9]/g, '');

  /* ---------------- "＋ Add": a pop-up with similar names ---------------- */
  function addDialog(cfg, level, name) {
    const L = cfg.L, v = cfg.value, X = index(L);
    const f = { range: L.canon(v.range) || (X.ranges[0] || {}).range || '', beat: level === 'Place' ? v.beat || '' : '', type: 'Protection camp', name: name || '' };
    const old = document.getElementById('lpAdd'); if (old) old.remove();
    const el = document.createElement('div'); el.className = 'scrim on lp-dlg'; el.id = 'lpAdd';
    const what = level === 'Range' ? 'range' : level === 'Beat' ? 'beat' : 'place';
    const types = COMMON.concat(L.types.filter(t => !COMMON.includes(t)));
    const pool = () => level === 'Range' ? X.ranges.map(r => ({ name: r.range, where: 'Range', r })) :
      level === 'Beat' ? L.rows.filter(r => r.level === 'Beat').map(r => ({ name: r.beat, where: 'Beat · ' + r.range, r })) :
      L.rows.filter(r => r.level === 'Place').map(r => ({ name: r.name, where: `${r.type} · ${[r.beat || (r.range ? 'Range Office' : ''), r.range || L.hqName].filter(Boolean).join(', ')}`, r }));
    function draw(focus) {
      const sim = similar(f.name, pool()), exact = sim.some(x => x.s >= 0.99);
      el.innerHTML = `<div class="dialog hr-dl" role="dialog" aria-modal="true" aria-label="Add a ${what}">
        <div class="dhead"><div><h2>Add a ${what}</h2><div class="sub">It goes into the Posting places of ${esc(L.division)} and is chosen for this person.</div></div><button class="x" aria-label="Close">×</button></div>
        <div class="dbody"><form class="form lp-form" novalidate autocomplete="off">
          <div class="lp-path"><span>Division</span><b>${esc(L.division)}</b></div>
          ${level !== 'Range' ? `<label>${L.flat ? 'Range / Office' : 'Range'}<select name="range">${X.ranges.map(r => `<option ${r.range === f.range ? 'selected' : ''}>${esc(r.range)}</option>`).join('')}</select></label>` : ''}
          ${level === 'Place' && L.flat ? `<label>Kind of place<select name="type">${types.map(t => `<option ${t === f.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}
          ${level === 'Place' && !L.flat ? `<label>Beat<select name="beat"><option value="">At the Range Office (no beat)</option>${X.beatsOf(f.range).map(b => `<option ${X_k(b.beat) === X_k(f.beat) ? 'selected' : ''}>${esc(b.beat)}</option>`).join('')}</select></label>
            <label>Kind of place<select name="type">${types.map(t => `<option ${t === f.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}
          <label>Name of the ${what}<input name="name" value="${esc(f.name)}" placeholder="${level === 'Place' ? 'e.g. Rohini Protection Camp' : level === 'Beat' ? 'e.g. Rohini Beat' : 'e.g. Sukna Range'}"></label>
          <div class="lp-sim" aria-live="polite">${f.name.trim() && sim.length ? `<div class="lp-simh">${exact ? '⚠️ This looks already listed' : 'Similar names already in ' + esc(L.division)}: is it one of these?</div>
            ${sim.map((x, i) => `<div class="lp-simrow"><div><b>${esc(x.name)}</b><small>${esc(x.where)}</small></div><span class="lp-pct">${Math.round(x.s * 100)}% alike</span><button type="button" class="btn sm" data-use="${i}">Use this one</button></div>`).join('')}`
            : f.name.trim().length > 2 ? '<div class="lp-simok">✓ Nothing similar in this division.</div>' : ''}</div>
          <div class="lp-btns"><button class="btn primary" type="submit" ${f.name.trim() ? '' : 'disabled'}>${exact ? 'Add anyway, it is a different ' + what : 'Add ' + (f.name.trim() ? '“' + esc(f.name.trim()) + '”' : 'the ' + what)}</button>
            <button class="btn ghost" type="button" data-cancel>Cancel</button></div><div class="hr-err" role="alert"></div></form></div></div>`;
      const fm = el.querySelector('form');
      if (fm.range) fm.range.onchange = () => { f.range = fm.range.value; f.beat = ''; f.name = fm.name.value; draw(); };
      if (fm.beat) fm.beat.onchange = () => { f.beat = fm.beat.value; };
      if (fm.type) fm.type.onchange = () => { f.type = fm.type.value; };
      fm.name.oninput = () => { f.name = fm.name.value; const at = fm.name.selectionStart; draw(true); const n = el.querySelector('[name=name]'); n.focus(); n.setSelectionRange(at, at); };
      el.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { const r = sim[+b.dataset.use].r; close(); useExisting(cfg, level, r); });
      el.querySelector('[data-cancel]').onclick = close;
      fm.onsubmit = async e => {
        e.preventDefault(); const name = f.name.trim(); if (!name) return;
        const btn = fm.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Adding…';
        const row = level === 'Range' ? { level, range: name } : level === 'Beat' ? { level, range: f.range, beat: name } : { level, range: f.range, beat: f.beat, type: f.type, name };
        try {
          const nl = await window.HR_API.addPlace(cfg.mod, cfg.circle, cfg.division, row);
          close(); cfg.L = nl; cfg.st.step = '';
          if (cfg.added) cfg.added(nl);
          useExisting(cfg, level, nl.rows.find(r => r.level === level && (level === 'Range' ? r.range === name : level === 'Beat' ? r.beat === name && r.range === f.range : r.name === name && r.range === f.range)) || row);
          if (cfg.toast) cfg.toast(`Added ${name} to the Posting places of ${L.division}`);
        } catch (err) { el.querySelector('.hr-err').textContent = err.message; btn.disabled = false; btn.textContent = 'Add'; }
      };
      if (!focus) { const n = el.querySelector('[name=name]'); n && n.focus(); }
    }
    const close = () => el.remove();
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('.x')) close(); });
    document.addEventListener('keydown', function esc_(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc_); } });
    document.body.appendChild(el); draw();
  }
  function useExisting(cfg, level, r) {
    cfg.st.q = '';
    if (level === 'Range') { cfg.st.step = 'beat'; cfg.pick({ at: '', range: r.range, beat: '', name: '', type: '' }); }
    else if (level === 'Beat') { cfg.st.step = 'place'; cfg.pick({ at: '', range: r.range, beat: r.beat, name: '', type: '' }); }
    else if (!r.range) { cfg.st.step = ''; cfg.pick({ at: 'hq', range: '', beat: '', name: r.name, type: r.type }); }
    else { cfg.st.step = ''; cfg.pick({ at: 'place', range: r.range, beat: r.beat, name: r.name, type: r.type }); }
  }

  /* ================= compact variants (same value, same "＋ Add" pop-up, same similar-name check) ================= */
  const TITLE = (v, L) => v.at === 'hq' ? (v.name || L.hqName) : v.at === 'rangehq' ? (L.isOffice && L.isOffice(v.range) ? L.canon(v.range) : 'Range Office') : v.at === 'beatoffice' ? 'Beat office' : v.name;
  const pickFns = (cfg) => {
    const L = cfg.L, v = cfg.value, rg = () => L.canon(v.range);
    return {
      hq: () => cfg.pick({ at: 'hq', range: '', beat: '', name: '', type: '' }),
      range: r => cfg.pick({ at: '', range: r, beat: '', name: '', type: '' }),
      rangehq: () => cfg.pick({ at: 'rangehq', range: rg(), beat: '', name: '', type: '' }),
      beat: (b, r) => cfg.pick({ at: '', range: r || rg(), beat: b, name: '', type: '' }),
      beatoffice: () => cfg.pick({ at: 'beatoffice', range: rg(), beat: v.beat, name: '', type: '' }),
      place: p => p.range ? cfg.pick({ at: 'place', range: p.range, beat: p.beat, name: p.name, type: p.type }) : cfg.pick({ at: 'hq', range: '', beat: '', name: p.name, type: p.type }),
    };
  };
  const doneLine = cfg => {
    const v = cfg.value; if (!done(v)) return '';
    const off = cfg.L.isOffice && cfg.L.isOffice(v.range);
    const where = v.at === 'hq' ? cfg.L.division : off ? (v.at === 'rangehq' ? cfg.L.division : cfg.L.canon(v.range)) : [v.beat || (v.at === 'place' && !cfg.L.flat ? 'Range Office' : ''), cfg.L.canon(v.range)].filter(Boolean).join(', ');
    return `<div class="lpc-done"><span class="lp-ok" aria-hidden="true">✓</span><b>${esc(TITLE(v, cfg.L))}</b>${v.type ? `<span class="lp-type">${esc(v.type)}</span>` : ''}<span class="lpc-where">${esc(where)}</span>${cfg.kind ? `<span class="lpc-kind">Place of work: <b>${esc(cfg.kind)}</b></span>` : ''}</div>`;
  };

  /* ---- A · Dropdowns: Posted at → Beat → Place, in one line ---- */
  function mountSelects(el, cfg) {
    const L = cfg.L, v = cfg.value, X = index(L), P = pickFns(cfg), rg = L.canon(v.range), dis = cfg.dis || '';
    const add = (lv, label) => L.canEdit ? `<option value="__add">＋ ${label}…</option>` : '';
    const s1 = v.at === 'hq' ? '__hq' : v.range ? 'r:' + rg : '';
    const s2 = v.at === 'rangehq' ? '__rhq' : v.beat ? 'b:' + v.beat : v.at === 'place' && !v.beat ? 'p:' + v.name : '';
    const places = v.beat ? X.placesAt(rg, v.beat) : [], hqp = v.range ? X.placesAt(rg, '') : [];
    const s3 = v.at === 'beatoffice' ? '__bo' : v.at === 'place' && v.beat ? 'p:' + v.name : '';
    // a value the list does not have (an older spelling) is still shown, so the person's posting never looks blank
    const own = (have, val, pre) => val && !have ? `<option value="${pre}${esc(val)}" selected>${esc(val)} — as written now</option>` : '';
    const rangeOwn = v.at !== 'hq' && v.range && !X.ranges.some(r => lc(r.range) === lc(rg)) ? own(false, v.range, 'r:') : '';
    const beatOwn = v.beat && !X.beatsOf(rg).some(b => X_k(b.beat) === X_k(v.beat)) ? own(false, v.beat, 'b:') : '';
    const placeOwn = v.at === 'place' && v.name && !(v.beat ? places : hqp).some(p => lc(p.name) === lc(v.name)) ? own(false, v.name, 'p:') : '';
    if (L.flat) { mountFlat(el, cfg, X, P, rg, dis, add, own, s1, s2, hqp, rangeOwn, placeOwn); return; }
    el.innerHTML = `<div class="lpc lpa ${cfg.missing ? 'lp-miss' : ''}">
      <div class="lpa-row">
        <label><span>Posted at</span><select data-a="1" ${dis}><option value="">— Choose —</option><option value="__hq" ${s1 === '__hq' ? 'selected' : ''}>🏢 ${esc(L.hqName)}</option>
          <optgroup label="Ranges">${X.ranges.map(r => `<option value="r:${esc(r.range)}" ${s1 === 'r:' + r.range ? 'selected' : ''}>${esc(r.range)}</option>`).join('')}${rangeOwn}</optgroup>${add('Range', 'Add a range')}</select></label>
        ${v.range && v.at !== 'hq' ? `<label><span>Beat</span><select data-a="2" ${dis}><option value="">— Choose —</option><option value="__rhq" ${s2 === '__rhq' ? 'selected' : ''}>🏠 Range Office</option>
          ${hqp.length ? `<optgroup label="At the Range Office">${hqp.map(p => `<option value="p:${esc(p.name)}" ${s2 === 'p:' + p.name ? 'selected' : ''}>${esc(p.name)} — ${esc(p.type)}</option>`).join('')}</optgroup>` : ''}
          <optgroup label="Beats">${X.beatsOf(rg).map(b => `<option value="b:${esc(b.beat)}" ${X_k(s2) === X_k('b:' + b.beat) ? 'selected' : ''}>${esc(b.beat)}</option>`).join('')}${beatOwn}</optgroup>${v.beat ? '' : placeOwn}${add('Beat', 'Add a beat')}</select></label>` : ''}
        ${v.beat ? `<label><span>Place</span><select data-a="3" ${dis}><option value="">— Choose —</option><option value="__bo" ${s3 === '__bo' ? 'selected' : ''}>🏠 Beat office</option>
          ${places.map(p => `<option value="p:${esc(p.name)}" ${s3 === 'p:' + p.name ? 'selected' : ''}>${esc(p.name)} — ${esc(p.type)}</option>`).join('')}${placeOwn}${add('Place', 'Add a place')}</select></label>` : ''}
      </div>${doneLine(cfg)}</div>`;
    el.querySelectorAll('select[data-a]').forEach(sel => sel.onchange = () => {
      const x = sel.value, n = sel.dataset.a; if (!x) return;
      if (x === '__add') { addDialog(cfg, n === '1' ? 'Range' : n === '2' ? 'Beat' : 'Place'); sel.value = ''; return; }
      if (x === '__hq') P.hq(); else if (x === '__rhq') P.rangehq(); else if (x === '__bo') P.beatoffice();
      else if (x.startsWith('r:')) P.range(x.slice(2)); else if (x.startsWith('b:')) P.beat(x.slice(2));
      else if (x.startsWith('p:')) P.place((n === '2' ? hqp : places).find(p => p.name === x.slice(2)) || { range: rg, beat: v.beat, name: x.slice(2), type: v.type });
    });
  }

  /* A division of offices and ranges with no Division HQ and no beats (APM / GDD): Posted at (an office or a range) → Place */
  function mountFlat(el, cfg, X, P, rg, dis, add, own, s1, s2, hqp, rangeOwn, placeOwn) {
    const L = cfg.L, v = cfg.value, off = L.isOffice(v.range);
    const offices = X.ranges.filter(r => L.isOffice(r.range)), ranges = X.ranges.filter(r => !L.isOffice(r.range));
    const opt = r => `<option value="r:${esc(r.range)}" ${s1 === 'r:' + r.range ? 'selected' : ''}>${esc(r.range)}</option>`;
    el.innerHTML = `<div class="lpc lpa ${cfg.missing ? 'lp-miss' : ''}">
      <div class="lpa-row">
        <label><span>Posted at</span><select data-a="1" ${dis}><option value="">— Choose —</option>
          ${offices.length ? `<optgroup label="Offices">${offices.map(opt).join('')}</optgroup>` : ''}
          ${ranges.length ? `<optgroup label="Ranges">${ranges.map(opt).join('')}</optgroup>` : ''}${rangeOwn}</select></label>
        ${v.range && v.at !== 'hq' ? `<label><span>Place</span><select data-a="2" ${dis}><option value="">— Choose —</option>
          <option value="__rhq" ${s2 === '__rhq' ? 'selected' : ''}>🏢 ${off ? esc(L.canon(v.range)) + ' (the office itself)' : 'Range Office'}</option>
          ${hqp.map(p => `<option value="p:${esc(p.name)}" ${s2 === 'p:' + p.name ? 'selected' : ''}>${esc(p.name)} — ${esc(p.type)}</option>`).join('')}${placeOwn}${add('Place', 'Add a place')}</select></label>` : ''}
      </div>${doneLine(cfg)}</div>`;
    el.querySelectorAll('select[data-a]').forEach(sel => sel.onchange = () => {
      const x = sel.value; if (!x) return;
      if (x === '__add') { addDialog(cfg, 'Place'); sel.value = ''; return; }
      if (x === '__rhq') P.rangehq();
      else if (x.startsWith('r:')) { const r = x.slice(2); cfg.pick({ at: 'rangehq', range: r, beat: '', name: '', type: '' }); }   // an office or range: its own office first
      else if (x.startsWith('p:')) P.place(hqp.find(p => p.name === x.slice(2)) || { range: rg, beat: '', name: x.slice(2), type: v.type });
    });
  }

  /* ---- B · Type-ahead: one field; each level becomes a chip ---- */
  function mountTypeahead(el, cfg) {
    const L = cfg.L, v = cfg.value, st = cfg.st, X = index(L), P = pickFns(cfg), rg = L.canon(v.range), dis = cfg.dis || '';
    const level = done(v) && !st.reopen ? '' : v.at !== 'hq' && v.range && v.beat ? 'place' : v.at !== 'hq' && v.range ? 'beat' : 'range';
    const chips = [];
    if (v.at === 'hq') chips.push(['range', '🏢 ' + L.hqName]);
    else if (v.range) chips.push(['range', '🌳 ' + rg]);
    if (v.at === 'rangehq') chips.push(['beat', '🏠 Range Office']);
    else if (v.beat) chips.push(['beat', '🧭 ' + v.beat]);
    if (v.at === 'beatoffice') chips.push(['place', '🏠 Beat office']);
    else if (v.at === 'place' || (v.at === 'hq' && v.name)) chips.push(['place', '📍 ' + v.name]);
    const ph = { range: 'Type a range, or “' + L.hqName + '”…', beat: 'Type a beat, or “Range Office”…', place: 'Type a place, or “Beat office”…' }[level] || '';
    el.innerHTML = `<div class="lpc lpb ${cfg.missing ? 'lp-miss' : ''}"><div class="lpb-field" data-b="field">
        ${chips.map(([lv, t]) => `<span class="lpb-chip"><span>${esc(t)}</span><button type="button" data-chip="${lv}" aria-label="Change" ${dis}>×</button></span>`).join('')}
        ${level ? `<input data-b="q" placeholder="${ph}" value="${esc(st.q || '')}" autocomplete="off" ${dis}>` : `<button type="button" class="lpb-edit" data-b="reopen" ${dis}>Change</button>`}</div>
      <div class="lpb-menu" hidden></div>${level ? '' : doneLine(cfg)}</div>`;
    const menu = el.querySelector('.lpb-menu'), inp = el.querySelector('[data-b=q]');
    let items = [], at = 0;
    function options(q) {
      const here = level === 'range' ? [{ t: '🏢 ' + L.hqName, go: P.hq, k: 'Division HQ Circle HQ' }].concat(X.ranges.map(r => ({ t: '🌳 ' + r.range, sub: plural(X.beatsOf(r.range).length, 'beat', 'beats'), go: () => P.range(r.range), k: r.range + ' ' + (r.aliases || '') })))
        : level === 'beat' ? [{ t: '🏠 Range Office', sub: rg, go: P.rangehq, k: 'Range Office' }].concat(X.placesAt(rg, '').map(p => ({ t: '📍 ' + p.name, sub: p.type + ' · at the Range Office', go: () => P.place(p), k: p.name })), X.beatsOf(rg).map(b => ({ t: '🧭 ' + b.beat, sub: plural(X.placesAt(rg, b.beat).length, 'place', 'places'), go: () => P.beat(b.beat), k: b.beat })))
        : [{ t: '🏠 Beat office', sub: v.beat, go: P.beatoffice, k: 'Beat office' }].concat(X.placesAt(rg, v.beat).map(p => ({ t: '📍 ' + p.name, sub: p.type, go: () => P.place(p), k: p.name })));
      const rank = o => !q ? 1 : Math.max(lc(o.k).includes(lc(q)) ? 1 : 0, score(q, o.k));
      let list = here.map(o => Object.assign({ r: rank(o) }, o)).filter(o => o.r >= 0.6).sort((a, b) => b.r - a.r || 0);
      // the same text anywhere else in the division (jumps straight there)
      let far = [];
      if (q && q.length > 1) far = L.rows.filter(r => r.level === 'Place' && !(L.inRange(r, rg) && X_k(r.beat) === X_k(v.beat)) && Math.max(lc(r.name).includes(lc(q)) ? 1 : 0, score(q, r.name)) >= 0.75)
        .slice(0, 5).map(p => ({ t: '📍 ' + p.name, sub: `${p.type} · ${[p.beat, p.range || L.hqName].filter(Boolean).join(', ')}`, go: () => P.place(p), far: 1 }));
      const lvName = level === 'range' ? 'range' : level === 'beat' ? 'beat' : 'place';
      const addIt = L.canEdit ? [{ t: `＋ Add ${q ? '“' + q + '” as a new ' + lvName : 'a new ' + lvName}`, go: () => addDialog(cfg, lvName === 'range' ? 'Range' : lvName === 'beat' ? 'Beat' : 'Place', q), add: 1 }] : [];
      return list.concat(far, addIt);
    }
    function show() {
      items = options((inp && inp.value || '').trim()); at = Math.min(at, items.length - 1);
      let lastFar = false;
      menu.innerHTML = items.map((o, i) => { const h = o.far && !lastFar ? '<div class="lpb-group">Places that match, anywhere in ' + esc(L.division) + '</div>' : ''; lastFar = !!o.far;
        return h + `<button type="button" class="lpb-opt ${i === at ? 'on' : ''} ${o.add ? 'add' : ''}" data-i="${i}"><b>${esc(o.t)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`; }).join('');
      menu.hidden = false;
      menu.querySelectorAll('[data-i]').forEach(b => b.onmousedown = e => { e.preventDefault(); choose(+b.dataset.i); });
    }
    function choose(i) { const o = items[i]; if (!o) return; st.q = ''; st.reopen = !o.add && false; menu.hidden = true; o.go(); setTimeout(() => { const n = el.querySelector('[data-b=q]'); if (n) { n.focus(); } }, 0); }
    if (inp) {
      inp.onfocus = () => show();
      inp.oninput = () => { st.q = inp.value; at = 0; show(); };
      inp.onblur = () => setTimeout(() => { menu.hidden = true; }, 120);
      inp.onkeydown = e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); at = Math.min(items.length - 1, at + 1); show(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, at - 1); show(); }
        else if (e.key === 'Enter') { e.preventDefault(); choose(at); }
        else if (e.key === 'Backspace' && !inp.value && chips.length) { el.querySelector(`[data-chip="${chips[chips.length - 1][0]}"]`).click(); }
      };
      if (st.focus) { st.focus = false; inp.focus(); }
    }
    el.querySelectorAll('[data-chip]').forEach(b => b.onclick = () => {
      const lv = b.dataset.chip; st.reopen = true; st.focus = true;
      if (lv === 'range') cfg.pick({ at: '', range: '', beat: '', name: '', type: '' });
      else if (lv === 'beat') cfg.pick({ at: '', range: v.range, beat: '', name: '', type: '' });
      else cfg.pick({ at: '', range: v.range, beat: v.beat, name: '', type: '' });
    });
    const re = el.querySelector('[data-b=reopen]'); if (re) re.onclick = () => { st.reopen = true; st.focus = true; cfg.pick({ at: '', range: v.at === 'hq' ? '' : v.range, beat: v.at === 'place' || v.at === 'beatoffice' ? v.beat : '', name: '', type: '' }); };
  }

  /* ---- C · Columns: Range | Beat | Place side by side ---- */
  function mountColumns(el, cfg) {
    const L = cfg.L, v = cfg.value, st = cfg.st, X = index(L), P = pickFns(cfg), rg = L.canon(v.range), dis = cfg.dis || '', q = (st.q || '').trim();
    const hit = t => !q || lc(t).includes(lc(q)) || score(q, t) >= 0.72;
    const item = (on, ic, t, sub, attrs) => `<button type="button" class="lpcl-it ${on ? 'on' : ''}" ${attrs} ${dis}><span aria-hidden="true">${ic}</span><span><b>${esc(t)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>`;
    const addBtn = (lv, t) => L.canEdit ? `<button type="button" class="lpcl-add" data-add="${lv}" ${dis}>＋ ${t}</button>` : '';
    const col1 = [item(v.at === 'hq' && !v.name, '🏢', L.hqName, '', 'data-c="hq"')].concat(X.ranges.filter(r => hit(r.range) || L.rows.some(x => x.range === r.range && hit(x.beat || x.name || ''))).map(r =>
      item(v.range && lc(rg) === lc(r.range), '🌳', r.range, plural(X.beatsOf(r.range).length, 'beat', 'beats'), `data-c="range" data-v="${esc(r.range)}"`))).join('') + addBtn('Range', 'Add a range');
    const col2 = v.range && v.at !== 'hq' ? [item(v.at === 'rangehq', '🏠', 'Range Office', '', 'data-c="rangehq"')]
      .concat(X.placesAt(rg, '').filter(p => hit(p.name)).map(p => item(v.at === 'place' && !v.beat && v.name === p.name, '📍', p.name, p.type + ' · Range Office', `data-c="hqplace" data-v="${esc(p.name)}"`)),
        X.beatsOf(rg).filter(b => hit(b.beat) || X.placesAt(rg, b.beat).some(p => hit(p.name))).map(b => item(X_k(v.beat) === X_k(b.beat) && !!v.beat, '🧭', b.beat, plural(X.placesAt(rg, b.beat).length, 'place', 'places'), `data-c="beat" data-v="${esc(b.beat)}"`))).join('') + addBtn('Beat', 'Add a beat')
      : '<p class="lpcl-hint">Choose a range</p>';
    const col3 = v.beat ? [item(v.at === 'beatoffice', '🏠', 'Beat office', '', 'data-c="beatoffice"')]
      .concat(X.placesAt(rg, v.beat).filter(p => hit(p.name)).map(p => item(v.at === 'place' && v.name === p.name, '📍', p.name, p.type, `data-c="place" data-v="${esc(p.name)}"`))).join('') + addBtn('Place', 'Add a place')
      : `<p class="lpcl-hint">${v.range && v.at !== 'hq' ? 'Choose a beat' : ''}</p>`;
    el.innerHTML = `<div class="lpc lpcl ${cfg.missing ? 'lp-miss' : ''}">
      <input class="lpcl-q" data-q placeholder="Filter ranges, beats and places in ${esc(L.division)}" value="${esc(st.q || '')}" autocomplete="off" ${dis}>
      <div class="lpcl-cols"><div class="lpcl-col"><div class="lpcl-h">Range</div><div class="lpcl-list">${col1}</div></div>
        <div class="lpcl-col"><div class="lpcl-h">Beat</div><div class="lpcl-list">${col2}</div></div>
        <div class="lpcl-col"><div class="lpcl-h">Place</div><div class="lpcl-list">${col3}</div></div></div>${doneLine(cfg)}</div>`;
    const qi = el.querySelector('[data-q]');
    qi.oninput = () => { st.q = qi.value; const a = qi.selectionStart; cfg.redraw(); const n = el.querySelector('[data-q]'); n.focus(); n.setSelectionRange(a, a); };
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
      const c = b.dataset.c, x = b.dataset.v;
      if (c === 'hq') P.hq(); else if (c === 'range') P.range(x); else if (c === 'rangehq') P.rangehq(); else if (c === 'beat') P.beat(x); else if (c === 'beatoffice') P.beatoffice();
      else P.place(L.rows.find(r => r.level === 'Place' && r.name === x && L.inRange(r, rg) && X_k(r.beat) === X_k(c === 'hqplace' ? '' : v.beat)));
    });
    el.querySelectorAll('[data-add]').forEach(b => b.onclick = () => addDialog(cfg, b.dataset.add, q));
    // keep the chosen item in view in each column
    el.querySelectorAll('.lpcl-list').forEach(l => { const o = l.querySelector('.on'); if (o) l.scrollTop = Math.max(0, o.offsetTop - l.offsetTop - 30); });
  }

  window.HR_LOCPICK = { mount, mountSelects, mountTypeahead, mountColumns, similar, score, done };
})();
