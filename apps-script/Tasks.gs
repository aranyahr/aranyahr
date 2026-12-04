/**
 * AranyaHR — each division's task tracker (top of the division's page), kept in the "Tasks" tab of the AranyaHR · Users sheet.
 * For each cadre of the division, four steps:
 *   ver   Verification done          ticked by the division (or an admin)
 *   dl    Sheet downloaded           ticked by the division (or an admin)
 *   sign  Signed                     ticked by the division (or an admin)
 *   mail  Mailed to APCCF, PMC       marked by the division as Sent; an admin approves it (Approved) or sends it back (Returned).
 *                                    An admin ticking it marks it Approved at once.
 * "Posting places verified" is not stored here: it comes from the Posting places list (Locations.gs, confirmed with nothing left to check).
 * One row per division, cadre and step; a step with no row is not done.
 */
const TASK = { TAB: 'Tasks' };
const TASK_COLS = [['circle', 'Circle'], ['division', 'Division'], ['cadre', 'Cadre'], ['step', 'Step'], ['state', 'State'], ['by', 'By'], ['on', 'On'],
  ['apBy', 'Approved by'], ['apOn', 'Approved on']];
const TASK_STEPS = { ver: 'Verification done', dl: 'Sheet downloaded', sign: 'Signed', mail: 'Mailed to APCCF, PMC' };
const TASK_CADRES = ['FR', 'DFR', 'FG', 'FV', 'CDL', 'CDLA', 'BS', 'AS', 'DEO'];
const TASK_ST = { done: 'Done', sent: 'Sent', approved: 'Approved', returned: 'Returned' };

function taskTab_() {
  let sh = hrTab_(TASK.TAB);
  if (!sh) {
    sh = hrSs_().insertSheet(TASK.TAB);
    sh.getRange(1, 1, 1, TASK_COLS.length).setValues([TASK_COLS.map(c => c[1])]).setFontWeight('bold').setWrap(true);
    sh.setFrozenRows(1);
  }
  return sh;
}
function taskRead_() { taskTab_(); return readTabRows_(TASK.TAB, TASK_COLS); }
const taskPub_ = r => ({ cadre: r.cadre, step: r.step, state: r.state, by: r.by, on: r.on, apBy: r.apBy, apOn: r.apOn });
/** One division's steps, for its page. */
function taskRows_(division) { return taskRead_().rows.filter(r => r.division === division && r.state).map(taskPub_); }

/** body: division, cadre, step, done (true / false). The division's own users and admins. */
function taskSet_(body, user) {
  const d = scopeDiv_(body, user); if (!d) throw new Error('Choose a division.');
  if (!canEditDiv_(user, d.division)) throw new Error('Only the division can update its tasks.');   // a circle account: its Circle HQ too
  const cadre = String(body.cadre || ''), step = String(body.step || ''), done = !!body.done;
  if (TASK_CADRES.indexOf(cadre) < 0 || !TASK_STEPS[step]) throw new Error('Unknown task.');
  const who = user.name + (user.desig ? ' (' + user.desig + ')' : '');
  hrLock_(() => {
    const t = taskRead_(), r = t.rows.find(x => x.division === d.division && x.cadre === cadre && x.step === step);
    if (step === 'mail' && r && r.state === TASK_ST.approved && !user.isAdmin && !done) throw new Error('The admin has approved this. Ask the admin to change it.');
    const state = !done ? '' : step !== 'mail' ? TASK_ST.done : user.isAdmin ? TASK_ST.approved : TASK_ST.sent;
    const row = [d.circle, d.division, cadre, step, state, done ? who : '', done ? hrNow_() : '',
      state === TASK_ST.approved ? who : '', state === TASK_ST.approved ? hrNow_() : ''];
    t.sh.getRange(r ? r._r : t.sh.getLastRow() + 1, 1, 1, row.length).setNumberFormat('@').setValues([row]);
  });
  return { division: d.division, tasks: taskRows_(d.division) };
}
/** Admins: approve (or send back) a division's "Mailed to APCCF, PMC". body: division, cadre, approve. */
function taskApprove_(body, user) {
  const d = scopeDiv_(body, user); if (!d) throw new Error('Choose a division.');
  const cadre = String(body.cadre || '');
  hrLock_(() => {
    const t = taskRead_(), r = t.rows.find(x => x.division === d.division && x.cadre === cadre && x.step === 'mail' && x.state);
    if (!r) throw new Error('The division has not marked this as mailed.');
    const col = k => TASK_COLS.findIndex(c => c[0] === k) + 1;
    t.sh.getRange(r._r, col('state')).setValue(body.approve ? TASK_ST.approved : TASK_ST.returned);
    t.sh.getRange(r._r, col('apBy'), 1, 2).setNumberFormat('@').setValues([[user.name, hrNow_()]]);
  });
  return { division: d.division, tasks: taskRows_(d.division) };
}
/** Admins: every "Mailed to APCCF, PMC" waiting for approval, for the Approvals page. */
function taskPending_() { return { rows: taskRead_().rows.filter(r => r.step === 'mail' && r.state === TASK_ST.sent).map(r => Object.assign({ circle: r.circle, division: r.division }, taskPub_(r))) }; }

/**
 * Admins: every division's task progress, for the "Task progress" page.
 * Each row: the overview's (circle, division, users, c = each cadre's counts), plus
 *   places: { ranges, beats, places, check, confirmed: {by, on} | undefined } from the Posting places list and its log (cached until the next save),
 *   tasks:  { "<cadre>|<step>": [state, date, by] } from the Tasks tab (read fresh: it is small).
 */
function taskProgress_(body, user) {
  // Faster: the Users tab is read once; and unless "Refresh" was pressed, numbers up to 2 minutes old are used after a save anywhere
  const users = readUsers_().rows, staleOk = !body.fresh;
  const ov = overview_(body, user, { users, staleOk }), key = 'hr:tpl|' + hrDataVer_();
  let pl = hrCacheGet_(key);
  if (!pl && staleOk) { const last = hrCacheGet_('hr:tpl|last'); if (last && Date.now() - last.at < 120000) pl = last.pl; }
  if (!pl) {
    pl = {};
    const blank = () => ({ ranges: 0, beats: 0, places: 0, check: 0 });
    if (locHas_()) {
      const by = locReadAll_().by;
      Object.keys(by).forEach(dv => { const rs = by[dv], p = pl[dv] = blank();
        rs.forEach(r => { if (r.level === 'Range') p.ranges++; else if (r.level === 'Beat') p.beats++; else if (r.level === 'Place') p.places++; if (LOC_CHECK_.test(r.note || '')) p.check++; }); });
      const sh = hrTab_(LOC.LOG);   // When, By, Circle, Division, Action, …: the last "Confirmed" of each division
      if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, LOC_LOG.length).getValues().forEach(r => {
        if (hrFmt_(r[4]) === 'Confirmed') { const dv = hrFmt_(r[3]); (pl[dv] = pl[dv] || blank()).confirmed = { by: hrFmt_(r[1]), on: hrFmt_(r[0]) }; }
      });
    }
    hrCachePut_(key, pl, 3600); hrCachePut_('hr:tpl|last', { at: Date.now(), pl }, 600);
  }
  const tasks = {};
  taskRead_().rows.forEach(t => { if (t.state) (tasks[t.division] = tasks[t.division] || {})[t.cadre + '|' + t.step] = [t.state, String(t.on || '').slice(0, 10), String(t.by || '').split(' (')[0]]; });
  // signed up: each division's accounts, working and waiting for approval; a Circle HQ also counts its circle's accounts (they change it)
  const acc = {}, put = (dv, st) => { const a = acc[dv] = acc[dv] || { active: 0, pending: 0 }; if (st === ST.active) a.active++; else if (st === ST.pending) a.pending++; };
  users.forEach(u => { const lv = u.level || 'Division';
    if (lv === 'Division') put(u.division, u.status);
    else if (lv === 'Circle') { const hq = circleHq_(u.circle); if (hq) put(hq.division, u.status); } });
  return { rows: ov.rows.map(r => Object.assign(r, { places: pl[r.division] || null, tasks: tasks[r.division] || {}, accounts: acc[r.division] || { active: 0, pending: 0 } })), builtAt: ov.builtAt,
    fu: fuState_(user, users) };   // the admins' follow-ups (below)
}

/**
 * Admin follow-ups, on the Task progress page: two columns, Admin 1 and Admin 2. The superadmin names each admin, links their
 * sign-in, and sets their steps (with a due date if any); the same steps apply to every division. The admin (or the superadmin)
 * ticks a step done for a division. Divisions never see these.
 *   steps:  script property "hr:fu" = { admins: [{ slot, name, account, steps: [{ id, label, due "yyyy-mm-dd" }] }] }
 *   ticks:  the "Follow-ups" tab of AranyaHR · Users: Division, Admin, Step, Done on, By (one row per tick; unticking removes it)
 */
const FU = { PROP: 'hr:fu', TAB: 'Follow-ups' };
const FU_COLS = [['division', 'Division'], ['slot', 'Admin'], ['step', 'Step'], ['on', 'Done on'], ['by', 'By']];
const FU_DEFAULT = { admins: [
  { slot: 1, name: 'Ekam Singh', account: '', steps: [{ id: 's1', label: 'Follow up with ADFO/DFO', due: '2026-12-04' }, { id: 's2', label: 'Sign up done', due: '' }, { id: 's3', label: 'Follow up done', due: '2026-12-05' }] },
  { slot: 2, name: 'Sudipta Kundu', account: '', steps: [{ id: 's1', label: 'Follow up with Division Office', due: '2026-12-04' }, { id: 's2', label: 'Sign up done', due: '' }, { id: 's3', label: 'Follow up', due: '2026-12-05' }] }] };
function fuDefs_() {
  const s = PropertiesService.getScriptProperties().getProperty(FU.PROP);
  try { return s ? JSON.parse(s) : JSON.parse(JSON.stringify(FU_DEFAULT)); } catch (e) { return JSON.parse(JSON.stringify(FU_DEFAULT)); }
}
function fuTab_() {
  let sh = hrTab_(FU.TAB);
  if (!sh) {
    sh = hrSs_().insertSheet(FU.TAB);
    sh.getRange(1, 1, 1, FU_COLS.length).setValues([FU_COLS.map(c => c[1])]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function fuRead_() { fuTab_(); return readTabRows_(FU.TAB, FU_COLS); }
/** The user's own id, as the superadmin links it: a Config.local.gs username, or an admin's email. */
const fuMe_ = user => String(user.username || user.email || '').toLowerCase();
const fuMay_ = (user, a) => !!(user.isSuper || (a.account && a.account.toLowerCase() === fuMe_(user)));
/** For taskProgress: the steps, every division's ticks, which columns this user may tick, and (superadmin) the admins to link. */
function fuState_(user, users) {
  const defs = fuDefs_(), marks = {};
  fuRead_().rows.forEach(r => { if (r.division && r.step) (marks[r.division] = marks[r.division] || {})[r.slot + '|' + r.step] = [String(r.on || '').slice(0, 10), String(r.by || '')]; });
  const out = { admins: defs.admins, marks, mine: defs.admins.filter(a => fuMay_(user, a)).map(a => a.slot) };
  if (user.isSuper) {
    const accs = hrLocal_().accounts, who = [];
    Object.keys(accs).forEach(u => { if (accs[u].role === 'admin') who.push({ id: u.toLowerCase(), name: (accs[u].name || u) + ' (' + u + ')' }); });
    (users || readUsers_().rows).forEach(r => { if (r.level === ADMIN && r.status === ST.active) who.push({ id: r.email, name: r.name + ' (' + r.email + ')' }); });
    out.accounts = who;
  }
  return out;
}
/** Superadmin: body.admins = [{ slot, name, account, steps: [{ id, label, due }] }]. */
function fuSave_(body, user) {
  if (!user.isSuper) throw new Error('Only the superadmin sets the follow-up steps.');
  const clean = (body.admins || []).slice(0, 2).map((a, i) => ({ slot: i + 1, name: String(a.name || '').trim().slice(0, 60) || 'Admin ' + (i + 1),
    account: String(a.account || '').trim().toLowerCase(),
    steps: (a.steps || []).filter(s => String(s.label || '').trim()).slice(0, 12).map((s, j) => ({
      id: /^[a-z0-9]{1,12}$/i.test(String(s.id || '')) ? String(s.id) : 's' + Date.now().toString(36) + j,
      label: String(s.label).trim().slice(0, 60), due: /^\d{4}-\d{2}-\d{2}$/.test(String(s.due || '')) ? String(s.due) : '' })) }));
  if (clean.length !== 2) throw new Error('Set both admins.');
  PropertiesService.getScriptProperties().setProperty(FU.PROP, JSON.stringify({ admins: clean }));
  return fuState_(user);
}
/** The admin of that column (or the superadmin): body = division, slot, step, done. */
function fuMark_(body, user) {
  const a = fuDefs_().admins.find(x => x.slot === Number(body.slot));
  if (!a) throw new Error('Unknown admin column.');
  if (!fuMay_(user, a)) throw new Error('Only ' + a.name + ' (or the superadmin) can tick these.');
  const step = String(body.step || ''); if (!a.steps.some(s => s.id === step)) throw new Error('Unknown step.');
  const d = scopeDiv_(body, user); if (!d) throw new Error('Choose a division.');
  hrLock_(() => {
    const t = fuRead_(), r = t.rows.find(x => x.division === d.division && String(x.slot) === String(a.slot) && x.step === step);
    if (body.done && !r) t.sh.getRange(t.sh.getLastRow() + 1, 1, 1, FU_COLS.length).setNumberFormat('@').setValues([[d.division, String(a.slot), step, hrNow_(), user.name]]);
    if (!body.done && r) t.sh.deleteRow(r._r);
  });
  return fuState_(user);
}
