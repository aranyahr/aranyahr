# Testing AranyaHR on this computer, before anything goes live

Everything below runs the real Apps Script files (`apps-script/*.gs`) and the real website (`docs/`) on this computer. The Google Sheets are
stood in for by in-memory copies filled from `private/import/`. Nothing is sent to Google, and nothing you change is kept after the server stops.

## 0. Make the lists

```
python3 scripts/make_locations.py
python3 scripts/make_import.py
```

Read `private/import/Import check.xlsx` (counts by division, ranges not in the posting places, possible double entries, FV app vs return).

## 1. Automatic checks (a minute)

```
node tests/test.js          # sign-in, users, every API action, posting places, on made-up data
node tests/refresh.test.js  # the refresh from the old apps
node tests/real.test.js     # the real lists: all 72 divisions, every cadre page, posting places, and one save per cadre that must keep everything else
```

Each ends with "passed". If one prints PROBLEMS, stop and fix them first.

## 2. Try it by hand

```
node tests/devserver.js 8782 --real
```

Open http://localhost:8782. Sign in as the admin of `Config.local.gs`, or as a division: the server prints a test user for every division
(`dfo.<n>@test.local`, password `testpass1`; e.g. dfo.55 is S.T.R, dfo.41 Kurseong Dn., dfo.15 Medinipur).

Tick these off for two or three divisions (one big, one small, one Circle HQ):

**Home page (division user)**
- [ ] The numbers per cadre look right for the division.
- [ ] The range chips are the division's real ranges; few people are under "Range not matched".
- [ ] "Download staff list" works.

**Posting places**
- [ ] The ranges, beats and places are the division's own.
- [ ] Add a place at a Range HQ and in a beat; press Enter and add the next one; paste three names at once.
- [ ] Rename a beat in place (its places move with it); remove a place, then Undo; move a place to another beat with ⋯.
- [ ] "Ranges in the staff lists that are not in this list": join one to a range, add one as a new range; the home page then shows those people in it.
- [ ] Confirm the list; the page says who confirmed and when.
- [ ] A circle account (make one as admin on the Users page) can view but not change.

**Forest Volunteers**
- [ ] The list, dates of birth, qualifications and references are as in the FV app; ✓ on the verified ones.
- [ ] Open a volunteer: HRMS ID is there; the place of posting is the same three dropdowns; a tower is kept as "Place: …", a camp as "Camp: …".
- [ ] Change something, Save; reload: the change and every ✓ are still there.
- [ ] Verify a volunteer whose details are complete.
- [ ] Range name and the beat / camp: "＋ Add a new …" adds to Posting places when the list is saved (only for the volunteers you changed).

**DL / CDL, Ban Sahayak, Aranya Sathi, DEO** (cdl.html and cdl.html?set=sathi)
- [ ] Open a person: HRMS ID (where the return had one), range, beat and place as in the return.
- [ ] "Find the place": type a few letters, pick a place; Posted at, range, beat, place of work and name fill in. Save, reopen: it stayed.
- [ ] Range, beat and "Name of the place" offer the division's names; picking a listed place sets the place of work (a tower → Watch tower).
- [ ] Posted at → Beat → Place: each dropdown lists only what is under the one before; Division HQ and Range HQ end it; Place of work fills itself (a tower → Watch tower). A posting not in the list shows "as written now".
- [ ] "＋ Add a place" (or beat, range): type a name close to an existing one ("Bagna Kamp"): it is listed with "Use this one"; add a really new one: it is chosen at once and is in Posting places.
- [ ] Edit and Save; Save & verify; "Mark as not working"; certify the list.
- [ ] Agency workers show Mode "Through agency" and the agency's name.

**Admin**
- [ ] Dashboard (Division wise and Cadre wise) opens and the totals match `Import check.xlsx`.
- [ ] Approvals, Users, Ranges, Posting places for any division.

## 3. What only the live Google side can show

The local copy cannot show how Google Sheets reads the CSV files, Apps Script's own time and size limits on the full lists, or email.
For those, before the real switch: copy the five AranyaHR sheets in Drive, make a second Apps Script deployment that points at the copies
(`Config.local.gs` SHEET_IDS), load the CSVs into the copies as in the README, and open the website locally with that deployment's /exec
URL in `docs/js/config.js`. When that works, do the same on the real sheets.
