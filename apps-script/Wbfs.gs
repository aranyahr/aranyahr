/**
 * WBFS officers (DFO, ADFO and the rest), circle by circle, for the admins' "WBFS officers" page (#/wbfs). Admins only
 * (superadmin and admins): Core's doPost refuses this action to everyone else.
 *
 * The names, phones and e-mails are in Wbfs.local.gs (WBFS_DATA), made by scripts/make_wbfs.py from the WBFS civil list
 * and pushed with clasp. It is git-ignored: the repository is public.
 * Each row: { sl, name, role, division (AranyaHR's name, '' for posts outside the divisions), post, phones[], email, note }.
 */
function wbfs_() {
  const data = typeof WBFS_DATA === 'undefined' ? { asOn: '', rows: [] } : WBFS_DATA;
  return { asOn: data.asOn, rows: data.rows, divs: divs_().map(d => ({ circle: d.circle, division: d.division })) };
}
