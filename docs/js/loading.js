// AranyaHR — the loading checklist: "Fetching 20 circles … 85 divisions … 427 FRs …", one line after another, each counting up and ticking,
// with a bar for the line loading now and one for all of them.
// HR_LOADING.run(el, {title, sub, key}, promise, totalsOf) → the promise's data, once the checklist is complete:
//   - it always plays every line; while the server works it goes at an easy pace and waits on DL/CDL (the biggest list, last),
//     and once the data is in it finishes quickly;
//   - the numbers are those of the last load for this place (key: 'WB', 'C:<circle>' or 'D:<division>'), kept in this browser, else the
//     numbers built into the app (loading-totals.js), and they are corrected from the data when it comes (totalsOf(data) → {circles, divisions, ranges, beats, places, FR, DFR, …}).
(function () {
  const ITEMS = [['circles', 'circles'], ['divisions', 'divisions'], ['ranges', 'ranges'], ['beats', 'beats'], ['places', 'places'],
    ['FR', 'FRs', '#2a78d6'], ['DFR', 'DR/Frs', '#eb6834'], ['FG', 'FG/HFGs', '#1baf7a'], ['FV', 'FVs', '#eda100'],
    ['BS', 'Ban Sahayaks', '#008300'], ['AS', 'Aranya Sathis', '#6250d6'], ['DEO', 'DEOs', '#e34948'],
    ['CDL', 'DL/CDLs', '#12869a'], ['CDLA', 'DL/CDLs (Agency)', '#6cc3cf']];   // DL/CDL last: the biggest list, where the checklist waits for the server
  const SLOW = 340, WAIT_AT = 'CDL';
  const nf = n => Math.round(n).toLocaleString('en-IN'), esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const who = () => (window.HR_API && window.HR_API.user && (window.HR_API.user.email || window.HR_API.user.username)) || '';
  const keyOf = k => 'hrTotals|' + who() + '|' + (k || 'WB');
  function saved(k) { try { return JSON.parse(localStorage.getItem(keyOf(k)) || 'null'); } catch (e) { return null; } }
  // the numbers built into the app (loading-totals.js), for a place this browser has not loaded yet
  const ORDER = ['circles', 'divisions', 'ranges', 'beats', 'places', 'FR', 'DFR', 'FG', 'FV', 'CDL', 'BS', 'AS', 'DEO', 'CDLA'];
  function builtIn(k) { const a = (window.HR_LOADING_DEFAULTS || {})[k || 'WB']; return a ? ORDER.reduce((o, x, i) => (o[x] = a[i], o), {}) : {}; }
  function save(k, t) { if (!t) return; try { localStorage.setItem(keyOf(k), JSON.stringify(Object.assign({}, saved(k) || {}, t))); } catch (e) { /* full */ } }
  const EM = '<svg class="ld2-em" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4 10 24h7l-9 12h13v8h6v-8h13l-9-12h7z" fill="#2f5233"/></svg>';

  // the checklist's markup: title, one line per item, the two bars, and the note for a slow first load
  function markup(o, items, totals) {
    const split = items.findIndex(x => /^[A-Z]/.test(x[0]));
    return `<div class="ld2" role="status" aria-live="polite">${EM}<p class="ld2-t">${esc(o.title || 'Opening AranyaHR…')}</p><p class="ld2-s">${esc(o.sub || 'Fetching the latest lists')}</p><ul>
      ${items.map((x, i) => (i === split && split > 0 ? '<li class="sep"></li>' : '') + `<li data-i="${i}"><span class="s"></span><span class="t">Fetching</span><span class="n" style="${x[2] ? 'color:' + x[2] : ''}">${totals[x[0]] != null ? '0' : ''}</span><span class="w">${x[1]}</span></li>`).join('')}</ul>
      <div class="ld2-bars"><span class="lb" data-now-l>Now</span><div class="ld2-bar now"><i data-now></i></div><b data-now-p>0%</b>
        <span class="lb">Overall</span><div class="ld2-bar"><i data-all></i></div><b data-all-p>0 of ${items.length}</b></div>
      <p class="ld2-note">The first load can take a little longer. Thank you for your patience.</p></div>`;
  }
  // the numbers to count up to: those of the last load of this place in this browser, else the built-in ones; a place with none uses West Bengal's
  function totalsFor(key) {
    const t = Object.assign(builtIn(key), saved(key) || {});
    return Object.keys(t).length || !key || key === 'WB' ? t : totalsFor('WB');
  }
  /**
   * Plays the lines one after another. st: { ready, failed, totals } (filled in by run when the data comes);
   * without data (the self-running checklist) it goes at an easy pace and waits on DL/CDL until the page replaces it.
   */
  async function play(box, items, st) {
    const $ = s => box.querySelector(s), alive = () => box.isConnected;
    async function line(i, x, ms, wait) {
      const li = $(`li[data-i="${i}"]`), n = li.querySelector('.n'), bar = $('[data-now]');
      li.classList.add('go'); $('[data-now-l]').textContent = x[1].replace(/s$/, ''); bar.parentNode.style.setProperty('--c', x[2] || '#2f5233');
      const t0 = performance.now();
      for (;;) {
        if (!alive()) return;
        const el2 = performance.now() - t0;
        let k = Math.min(1, el2 / ms);
        if (wait && !st.ready) k = Math.min(k, 0.9 * (1 - Math.exp(-el2 / 2500)));   // creeps towards 90% while the server works
        const v = st.totals[x[0]];
        n.textContent = v == null ? '' : nf(v * (1 - Math.pow(1 - k, 3))); bar.style.width = k * 100 + '%'; $('[data-now-p]').textContent = Math.round(k * 100) + '%';
        if (k >= 1 || st.failed || st.ready) break;   // the data is in: no need to play the rest
        await sleep(16);
      }
      if (!alive()) return;
      const v = st.totals[x[0]]; n.textContent = v == null ? '' : nf(v);
      li.classList.replace('go', 'ok'); li.querySelector('.t').textContent = 'Fetched';
    }
    for (let i = 0; i < items.length; i++) {
      if (st.failed || !alive()) break;
      if (st.ready) {   // the data is in: tick every line left at once, with its number, and go
        for (let j = i; j < items.length; j++) { const li = $(`li[data-i="${j}"]`), v = st.totals[items[j][0]];
          li.querySelector('.n').textContent = v == null ? '' : nf(v); li.classList.remove('go'); li.classList.add('ok'); li.querySelector('.t').textContent = 'Fetched'; }
        $('[data-now]').style.width = '100%'; $('[data-now-p]').textContent = '100%'; $('[data-all]').style.width = '100%'; $('[data-all-p]').textContent = items.length + ' of ' + items.length;
        break;
      }
      const x = items[i];
      await line(i, x, SLOW, x[0] === WAIT_AT || (i === items.length - 1));
      if (alive()) { $('[data-all]').style.width = (i + 1) / items.length * 100 + '%'; $('[data-all-p]').textContent = (i + 1) + ' of ' + items.length; }
    }
  }

  function run(el, opt, promise, totalsOf) {
    const o = opt || {}, items = ITEMS.filter(x => !o.only || o.only.includes(x[0]));
    const st = { totals: totalsFor(o.key), ready: false, failed: null };
    let data;
    promise.then(d => { data = d; st.ready = true; try { const t = totalsOf ? totalsOf(d) : null; if (t) { Object.assign(st.totals, t); save(o.key, t); } } catch (e) { /* keep */ } },
      e => { st.failed = e; st.ready = true; });
    el.innerHTML = markup(o, items, st.totals);
    const box = el.querySelector('.ld2'), alive = () => box.isConnected;
    return (async () => {
      await play(box, items, st);
      while (!st.ready) await sleep(50);   // never shows the page before the data is in
      if (st.failed) { if (alive()) box.classList.add('fail'); throw st.failed; }
      if (alive()) { box.querySelector('[data-now-l]').textContent = 'Ready'; box.querySelector('[data-now-p]').textContent = '✓'; await sleep(90); }
      return data;
    })();
  }
  /**
   * The same checklist as HTML, for any page's own "loading" box: it plays by itself once it is on the page,
   * and stops when the page replaces it. opt: { key ('WB', 'C:<circle>', 'D:<division>'), only: [items] }.
   */
  const AUTO = {};
  let autoN = 0;
  function html(title, sub, opt) {
    const o = Object.assign({ title, sub }, opt || {}), items = ITEMS.filter(x => !o.only || o.only.includes(x[0])), id = 'ld' + (++autoN);
    AUTO[id] = { items, st: { totals: totalsFor(o.key), ready: false, failed: null } };
    return markup(o, items, AUTO[id].st.totals).replace('<div class="ld2"', `<div class="ld2" data-ld="${id}"`);
  }
  function startAuto(root) {
    (root.matches && root.matches('.ld2[data-ld]') ? [root] : [...(root.querySelectorAll ? root.querySelectorAll('.ld2[data-ld]') : [])]).forEach(box => {
      const a = AUTO[box.dataset.ld]; if (!a || a.started) return;
      a.started = true; play(box, a.items, a.st).then(() => { delete AUTO[box.dataset.ld]; });
    });
  }
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) startAuto(n); })))
    .observe(document.documentElement, { childList: true, subtree: true });
  // totals from the data the pages get
  const CAD = ['FR', 'DFR', 'FG', 'FV', 'CDL', 'BS', 'AS', 'DEO', 'CDLA'];
  function fromBeats(D) {   // the All beats table (Locations.gs beats_)
    const t = { circles: new Set(D.rows.map(r => r[1])).size, divisions: new Set(D.rows.map(r => r[2])).size,
      ranges: D.rows.filter(r => r[0] === 'ro').length, beats: D.rows.filter(r => r[0] === 'beat').length };
    if (D.places != null) t.places = D.places;
    CAD.forEach(c => t[c] = D.rows.reduce((a, r) => a + (r[0] === 'pl' ? 0 : r[6][c] || 0), 0));   // a place's staff are in its beat already
    return t;
  }
  function fromOverview(o, circle) {   // the dashboard and the division picker (Core.gs overview_)
    const rows = (o.rows || []).filter(r => !circle || r.circle === circle), t = { circles: new Set(rows.map(r => r.circle)).size, divisions: rows.length };
    CAD.forEach(c => t[c] = rows.reduce((a, r) => a + (r.c[c] ? r.c[c].total : 0), 0));
    return t;
  }
  function fromHome(d) {   // one division's home page (Core.gs home_)
    const t = { circles: 1, divisions: 1, ranges: (d.ranges || []).length };
    CAD.forEach(c => t[c] = (d.people || []).filter(p => p.cadre === c).length);
    return t;
  }
  window.HR_LOADING = { run, html, save, saved, fromBeats, fromOverview, fromHome };
})();
