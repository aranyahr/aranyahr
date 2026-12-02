// AranyaHR — Explorer: who is posted where. It opens on the table (#/explore, #/explore/~beats/<circle>/<division>);
// the drill-down is #/explore/~wb (West Bengal) and #/explore/<circle>/<division>/<range>/<beat>.
// West Bengal and circles come from the overview (already cached); a division is one "explore" call, kept in memory and fetched ahead
// when the pointer rests on it. Every level is counted in the browser, so going up and down is instant.
(function () {
  const API = window.HR_API, S = () => window.HR_SHELL, $ = (s, el = document) => el.querySelector(s);
  const esc = s => S().esc(s), enc = encodeURIComponent;
  // the same cadre colours as the dashboard
  const CAD = [['FR', 'FR', '#2a78d6'], ['DFR', 'DR/Fr', '#eb6834'], ['FG', 'FG/HFG', '#1baf7a'], ['FV', 'FV', '#eda100'], ['CDL', 'DL/CDL', '#12869a'], ['CDLA', 'DL/CDL (Agency)', '#6cc3cf'],
    ['BS', 'Ban Sahayak', '#008300'], ['AS', 'Aranya Sathi', '#6250d6'], ['DEO', 'DEO', '#e34948']];
  const LONG = { FR: 'Forest Rangers', DFR: 'Deputy Rangers / Foresters', FG: 'Forest Guards & HFG', FV: 'Forest Volunteers', CDL: 'DL / CDL', CDLA: 'DL / CDL (Agency)', BS: 'Ban Sahayaks', AS: 'Aranya Sathis', DEO: 'DEOs' };
  const E = { ov: null, divs: {}, loading: {}, path: [], pick: '', q: '', dir: 0 };
  const nf = n => n.toLocaleString('en-IN');
  const zero = () => CAD.reduce((o, [k]) => (o[k] = 0, o), {});
  const sum = c => CAD.reduce((a, [k]) => a + (c[k] || 0), 0);
  const shown = c => E.pick ? c[E.pick] || 0 : sum(c);
  const HQ = 'Div HQ', NONE = '—';

  async function render(app, parts) {
    const u = API.user;
    E.app = app;
    if (parts[0] === '~beats') return renderBeats(app, parts.slice(1));
    if (!parts.length) return renderBeats(app, !u.isAdmin && u.level === 'Circle' ? [u.circle] : []);   // the table is the Explorer's first view
    if (parts[0] === '~wb') parts = [];
    if (!parts.length && u.level === 'Division' && !u.isAdmin) { location.replace('#/explore/' + enc(u.circle) + '/' + enc(u.division)); return; }
    const dir = parts.length - E.path.length; E.dir = dir > 0 ? 1 : dir < 0 ? -1 : 0;
    E.path = parts; E.q = '';
    if (!E.ov && (u.isAdmin || u.level !== 'Division')) {
      const seq = S().now(), circ = !u.isAdmin && u.level === 'Circle' ? u.circle : '';
      E.ov = await S().guard(() => window.HR_LOADING.run(app, { title: 'Opening the Explorer…', sub: circ ? circ + ' circle, all cadres' : 'West Bengal, all cadres', key: circ ? 'C:' + circ : 'WB' },
        API.call('overview'), o => window.HR_LOADING.fromOverview(o, circ))); if (S().left(seq)) return;
    }
    if (parts[1] && !E.divs[parts[1]]) {
      const seq = S().now();
      await S().guard(() => window.HR_LOADING.run(app, { title: `Opening ${parts[1]}…`, sub: 'Ranges, beats, places and everyone posted', key: 'D:' + parts[1] },
        loadDiv(parts[0], parts[1]), D => { const t = { circles: 1, divisions: 1, ranges: D.ranges.length, beats: D.ranges.reduce((a, r) => a + r.beats.length, 0) };
          CAD.forEach(([c]) => t[c] = D.people.filter(p => p[0] === c).length); return t; })); if (S().left(seq)) return;
    }
    draw();
  }
  function loadDiv(circle, division) {
    if (E.divs[division]) return Promise.resolve(E.divs[division]);
    return E.loading[division] || (E.loading[division] = API.call('explore', { circle, division }).then(d => (E.divs[division] = d))
      .catch(e => { delete E.loading[division]; S().toast(e.message, true); throw e; }));
  }

  /* ---------------- what is at each level: [{key, label, sub, c: counts, go}] ---------------- */
  function level() {
    const [ci, dv, rg, bt, pl] = E.path;
    if (!ci) {   // West Bengal: the circles
      const by = {};
      (E.ov.rows || []).forEach(r => { const x = by[r.circle] = by[r.circle] || { c: zero(), n: 0 }; x.n++; CAD.forEach(([k]) => x.c[k] += r.c[k] ? r.c[k].total : 0); });
      return { title: 'West Bengal', kind: 'circle', rows: Object.keys(by).map(k => ({ key: k, label: k, sub: plural(by[k].n, 'division', 'divisions'), c: by[k].c, go: [k] })) };
    }
    if (!dv) {   // a circle: its divisions
      const rows = (E.ov.rows || []).filter(r => r.circle === ci).map(r => {
        const c = zero(); CAD.forEach(([k]) => c[k] = r.c[k] ? r.c[k].total : 0);
        return { key: r.division, label: r.division, sub: r.users ? '' : 'no division user yet', c, go: [ci, r.division], prefetch: [ci, r.division] };
      });
      return { title: ci, kind: 'division', rows };
    }
    const D = E.divs[dv], P = D.people;
    if (!rg) {   // a division: Division HQ and its ranges (the empty ones too)
      const by = {}; P.forEach(p => { const x = by[p[3]] = by[p[3]] || zero(); x[p[0]]++; });
      const rows = [{ key: HQ, label: 'Division HQ', sub: 'offices of the division', c: by[HQ] || zero(), go: [ci, dv, HQ], hq: 1 }]
        .concat(D.ranges.map(r => ({ key: r.name, label: r.name, sub: plural(r.beats.length, 'beat', 'beats'), c: by[r.name] || zero(), go: [ci, dv, r.name] })))
        .concat(Object.keys(by).filter(k => k !== HQ && !D.ranges.some(r => r.name === k)).map(k => ({ key: k, label: k, sub: 'range not matched, as written', c: by[k], go: [ci, dv, k], odd: 1 })));
      return { title: dv, kind: 'range', rows, people: P };
    }
    const inR = P.filter(p => p[3] === rg), R = D.ranges.find(r => r.name === rg);
    if (!bt) {   // a range: its Range Office and beats
      const by = {}; inR.forEach(p => { const k = p[4] || NONE; const x = by[k] = by[k] || zero(); x[p[0]]++; });
      const beats = R ? R.beats : [];
      const rows = (rg === HQ ? [] : [{ key: NONE, label: 'Range Office', sub: 'no beat given', c: by[NONE] || zero(), go: [ci, dv, rg, NONE], hq: 1 }])
        .concat(beats.map(b => ({ key: b, label: b, sub: '', c: by[b] || zero(), go: [ci, dv, rg, b] })))
        .concat(Object.keys(by).filter(k => k !== NONE && !beats.includes(k)).map(k => ({ key: k, label: k, sub: 'beat not in Posting places, as written', c: by[k], go: [ci, dv, rg, k], odd: 1 })));
      return { title: rg === HQ ? 'Division HQ' : rg, kind: rg === HQ ? 'people' : 'beat', rows: rg === HQ ? [] : rows, people: inR };
    }
    const inB = inR.filter(p => (p[4] || NONE) === bt), here = bt === NONE ? 'Range Office' : 'Beat office';
    if (!pl) {   // a beat: the beat office and each place in it (towers, camps …), then everyone
      const by = {}; inB.forEach(p => { const k = p[5] || NONE; const x = by[k] = by[k] || zero(); x[p[0]]++; });
      const spots = Object.keys(by).filter(k => k !== NONE);
      const rows = spots.length ? [{ key: NONE, label: here, sub: 'no place given', c: by[NONE] || zero(), go: [ci, dv, rg, bt, NONE], hq: 1 }]
        .concat(spots.map(k => ({ key: k, label: k, sub: '', c: by[k], go: [ci, dv, rg, bt, k] }))) : [];
      return { title: bt === NONE ? 'Range Office' : bt, kind: 'place', rows, people: inB };
    }
    return { title: pl === NONE ? here : pl, kind: 'people', rows: [], people: inB.filter(p => (p[5] || NONE) === pl) };
  }
  const drillHref = p => p.length ? '#/explore' + p.map(x => '/' + enc(x)).join('') : '#/explore/~wb';
  const tableHref = p => '#/explore/~beats' + p.slice(0, 2).map(x => '/' + enc(x)).join('');
  const switcher = (on, p) => `<div class="exb-seg ex-switch" role="group" aria-label="View"><a href="${tableHref(p)}" class="${on === 'table' ? 'on' : ''}">Table</a><a href="${drillHref(p.slice(0, 2))}" class="${on === 'drill' ? 'on' : ''}">Drill-down</a></div>`;
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);

  /* ---------------- drawing ---------------- */
  function draw() {
    const L = level(), app = E.app, u = API.user;
    const total = zero(); (L.people ? L.people.forEach(p => total[p[0]]++) : L.rows.forEach(r => CAD.forEach(([k]) => total[k] += r.c[k])));
    const q = E.q.trim().toLowerCase();
    let rows = L.rows.filter(r => !q || r.label.toLowerCase().includes(q));
    rows = rows.slice().sort((a, b) => (b.hq ? 1 : 0) - (a.hq ? 1 : 0) || (a.odd ? 1 : 0) - (b.odd ? 1 : 0) || shown(b.c) - shown(a.c) || a.label.localeCompare(b.label));
    const max = Math.max(1, ...rows.map(r => shown(r.c)));
    const crumbs = [['West Bengal', []]].concat(E.path.map((p, i) => [p === HQ ? 'Division HQ' : p === NONE ? (i === 3 ? 'Range Office' : 'Beat office') : p, E.path.slice(0, i + 1)]))
      .filter((c, i) => i > 0 || u.isAdmin || u.level !== 'Division').filter((c, i, a) => !(u.level === 'Division' && !u.isAdmin && c[1].length === 1));
    const ppl = L.kind === 'people' || L.kind === 'place' || (q && L.people) ? peopleHtml(L.people, q) : '';
    app.innerHTML = `<div class="ex ${E.dir > 0 ? 'ex-in' : E.dir < 0 ? 'ex-out' : ''}">
      <div class="ex-top">${switcher('drill', E.path)}</div>
      ${crumbs.length < 2 ? '' : `<nav class="ex-trail" aria-label="Where">${crumbs.map(([t, p], i) => i === crumbs.length - 1 ? `<b>${esc(t)}</b>` : `<a href="${drillHref(p)}">${esc(t)}</a><span>›</span>`).join('')}</nav>`}
      <header class="ex-head"><div><div class="ex-kicker">${['State', 'Circle', 'Division', E.path[2] === HQ ? esc(E.path[1]) : 'Range', E.path[3] === NONE ? esc(E.path[2]) : 'Beat · ' + esc(E.path[2]), 'Place · ' + esc(E.path[3] === NONE ? 'Range Office' : E.path[3])][E.path.length]}</div>
        <h1>${esc(L.title)}</h1></div>
        <div class="ex-total"><b>${nf(shown(total))}</b><span>${E.pick ? esc(LONG[E.pick]) : 'staff posted'}</span></div></header>
      <div class="ex-mix" role="group" aria-label="Cadres">${CAD.map(([k, l, col]) => `<button class="ex-cad ${E.pick === k ? 'on' : ''} ${total[k] ? '' : 'nil'}" data-pick="${k}" style="--c:${col}" title="${esc(LONG[k])}">
          <i></i><span>${esc(l)}</span><b>${nf(total[k])}</b></button>`).join('')}
        ${E.pick ? '<button class="ex-cad ex-all" data-pick="">Show all</button>' : ''}</div>
      ${sum(total) ? `<div class="ex-share">${CAD.filter(([k]) => total[k]).map(([k, l, col]) => `<i style="flex:${total[k]};background:${col};opacity:${!E.pick || E.pick === k ? 1 : .18}" title="${esc(l)}: ${total[k]}"></i>`).join('')}</div>` : ''}
      ${L.rows.length ? `<div class="ex-tools"><label class="ex-q"><input id="exq" type="search" placeholder="Find a ${L.kind}${L.people ? ' or a person' : ''}" value="${esc(E.q)}" autocomplete="off"></label>
        <span class="faint">${plural(rows.length, /people|place/.test(L.kind) ? 'place' : L.kind, /people|place/.test(L.kind) ? 'places' : L.kind === 'beat' ? 'beats' : L.kind === 'range' ? 'ranges' : L.kind + 's')} · sorted by ${E.pick ? esc(LONG[E.pick]) : 'staff'}</span></div>
      <div class="ex-rows">${rows.map((r, i) => rowHtml(r, max, i)).join('') || '<p class="faint ex-none">Nothing matches.</p>'}</div>` : ''}
      ${ppl}
      <a class="ex-more" href="#/explore/~beats${E.path.slice(0, 2).map(x => '/' + enc(x)).join('')}"><span><b>All beats${E.path[1] ? ' of ' + esc(E.path[1]) : E.path[0] ? ' of ' + esc(E.path[0]) + ' circle' : ''}</b><small>every beat as a row, the cadres as columns</small></span><i>›</i></a>
      <p class="ex-help faint">Click a row to go in · <kbd>Esc</kbd> goes back up · the cadre buttons show one cadre everywhere</p></div>`;
    wire(L);
  }
  function rowHtml(r, max, i) {
    const n = shown(r.c), all = sum(r.c);
    return `<a class="ex-row ${n ? '' : 'empty'} ${r.odd ? 'odd' : ''}" href="#/explore${r.go.map(x => '/' + enc(x)).join('')}" ${r.prefetch ? `data-pre="${esc(r.prefetch.join('|'))}"` : ''} style="--i:${Math.min(i, 20)}">
      <span class="ex-name"><b>${esc(r.label)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>
      <span class="ex-bar"><span class="ex-fill" style="width:${n / max * 100}%">${CAD.filter(([k]) => r.c[k] && (!E.pick || E.pick === k)).map(([k, l, col]) => `<i style="flex:${r.c[k]};background:${col}" title="${esc(l)}: ${r.c[k]}"></i>`).join('')}</span></span>
      <span class="ex-n"><b>${nf(n)}</b>${E.pick && all !== n ? `<small>of ${nf(all)}</small>` : ''}</span>
      <span class="ex-mini">${CAD.filter(([k]) => r.c[k]).map(([k, l, col]) => `<em style="--c:${col}" class="${E.pick && E.pick !== k ? 'dim' : ''}">${esc(l)} ${r.c[k]}</em>`).join('')}</span>
      <span class="ex-go" aria-hidden="true">›</span></a>`;
  }
  function peopleHtml(list, q) {
    const ps = list.filter(p => (!E.pick || p[0] === E.pick) && (!q || [p[1], p[2], p[4], p[5]].join(' ').toLowerCase().includes(q)));
    if (!ps.length) return `<p class="faint ex-none">${q ? 'No one matches.' : 'No one is posted here' + (E.pick ? ' in this cadre.' : '.')}</p>`;
    const by = {}; ps.forEach(p => (by[p[0]] = by[p[0]] || []).push(p));
    return `<section class="ex-people">${CAD.filter(([k]) => by[k]).map(([k, l, col]) => `<div class="ex-grp"><h3 style="--c:${col}"><i></i>${esc(LONG[k])} <span>${by[k].length}</span></h3>
      <div class="ex-cards">${by[k].sort((a, b) => a[1].localeCompare(b[1])).map(p => `<button type="button" class="ex-card" style="--c:${col}" data-who="${esc(p[7] + '|' + p[8])}" title="Open the profile"><b>${esc(p[1])}</b>
        <small>${esc([LONG[k].toLowerCase().startsWith(String(p[2]).toLowerCase()) ? '' : p[2], E.path.length > 4 ? '' : p[5], q || E.path.length < 4 ? [p[4], p[3] === HQ ? 'Division HQ' : p[3]].filter(Boolean).join(', ') : ''].filter(Boolean).join(' · '))}</small></button>`).join('')}</div></div>`).join('')}</section>`;
  }
  /* ---------------- one person's profile, in a panel from the right ---------------- */
  const PROF = {}, STATUS = { verified: ['Verified', 'ok'], confirmed: ['Verified', 'ok'], ready: ['Ready to verify', 'mid'], partial: ['Partly verified', 'mid'],
    pending: ['Waiting for approval', 'mid'], missing: ['Details missing', 'no'], unverified: ['Not verified', 'no'] };
  async function profile(mod, id, ci = E.path[0], dv = E.path[1], back) {
    const who = (E.divs[dv].people.find(p => p[7] === mod && String(p[8]) === String(id)) || []);
    const col = (CAD.find(c => c[0] === who[0]) || [])[2] || '#888';
    let el = $('#exProf');
    if (!el) { el = document.createElement('div'); el.id = 'exProf'; document.body.appendChild(el); }
    const where = [who[3] === HQ ? 'Division HQ' : who[3], who[4], who[5]].filter(Boolean);
    const head = `<button class="ex-x" data-close aria-label="Close">×</button>${back ? '<button class="ex-back" data-back>‹ Back to the list</button>' : ''}
      <div class="ex-ph" style="--c:${col}"><span class="ex-av">${esc(String(who[1] || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span>
        <div><h2>${esc(who[1] || '')}</h2><p>${esc(who[2] || LONG[who[0]] || '')}</p></div></div>
      <p class="ex-where">${esc(dv)}${where.map(w => ' › ' + esc(w)).join('')}</p>`;
    el.innerHTML = `<div class="ex-scrim" data-close></div><aside class="ex-panel" role="dialog" aria-label="Profile">${head}<div class="ex-pbody"><div class="ex-skel"></div><div class="ex-skel"></div><div class="ex-skel"></div></div></aside>`;
    void el.offsetWidth; el.classList.add('on');   // reflow first, so the panel still slides in
    el.querySelectorAll('[data-close]').forEach(b => b.onclick = closeProfile);
    if (back) el.querySelector('[data-back]').onclick = back;
    const k = dv + '|' + mod + '|' + id;
    try {
      const d = PROF[k] || (PROF[k] = await API.call('profile', { circle: ci, division: dv, mod, id }));
      if (!el.classList.contains('on')) return;
      const st = STATUS[d.status] || (d.status ? [d.status, ''] : null);
      const fv = k => (d.fields.find(f => f[0].toLowerCase() === k) || [])[1] || '';
      const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], mm = /(\d{2})-(\d{2})-(\d{4})/.exec(fv('earlier verified on'));
      const earlier = fv('earlier verification') && !/^(verified|confirmed|pending|remove)$/.test(d.status) ? `<span class="ex-st early" title="Verified in an earlier round${fv('earlier verified on') ? ' on ' + esc(fv('earlier verified on')) : ''}. To be verified again.">Last verified ${mm ? MON[+mm[2] - 1] + ' ' + mm[3] : 'earlier'}${fv('earlier verified by') ? ' by ' + esc(String(fv('earlier verified by')).split(' · ')[0]) : ''}</span>` : '';
      el.querySelector('.ex-pbody').innerHTML = `${st ? `<span class="ex-st ${st[1]}">${esc(st[0])}</span>` : ''}${earlier}
        <dl class="ex-dl">${d.fields.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
    } catch (e) { delete PROF[k]; el.querySelector('.ex-pbody').innerHTML = `<p class="faint">${esc(e.message)}</p>`; }
  }
  /* ---------------- the people behind a number in the All beats table ---------------- */
  async function peoplePanel(nd, cad, sel) {
    let el = $('#exProf');
    if (!el) { el = document.createElement('div'); el.id = 'exProf'; document.body.appendChild(el); }
    const leaves = []; (function walk(x) { x.leaf ? leaves.push(x) : x.kids.forEach(walk); })(nd);
    const divs = [...new Map(leaves.map(l => [l.f.d, l.f.c])).entries()];
    const col = cad === 'T' ? '#2f5233' : CAD.find(c => c[0] === cad)[2], what = cad === 'T' ? (sel && sel.size < CAD.length ? CAD.filter(c => sel.has(c[0])).map(c => c[1]).join(', ') : 'All staff') : LONG[cad];
    const shell = body => `<div class="ex-scrim" data-close></div><aside class="ex-panel" role="dialog" aria-label="People"><button class="ex-x" data-close aria-label="Close">×</button>
      <div class="ex-ph" style="--c:${col}"><span class="ex-av">${cad === 'T' ? '∑' : { FR: 'FR', DFR: 'DR', FG: 'FG', FV: 'FV', CDL: 'DL', CDLA: 'DLA', BS: 'BS', AS: 'AS', DEO: 'DEO' }[cad]}</span><div><h2>${esc(what)}</h2><p>${esc(nd.label || 'All')}</p></div></div>${body}</aside>`;
    el.innerHTML = shell(`<div class="ex-pbody"><p class="faint">${divs.length > 1 ? 'Opening ' + divs.length + ' divisions…' : 'Opening the list…'}</p><div class="ex-skel"></div><div class="ex-skel"></div></div>`);
    void el.offsetWidth; el.classList.add('on');
    el.querySelectorAll('[data-close]').forEach(b => b.onclick = closeProfile);
    try { await Promise.all(divs.map(([d, c]) => loadDiv(c, d))); } catch (e) { return; }
    if (!el.classList.contains('on')) return;
    const at = l => p => l.f.kind === 'pl' ? (l.f.rg ? p[3] === l.f.rg && (p[4] || '') === (l.f.bt || '') : p[3] === HQ) && String(p[5] || '').toLowerCase() === String(l.f.name).toLowerCase()
      : l.f.kind === 'hq' ? p[3] === HQ : l.f.kind === 'ro' ? p[3] === l.f.rg && !p[4] : p[3] === l.f.rg && (p[4] || '') === (l.f.bt || '');
    const groups = leaves.map(l => ({ l, ps: E.divs[l.f.d].people.filter(p => (cad === 'T' ? !sel || sel.has(p[0]) : p[0] === cad) && at(l)(p)).sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])) })).filter(g => g.ps.length);
    const n = groups.reduce((a, g) => a + g.ps.length, 0), one = groups.length === 1 && nd.leaf;
    const place = l => l.f.kind === 'pl' ? [divs.length > 1 ? l.f.d : '', l.f.rg || 'Division HQ', l.f.rg ? l.f.bt || 'Range office' : '', l.f.name].filter(Boolean).join(' › ')
      : [divs.length > 1 ? l.f.d : '', l.f.kind === 'hq' ? 'Division HQ' : l.f.rg, l.f.kind === 'ro' ? 'Range office' : l.f.kind === 'hq' ? '' : l.f.bt].filter(Boolean).join(' › ');
    const draw = () => {
      el.innerHTML = shell(`<p class="ex-where">${nf(n)} ${n === 1 ? 'person' : 'people'}${one ? '' : ' in ' + nf(groups.length) + ' places'} · click a name for the profile</p>
        <div class="ex-pbody exp-list">${groups.map(g => `${one ? '' : `<h4>${esc(place(g.l))} <span>${g.ps.length}</span></h4>`}
          ${g.ps.map(p => { const cc = (CAD.find(c => c[0] === p[0]) || [])[2]; return `<button class="ex-card" style="--c:${cc}" data-who="${esc(g.l.f.c + '|' + g.l.f.d + '|' + p[7] + '|' + p[8])}"><b>${esc(p[1])}</b>
            <small>${esc([cad === 'T' ? (CAD.find(c => c[0] === p[0]) || [])[1] : '', LONG[p[0]].toLowerCase().startsWith(String(p[2]).toLowerCase()) ? '' : p[2], p[5]].filter(Boolean).join(' · '))}</small></button>`; }).join('')}`).join('') || '<p class="faint">No one.</p>'}</div>`);
      el.querySelectorAll('[data-close]').forEach(b => b.onclick = closeProfile);
      el.querySelectorAll('[data-who]').forEach(b => b.onclick = () => { const [c, d, m, ...rest] = b.dataset.who.split('|'); profile(m, rest.join('|'), c, d, draw); });
    };
    draw();
  }
  function closeProfile() { const el = $('#exProf'); if (el && el.classList.contains('on')) { el.classList.remove('on'); setTimeout(() => el.classList.contains('on') || (el.innerHTML = ''), 250); return true; } return false; }
  window.addEventListener('hashchange', closeProfile);

  function wire(L) {
    const app = E.app;
    app.querySelectorAll('[data-who]').forEach(b => b.onclick = () => { const i = b.dataset.who.indexOf('|'); profile(b.dataset.who.slice(0, i), b.dataset.who.slice(i + 1)); });
    app.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { E.pick = E.pick === b.dataset.pick ? '' : b.dataset.pick; E.dir = 0; draw(); });
    const q = $('#exq');
    if (q) q.oninput = () => { E.q = q.value; const at = q.selectionStart; E.dir = 0; draw(); const n = $('#exq'); n.focus(); n.setSelectionRange(at, at); };
    // fetch a division ahead while the pointer rests on it, so the click opens it at once
    app.querySelectorAll('[data-pre]').forEach(a => a.addEventListener('pointerenter', () => { const [c, d] = a.dataset.pre.split('|'); loadDiv(c, d).catch(() => {}); }, { once: true }));
  }
  document.addEventListener('keydown', e => {
    if (!/^#\/explore/.test(location.hash)) return;
    if (e.key === 'Escape' && closeProfile()) { e.preventDefault(); return; }
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    if (/^#\/explore\/~beats/.test(location.hash)) { if (e.key === 'Escape') { const b = document.querySelector('.exb .ex-up'); if (b) location.hash = b.getAttribute('href'); } return; }
    if ((e.key === 'Escape' || e.key === 'Backspace') && E.path.length) {
      const u = API.user; if (u.level === 'Division' && !u.isAdmin && E.path.length <= 2) return;
      e.preventDefault(); location.hash = drillHref(E.path.slice(0, -1));
    }
  });
  /* ---------------- All beats: one table as a tree — circle › division › Division HQ / range › Range office / beats — cadres as columns ---------------- */
  const B = { data: {}, q: '', show: 'all', sort: '', open: {}, cads: new Set(CAD.map(c => c[0])), busy: {} };
  // the last table this browser was given (counts only, no names), per account and place, shown at once next time
  const savedKey = k => 'hrBeats|' + ((API.user && (API.user.email || API.user.username)) || '') + '|' + k;
  function beatsSaved(k) { try { return JSON.parse(localStorage.getItem(savedKey(k)) || 'null'); } catch (e) { return null; } }
  function beatsSave(k, d) { try { localStorage.setItem(savedKey(k), JSON.stringify({ rows: d.rows, divisions: d.divisions, made: d.made })); } catch (e) { /* full: not kept */ } }
  // asks the server in the background; a table it marks stale is followed by a fresh one. The page is redrawn only if still showing it.
  function beatsRefresh(k, ci, dv, fresh) {
    if (B.busy[k]) return; B.busy[k] = true;
    API.call('beats', { circle: ci || '', division: dv || '', fresh }).then(d => {
      B.busy[k] = false; B.data[k] = d; beatsSave(k, d); window.HR_LOADING.save(dv ? 'D:' + dv : ci ? 'C:' + ci : 'WB', window.HR_LOADING.fromBeats(d));
      if (d.stale && !fresh) beatsRefresh(k, ci, dv, true);
      if (B.cur && B.cur.k === k && /^#\/explore(\/~beats|$)/.test(location.hash)) {
        const typing = document.activeElement && document.activeElement.id === 'bxq';
        renderBeats(B.cur.app, B.cur.scope, 1).then(() => { const q = typing && document.getElementById('bxq'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } });
      }
    }).catch(() => { B.busy[k] = false; if (B.cur && B.cur.k === k) renderBeats(B.cur.app, B.cur.scope, 1); });
  }
  async function renderBeats(app, scope, again) {
    const u = API.user, [ci, dv] = u.level === 'Division' && !u.isAdmin ? [u.circle, u.division] : scope, k = (ci || '') + '|' + (dv || '');
    const y = window.scrollY; if (!again) window.scrollTo(0, 0);
    B.cur = { k, scope, app };
    if (!B.data[k]) {
      // the table this browser saw last comes at once; the server's answer replaces it when it arrives
      const saved = beatsSaved(k);
      if (saved) { B.data[k] = saved; beatsRefresh(k, ci, dv, false); }
      else {
        const seq = S().now();
        const d = await S().guard(() => window.HR_LOADING.run(app, { title: 'Opening the Explorer…', sub: dv ? dv : ci ? ci + ' circle' : 'West Bengal, all cadres', key: dv ? 'D:' + dv : ci ? 'C:' + ci : 'WB' },
          API.call('beats', { circle: ci || '', division: dv || '' }), window.HR_LOADING.fromBeats)); if (S().left(seq)) return;
        B.data[k] = d; beatsSave(k, d); if (d.stale) beatsRefresh(k, ci, dv, true);
      }
    }
    const SEL = CAD.filter(([c]) => B.cads.has(c)), tsum = c => SEL.reduce((a, [x]) => a + (c[x] || 0), 0);
    const D = B.data[k], back = '#/explore' + [ci, dv].filter(Boolean).map(x => '/' + enc(x)).join('');
    // the tree; every node: {id, label, sub, kind, c, kids, go, depth, leaf}
    const root = { id: 'WB', kids: [], c: zero() }, at = {};
    const node = (id, parent, o) => at[id] || (at[id] = (parent.kids.push(o = Object.assign({ id, kids: [], c: zero(), depth: parent.depth + 1 }, o)), o));
    root.depth = -1;
    const multiC = new Set(D.rows.map(r => r[1])).size > 1, multiD = new Set(D.rows.map(r => r[2])).size > 1;
    D.rows.forEach(([kind, c, d, rg, bt, from, n]) => {
      if (kind === 'pl') {
        const par = at[!rg ? 'h|' + d : !bt ? 'o|' + d + '|' + rg : 'b|' + d + '|' + rg + '|' + bt]; if (!par) return;
        Object.assign(node('p|' + d + '|' + rg + '|' + bt + '|' + from, par, { label: from, kind: 'place', sub: '', go: rg ? [c, d, rg, bt || NONE, from] : [c, d, HQ] }),
          { leaf: 1, c: Object.assign(zero(), n), f: { c, d, kind: 'pl', rg, bt, name: from } });
        return;
      }
      let p = root;
      if (multiC) p = node('c|' + c, p, { label: c, kind: 'circle', sub: '', go: [c] });
      if (multiC || multiD) p = node('d|' + d, p, { label: d, kind: 'division', sub: /Circle HQ$/.test(d) ? 'circle office' : '', go: [c, d] });
      const leaf = o => Object.assign(node(o.id, o.under || p, o), { leaf: 1, c: Object.assign(zero(), n), f: { c, d, kind, rg, bt } });
      if (kind === 'hq') leaf({ id: 'h|' + d, label: 'Division HQ', sub: '', kind: 'office', go: [c, d, HQ] });
      else if (kind === 'nm') leaf({ id: 'n|' + d + '|' + rg + '|' + bt, label: rg + (bt ? ' · ' + bt : ''), sub: 'range not matched, as written', kind: 'odd', go: [c, d, rg] });
      else {
        const r = node('r|' + d + '|' + rg, p, { label: rg, kind: 'range', sub: '', go: [c, d, rg] });
        if (kind === 'ro') leaf({ id: 'o|' + d + '|' + rg, under: r, label: 'Range office', sub: '', kind: 'office', go: [c, d, rg, NONE] });
        else leaf({ id: 'b|' + d + '|' + rg + '|' + bt, under: r, label: bt, kind: kind === 'odd' ? 'odd' : 'beat', from, sub: kind === 'odd' ? 'beat not in the list, as written' : '', go: [c, d, rg, bt] });
      }
    });
    (function add(nd) { nd.kids.forEach(add); if (!nd.leaf) nd.kids.forEach(x => CAD.forEach(([c]) => nd.c[c] += x.c[c])); })(root);
    // opened at first: down to the ranges of one division, the divisions of one circle, the circles of the state
    const all = [], byKind = {}; (function walk(nd) { nd.kids.forEach(x => { if (x.kids.length) { all.push(x); walk(x); } }); })(root);
    const VIEWS = [['circle', 'Circle view', multiC], ['division', 'Division view', multiC || multiD], ['range', 'Range view', 1], ['beat', 'Beat view', 1], ['place', 'Place view', 1]];
    const OPENS = { circle: [], division: ['circle'], range: ['circle', 'division'], beat: ['circle', 'division', 'range'], place: ['circle', 'division', 'range', 'beat', 'odd', 'office'] };
    B.view = B.view || {}; B.view[k] = B.view[k] || (multiC ? 'circle' : multiD ? 'division' : 'beat');
    const viewSet = v => new Set(all.filter(x => OPENS[v].includes(x.kind)).map(x => x.id));
    const open = B.open[k] = B.open[k] || viewSet(B.view[k]);
    const nBeats = D.rows.filter(r => r[0] === 'beat').length;
    app.innerHTML = `<div class="ex exb">
      <div class="ex-top">${switcher('table', [ci, dv].filter(Boolean))}${ci && (u.isAdmin || u.level === 'State') ? `<a class="ex-up" href="${dv ? tableHref([ci]) : '#/explore'}">‹ ${dv ? esc(ci) + ' circle' : 'West Bengal'}</a>` : ''}</div>
      <header class="ex-head"><div><div class="ex-kicker">${dv ? 'Division · ' + esc(ci) : ci ? 'Circle' : 'West Bengal'}</div><h1>All beats${dv ? ' of ' + esc(dv) : ci ? ' of ' + esc(ci) : ''}</h1></div>
        <div class="ex-total"><b>${nf(nBeats)}</b><span>${B.busy[k] ? '<i class="exb-upd">Updating…</i> · ' : ''}beats · ${nf(tsum(root.c))} ${SEL.length === CAD.length ? 'staff in all' : SEL.length === 1 ? esc(LONG[SEL[0][0]]) : 'of the cadres ticked'}</span></div></header>
      <div class="ex-tools exb-tools"><label class="ex-q"><input id="bxq" type="search" placeholder="Find a place, beat, range or division" value="${esc(B.q)}" autocomplete="off"></label>
        <div class="exb-seg" role="group">${[['all', 'All'], ['staff', 'With staff'], ['empty', 'Nobody posted']].map(([v, l]) => `<button data-show="${v}" class="${B.show === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="exb-cads" role="group" aria-label="Cadres to show">${CAD.map(([c, l, col]) => `<label style="--c:${col}"><input type="checkbox" data-pickc="${c}" ${B.cads.has(c) ? 'checked' : ''}><i></i>${esc(l)}</label>`).join('')}
          <button class="exb-lnk" data-allc>${B.cads.size === CAD.length ? 'None' : 'All'}</button></div>
        <div class="exb-seg" role="group" id="bxViews">${VIEWS.filter(v => v[2]).map(([v, l]) => `<button data-view="${v}" class="${B.view[k] === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <button class="btn soft" id="bxCsv">↓ Download</button></div>
      <div class="exb-wrap"><table class="exb-t"><thead><tr><th class="l n" data-s="">Circle › division › range › beat › place</th>
        ${SEL.map(([c, l, col]) => `<th data-s="${c}" style="--c:${col}"><i></i>${esc(l)}</th>`).join('')}<th data-s="T">Total</th></tr></thead><tbody id="bxBody"></tbody>
        <tfoot><tr data-id="WB"><td class="l n">All</td>${SEL.map(([c]) => `<td><button class="exb-n" data-cad="${c}">${nf(root.c[c])}</button></td>`).join('')}<td class="t"><button class="exb-n" data-cad="T">${nf(tsum(root.c))}</button></td></tr></tfoot></table></div>
      <p class="faint exb-off">Click a number to see those people · ▸ opens a row · a name opens it in the Explorer. Shaded by how many are posted; blank = nobody.</p></div>`;
    const max = {}; CAD.forEach(([c]) => max[c] = Math.max(1, ...D.rows.map(r => r[6][c] || 0)));
    const keep = nd => {   // the search and "with staff / nobody" decide which places show; a parent shows when a child does
      const q = B.q.trim().toLowerCase();
      if (nd.leaf) return ((!q || [nd.label, nd.id].join(' ').toLowerCase().includes(q)) && (B.show === 'all' || (B.show === 'staff') === tsum(nd.c) > 0)) || nd.kids.some(keep);
      if (q && nd.label.toLowerCase().includes(q) && B.show === 'all') return true;
      return nd.kids.some(keep);
    };
    const order = kids => B.sort === '' ? kids : kids.slice().sort((a, b) => (b.kind === 'office') - (a.kind === 'office') || (B.sort === 'T' || !B.cads.has(B.sort) ? tsum(b.c) - tsum(a.c) : b.c[B.sort] - a.c[B.sort]) || tsum(b.c) - tsum(a.c));
    const row = nd => {
      const kids = nd.kids.length, isOpen = open.has(nd.id) || (B.q.trim() && kids), t = tsum(nd.c);
      return `<tr class="k-${nd.kind}" data-id="${esc(nd.id)}">
        <td class="l n" style="--d:${nd.depth}">${kids ? `<button class="exb-car" data-tog aria-label="Open">${isOpen ? '▾' : '▸'}</button>` : '<span class="exb-car"></span>'}<a href="#/explore/${nd.go.map(enc).join('/')}">${esc(nd.label)}</a>${nd.from === 'staff' ? '<em class="exb-tag">to check</em>' : ''}${nd.sub && nd.kind !== 'beat' ? `<small>${esc(nd.sub)}</small>` : ''}</td>
        ${SEL.map(([c, l, col]) => { const n = nd.c[c]; return `<td${n && nd.leaf ? ` style="background:color-mix(in srgb, ${col} ${Math.round(8 + 34 * Math.sqrt(n / max[c]))}%, #fff)"` : ''}>${n ? `<button class="exb-n" data-cad="${c}" title="Show these ${nf(n)}">${nf(n)}</button>` : ''}</td>`; }).join('')}
        <td class="t">${t ? `<button class="exb-n" data-cad="T" title="Show all ${nf(t)}">${nf(t)}</button>` : '<span class="faint">0</span>'}</td></tr>` + (isOpen ? order(nd.kids).filter(keep).map(row).join('') : '');
    };
    const paint = () => {
      $('#bxBody').innerHTML = order(root.kids).filter(keep).map(row).join('') || '<tr><td class="l n faint">Nothing matches.</td></tr>';
      app.querySelectorAll('th[data-s]').forEach(th => th.classList.toggle('on', th.dataset.s === B.sort && B.sort !== ''));
    };
    paint(); if (again) window.scrollTo(0, y);
    const q = $('#bxq'); q.oninput = () => { B.q = q.value; paint(); };
    app.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { B.show = b.dataset.show; app.querySelectorAll('[data-show]').forEach(x => x.classList.toggle('on', x === b)); paint(); });
    app.querySelectorAll('th[data-s]').forEach(th => th.onclick = () => { B.sort = B.sort === th.dataset.s ? '' : th.dataset.s; paint(); });
    app.querySelectorAll('[data-pickc]').forEach(x => x.onchange = () => { x.checked ? B.cads.add(x.dataset.pickc) : B.cads.delete(x.dataset.pickc); renderBeats(app, scope, 1); });
    app.querySelector('[data-allc]').onclick = () => { if (B.cads.size === CAD.length) B.cads.clear(); else CAD.forEach(([c]) => B.cads.add(c)); renderBeats(app, scope, 1); };
    app.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
      B.view[k] = b.dataset.view; open.clear(); viewSet(b.dataset.view).forEach(id => open.add(id));
      app.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('on', x === b)); paint();
    });
    app.querySelector('.exb-t').addEventListener('click', e => {
      const b = e.target.closest('[data-cad]'); if (!b) return;
      const id = b.closest('tr').dataset.id; e.stopPropagation(); peoplePanel(id === 'WB' ? Object.assign(root, { label: dv || ci || 'West Bengal' }) : at[id], b.dataset.cad, B.cads);
    }, true);
    $('#bxBody').onclick = e => {
      const tr = e.target.closest('tr[data-id]'); if (!tr || e.target.closest('a, [data-cad]')) return;
      const id = tr.dataset.id; if (!at[id] || !at[id].kids.length) return;
      open.has(id) ? open.delete(id) : open.add(id); paint();
    };
    $('#bxCsv').onclick = () => {
      const cell = v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
      const what = { hq: 'Division HQ', ro: 'Range office', beat: 'Beat', odd: 'Beat not in the list', nm: 'Range not matched', pl: 'Place' };
      const lines = [['Circle', 'Division', 'Range', 'Beat', 'Posted at'].concat(SEL.map(c => c[1]), ['Total'])]
        .concat(D.rows.map(r => [r[1], r[2], r[3], r[4], what[r[0]] + (r[0] === 'pl' ? ': ' + r[5] + ' (also counted in its beat or office)' : r[5] === 'staff' ? ' (from staff lists, to check)' : r[5] === 'hq' ? ' (range HQ beat)' : '')].concat(SEL.map(([c]) => r[6][c] || 0), [tsum(r[6])])));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.map(l => l.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
      a.download = 'Staff by beat and cadre - ' + (dv || ci || 'West Bengal') + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
  }
  window.HR_EXPLORE = { render };
})();
