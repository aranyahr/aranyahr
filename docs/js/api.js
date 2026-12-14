// AranyaHR: talks to the one Apps Script API. One sign-in serves every page; each earlier app (UPMC2, FV, CDL+BS)
// gets an object shaped like its own API (HR_API.module), so its screens work unchanged.
(function () {
  const cfg = window.HR_CONFIG || {};
  const DEMO = !cfg.API_URL || /[?&]demo\b/.test(location.search);
  const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
    set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  let token = ls.get('hr_token'), user = ls.get('hr_user');

  function setSession(t, u) {
    token = t; user = u; ls.set('hr_token', t); ls.set('hr_user', u);
    if (!t) ['upmc_operator', 'fv_operator', 'hr_range'].forEach(k => ls.set(k, null));
  }

  // Reads are retried when Google's servers hiccup; a save is sent once, so a slow reply can never apply it twice.
  const SAFE = /^(login|logout|lists|divisionUsers|home|overview|users|settings|ranges|locations|placesDash|explore|profile|beats|off\.(meta|division|search|history|admin(Summary|Changes|Queue|Data))|fv\.(meta|load|admin)|cdl\.(meta|load|pending|log|outList|everyone))$/;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function post(payload) {
    const tries = SAFE.test(payload.action) ? 3 : 1;
    let last = 'The server could not be reached. Please check the internet connection and try again.';
    for (let i = 0; i < tries; i++) {
      if (i) await sleep(1500 * i);
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 60000);
      try {
        const res = await fetch(cfg.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), signal: ctl.signal });
        const txt = await res.text();
        try { return JSON.parse(txt); } catch (e) { last = 'Google’s server is busy. Please try again in a minute.'; }
      } catch (e) {
        last = e.name === 'AbortError' ? 'Google’s server is taking too long. Please try again in a minute.' : last;
      } finally { clearTimeout(t); }
    }
    return { ok: false, error: last };
  }

  async function call(action, body = {}) {
    if (!token) throw Object.assign(new Error('Please sign in.'), { auth: true });
    const out = await post(Object.assign({ action, token }, body));
    if (!out.ok) {
      const err = Object.assign(new Error(out.error || 'Something went wrong.'), { conflict: !!out.conflict });
      if (/sign in|sign-in|expired|disabled/i.test(out.error || '')) { err.auth = true; setSession(null, null); }
      throw err;
    }
    return out.data;
  }
  /** Before sign-in: sign-up and password reset. A reply with a token signs in. */
  async function open(action, body = {}) {
    const out = await post(Object.assign({ action }, body));
    if (!out.ok) throw new Error(out.error || 'Something went wrong.');
    if (out.data && out.data.token) setSession(out.data.token, out.data.user);
    return out.data;
  }
  async function signIn(username, password) {
    const out = await post({ action: 'login', username, password });
    if (!out.ok) throw new Error(out.error || 'Could not sign in.');
    setSession(out.data.token, out.data.user);
    return out.data.user;
  }
  function signOut() { if (!DEMO && token) post({ action: 'logout', token }).catch(() => {}); setSession(null, null);
    try { Object.keys(localStorage).forEach(k => { if (k.indexOf('hr_tp|') === 0) localStorage.removeItem(k); }); } catch (e) {} }   // Task progress's kept copy
  const DEMO_USER = { name: 'Demo admin', username: 'demo', email: 'demo@example.com', level: 'State', isAdmin: true };
  function demoSignIn() { setSession('demo', DEMO_USER); }

  /* ---------------- range chosen on the AranyaHR home page, applied on the cadre pages ---------------- */
  // hr_range: { division, range, divs: { off: <that sheet's division name>, … }, ids: { off: [in the range], … }, known: { off: [everyone], … } }.
  // It applies only in that division; someone added after the home page was opened is always shown.
  const range = (mod, division) => { const r = ls.get('hr_range'); return r && r.ids[mod] && r.divs[mod] === division ? r : null; };
  const inRange = (mod, id, division) => { const r = range(mod, division); return !r || r.ids[mod].indexOf(id) >= 0 || r.known[mod].indexOf(id) < 0; };
  const rangeBar = (mod, division) => { const r = range(mod, division); return r ? `<div class="notice info hr-range">Showing only <b>${String(r.range).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')}</b>, as chosen on the AranyaHR home page. <button class="btn sm ghost" data-hr-range-clear>Show the whole division</button></div>` : ''; };
  document.addEventListener('click', e => { if (e.target.closest('[data-hr-range-clear]')) { ls.set('hr_range', null); location.reload(); } });

  /**
   * An object shaped like one earlier app's API. mod: 'off' (UPMC2), 'fv' (FV) or 'cdl' (CDL+BS).
   * On a cadre page: not signed in → the AranyaHR sign-in; a division user starts at their own division.
   */
  function module(mod) {
    if (!DEMO && !token) { location.replace('index.html'); }
    const own = () => user && user.own && user.own[mod];
    // a circle account changes only its own Circle HQ (user.hq); a State account only views
    const hqOwn = () => user && user.hq && user.hq.own && user.hq.own[mod];
    const viewOnly = () => !!user && !user.isAdmin && user.level !== 'Division' && !hqOwn();
    const shaped = () => {
      if (!user) return null;
      const u = Object.assign({}, user);
      if (mod === 'cdl') Object.assign(u, { role: user.isAdmin ? 'admin' : 'operator', division: own() ? own().division : hqOwn() ? hqOwn().division : '', viewOnly: viewOnly() });
      if (mod === 'off') u.email = user.email || user.username;
      return u;
    };
    // UPMC2 and FV ask for the operator's name and designation once; AranyaHR already has them
    if (user && !user.isAdmin) {
      const op = { name: user.name, designation: [user.desig, user.division || user.circle].filter(Boolean).join(', '), mobile: user.phone || '' };
      if (!ls.get('upmc_operator')) ls.set('upmc_operator', op);
      if (!ls.get('fv_operator')) ls.set('fv_operator', op);
    }
    if (user && user.isAdmin && !ls.get('upmc_operator')) ls.set('upmc_operator', { name: user.name, designation: 'Administrator', mobile: '' });
    // a division user opens at their own division; the circle and division lists are not shown to them
    const o = own();
    if (o && !user.isAdmin) {
      const home = mod === 'cdl' ? '#/d/' + encodeURIComponent(o.division) : '#/d/' + encodeURIComponent(o.circle) + '/' + encodeURIComponent(o.division);
      if (!location.hash || location.hash === '#/' || location.hash === '#/circles') history.replaceState(null, '', home);
      document.documentElement.classList.add('hr-division');
    }
    const demoCall = { off: () => window.UPMC_DEMO, fv: () => window.FV_DEMO };
    return {
      DEMO,
      call: (a, b) => DEMO ? (demoCall[mod] ? demoCall[mod]().call(a, b, shaped()) : Promise.reject(new Error('The demo keeps everything in this browser.'))) : call(mod + '.' + a, b),
      open, get user() { return shaped(); }, get token() { return token; },
      signIn, passwordSignIn: signIn, demoSignIn,
      signOut() { signOut(); location.href = 'index.html'; },
      setAdmin() {},
    };
  }

  // <script src="js/api.js" data-module="off|fv|cdl">: also sets the API object that page's earlier app expects
  const mod = document.currentScript && document.currentScript.dataset.module;
  const NAME = { off: 'UPMC_API', fv: 'FV_API', cdl: 'CDL_API' };
  if (mod) window[NAME[mod]] = module(mod);

  /* ---------------- posting places, for the place fields of the cadre pages ---------------- */
  // places(mod, circle, division, onReady): the division's list, or null the first time (it is fetched once; onReady runs when it comes)
  const placeCache = {};
  // a kind of place in the list -> "Place of work" on the DL / BS / AS / DEO pages
  const PLACE_OF = { 'Protection tower': 'Watch tower', 'Protection camp': 'Camp', 'Floating camp': 'Camp', 'Forest check post (IFA)': 'Check post',
    'PA entry check post': 'Check post', 'Forest rest house': 'Rest house', Nursery: 'Nursery', 'Timber depot': 'Timber depot' };
  function places(mod, circle, division, onReady) {
    if (DEMO || !token || !division) return null;
    const k = mod + '|' + division, c = placeCache[k];
    if (c && c.data) return c.data;
    if (!c) {
      placeCache[k] = {};
      call('locations', { mod, circle, division }).then(d => { placeCache[k].data = lists(d); if (onReady) onReady(); }).catch(() => { delete placeCache[k]; });
    }
    return null;
  }
  function lists(d) {
    const rows = d.rows || [], canEdit = !!d.canEdit, uniq = a => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y));
    const same = (a, b) => String(a || '').toLowerCase().replace(/[^a-z0-9]/g, '') === String(b || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    // a range as people's lists write it -> the range in the list (by its name or one of its other spellings, as the server matches)
    const normR = x => String(x || '').toLowerCase().replace(/\b(range|rng|r|forest|office)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
    const keys = rows.filter(r => r.level === 'Range').map(r => ({ range: r.range, keys: [r.range].concat(String(r.aliases || '').split(';')).map(normR).filter(Boolean) }));
    const canon = x => { const k = normR(x), hit = k && keys.find(r => r.keys.includes(k)); return hit ? hit.range : x; };
    const inRange = (r, range) => same(r.range, canon(range));
    // a Circle HQ's own office is its "Circle HQ" on screen (the saved value stays "Division HQ")
    const hqName = /Circle HQ$/i.test(d.division || '') ? 'Circle HQ' : 'Division HQ';
    const isOfficeRow = r => r.level === 'Range' && r.type === 'Office', anyOffice = rows.some(isOfficeRow);
    const FIND = (anyOffice ? [] : [{ kind: 'hq', label: hqName, range: '', beat: '' }])
      .concat(rows.filter(r => r.level === 'Range').map(r => ({ kind: 'range', label: r.range + (isOfficeRow(r) ? ' — Office' : ' — Range HQ'), range: r.range, beat: '' })))
      .concat(rows.filter(r => r.level === 'Beat').map(r => ({ kind: 'beat', label: r.beat + ' — beat, ' + r.range, range: r.range, beat: r.beat })))
      .concat(rows.filter(r => r.level === 'Place').map(r => ({ kind: 'place', label: r.name + ' — ' + (r.beat ? r.beat + ', ' : '') + (r.range || hqName),
        range: r.range, beat: r.beat, name: r.name, type: r.type })))
      .sort((a, b) => a.kind === 'hq' ? -1 : b.kind === 'hq' ? 1 : a.label.localeCompare(b.label));
    // offices as units of their own (APM / GDD): a Range row of kind "Office" is shown as an Office, never as a range. A division that
    // has them has no Division HQ and no beats: each person is at an office, or at a range office or a place of a range.
    const officeSet = rows.filter(r => r.level === 'Range' && r.type === 'Office').map(r => r.range);
    const isOffice = x => !!x && officeSet.some(o => same(o, canon(x)));
    const flat = officeSet.length > 0;
    return {
      canEdit, canon, rows, hqName, division: d.division, circle: d.circle, types: d.types || [], inRange, isOffice, flat,
      unitWord: x => isOffice(x) ? 'Office' : 'Range',
      ranges: uniq(rows.filter(r => r.level === 'Range').map(r => r.range)),
      beats: range => uniq(rows.filter(r => r.level === 'Beat' && inRange(r, range)).map(r => r.beat)),
      // places in a range (at its HQ and in its beats; one beat when given), or at the Division HQ when range is ''
      places: (range, beat) => uniq(rows.filter(r => r.level === 'Place' && (range ? inRange(r, range) && (!beat || same(r.beat, beat)) : !r.range)).map(r => r.name)),
      // the places right at one spot: in a beat, at a Range HQ (beat ''), or at the Division HQ (range '') — [{name, type}]
      at: (range, beat) => rows.filter(r => r.level === 'Place' && (range ? inRange(r, range) : !r.range) && key(r.beat) === key(range ? beat : ''))
        .map(r => ({ name: r.name, type: r.type })).sort((a, b) => a.name.localeCompare(b.name)),
      place: (range, name) => rows.find(r => r.level === 'Place' && same(r.name, name) && (!range || inRange(r, range) || !r.range)) || null,
      placeOf: type => PLACE_OF[type] || 'Other',
      // one list for "Find the place": every place, beat and Range HQ, and the Division HQ; pick one and the form fills range, beat and place
      options: () => FIND.map(o => o.label),
      option: label => FIND.find(o => o.label === label) || null,
    };
  }
  // a place of work on the DL / BS / AS / DEO pages -> the kind of place in the list
  const KIND_TYPE = { 'Watch tower': 'Protection tower', Camp: 'Protection camp', 'Check post': 'Forest check post (IFA)', 'Rest house': 'Forest rest house',
    Nursery: 'Nursery', 'Timber depot': 'Timber depot', 'Range office': 'Office', 'Division office': 'Office', Office: 'Office', Other: 'Other' };
  const key = x => String(x || '').toLowerCase().replace(/\b(beat|range)\b/g, '').replace(/[^a-z0-9]/g, '');   // "Duttar" is "Duttar Beat"
  const has = (list, x) => list.some(y => key(y) === key(x));
  /**
   * After a person is saved: a range, beat or place written in their posting that the division's list does not have yet is added
   * to Posting places (one save; what is already there is skipped). postings: [{hq, range, beat, kind, name}]. Returns how many were added.
   */
  async function learn(mod, circle, division, postings) {
    const L = places(mod, circle, division); if (!L || !L.canEdit) return 0;
    const rows = [], seen = {};
    const push = r => { const k = [r.level, key(r.range), key(r.beat), key(r.name)].join('|'); if (!seen[k]) { seen[k] = 1; rows.push(r); } };
    (Array.isArray(postings) ? postings : [postings]).forEach(p => {
      if (!p || (!p.range && !p.hq)) return;
      const R = p.range ? L.canon(p.range) : '';
      if (R && !has(L.ranges, R)) push({ level: 'Range', range: R });
      if (R && p.beat && !has(L.beats(R), p.beat)) push({ level: 'Beat', range: R, beat: p.beat });
      if (p.name && p.kind && p.kind !== 'Beat' && !has(L.places(R, ''), p.name))
        push({ level: 'Place', range: R, beat: R ? p.beat || '' : '', type: KIND_TYPE[p.kind] || p.kind || 'Other', name: p.name });
    });
    if (!rows.length) return 0;
    const d = await call('locSave', { mod, circle, division, op: 'addMany', skipExisting: true, rows });
    placeCache[mod + '|' + division] = { data: lists(d) };
    return rows.length;
  }
  /** Adds one range, beat or place to the division's Posting places now (the "＋ Add" pop-up of the picker); returns the new lists. */
  async function addPlace(mod, circle, division, row) {
    const d = await call('locSave', { mod, circle, division, op: 'add', row });
    return (placeCache[mod + '|' + division] = { data: lists(d) }).data;
  }
  /** Is this name in the list? (for the "New: added to Posting places when you save" note) */
  const inList = (list, x) => !x || has(list || [], x);
  const merge = (a, b) => [...new Set((a || []).concat(b || []))].sort((x, y) => x.localeCompare(y));

  /** May this account change this division? mod: 'off' / 'fv' / 'cdl' with that sheet's names, or 'hr' with AranyaHR's. */
  function mayEdit(mod, circle, division) {
    if (!user) return false;
    if (user.isAdmin) return true;
    const pick = o => o && (mod === 'hr' ? null : o[mod]);
    if (user.level === 'Division') { const o = pick(user.own); return mod === 'hr' ? user.division === division : !o || (o.division === division && (!circle || o.circle === circle)); }
    if (user.level === 'Circle' && user.hq) { const o = pick(user.hq.own); return mod === 'hr' ? user.hq.division === division : !!o && o.division === division && (!circle || o.circle === circle); }
    return false;
  }
  window.HR_API = { DEMO, call, mayEdit, places, merge, learn, inList, addPlace, open, signIn, signOut, demoSignIn, module, range, inRange, rangeBar, setRange: v => ls.set('hr_range', v),
    get user() { return user; }, get token() { return token; }, config: cfg };
})();
