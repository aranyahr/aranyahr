// AranyaHR — a division's staff list as one PDF, for the cadres the person picks:
//   page 1: summary, range-wise abstract, posting places, and three blocks to sign: data entered by, verified by (preferably the ADFO or Head Clerk), approved by (the DFO / DCF of a division; the CF / CCF or DFO / DCF of a Circle HQ: only the one that applies is printed), designation left blank;
//   every page: lines for the three initials (entered by, verified by, approved by) at the foot;
//   FR, DR/Fr, FG/HFG: an information sheet per officer, three to a page (portrait);
//   FV, DL/CDL (direct and through an agency), Ban Sahayak, Aranya Sathi, DEO: a table each with every detail, grouped by range (landscape).
// Nothing in it names the app or verification states: a division sends it once its lists are verified.
// The PDF tool (pdfmake) is loaded only when someone downloads.
(function () {
  const API = window.HR_API;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LIBS = ['https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/pdfmake.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/vfs_fonts.min.js', 'js/officers/fields.js'];
  const loaded = {};
  const script = src => loaded[src] || (loaded[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src.split('/').pop() + '. Check the internet connection.')); document.head.appendChild(s); }));
  const need = async () => { for (const src of LIBS) if (!(src.endsWith('fields.js') && window.UPMC_FIELDS)) await script(src); };

  // the cadres, in the order of the document
  const CADRES = [
    ['FR', 'Forest Rangers', 'sheet'], ['DFR', 'Deputy Rangers / Foresters', 'sheet'], ['FG', 'Forest Guards and Head Forest Guards', 'sheet'],
    ['FV', 'Forest Volunteers', 'table'], ['CDL', 'DL / CDL, engaged directly', 'table'], ['CDLA', 'DL / CDL, engaged through an agency', 'table'],
    ['BS', 'Ban Sahayaks', 'table'], ['AS', 'Aranya Sathis', 'table'], ['DEO', 'Data Entry Operators', 'table']];
  const SHORT = { FR: 'FR', DFR: 'DR/Fr', FG: 'FG/HFG', FV: 'FV', CDL: 'CDL', CDLA: 'CDL Ag.', BS: 'BS', AS: 'AS', DEO: 'DEO' };
  const C = { ink: '#191918', sub: '#76746e', faint: '#8a8882', blank: '#b8b6b0', line: '#dddbd5', head: '#2f3b2f', soft: '#f4f3f0', red: '#b42318',
    FR: '#2a5aa8', DFR: '#c2571d', FG: '#16875f' };
  const p2 = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${p2(d.getDate())}-${p2(d.getMonth() + 1)}-${d.getFullYear()}`; };
  const plain = x => String(x || '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const val = v => String(v == null ? '' : v).trim();
  const d10 = v => /^\d{2}-\d{2}-\d{4}/.test(val(v)) ? val(v).slice(0, 10) : val(v);
  const yrs = s => { const m = /^(\d{2})-(\d{2})-(\d{4})/.exec(val(s)); if (!m) return null; return Math.round((Date.now() - new Date(+m[3], +m[2] - 1, +m[1])) / (365.25 * 864e5) * 10) / 10; };

  /** Everyone in one division, from each cadre's own data. own: the division's names in each sheet (from "home"). */
  async function fetchAll(own, want) {
    const off = want.some(k => ['FR', 'DFR', 'FG'].includes(k)), fv = want.includes('FV'), cdl = want.some(k => ['CDL', 'CDLA', 'BS', 'AS', 'DEO'].includes(k));
    const [o, f, c] = await Promise.all([
      off ? API.call('off.division', { circle: own.off.circle, division: own.off.division }) : null,
      fv ? API.call('fv.load', { circle: own.fv.circle, division: own.fv.division }) : null,
      cdl ? API.call('cdl.load', { division: own.cdl.division }) : null,
    ]);
    const FL = window.UPMC_FIELDS, by = {};
    if (o) o.officers.filter(x => !x.incoming && !FL.outOfCadre(x)).forEach(x => (by[x.cadre] = by[x.cadre] || []).push(x));
    if (f) by.FV = f.rows;
    if (c) c.rows.filter(p => p.state !== 'removed').forEach(p => { const k = p.cadre === 'CDL' && p.mode === 'Through agency' ? 'CDLA' : p.cadre; (by[k] = by[k] || []).push(p); });
    return { by, schema: o ? o.schema : {} };
  }

  /* ---------------- pieces ---------------- */
  const lab = t => ({ text: t + ' ', fontSize: 6.6, color: C.faint });
  // one cell of label / value lines; the first line can be bold with no label
  const stack = pairs => { const lines = pairs.filter(([, v]) => val(v)).map(([l, v]) => l ? { text: [lab(l), { text: val(v) }] } : { text: val(v), bold: true });
    return lines.length ? { stack: lines, fontSize: 7.5, lineHeight: 1.1 } : { text: '—', color: C.blank, fontSize: 7.5 }; };
  const headRow = cols => cols.map(t => ({ text: t, bold: true, color: '#ffffff', fillColor: C.head, fontSize: 7.6 }));
  const tableLayout = { hLineWidth: () => 0.4, vLineWidth: (i, node) => i === 0 || i === node.table.widths.length ? 0.6 : 0, hLineColor: () => C.line, vLineColor: () => C.line,
    paddingLeft: () => 3, paddingRight: () => 3, paddingTop: () => 2.5, paddingBottom: () => 2.5 };
  const h2 = (t, sub) => [{ text: t, fontSize: 12, bold: true, color: C.ink, margin: [0, 0, 0, 1] }, { text: sub, fontSize: 8, color: C.sub, margin: [0, 0, 0, 5] }];

  /* ---------------- page 1 ---------------- */
  function cover(D, by, ks, rangeOf, rkey) {
    const tot = ks.reduce((a, k) => a + by[k].length, 0);
    const sum = { table: { headerRows: 1, widths: ['*', 60, 110], body: [headRow(['Cadre', 'People', 'In this document'])]
      .concat(ks.map(k => [CADRES.find(c => c[0] === k)[1], { text: String(by[k].length), alignment: 'right' }, CADRES.find(c => c[0] === k)[2] === 'sheet' ? 'Information sheets' : 'Table']))
      .concat([[{ text: 'All cadres', bold: true, fillColor: C.soft }, { text: String(tot), bold: true, alignment: 'right', fillColor: C.soft }, { text: '', fillColor: C.soft }]]) },
      layout: tableLayout, fontSize: 8, margin: [0, 0, 0, 10] };
    const ab = {}; ks.forEach(k => by[k].forEach(x => { const r = rangeOf(k, x); ab[r] = ab[r] || {}; ab[r][k] = (ab[r][k] || 0) + 1; }));
    const rs = Object.keys(ab).sort((a, b) => rkey(a) - rkey(b) || a.localeCompare(b));
    const abstract = { table: { headerRows: 1, widths: [150].concat(ks.map(() => '*'), ['*']),
      body: [headRow(['Range / office'].concat(ks.map(k => SHORT[k]), ['All'])).map((c, i) => i ? Object.assign(c, { alignment: 'center' }) : c)]
        .concat(rs.map(r => [r].concat(ks.map(k => ({ text: ab[r][k] ? String(ab[r][k]) : '·', alignment: 'center' })), [{ text: String(ks.reduce((a, k) => a + (ab[r][k] || 0), 0)), alignment: 'center' }])))
        .concat([[{ text: 'Total', bold: true, fillColor: C.soft }].concat(ks.map(k => ({ text: String(by[k].length), bold: true, alignment: 'center', fillColor: C.soft })), [{ text: String(tot), bold: true, alignment: 'center', fillColor: C.soft }])]) },
      layout: tableLayout, fontSize: 7.6, margin: [0, 0, 0, 10] };
    const p = D.places, sec = (n, t) => ({ text: n + '. ' + t, fontSize: 10.5, bold: true, color: C.ink, margin: [0, 2, 0, 4] });
    // a label and a line to write on; a printed value (e.g. the designation) sits on the line
    const field = (l, v) => ({ table: { widths: [54, '*'], heights: [24], body: [[{ text: l, fontSize: 8, color: C.sub, margin: [0, 12, 0, 0], border: [false, false, false, false] },
      { text: v || ' ', bold: !!v, fontSize: 9, margin: [0, 11, 0, 0], border: [false, false, false, true] }]] },
      layout: { hLineWidth: () => 0.7, vLineWidth: () => 0.7, hLineColor: () => C.ink, paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 2 } });
    // three blocks side by side: who entered the data, who verified it, who approved it; a hint in brackets says who should sign, the designation is left blank (14-12-2026)
    const signer = (t, hint) => ({ width: '*', stack: [{ text: t, bold: true, fontSize: 9, color: C.ink, margin: [0, 0, 0, 0] },
      { text: hint || ' \n ', fontSize: 7.5, color: C.sub, margin: [0, 1, 0, 0] }, field('Name'), field('Designation'), field('Signature'), field('Date')] });
    let n = 0;
    return [
      { text: 'Government of West Bengal · Directorate of Forests', alignment: 'center', fontSize: 9, color: C.sub },
      { text: 'Staff list', alignment: 'center', fontSize: 16, bold: true, color: C.ink, margin: [0, 2, 0, 2] },
      { text: [{ text: D.division, bold: true }, ` division · ${D.circle} circle · as on ${today()}`], alignment: 'center', fontSize: 9.5, color: C.sub, margin: [0, 0, 0, 10] },
      sec(++n, 'Summary'), sum, sec(++n, 'Range-wise abstract'), abstract,
      p && (p.ranges + p.beats + p.places) ? [sec(++n, 'Posting places'), { text: placesLine(p), fontSize: 8.5, margin: [0, 0, 0, 10] }] : '',
      { unbreakable: true, stack: [sec(++n, 'Entered, verified and approved by'),
        { text: [`The details of all ${tot} persons of `, { text: D.division, bold: true }, ` division in this document${p ? ', and the list of its posting places,' : ''} are correct as on ${today()}.`], fontSize: 8.8, margin: [0, 0, 0, 6] },
        { columns: [signer('Data entered by'), signer('Data verified by', '(preferably by the ADFO\nor the Head Clerk)'), signer('Data approved by', /Circle HQ$/i.test(D.division) ? '(by the CF / CCF\nor the DFO / DCF)' : '(by the DFO / DCF)\n ')], columnGap: 18 }] },
    ];
  }

  // "12 ranges, 40 beats and 30 other places …"; a division of offices (APM / GDD) counts its offices apart and has no beats
  function placesLine(p) {
    const plural = (k, a, b) => k + ' ' + (k === 1 ? a : b), of = p.offices || 0, rg = p.ranges - of;
    const parts = (of ? [plural(of, 'office', 'offices')] : []).concat(rg || !of ? [plural(rg, 'range', 'ranges')] : [], of && !p.beats ? [] : [plural(p.beats, 'beat', 'beats')]);
    const other = of ? 'rest houses, camps and the like' : 'camps, check posts, towers, offices';
    return parts.join(', ') + ' and ' + plural(p.places, 'other place', 'other places') + ' (' + other + ') are listed for the division.';
  }

  /* ---------------- FR, DR/Fr, FG/HFG: information sheets ---------------- */
  // every detail but the remarks and the posting-list / gradation-list reference lines
  const SEC = [['Posting', ['Present Range / Office', 'Present Beat', 'Camp / Checkpost (if any)', 'District in which Range lies', 'Home District', 'Since when in this Range', 'Since when in this Beat',
      'Since when in Camp / Checkpost', 'Additional Charge of Range', 'Since when in A/charge', "In charge of Range (name, else 'No')", 'Since when in charge of Range',
      'Additional charge of Beat(s)', 'Since when in A/charge of Beat(s)', 'Division Date', 'Circle Date']],
    ['Personal', ['Date of Birth', 'Caste', 'Qualification', 'Home District (as per DFO Report)']],
    ['Service', ['Entry in Govt Service', 'Confirmation Date', 'Rank Date (as FR)', 'Joined as DR/Fr', 'Joined as FG', 'Joined as HFG', 'Date of Retirement', 'RC', 'Training Batch', 'DR/Fr Training Batch', 'Deceased/Retired/Absconding etc']]];
  const LBL = { 'Present Range / Office': 'Range / office', 'Present Beat': 'Beat', 'Camp / Checkpost (if any)': 'Camp / check post', 'District in which Range lies': 'District of posting',
    'Home District': 'Home district', 'Since when in this Range': 'In this range since', 'Since when in this Beat': 'In this beat since', 'Since when in Camp / Checkpost': 'In camp since',
    'Additional Charge of Range': 'Additional charge of range', 'Since when in A/charge': 'Additional charge since', "In charge of Range (name, else 'No')": 'In charge of range',
    'Since when in charge of Range': 'In charge since', 'Additional charge of Beat(s)': 'Additional charge of beat(s)', 'Since when in A/charge of Beat(s)': 'Beat charge since',
    'Division Date': 'In this division since', 'Circle Date': 'In this circle since', 'Date of Birth': 'Date of birth', 'Home District (as per DFO Report)': 'Home district (DFO report)',
    'Entry in Govt Service': 'Entry into Govt service', 'Confirmation Date': 'Confirmation', 'Rank Date (as FR)': 'Rank date (FR)', 'Date of Retirement': 'Retires on',
    'RC': 'Recruitment (RR / PR)', 'Training Batch': 'Training batch', 'DR/Fr Training Batch': 'DR/Fr training batch', 'Deceased/Retired/Absconding etc': 'Service status' };
  function sheet(o, n, total, range, fields) {
    const x = o.data, col = C[o.cadre] || C.FG, FL = window.UPMC_FIELDS;
    const ry = yrs(x['Since when in this Range'] || x['Since when in this Beat']), dy = yrs(x['Division Date']);
    const home = val(x['Home District']) && x['Home District'] === x['District in which Range lies'];
    const item = f => ({ stack: [{ text: LBL[f] || f, fontSize: 6.6, color: C.faint }, val(x[f]) ? { text: d10(x[f]), fontSize: 8, color: C.ink } : { text: '—', fontSize: 8, color: C.blank }], margin: [0, 0, 0, 3.5] });
    const secs = SEC.map(([t, fs]) => [t, fs.filter(f => fields.includes(f))]);
    const post = secs[0][1], half = Math.ceil(post.length / 2);
    const title = t => ({ text: t, bold: true, fontSize: 7.6, color: col, margin: [0, 0, 0, 3] });
    const chips = [ry != null ? { text: [{ text: String(ry), bold: true }, ' yrs in range'] } : '', dy != null ? { text: [{ text: String(dy), bold: true }, ' yrs in division'] } : '',
      home ? { text: 'Posted in home district', bold: true, color: C.red } : { text: 'Not in home district' }].filter(Boolean);
    return { unbreakable: true, margin: [0, 0, 0, 7], table: { widths: ['*'], body: [
      [{ fillColor: col, margin: [6, 3, 6, 3], columns: [
        { text: FL.cleanName(x.Name), bold: true, fontSize: 11.5, color: '#ffffff', width: '*' },
        { text: [x.Designation || o.cadre, ' · HRMS ', { text: o.id, bold: true }], fontSize: 8.5, color: '#ffffff', alignment: 'right', width: 'auto', margin: [0, 2, 10, 0] },
        { text: `${n} / ${total}`, fontSize: 7.5, color: '#ffffff', alignment: 'right', width: 34, margin: [0, 2, 0, 0] }] }],
      [{ fillColor: C.soft, margin: [6, 2, 6, 2], columns: [{ text: [lab('Range'), { text: range, bold: true }], fontSize: 8, width: '*' },
        { text: chips.reduce((a, c, i) => a.concat(i ? ['   '] : [], [c]), []), fontSize: 7.6, alignment: 'right', width: 'auto' }] }],
      [{ margin: [6, 5, 6, 2], columns: [
        { width: '44%', stack: [title(secs[0][0]), { columns: [{ stack: post.slice(0, half).map(item) }, { stack: post.slice(half).map(item) }], columnGap: 8 }] },
        { width: '22%', stack: [title(secs[1][0])].concat(secs[1][1].map(item)) },
        { width: '34%', stack: [title(secs[2][0])].concat(secs[2][1].map(item)) }], columnGap: 10 }],
    ] }, layout: { hLineWidth: (i, node) => i === 0 || i === node.table.body.length ? 0.8 : 0, vLineWidth: () => 0.8, hLineColor: () => col, vLineColor: () => col,
      paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 } };
  }

  /* ---------------- the other cadres: tables ---------------- */
  const placeOf = p => {
    const pl = val(p.place) === 'Division office' && /Circle HQ$/i.test(p.division || '') ? 'Circle HQ Office' : val(p.place), nm = val(p.placeName), bt = val(p.beat);
    const where = (pl === 'Beat' || !pl) && bt ? bt + ' beat' : (pl + (nm ? ': ' + nm : '')) + (bt ? ' · ' + bt + ' beat' : '');
    return { stack: [{ text: where || '—', bold: !!where, color: where ? C.ink : C.blank }, val(p.district) ? { text: 'District: ' + val(p.district), fontSize: 6.6, color: C.faint } : ''].filter(Boolean), fontSize: 7.5 };
  };
  const TABLES = {
    FV: { head: ['Sl', 'Volunteer', 'Approval and appointment', 'Posted at', 'Work assigned'], w: [8, 52, 92, 56, 66],
      row: r => [stack([['', r.name], ['HRMS', r.hrms], ['Born', r.dob], ['Qualification', r.qual]]),
        stack([['Dept. approval', r.deptRef], ['Directorate ref', r.dirRef], ['Appointment', r.apptRef], ['Joined', r.doj]]),
        stack([['', r.placeType], ['Range', r.placeName], ['Within range', r.placeSub]]), stack([['', r.works]])] },
    OTHER: { head: ['Sl', 'Person', 'Engaged', 'Place of work', 'Duties', 'Pay (Rs)', 'Remarks'], w: [8, 46, 36, 66, 78, 16, 40],
      row: p => [stack([['', p.name], ['HRMS', p.hrms]]),
        { stack: [p.mode === 'Through agency' && val(p.agency) ? { text: val(p.agency) } : '', val(p.date) ? { text: [lab('since'), p.date] } : { text: '—', color: C.blank }].filter(Boolean), fontSize: 7.5 },
        placeOf(p), stack([['', p.duty], ['Also', (p.other || []).join(', ')], ['Details', p.details]]),
        { text: p.pay ? Number(p.pay).toLocaleString('en-IN') : '—', bold: !!p.pay, alignment: 'right', fontSize: 7.6, color: p.pay ? C.ink : C.blank }, stack([['', p.remarks]])] },
  };
  function table(k, list, rangeOf) {
    const T = TABLES[k === 'FV' ? 'FV' : 'OTHER'], W = 842 - 2 * 30, sumW = T.w.reduce((a, b) => a + b, 0), widths = T.w.map(w => w / sumW * W - 6);
    const body = [headRow(T.head)]; let sl = 0, cur = null;
    list.forEach(x => {
      const r = rangeOf(k, x);
      if (r !== cur) { cur = r; body.push([{ text: [{ text: r, bold: true }, ' · ' + list.filter(y => rangeOf(k, y) === r).length], colSpan: T.head.length, fillColor: C.soft, fontSize: 7.8 }].concat(T.head.slice(1).map(() => ({})))); }
      body.push([{ text: String(++sl), fontSize: 7.5 }].concat(T.row(x)));
    });
    return { table: { headerRows: 1, widths, body, dontBreakRows: true }, layout: tableLayout };
  }

  /* ---------------- the document ---------------- */
  async function build(D, want, onMsg) {
    await need();
    onMsg('Collecting the lists…');
    const { by, schema } = await fetchAll(D.own, want);
    const ks = want.filter(k => by[k] && by[k].length);
    if (!ks.length) throw new Error('No one is listed in the cadres you picked.');
    // each person's range, as on the division's page (the same spelling for every cadre)
    const rng = {}; D.people.forEach(p => rng[p.cadre + '|' + p.id] = p.range);
    const order = ['Div HQ'].concat((D.ranges || []).filter(r => r !== 'Div HQ'));
    const rkey = r => order.indexOf(r) < 0 ? 999 : order.indexOf(r);
    const rangeOf = (k, x) => rng[k + '|' + x.id] || 'Range not matched';
    const nameOf = (k, x) => ['FR', 'DFR', 'FG'].includes(k) ? val(x.data.Name) : val(x.name);
    ks.forEach(k => by[k].sort((a, b) => rkey(rangeOf(k, a)) - rkey(rangeOf(k, b)) || rangeOf(k, a).localeCompare(rangeOf(k, b)) || nameOf(k, a).localeCompare(nameOf(k, b))));
    onMsg('Laying out the pages…'); await new Promise(r => setTimeout(r, 0));
    const content = [cover(D, by, ks, rangeOf, rkey)];
    let n = D.places && (D.places.ranges + D.places.beats + D.places.places) ? 4 : 3;
    ks.forEach(k => {
      const [, name, kind] = CADRES.find(c => c[0] === k), list = by[k];
      if (kind === 'sheet') {
        const fields = (schema[k] || []).map(f => f.name);
        content.push({ text: '', pageBreak: 'before', pageOrientation: 'portrait' }, ...h2(`${++n}. ${name} · ${list.length} · information sheets`, 'One sheet per officer, by range. A dash is a detail not given.'));
        list.forEach((o, i) => content.push(sheet(o, i + 1, list.length, rangeOf(k, o), fields)));
      } else {
        content.push({ text: '', pageBreak: 'before', pageOrientation: 'landscape' }, ...h2(`${++n}. ${name} · ${list.length}`, `${D.division} division · grouped by range`), table(k, list, rangeOf));
      }
    });
    const doc = {
      pageSize: 'A4', pageOrientation: 'portrait', pageMargins: [30, 30, 30, 52], content,
      defaultStyle: { font: 'Roboto', fontSize: 8.5, color: C.ink, lineHeight: 1.12 },
      // every page: the three initials, then the division and the page number
      footer: (page, pages) => ({ margin: [30, 6, 30, 0], stack: [
        { columns: ['Entered by', 'Verified by', 'Approved by'].map(t => ({ width: '*', columns: [{ text: t + ':', width: 'auto', fontSize: 7.5, color: C.ink, margin: [0, 8, 4, 0] },
          { width: '*', table: { widths: ['*'], heights: [16], body: [[{ text: ' ', border: [false, false, false, true] }]] }, layout: { hLineWidth: () => 0.6, hLineColor: () => C.ink, paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 } }] })), columnGap: 24 },
        { margin: [0, 5, 0, 0], columns: [{ text: `${D.division} division · ${D.circle} circle · Staff list as on ${today()}`, fontSize: 7, color: C.sub },
          { text: `Page ${page} of ${pages}`, fontSize: 7, color: C.sub, alignment: 'right' }] }] }),
      info: { title: `${D.division} staff list`, author: 'Directorate of Forests, West Bengal' },
    };
    onMsg('Making the PDF…'); await new Promise(r => setTimeout(r, 0));
    const name = `${plain(D.division)}_staff_list_${today()}.pdf`;
    await new Promise(res => window.pdfMake.createPdf(doc).download(name, res));
    return name;
  }

  /** The download window for one division: pick the cadres, then download. D: the "home" reply ({circle, division, own, people, ranges, places}). */
  function open(D) {
    const count = k => D.people.filter(p => p.cadre === k).length, have = CADRES.filter(([k]) => count(k));
    const el = document.createElement('div'); el.className = 'scrim';
    el.innerHTML = `<div class="dialog hr-dl" role="dialog" aria-modal="true" aria-label="Download the staff list">
      <div class="dhead"><div><h2>Download the staff list</h2><div class="sub">${esc(D.division)} division · ${esc(D.circle)} circle · PDF</div></div><button class="x" aria-label="Close">×</button></div>
      <div class="dbody">
        <div class="hr-dlh"><b>Cadres to include</b><span><button type="button" class="linkish" data-all="1">All</button> · <button type="button" class="linkish" data-all="0">None</button></span></div>
        <div class="hr-dlcads">${have.map(([k, name, kind]) => `<label class="hr-dlcad"><input type="checkbox" value="${k}" checked><span><b>${esc(name)}</b><small>${count(k)} · ${kind === 'sheet' ? 'information sheets' : 'table'}</small></span></label>`).join('') || '<p class="faint">No one is listed in this division yet.</p>'}</div>
        <p class="faint hr-dlnote">Page 1 has the summary, a range-wise abstract${D.places ? ', the posting places' : ''} and blocks for the data to be signed as entered, verified and approved. Every page has lines for the three initials. Officers come as information sheets, three to a page; the other cadres as tables with every detail, grouped by range.</p>
        <button class="btn primary" id="dlGo">↓ Download PDF</button>
        <div class="hr-dlbar" hidden><div class="ibar"><i></i></div><p class="faint" id="dlMsg"></p></div>
      </div></div>`;
    document.body.appendChild(el);
    const close = () => { el.classList.remove('on'); setTimeout(() => el.remove(), 250); };
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('.x')) close(); });
    document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
    requestAnimationFrame(() => el.classList.add('on'));
    const boxes = () => [...el.querySelectorAll('.hr-dlcad input')], go = el.querySelector('#dlGo');
    const sync = () => { const n = boxes().filter(b => b.checked).length; go.disabled = !n; go.textContent = n ? `↓ Download PDF · ${n} cadre${n === 1 ? '' : 's'}` : 'Pick at least one cadre'; };
    el.querySelectorAll('[data-all]').forEach(b => b.onclick = () => { boxes().forEach(x => x.checked = b.dataset.all === '1'); sync(); });
    boxes().forEach(b => b.onchange = sync); sync();
    go.onclick = async () => {
      const want = boxes().filter(b => b.checked).map(b => b.value), bar = el.querySelector('.hr-dlbar'), msg = el.querySelector('#dlMsg');
      go.disabled = true; bar.hidden = false; bar.querySelector('.ibar').hidden = false;
      try { msg.textContent = 'Downloaded ' + await build(D, want, t => { msg.textContent = t; }); }
      catch (e) { msg.textContent = e.message || 'Something went wrong.'; }
      bar.querySelector('.ibar').hidden = true; sync();
    };
  }

  window.HR_DOWNLOAD = { open };
})();
