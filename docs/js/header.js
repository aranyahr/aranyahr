// AranyaHR — the one header on every page. On a cadre's page (officers, FV, CDL+BS) that app's own bar sits below it as a sub-header.
// Dashboard ▾: Division wise, or Cadre wise › FR / DR / FG · DL / CDL and BS · FV · Aranya Sathi and DEO.
(function () {
  const API = window.HR_API;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // each cadre page: its dashboard (admins) and its lists (everyone else)
  const CADRE_PAGES = [
    ['FR · DR/Fr · FG/HFG', 'officers.html#/dash', 'officers.html#/', 'officers'],
    ['DL / CDL and Ban Sahayak', 'cdl.html#/', 'cdl.html#/', 'cdl'],
    ['Forest Volunteers', 'fv.html#/admin', 'fv.html#/', 'fv'],
    ['Aranya Sathi and DEO', 'cdl.html?set=sathi#/', 'cdl.html?set=sathi#/', 'sathi'],
  ];
  const page = () => { const p = location.pathname.split('/').pop() || 'index.html'; return p === 'cdl.html' && /set=sathi/.test(location.search) ? 'sathi' : p.replace('.html', ''); };

  function render() {
    const el = document.getElementById('hrTop'); if (!el) return;
    const u = API.user, here = page(), hash = location.hash;
    const sub = document.querySelector('.topbar.hr-sub');
    document.documentElement.classList.toggle('hr-subbed', !!sub);
    const viewer = u && (u.isAdmin || u.level !== 'Division');
    const on = (cond) => cond ? ' on' : '';
    const dashOn = here === 'index' ? /^#\/(dash|progress|wbfs|placesdash)/.test(hash) : here !== 'index';
    const items = u ? [
      `<a class="hr-link${on(here === 'index' && !/^#\/(dash|progress|wbfs|placesdash|approvals|changes|users|ranges|places|explore)/.test(hash))}" href="index.html#/">Home</a>`,
      `<a class="hr-link${on(here === 'index' && /^#\/explore/.test(hash))}" href="index.html#/explore">Explorer</a>`,
      viewer ? `<a class="hr-link${on(here === 'index' && /^#\/places(?!dash)/.test(hash))}" href="index.html#/places">Posting places</a>` : '',
      viewer ? `<div class="hr-dd"><button class="hr-link${on(dashOn)}" data-hr-dd aria-haspopup="true" aria-expanded="false">Dashboard <span aria-hidden="true">▾</span></button>
        <div class="hr-menu" role="menu">
          <a role="menuitem" href="index.html#/dash" class="${here === 'index' && /^#\/dash(?!.*by=cadre)/.test(hash) ? 'on' : ''}"><b>Division wise</b><small>State, circle and division: progress and people</small></a>
          ${u.isAdmin ? `<a role="menuitem" href="index.html#/progress" class="${here === 'index' && /^#\/progress/.test(hash) ? 'on' : ''}"><b>Task progress</b><small>Each division: posting places, and each cadre’s verification, sheet, signature and mail</small></a>` : ''}
          ${u.isAdmin ? `<a role="menuitem" href="index.html#/placesdash" class="${here === 'index' && /^#\/placesdash/.test(hash) ? 'on' : ''}"><b>Posting places</b><small>Every office: confirmed, to check, places by type, staff whose range matches none</small></a>` : ''}
          ${u.isAdmin ? `<a role="menuitem" href="index.html#/wbfs" class="${here === 'index' && /^#\/wbfs/.test(hash) ? 'on' : ''}"><b>WBFS officers</b><small>DFO and ADFO of each division, circle wise, with phone and e-mail</small></a>` : ''}
          <div class="hr-mh">Cadre wise</div>
          ${CADRE_PAGES.map(([t, dash, list, k]) => `<a role="menuitem" href="${u.isAdmin ? dash : list}" class="hr-sub-item${here === k ? ' on' : ''}">${esc(t)}</a>`).join('')}
          <a role="menuitem" href="index.html#/dash?by=cadre" class="hr-sub-item hr-faint${/by=cadre/.test(hash) ? ' on' : ''}">All cadres at a glance</a>
        </div></div>`
      : `<div class="hr-dd"><button class="hr-link${on(here !== 'index')}" data-hr-dd aria-haspopup="true" aria-expanded="false">Lists <span aria-hidden="true">▾</span></button>
        <div class="hr-menu" role="menu"><div class="hr-mh">${esc(u.division || '')}</div>
          ${CADRE_PAGES.map(([t, dash, list, k]) => `<a role="menuitem" href="${list}" class="hr-sub-item${here === k ? ' on' : ''}">${esc(t)}</a>`).join('')}
          <a role="menuitem" href="index.html#/places" class="hr-sub-item${here === 'index' && /^#\/places/.test(hash) ? ' on' : ''}">Posting places</a></div></div>`,
      u.isAdmin ? `<a class="hr-link${on(/^#\/approvals/.test(hash) && here === 'index')}" href="index.html#/approvals">Approvals</a>` : '',
      u.isAdmin ? `<a class="hr-link${on(/^#\/changes/.test(hash) && here === 'index')}" href="index.html#/changes">Changes</a>` : '',
      u.isAdmin ? `<a class="hr-link${on(/^#\/users/.test(hash) && here === 'index')}" href="index.html#/users">Users</a>` : '',
    ].join('') : '';
    const where = !u ? '' : u.isAdmin ? 'Admin' : u.level === 'Division' ? u.division : u.level === 'Circle' ? u.circle + ' circle' + (u.hq ? ' (changes: ' + u.hq.division + ' only)' : ' (view only)') : 'State (view only)';
    el.innerHTML = `<div class="hr-in">
      <a class="hr-mark" href="index.html#/" aria-label="AranyaHR home"><img src="assets/emblem.svg" alt=""></a>
      <a class="hr-brand" href="index.html#/">AranyaHR<small>Directorate of Forests · West Bengal</small></a>
      ${API.DEMO ? '<span class="hr-demo">Demo data</span>' : ''}
      ${u ? `<button class="hr-burger" data-hr-burger aria-label="Menu" aria-expanded="false">☰</button><nav class="hr-nav">${items}</nav>` : ''}
      <span class="hr-sp"></span>
      ${u ? `<div class="hr-dd hr-user"><button class="hr-me" data-hr-dd aria-haspopup="true" aria-expanded="false"><span class="hr-av">${esc(String(u.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span><span class="hr-hide-sm">${esc(u.name)}</span> <span aria-hidden="true">▾</span></button>
        <div class="hr-menu hr-right" role="menu"><div class="hr-who"><b>${esc(u.name)}</b><span>${esc(where)} · ${esc(u.email || u.username)}</span></div>
          <a role="menuitem" href="index.html#/places">Posting places</a>
          ${u.isAdmin ? '<a role="menuitem" href="index.html#/ranges">Ranges</a>' : ''}
          <button role="menuitem" data-hr-out>Sign out</button></div></div>` : ''}
    </div>`;
  }

  // menus: open one at a time; close on a click outside, on Escape, or when a link is followed
  const closeAll = except => document.querySelectorAll('#hrTop .hr-dd.open').forEach(d => { if (d !== except) { d.classList.remove('open'); const b = d.querySelector('[data-hr-dd]'); b && b.setAttribute('aria-expanded', 'false'); } });
  document.addEventListener('click', e => {
    const top = document.getElementById('hrTop'); if (!top) return;
    const dd = e.target.closest('[data-hr-dd]'), burger = e.target.closest('[data-hr-burger]');
    if (e.target.closest('[data-hr-out]')) { API.signOut(); location.href = 'index.html'; return; }
    if (burger) { const o = top.classList.toggle('open'); burger.setAttribute('aria-expanded', o); return; }
    if (dd) { const d = dd.closest('.hr-dd'); closeAll(d); const o = d.classList.toggle('open'); dd.setAttribute('aria-expanded', o); return; }
    if (!e.target.closest('#hrTop .hr-menu') || e.target.closest('a')) { closeAll(); if (e.target.closest('#hrTop a')) top.classList.remove('open'); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeAll(); const t = document.getElementById('hrTop'); t && t.classList.remove('open'); } });
  /* ---------------- Posting places: a reddish strip until the division has verified them ---------------- */
  /** The strip for one division's Posting places summary p ({ranges, beats, places, check, confirmed}); '' when there is nothing to show. */
  function placesStrip(p, u, division, base) {
    if (!p || !(p.ranges + p.beats + p.places)) return '';
    const href = (base || '') + 'index.html#/places' + (u.level === 'Division' && !u.isAdmin ? '' : '/' + encodeURIComponent(division)), mine = u.isAdmin || u.level === 'Division';
    const pl = (k, w) => k + ' ' + w + (k === 1 ? '' : 's'), of = p.offices || 0;   // a division of offices (APM / GDD): offices apart, no beats
    const what = of ? [pl(of, 'office'), p.ranges - of ? pl(p.ranges - of, 'range') : '', p.beats ? pl(p.beats, 'beat') : '', pl(p.places, 'place')].filter(Boolean).join(', ')
      : `${pl(p.ranges, 'range')}, ${pl(p.beats, 'beat')}, ${pl(p.places, 'place')}`;
    if (p.confirmed && !p.check) return `<a class="hr-pstrip ok" href="${href}"><span class="ic" aria-hidden="true">✓</span><span class="tx"><b>Posting places confirmed</b> by ${esc(String(p.confirmed.by).split(' (')[0])} on ${esc(String(p.confirmed.on).slice(0, 10))} · ${what}</span><span class="go">Open ›</span></a>`;
    const head = p.check ? `verify ${p.check} posting place${p.check === 1 ? '' : 's'}` : 'confirm the posting places';
    return `<a class="hr-pstrip" href="${href}"><span class="ic" aria-hidden="true">!</span><span class="tx">${mine ? '<b>Action required:</b> ' + head : head.replace(/^./, c => c.toUpperCase())} · ${what}${p.check ? '' : ', none left to check'}</span><span class="go btn sm">${mine ? 'Verify places' : 'View places'} ›</span></a>`;
  }
  // division users: on every page (but the home page, which has its own, and the Posting places page itself), until verified
  const PKEY = 'hr_places';
  async function placesBar() {
    const u = API.user, top = document.getElementById('hrTop'); if (!top) return;
    let bar = document.getElementById('hrPlaces');
    const here = page(), hash = location.hash || '#/';
    const skip = !u || u.isAdmin || u.level !== 'Division' || (here === 'index' && (/^#\/places/.test(hash) || /^#\/?$/.test(hash) || /^#\/d\//.test(hash)));
    if (here === 'index' && /^#\/places/.test(hash)) try { sessionStorage.removeItem(PKEY); } catch (e) {}   // they may change it there: ask again after
    if (skip) { if (bar) bar.remove(); return; }
    let p = null;
    try { const c = JSON.parse(sessionStorage.getItem(PKEY) || 'null'); if (c && c.user === u.email && Date.now() - c.at < 5 * 60e3) p = c.p; } catch (e) {}
    if (!p) { try { p = await API.call('placesStatus', {}); } catch (e) { return; } try { sessionStorage.setItem(PKEY, JSON.stringify({ user: u.email, at: Date.now(), p })); } catch (e) {} }
    if (!p || (p.confirmed && !p.check)) { if (bar) bar.remove(); return; }   // done: no strip
    if (!bar) { bar = document.createElement('div'); bar.id = 'hrPlaces'; bar.className = 'hr-pbar'; const sub = document.querySelector('.topbar.hr-sub'); (sub || top).after(bar); }
    bar.innerHTML = placesStrip(p, u, p.division);
  }
  window.addEventListener('hashchange', render);
  window.addEventListener('hashchange', placesBar);
  window.HR_HEADER = { render, placesStrip, placesBar };
  render();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', placesBar); else placesBar();
})();
