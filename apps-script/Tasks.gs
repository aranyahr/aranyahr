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
  if (!user.isAdmin && !(user.level === 'Division' && user.division === d.division)) throw new Error('Only the division can update its tasks.');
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
