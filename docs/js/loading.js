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
  const SLOW = 340, FAST = 70, WAIT_AT = 'CDL';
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

  function run(el, opt, promise, totalsOf) {
    const o = opt || {}, items = ITEMS.filter(x => !o.only || o.only.includes(x[0]));
    let totals = Object.assign(builtIn(o.key), saved(o.key) || {}), ready = false, failed = null, data;
    promise.then(d => { data = d; ready = true; try { const t = totalsOf ? totalsOf(d) : null; if (t) { totals = Object.assign(totals, t); save(o.key, t); } } catch (e) { /* keep */ } },
      e => { failed = e; ready = true; });
    const split = items.findIndex(x => /^[A-Z]/.test(x[0]));
    el.innerHTML = `<div class="ld2" role="status" aria-live="polite">${EM}<p class="ld2-t">${esc(o.title || 'Opening AranyaHR…')}</p><p class="ld2-s">${esc(o.sub || 'Fetching the latest lists')}</p><ul>
      ${items.map((x, i) => (i === split && split > 0 ? '<li class="sep"></li>' : '') + `<li data-i="${i}"><span class="s"></span><span class="t">Fetching</span><span class="n" style="${x[2] ? 'color:' + x[2] : ''}">${totals[x[0]] != null ? '0' : ''}</span><span class="w">${x[1]}</span></li>`).join('')}</ul>
      <div class="ld2-bars"><span class="lb" data-now-l>Now</span><div class="ld2-bar now"><i data-now></i></div><b data-now-p>0%</b>
        <span class="lb">Overall</span><div class="ld2-bar"><i data-all></i></div><b data-all-p>0 of ${items.length}</b></div></div>`;
    const box = el.querySelector('.ld2'), $ = s => box.querySelector(s), alive = () => box.isConnected;
    // one line: its number counts up and the "now" bar fills over `ms`; waiting (on DL/CDL) keeps both short of the end until the data is in
    async function line(i, x, ms, wait) {
      const li = $(`li[data-i="${i}"]`), n = li.querySelector('.n'), bar = $('[data-now]');
      li.classList.add('go'); $('[data-now-l]').textContent = x[1].replace(/s$/, ''); bar.parentNode.style.setProperty('--c', x[2] || '#2f5233');
      const t0 = performance.now();
      for (;;) {
        const el2 = performance.now() - t0;
        let k = Math.min(1, el2 / ms);
        if (wait && !ready) k = Math.min(k, 0.9 * (1 - Math.exp(-el2 / 2500)));   // creeps towards 90% while the server works
        const v = totals[x[0]];
        if (alive()) { n.textContent = v == null ? '' : nf(v * (1 - Math.pow(1 - k, 3))); bar.style.width = k * 100 + '%'; $('[data-now-p]').textContent = Math.round(k * 100) + '%'; }
        if (k >= 1 || failed) break;
        if (wait && ready && el2 >= ms * 0.4) { await sleep(Math.min(ms, 200)); break; }
        await sleep(16);
      }
      if (!alive()) return;
      const v = totals[x[0]]; n.textContent = v == null ? '' : nf(v);
      li.classList.replace('go', 'ok'); li.querySelector('.t').textContent = 'Fetched';
    }
    return (async () => {
      for (let i = 0; i < items.length; i++) {
        if (failed) break;
        const x = items[i], fast = ready, ms = fast ? FAST : SLOW;
        await line(i, x, ms, x[0] === WAIT_AT || (i === items.length - 1));
        if (alive()) { $('[data-all]').style.width = (i + 1) / items.length * 100 + '%'; $('[data-all-p]').textContent = (i + 1) + ' of ' + items.length; }
      }
      while (!ready) await sleep(50);   // never shows the page before the data is in
      if (failed) { if (alive()) box.classList.add('fail'); throw failed; }
      if (alive()) { $('[data-now-l]').textContent = 'Ready'; $('[data-now-p]').textContent = '✓'; await sleep(160); }
      return data;
    })();
  }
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
  window.HR_LOADING = { run, save, saved, fromBeats, fromOverview, fromHome };
})();
