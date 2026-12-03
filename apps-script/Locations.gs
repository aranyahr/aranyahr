/**
 * Posting places: every division's ranges, beats and places (towers, camps, check posts, rest houses, nurseries…), in the
 * "Locations" tab of the AranyaHR · Users sheet. First filled from the location mapping (scripts/make_import.py → Locations.csv);
 * after that each division keeps its own list on the Posting places page: add, rename, remove, and confirm it is correct.
 *
 * One row per range (Level "Range": its Aliases are the other spellings people's lists use), per beat ("Beat") and per place
 * ("Place": Range and Beat blank = at the Division HQ; Beat blank = at the Range HQ). Every change goes to "Location changes".
 * The cadre pages offer these names when a division fills in where someone is posted; the home page matches each person's
 * range to these ranges (rangesAll_ in Core.gs).
 */
const LOC = { TAB: 'Locations', LOG: 'Location changes' };
const LOC_COLS = [['id', 'ID'], ['circle', 'Circle'], ['division', 'Division'], ['range', 'Range'], ['beat', 'Beat'], ['level', 'Level'],
  ['type', 'Place type'], ['name', 'Place name'], ['detail', 'Detail'], ['aliases', 'Aliases (other spellings, separated by ;)'], ['note', 'Note'],
  ['updOn', 'Updated on'], ['updBy', 'Updated by']];
const LOC_LOG = ['When', 'By', 'Circle', 'Division', 'Action', 'What', 'Before', 'After'];
// the kinds of place (the columns of the location mapping), and the "Place of work" each is on the DL / BS / AS / DEO pages
const LOC_TYPES = ['Protection tower', 'Protection camp', 'Floating camp', 'Forest check post (IFA)', 'PA entry check post', 'Forest rest house', 'Nursery',
  'Timber depot', 'Nature interpretation centre', 'Ecotourism centre / camp', 'Wild animal rescue centre', 'Entry ticket counter', 'Training camp',
  'Training hostel', 'Office', 'Other'];

function locTabs_() {
  const ss = hrSs_();
  [[LOC.TAB, LOC_COLS.map(c => c[1])], [LOC.LOG, LOC_LOG]].forEach(([name, head]) => {
    if (ss.getSheetByName(name)) return;
    const sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setWrap(true);
    sh.setFrozenRows(1);
  });
}
/** "Basirhat Range" -> "Basirhat HQ Beat" (brackets and the word Range left out). */
/**
 * Only a territorial range has an HQ beat. Not territorial: the circles and divisions with no jurisdiction of their own (APM, WP & GIS, Research,
 * Development, Monitoring, Soil Con, WL HQ, Other Offices, Parks & Gardens except Howrah, Circle HQs, Extn. Forestry, NTFP) and the units
 * inside a division (AFR, Land & Law Cell, mobile ranges and squads, research, zoos, parks…). The same rule is in scripts/make_import.py.
 */
const LOC_NOT_TERR_CIRCLES = ['APM', 'WP & GIS', 'Research', 'Development', 'Monitoring', 'Soil Con (N)', 'WL HQ', 'Other Offices'];
const LOC_NOT_TERR_RANGE = /\b(afr|attached|mobile|squad|squed|cell|response|rrf|rrt|eco[\s-]*tourism|research|reserach|rresearch|lab|laboratory|zoo|zoological|(?<!national )park|botanic|garden|monitoring|data\s*(base|bank)|database|planning|mpp|wood\s*based|transit|revenue|protected forest range|check\s*-?\s*post|functional|camp|catchment|legal|corp)/i;
function locTerritorial_(circle, division, range) {
  if (LOC_NOT_TERR_CIRCLES.indexOf(circle) >= 0 || (circle === 'Parks & Gardens' && division !== 'Howrah')) return false;
  if (/Circle HQ$/.test(division) || division === 'Extn. Forestry' || division === 'NTFP') return false;
  return !LOC_NOT_TERR_RANGE.test(String(range));
}
function locHqBeat_(range) {   // "Sukna Range" -> "Sukna HQ Beat"; a bracket is dropped unless it says which one: (West), (II)
  const base = String(range).replace(/\s*\((?![^)]*\b(east|west|north|south|[ivx]+|\d+)\b)[^)]*\)/gi, '').trim().replace(/\s+range$/i, '').trim();
  return (base || range) + ' HQ Beat';
}
const locHas_ = () => !!hrTab_(LOC.TAB) && hrTab_(LOC.TAB).getLastRow() > 1;

/** Every row, grouped by division (cached for an hour, one cache entry per division, as the whole tab is too big for one). */
function locRows_(division) {
  const c = CacheService.getScriptCache(), hit = c.get('hr:loc|' + division);
  if (hit) return JSON.parse(hit);
  const by = locReadAll_().by;
  return by[division] || [];
}
function locReadAll_() {
  const t = readTabRows_(LOC.TAB, LOC_COLS), by = {};
  t.rows.forEach(r => { if (r.id && r.division) (by[r.division] = by[r.division] || []).push(r); });
  const c = CacheService.getScriptCache();
  divs_().forEach(d => { try { c.put('hr:loc|' + d.division, JSON.stringify(by[d.division] || []), 3600); } catch (e) { /* too big: read again next time */ } });
  return Object.assign(t, { by });
}
function locForget_(division) { CacheService.getScriptCache().removeAll(['hr:loc|' + division, 'hr:ranges', 'hr:locsum|' + division]); }
// an entry the division is asked about ("To check" on the Posting places page; the same rule as toCheck in places.js)
const LOC_CHECK_ = /please check|from the staff lists|not in the location mapping|officers' list|staff are posted here/i;
/** For the division's home page: how many ranges, beats and places, how many to check, and whether the list is confirmed. */
function locSummary_(division) {
  if (!locHas_()) return null;
  const c = CacheService.getScriptCache(), key = 'hr:locsum|' + division, hit = c.get(key);
  if (hit) return JSON.parse(hit);
  const rows = locRows_(division), n = lv => rows.filter(r => r.level === lv).length;
  const o = { ranges: n('Range'), beats: n('Beat'), places: n('Place'), check: rows.filter(r => LOC_CHECK_.test(r.note || '')).length, confirmed: locConfirmed_(division) };
  c.put(key, JSON.stringify(o), 3600);
  return o;
}

/** The ranges of every division for matching people's ranges: [{range, keys}], from the Level "Range" rows. */
function locRanges_() {
  const out = {};
  locReadAll_().rows.forEach(r => {
    if (r.level !== 'Range' || !r.division || !r.range) return;
    (out[r.division] = out[r.division] || []).push({ range: r.range, keys: [r.range].concat(String(r.aliases || '').split(';')).map(normRange_).filter(Boolean) });
  });
  return out;
}

/**
 * The posting places of one division. body: {division, circle?, mod?} — mod: the division is named as in that module's sheet
 * (fv: "Circle HQ" …). withStaff: also the range names people's lists use that are not in the list yet (for the page).
 */
/** The division a request is about; with mod, the division is named as in that module's sheet (FV: "Circle HQ" …). */
function locScope_(body, user) {
  let b = body;
  if (body.mod && modules_()[body.mod]) {
    const canon = canonOf_(body.mod, body.circle, body.division);
    if (canon) b = { circle: canon.circle, division: canon.division };
  }
  return scopeDiv_(b, user);
}
function locations_(body, user) {
  const d = locScope_(body, user);
  if (!d) return { divisions: divs_().map(x => ({ circle: x.circle, division: x.division })) };
  const rows = locRows_(d.division).map(r => { const o = Object.assign({}, r); delete o._r; return o; });
  const out = { circle: d.circle, division: d.division, rows, types: LOC_TYPES, canEdit: locCanEdit_(user, d.division), confirmed: locConfirmed_(d.division) };
  if (body.withStaff) {   // reads every cadre's list: only when the page opens and when a spelling is joined
    const h = home_({ circle: d.circle, division: d.division }, { isAdmin: true }), odd = {}, staff = {};
    h.people.forEach(p => {
      staff[p.range] = (staff[p.range] || 0) + 1;
      if (p.range === NOT_MATCHED) { const k = String(p.rawRange).trim(); (odd[k] = odd[k] || { value: k, count: 0, cadres: {} }).count++; odd[k].cadres[p.cadre] = 1; }
    });
    out.unmatched = Object.keys(odd).map(k => ({ value: k, count: odd[k].count, cadres: Object.keys(odd[k].cadres) })).sort((a, b) => b.count - a.count);
    out.staff = staff;   // people by range ("Div HQ", a range, "Range not matched")
    // people by "range|beat" as the Explorer matches them ("range|" is the range office)
    const at = {}, atPlace = {};
    explore_({ circle: d.circle, division: d.division }, user, h).people.forEach(p => { const k = p[3] + '|' + (p[4] || ''); at[k] = (at[k] || 0) + 1;
      if (p[5]) { const q = k + '|' + String(p[5]).toLowerCase(); atPlace[q] = (atPlace[q] || 0) + 1; } });
    out.at = at; out.atPlace = atPlace;   // "range|beat|place" (lower case) -> people
  }
  return out;
}
const locCanEdit_ = (user, division) => canEditDiv_(user, division);   // Core.gs: admins, the division, or a circle account for its Circle HQ
function locConfirmed_(division) {
  const sh = hrTab_(LOC.LOG); if (!sh || sh.getLastRow() < 2) return null;
  const v = sh.getDataRange().getValues();
  for (let i = v.length - 1; i > 0; i--) if (hrFmt_(v[i][3]) === division && hrFmt_(v[i][4]) === 'Confirmed') return { by: hrFmt_(v[i][1]), on: hrFmt_(v[i][0]) };
  return null;
}

/**
 * One change to a division's list. body: {division, op, row}:
 *   add     row {level: Range|Beat|Place, range, beat, type, name, detail}
 *   edit    row {id, …the same}; renaming a range or beat renames it in its beats and places too, and keeps the old name as an alias
 *   remove  row {id}; a range or beat that still has beats or places is not removed
 *   alias   row {range, value}: a spelling used in people's lists is this range
 *   confirm the division confirms its list is correct
 *   ok      row {id}: a range or beat marked "to check" is right as it is (the mark goes)
 *   merge   row {id, into}: a range or beat is a duplicate of another: its name becomes the other's alias, its beats and places move there
 */
function locSave_(body, user) {
  const d = locScope_(body, user);
  if (!d) throw new Error('Choose a division.');
  if (!locCanEdit_(user, d.division)) throw new Error(user.level === 'Division' ? 'You can change only ' + user.division + '.' : 'Your account can only view. Changes are made by the division.');
  const op = String(body.op || ''), x = body.row || {}, s = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const by = user.name + (user.desig ? ' (' + user.desig + (user.division ? ', ' + user.division : '') + ')' : '');
  hrLock_(() => {
    const t = locReadAll_(), mine = t.by[d.division] || [], when = hrNow_(), log = [];
    const L = (action, what, before, after) => log.push([when, by, d.circle, d.division, action, what, before || '', after || '']);
    const same = (a, b) => normRange_(a) === normRange_(b) && !!normRange_(a);
    const rangeRow = name => mine.find(r => r.level === 'Range' && same(r.range, name));
    const beatKey = b => s(b).toLowerCase().replace(/\bbeat\b/g, '').replace(/[^a-z0-9]/g, '');   // "Duttar" is "Duttar Beat"
    const beatRow = (range, beat) => mine.find(r => r.level === 'Beat' && same(r.range, range) && beatKey(r.beat) === beatKey(beat) && !!beatKey(beat));
    const show = r => r.level === 'Range' ? 'Range ' + r.range : r.level === 'Beat' ? 'Beat ' + r.beat + ' (' + r.range + ')'
      : (r.type ? r.type + ': ' : '') + r.name + ' (' + (r.beat ? r.beat + ', ' + r.range : r.range ? r.range + ' Range HQ' : 'Division HQ') + ')';
    const write = r => {
      const row = t.head.map(h => { const c = LOC_COLS.find(k => k[1] === h); return c ? (r[c[0]] == null ? '' : r[c[0]]) : ''; });
      if (!r._r) r._r = t.sh.getLastRow() + 1;
      t.sh.getRange(r._r, 1, 1, t.head.length).setNumberFormat('@').setValues([row]);
    };
    const check = (r, self) => {
      r.range = s(r.range); r.beat = s(r.beat); r.name = s(r.name); r.type = s(r.type); r.detail = s(r.detail);
      if (r.level === 'Range') {
        if (!r.range) throw new Error('Write the name of the range.');
        const dup = rangeRow(r.range); if (dup && dup !== self) throw new Error('The range ' + dup.range + ' is already in the list.');
        r.beat = r.name = r.type = '';
      } else if (r.level === 'Beat') {
        if (!r.range || !rangeRow(r.range)) throw new Error('Choose the range of the beat.');
        if (!r.beat) throw new Error('Write the name of the beat.');
        r.range = rangeRow(r.range).range;
        const dup = beatRow(r.range, r.beat); if (dup && dup !== self) throw new Error('The beat ' + dup.beat + ' is already in ' + r.range + '.');
        r.name = r.type = '';
      } else if (r.level === 'Place') {
        if (!r.name) throw new Error('Write the name of the place.');
        if (r.range) { if (!rangeRow(r.range)) throw new Error('Choose a range from the list.'); r.range = rangeRow(r.range).range; }
        if (r.beat) { if (!r.range || !beatRow(r.range, r.beat)) throw new Error('Choose a beat of ' + (r.range || 'the range') + '.'); r.beat = beatRow(r.range, r.beat).beat; }
        const dup = mine.find(o => o !== self && o.level === 'Place' && o.range === r.range && o.beat === r.beat && o.name.toLowerCase() === r.name.toLowerCase());
        if (dup) throw new Error(r.name + ' is already listed there.');
      } else throw new Error('Choose what to add: a range, a beat or a place.');
    };

    if (op === 'add' || op === 'addMany') {
      // addMany: rows [{level, range, beat, type, name}] in one go (a list pasted in); every row is checked before any is written
      let list = op === 'add' ? [x] : (Array.isArray(body.rows) ? body.rows : []).slice(0, 200);
      // skipExisting: what is already listed is left out (new names written while filling in a person's posting)
      if (body.skipExisting) list = list.filter(y => {
        const lv = s(y.level);
        if (lv === 'Range') return !rangeRow(y.range);
        if (lv === 'Beat') return !beatRow(y.range, y.beat);
        const rg = y.range ? (rangeRow(y.range) || {}).range || s(y.range) : '';
        return !mine.some(o => o.level === 'Place' && o.range === rg && s(o.name).toLowerCase() === s(y.name).toLowerCase());
      });
      if (!list.length) { if (body.skipExisting) return; throw new Error('Nothing to add.'); }
      const made = list.map(y => {
        const r = { id: 'L-' + Utilities.getUuid().slice(0, 8).toUpperCase(), circle: d.circle, division: d.division, level: s(y.level), range: y.range, beat: y.beat,
          type: y.type, name: y.name, detail: y.detail, aliases: '', note: '', updOn: when, updBy: by };
        check(r, null); mine.push(r); return r;
      });
      // a new range gets its HQ beat ("Sukna Range" -> "Sukna HQ Beat"), unless one was sent with it
      made.filter(r => r.level === 'Range' && locTerritorial_(d.circle, d.division, r.range)).forEach(r => {
        if (mine.some(o => o.level === 'Beat' && o.range === r.range && /\b(hq|head ?quarters?)\b/i.test(o.beat))) return;
        const b = { id: 'L-' + Utilities.getUuid().slice(0, 8).toUpperCase(), circle: d.circle, division: d.division, level: 'Beat', range: r.range,
          beat: locHqBeat_(r.range), type: '', name: '', detail: '', aliases: '', note: "The range's HQ beat", updOn: when, updBy: by };
        mine.push(b); made.push(b);
      });
      made.forEach(r => { write(r); L('Added', show(r)); });
    } else if (op === 'edit' || op === 'remove') {
      const r = mine.find(o => o.id === s(x.id));
      if (!r) throw new Error('This entry is no longer in the list. Please reload the page.');
      if (op === 'remove') {
        const kids = r.level === 'Range' ? mine.filter(o => o !== r && same(o.range, r.range)) : r.level === 'Beat' ? mine.filter(o => o.level === 'Place' && o.range === r.range && o.beat === r.beat) : [];
        if (kids.length) throw new Error('First remove or move the ' + kids.length + ' beat(s) and place(s) under ' + (r.level === 'Range' ? r.range : r.beat) + '.');
        // staff posted there: it can be joined to another or moved, never removed
        const ppl = explore_({ circle: d.circle, division: d.division }, user).people.filter(p => r.level === 'Range' ? p[3] === r.range
          : r.level === 'Beat' ? p[3] === r.range && p[4] === r.beat : p[3] === (r.range || DIV_HQ) && (p[4] || '') === (r.beat || '') && String(p[5]).toLowerCase() === String(r.name).toLowerCase()).length;
        if (ppl) throw new Error(ppl + ' staff ' + (ppl === 1 ? 'is' : 'are') + ' posted at ' + (r.level === 'Range' ? r.range : r.level === 'Beat' ? r.beat : r.name) + '. It cannot be removed: join it to another ' + r.level.toLowerCase() + ' (if it is a duplicate) or move it.');
        const before = show(r);
        t.sh.getRange(r._r, 1, 1, t.head.length).clearContent();
        L('Removed', before);
      } else {
        const before = show(r), old = { range: r.range, beat: r.beat };
        const n = Object.assign({}, r, { range: x.range != null ? x.range : r.range, beat: x.beat != null ? x.beat : r.beat, type: x.type != null ? x.type : r.type,
          name: x.name != null ? x.name : r.name, detail: x.detail != null ? x.detail : r.detail });
        if (r.level === 'Range') n.range = x.name != null && x.range == null ? x.name : n.range;
        check(n, r);
        if (show(n) === before && n.detail === r.detail && n.type === r.type) return;
        n.updOn = when; n.updBy = by;
        // a range or beat renamed: its beats and places follow; the old name stays as a spelling of the range
        if (r.level === 'Range' && n.range !== old.range) {
          const al = String(r.aliases || '').split(';').map(s).filter(Boolean); if (al.indexOf(old.range) < 0) al.push(old.range); n.aliases = al.join('; ');
          mine.filter(o => o !== r && o.range === old.range).forEach(o => { o.range = n.range; o.updOn = when; o.updBy = by; write(o); });
        }
        if (r.level === 'Beat' && (n.beat !== old.beat || n.range !== old.range))
          mine.filter(o => o.level === 'Place' && o.range === old.range && o.beat === old.beat).forEach(o => { o.range = n.range; o.beat = n.beat; o.updOn = when; o.updBy = by; write(o); });
        Object.assign(r, n); write(r); L('Changed', show(r), before, show(r));
      }
    } else if (op === 'alias') {
      const value = s(x.value), r = rangeRow(x.range);
      if (!value) throw new Error('Nothing to add.');
      if (!r) {   // a new range with this name
        const nr = { id: 'L-' + Utilities.getUuid().slice(0, 8).toUpperCase(), circle: d.circle, division: d.division, level: 'Range', range: s(x.range) || value,
          beat: '', type: '', name: '', detail: '', aliases: s(x.range) && s(x.range) !== value ? value : '', note: 'Added from the staff lists', updOn: when, updBy: by };
        check(nr, null); write(nr); L('Added', show(nr), '', 'used in the staff lists as "' + value + '"');
        const hb = { id: 'L-' + Utilities.getUuid().slice(0, 8).toUpperCase(), circle: d.circle, division: d.division, level: 'Beat', range: nr.range,
          beat: locHqBeat_(nr.range), type: '', name: '', detail: '', aliases: '', note: "The range's HQ beat", updOn: when, updBy: by };
        if (locTerritorial_(d.circle, d.division, nr.range)) { write(hb); L('Added', show(hb)); }
      } else {
        const al = String(r.aliases || '').split(';').map(s).filter(Boolean);
        if (al.indexOf(value) < 0 && r.range !== value) { al.push(value); r.aliases = al.join('; '); r.updOn = when; r.updBy = by; write(r); L('Spelling joined', 'Range ' + r.range, '', value); }
      }
    } else if (op === 'ok') {
      const r = mine.find(o => o.id === s(x.id));
      if (!r) throw new Error('This entry is no longer in the list. Please reload the page.');
      r.note = String(r.note || '').replace(/(from the staff lists|not in the location mapping|used in the staff lists|used in the officers' list|staff are posted here)[^;]*(;|$)\s*/ig, '').replace(/please check[^;]*/ig, '').replace(/^[;\s]+|[;\s]+$/g, '');
      r.updOn = when; r.updBy = by; write(r); L('Checked', show(r), '', 'Kept as a separate ' + r.level.toLowerCase());
    } else if (op === 'merge') {
      const r = mine.find(o => o.id === s(x.id)), into = mine.find(o => o.id === s(x.into));
      if (!r || !into) throw new Error('This entry is no longer in the list. Please reload the page.');
      if (r === into || r.level !== into.level) throw new Error('Choose another ' + (r.level || '').toLowerCase() + ' to join it to.');
      const name = o => o.level === 'Range' ? o.range : o.level === 'Beat' ? o.beat : o.name;
      const addAlias = (o, names) => { const al = String(o.aliases || '').split(';').map(s).filter(Boolean);
        names.forEach(n => { n = s(n); if (n && n !== name(o) && al.indexOf(n) < 0) al.push(n); }); o.aliases = al.join('; '); o.updOn = when; o.updBy = by; write(o); };
      const drop = o => { t.sh.getRange(o._r, 1, 1, t.head.length).clearContent(); mine.splice(mine.indexOf(o), 1); };
      const moveBeat = (b, toRange) => {   // a beat into another range: joins a beat of the same name there, else moves
        const same = mine.find(o => o !== b && o.level === 'Beat' && o.range === toRange && (beatKey(o.beat) === beatKey(b.beat) || (/ HQ Beat$/.test(o.beat) && / HQ Beat$/.test(b.beat))));
        mine.filter(o => o.level === 'Place' && o.range === b.range && o.beat === b.beat).forEach(o => { o.range = toRange; o.beat = same ? same.beat : b.beat; o.updOn = when; o.updBy = by; write(o); });
        if (same) { addAlias(same, [b.beat].concat(String(b.aliases || '').split(';'))); drop(b); }
        else { b.range = toRange; b.updOn = when; b.updBy = by; write(b); }
      };
      if (r.level === 'Place') {
        addAlias(into, [r.name].concat(String(r.aliases || '').split(';'))); drop(r);
        L('Joined', show(r), '', 'Same place as ' + show(into));
      } else if (r.level === 'Beat') {
        mine.filter(o => o.level === 'Place' && o.range === r.range && o.beat === r.beat).forEach(o => { o.range = into.range; o.beat = into.beat; o.updOn = when; o.updBy = by; write(o); });
        addAlias(into, [r.beat].concat(String(r.aliases || '').split(';'))); drop(r);
        L('Joined', show(r), '', 'Same beat as ' + into.beat + ' (' + into.range + ')');
      } else {
        mine.filter(o => o.level === 'Beat' && o.range === r.range).forEach(b => moveBeat(b, into.range));
        mine.filter(o => o.level === 'Place' && o.range === r.range).forEach(o => { o.range = into.range; o.updOn = when; o.updBy = by; write(o); });
        addAlias(into, [r.range].concat(String(r.aliases || '').split(';'))); drop(r);
        L('Joined', 'Range ' + r.range, '', 'Same range as ' + into.range);
      }
    } else if (op === 'confirm') {
      L('Confirmed', mine.length + ' entries', '', 'The list of posting places is correct');
    } else throw new Error('Unknown change: ' + op);

    if (log.length) { const lg = hrTab_(LOC.LOG); lg.getRange(lg.getLastRow() + 1, 1, log.length, LOC_LOG.length).setNumberFormat('@').setValues(log); }
  });
  locForget_(d.division);
  // the staff lists are read again only when a spelling was joined (the page asks for it then)
  return locations_({ division: d.division, circle: d.circle, withStaff: !!body.withStaff && (op === 'alias' || op === 'merge') }, user);
}

/**
 * The Explorer (#/explore): everyone in one division with their range, beat and place, all cadres, plus the division's ranges and beats
 * from Posting places (so the empty ones show too). The website does the counting, so drilling down needs no more calls.
 * people: [cadre, name, designation, range, beat, place, status]; a range or beat is the Posting places name where it matches.
 */
/**
 * Every beat in the user's reach (one division, a circle, or the state; body.circle / body.division narrow it) with its staff by cadre,
 * for the Explorer's "All beats" table. rows: [circle, division, range, beat, from, {cadre: n}];
 * off: staff not at a listed beat (Division HQ, the range office, a beat or range not in the list), by cadre.
 */
function beats_(body, user) {
  // rows: [kind, circle, division, range, beat, from, {cadre: n}]; kind: hq (Division HQ) · ro (the range office, no beat given) ·
  // pl (a place, its name where `from` is; inside the counts of its beat or office) ·
  // beat (a listed beat) · odd (a beat not in the list, as written) · nm (a range not matched to the division's list)
  let list = divs_().filter(x => (!body.circle || x.circle === body.circle) && (!body.division || x.division === body.division));
  if (!user.isAdmin && user.level === 'Division') list = [{ circle: user.circle, division: user.division }];
  else if (!user.isAdmin && user.level === 'Circle') list = list.filter(x => x.circle === user.circle);
  // the finished table, as long as nothing was saved since it was made
  const scope = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, list.map(d => d.division).join('|'))).slice(0, 16);
  const key = 'hr:beats2|' + hrDataVer_() + '|' + scope, last = 'hr:beatsLast2|' + scope;
  const kept = hrCacheGet_(key); if (kept) return Object.assign(kept, { kept: true });
  // something was saved since: the last table at once (the page then asks for a fresh one with body.fresh, without waiting)
  if (!body.fresh) { const old = hrCacheGet_(last); if (old) return Object.assign(old, { kept: true, stale: true }); }
  const rows = []; let places = 0;
  HR_MEMO_ = {};
  try {
    list.forEach(d => {
      const X = explore_({ circle: d.circle, division: d.division }, user), from = {}, n = {};
      locRows_(d.division).forEach(r => { if (r.level === 'Place') places++; if (r.level === 'Beat') from[r.range + '|' + r.beat] = r.note === "The range's HQ beat" ? 'hq' : /^from the staff/i.test(r.note || '') ? 'staff' : ''; });
      X.people.forEach(p => { const k = p[3] + '|' + p[4]; (n[k] = n[k] || {})[p[0]] = (n[k][p[0]] || 0) + 1; });
      const used = {}, take = k => (used[k] = 1, n[k] || {}), names = {};
      rows.push(['hq', d.circle, d.division, '', '', '', take(DIV_HQ + '|')]);
      X.ranges.forEach(r => {
        names[r.name] = 1;
        rows.push(['ro', d.circle, d.division, r.name, '', '', take(r.name + '|')]);
        r.beats.forEach(b => rows.push(['beat', d.circle, d.division, r.name, b, from[r.name + '|' + b] || '', take(r.name + '|' + b)]));
      });
      Object.keys(n).filter(k => !used[k]).forEach(k => { const [rg, bt] = k.split('|');
        rows.push(names[rg] ? ['odd', d.circle, d.division, rg, bt, '', n[k]] : ['nm', d.circle, d.division, rg, bt, '', n[k]]); });
      // places: every listed place and every place staff wrote, under its beat ('' = the range office; range '' = the Division HQ)
      const pc = {}, pkey = (rg, bt, nm) => rg + '|' + bt + '|' + String(nm).toLowerCase();
      locRows_(d.division).forEach(r => { if (r.level === 'Place') { const k = pkey(r.range || '', r.beat || '', r.name); pc[k] = pc[k] || { rg: r.range || '', bt: r.beat || '', name: r.name, n: {} }; } });
      X.people.forEach(p => { if (!p[5]) return; const rg = p[3] === DIV_HQ ? '' : p[3], bt = rg ? p[4] || '' : '', k = pkey(rg, bt, p[5]);
        const o = pc[k] = pc[k] || { rg, bt, name: p[5], n: {} }; o.n[p[0]] = (o.n[p[0]] || 0) + 1; });
      Object.keys(pc).forEach(k => rows.push(['pl', d.circle, d.division, pc[k].rg, pc[k].bt, pc[k].name, pc[k].n]));
    });
  } finally { HR_MEMO_ = null; }
  const out = { rows, divisions: list.length, places, made: hrNow_() };
  hrCachePut_(key, out); hrCachePut_(last, out);
  return out;
}
function explore_(body, user, home) {
  const d = locScope_(body, user);
  if (!d) throw new Error('Choose a division.');
  const h = home || home_({ circle: d.circle, division: d.division }, { isAdmin: true });
  const rows = locRows_(d.division), key = b => String(b || '').toLowerCase().replace(/\bbeat\b/g, '').replace(/[^a-z0-9]/g, '');
  const ranges = rows.filter(r => r.level === 'Range').map(r => ({ name: r.range, beats: rows.filter(b => b.level === 'Beat' && b.range === r.range).map(b => b.beat) }));
  // a beat as written → the listed beat: same letters, else the same consonants (Holong = Hollong Beat), if only one beat has them
  const bone = k => k.replace(/(.)\1+/g, '$1').replace(/(?!^)[aeiou]/g, '');
  const beatsOf = {}; ranges.forEach(r => { const m = beatsOf[r.name] = { k: {}, b: {} };
    r.beats.forEach(b => { m.k[key(b)] = b; const o = bone(key(b)); m.b[o] = m.b[o] === undefined ? b : null; });
    rows.filter(b => b.level === 'Beat' && b.range === r.name).forEach(b => String(b.aliases || '').split(';').forEach(a => { if (key(a)) m.k[key(a)] = b.beat; })); });
  const office = /^(range\s*(hq|office|h\.q\.?)|hq|r\.?\s*o\.?|range|no|nil|na|n\/a|none)$/i;
  const people = h.people.map(p => {
    const rg = p.range === NOT_MATCHED ? String(p.rawRange || '').trim() || NOT_MATCHED : p.range;
    let bt = String(p.beat || '').trim(); if (office.test(bt)) bt = '';
    const m = beatsOf[rg];
    let canonBeat = bt && m ? m.k[key(bt)] || m.b[bone(key(bt))] || '' : bt;
    // not a listed beat, but the range's HQ written as a beat ("Head Quarter", "Range H.Q.", the range's own name): the range office,
    // or the range's HQ beat where it has one; "Beat under Range-I" and the like say nothing more than the range
    if (bt && !canonBeat) {
      const hqLike = /\b(hq|h\s*\/\s*q|h\.\s*q\.?|head\s*-?\s*quarters?|range\s*office|attached)\b/i.test(bt) || key(bt.replace(/\s+range$/i, '')) === key(rg.replace(/\s*\([^)]*\)/g, '').replace(/\s+range$/i, '')) || /^beat\s+under\b/i.test(bt);
      const hqBeat = hqLike && m && Object.values(m.k).find(b => / HQ Beat$/.test(b));
      canonBeat = hqLike ? hqBeat || '' : bt;
    }
    return [p.cadre, p.name, p.desig || '', rg, rg === DIV_HQ ? '' : canonBeat, String(p.spot || '').trim(), p.status || '', p.mod, p.id];
  });
  // places the same way, within each beat: the listed place first, then the spelling most people have
  const spotKey = n => key(String(n).replace(/\b(wt|watch\s*tower|tower|camp|chowki|check\s*post|cp|fc|nursery)\b/ig, ' $1 ').replace(/watch\s*tower/ig, 'wt'));
  const groups = {};
  const alias = {};   // a listed place's other spellings -> its name
  rows.filter(r => r.level === 'Place').forEach(r => { const gk = r.range + '|' + (r.beat || ''), g = groups[gk] = groups[gk] || []; g.push({ name: r.name, n: 1e6 });
    String(r.aliases || '').split(';').map(a => a.trim()).filter(Boolean).forEach(a => alias[gk + '|' + spotKey(a)] = r.name); });
  people.forEach(p => { if (p[5]) p[5] = alias[p[3] + '|' + p[4] + '|' + spotKey(p[5])] || p[5]; });
  people.forEach(p => { if (!p[5]) return; const g = groups[p[3] + '|' + p[4]] = groups[p[3] + '|' + p[4]] || []; const x = g.find(o => o.name === p[5]); x ? x.n++ : g.push({ name: p[5], n: 1 }); });
  const spotOf = {};
  const near = (a, b) => {   // at most one letter added, dropped or changed, and only for names of six letters or more
    if (a === b) return true; if (a.replace(/\D/g, '') !== b.replace(/\D/g, '')) return false; if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
  };
  Object.keys(groups).forEach(gk => { const best = [];
    groups[gk].sort((a, b) => b.n - a.n).forEach(o => { const k = spotKey(o.name), b = bone(k);
      let hit = best.find(x => x.k === k || (x.b === b || near(x.k, k)) && x.k.replace(/\D/g, '') === k.replace(/\D/g, '')); if (!hit) best.push(hit = { k, b, name: o.name });
      spotOf[gk + '|' + o.name] = hit.name; }); });
  people.forEach(p => { if (p[5]) p[5] = spotOf[p[3] + '|' + p[4] + '|' + p[5]] || p[5]; });
  return { circle: d.circle, division: d.division, ranges, people, unmatched: h.people.filter(p => p.range === NOT_MATCHED).length };
}
