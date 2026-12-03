# AranyaHR

One web app for the staff of the Directorate of Forests, West Bengal: **FR, DR/Fr, FG/HFG, Forest Volunteers, DL/CDL, Ban Sahayak, Aranya Sathi and DEO**. A user signs in for their division, circle or the state. The home page shows everyone in the division in every cadre, and can be filtered by range. Admins get an overview of every division, approvals for each cadre, users and ranges.

AranyaHR is built from the three earlier apps. Their code is reused with small changes, and their screens, sheet tabs and columns stay the same:

| Earlier app | In AranyaHR | Sheet in the AranyaHR folder |
|---|---|---|
| UPMC2 | `apps-script/Officers.gs`, `docs/officers.html` | AranyaHR · FR DFR FG |
| FV | `apps-script/Volunteers.gs`, `docs/fv.html` | AranyaHR · FV |
| CDL+BS | `apps-script/Cdlbs.gs`, `docs/cdl.html` | AranyaHR · CDL+BS |
| (new) Aranya Sathi, DEO | the CDL+BS code and screens: `docs/cdl.html?set=sathi` | AranyaHR · AS+DEO |
| (new) sign-in, users, home | `apps-script/Core.gs`, `docs/index.html`, `docs/js/shell.js` | AranyaHR · Users |

```
GitHub Pages (docs/)                 ──►  "AranyaHR API" (one Apps Script project)   ──►  Google Drive folder "AranyaHR"
 index.html   sign-in · home · admin       Core.gs  sign-in, users, divisions, ranges        AranyaHR · Users      Users · Divisions · Ranges · Settings · Tasks
 officers.html  UPMC2's screens            Officers.gs    (UPMC2's code)                     AranyaHR · FR DFR FG  FR · DFR · FG-HFG · Change Log · Lists
 fv.html        FV's screens               Volunteers.gs  (FV's code)                        AranyaHR · FV         Volunteers · Change Log · Lists
 cdl.html       CDL+BS's screens           Cdlbs.gs       (CDL+BS's code, + AS and DEO)      AranyaHR · CDL+BS     DL-CDL · Ban Sahayak · Change Log · Certificates · Lists
                                                                                             AranyaHR · AS+DEO     Aranya Sathi · DEO
```

## Accounts

| Account for | Sees | Can change | Works |
|---|---|---|---|
| Division | their own division | their own division, every cadre | after the admin approves |
| Circle | every division of the circle | its own Circle HQ, every cadre | after the admin approves |
| State | everything | nothing | after the admin approves |
| **Superadmin** `grv` (`Config.local.gs`) | everything | everything; the only one who creates users and admins, and changes admins' accounts | always |
| **Admin** (made by the superadmin on the Users page) | everything | everything: approvals, users (not admins), ranges | as soon as it is made |

- **Sign-up** is on the AranyaHR page. Every new account waits on the admin's **Users** page until it is approved; the admin tells the person (the app sends no e-mail). When a division already has a user, the form tells the new person that they will be the second user and must ask the admin to approve the account.
- **Passwords are kept as plain text**, as decided: in the Password column of the Users tab, and admins' in `Config.local.gs`. Keep the **AranyaHR · Users** sheet shared with nobody, and hide and protect its Users tab. The website shows a password only to an admin, on the Users page.
- **Users moved from CDL+BS** keep their old password. CDL+BS kept only a hash, so the hash is checked once at their next sign-in; the typed password is saved then and the hash is removed.
- **The app sends no e-mail.** No sign-up codes, approval mails or password-reset codes. A user who forgets the password asks the admin, who sets a new one on the Users page (**Set password**); that also lifts a lock-out after wrong attempts.
- The server enforces all of this. A division user's request is always for their own division, whatever the website sends.

## Header

Every page has the same AranyaHR header:
- **Home**.
- **Dashboard ▾**:
  - **Division wise**: state, circle and division;
  - **Cadre wise ›** FR · DR/Fr · FG/HFG, DL / CDL and Ban Sahayak, Forest Volunteers, Aranya Sathi and DEO, or all cadres at a glance.
- **Approvals** and **Users** (admins).
- The user menu, with Ranges and Sign out.

Division users get **Lists ▾** with their own division's four cadre pages instead of Dashboard. On a cadre's page, that cadre's own bar sits just below as a sub-header, with its name and its own links (dashboard, reports, approvals, change log, help). On phones the header folds into a ☰ menu.

## Dashboard (`#/dash`)

For admins, and read-only for circle and state accounts (a circle account sees its own circle).

Two choices at the top:
- **By division:** described below.
- **By cadre:** one card per cadre group, with its numbers across the state, opening that group's own dashboard:
  - FR / DR / FG (UPMC2's dashboard, reports and approvals);
  - DL / CDL and BS;
  - Aranya Sathi and DEO (the same screens as DL / CDL);
  - FV.

**Download staff list** (on a division's home page and on its dashboard view):
one PDF, for the cadres the person ticks (`docs/js/download.js`):
- page 1: a summary by cadre, a range-wise abstract, the posting places, and a "Verified by" block (name, designation, office, mobile, signature, date);
- FR, DR/Fr, FG/HFG: an information sheet per officer, three to a page, with every detail but the remarks and the posting-list / gradation-list lines;
- FV, DL/CDL (direct and through an agency), Ban Sahayak, Aranya Sathi, DEO: a landscape table each with every detail, grouped by range.
It names neither the app nor verification states: a division sends it once its lists are verified. Made in the browser; the PDF tool loads only when needed.

**Circle HQs** (`apps-script/CircleHq.gs`): every circle has a division "<circle> Circle HQ" (WL HQ's is "WL HQ Division"; Other Offices has none), listed in the officers', FV and DL/CDL sheets so any staff can be added. A circle account changes its own Circle HQ and only views the rest of its circle. `hrCircleHqs()` adds what is missing; the 10-minute timer runs it once after a deploy.

**Task tracker** (top of a division's page, `apps-script/Tasks.gs`, "Tasks" tab of AranyaHR · Users): Posting places verified (from the Posting places list), and per cadre
Verification done · Sheet downloaded · Signed (ticked by the division) · Mailed to APCCF, PMC (marked by the division, approved or returned by an admin; listed on Approvals).

- **Verification rounds:** `hrNewRound()` (`apps-script/Round.gs`) starts a new round. Each person's verification moves to *Earlier verification / on / by*, and everyone is to be verified again. Anyone verified in an earlier round but not yet in this one shows in yellow: a yellow tick, "Last verified Oct 2026", and a **Verified earlier only** filter on the division page and on each cadre's list. The Progress dashboard counts them separately, in yellow, and has a switch, **Verified: This round · Now or earlier**, that counts them as verified (`#/dash?ver=once`).
- **Three levels:** State → circle → division. Use the selectors at the top, or click any circle or division in a chart or table.
- **Two lenses:**
  - **Progress:** how much of each list is filled and verified, and who to follow up with. It has:
    - % verified, divisions complete, divisions not started, changes awaiting the admin, divisions with a user, and divisions with no save for 7+ days;
    - progress by circle or division, worst first;
    - divisions grouped by % verified;
    - when each division last saved;
    - a division × cadre heatmap;
    - a card for each cadre;
    - a sortable table of every division.
  - **Workforce:** who is where. It has:
    - people by cadre and by group;
    - people by circle or division, stacked by cadre;
    - where no one has been listed yet for a cadre;
    - a division × cadre count table.
- **Cadre filter:** one cadre, or all eight, applies to every chart. Each cadre keeps the same colour everywhere.
- **One division:** progress by cadre and by range, a range × cadre heatmap, people by range, and links to each cadre's page.
- **CSV** downloads what is in view, division by cadre.
- The filters are kept in the address, so a link opens the same view.

Preview it on a larger set of made-up data with `node tests/devserver.js 8781 --big`.

**Making admins:** only on the website, by `grv`.
- **Users → + Create user → Admin** makes a new admin.
- **Make admin** on any active user turns them into one.
- **Remove admin** puts them back to their own division or circle account.

A change of role signs the person out at once. Other admins can see admin rows but can't change, disable or reset them.

## Divisions and ranges

- **Divisions tab:** one row per division, with its name in each sheet (`In FR DFR FG`, `In FV`, `In CDL+BS`, each as `Circle | Division`). `hrSetup()` fills it the first time by matching names; **check it and fill any blank cell by hand.**
- **Ranges tab:** Circle, Division, Range, and other spellings of it separated by `;`. `hrSetup()` fills it the first time with every spelling found in the sheets, one row each, so **merge the rows that are the same range** (move a spelling into the Aliases of the other row and delete its row), or do it on the **Ranges** page.
- Each person's range is matched through these tabs. A spelling that matches nothing shows as **Range not matched** until an admin joins it to a range on the Ranges page. The cadre sheets are never rewritten.
- A range chosen on the home page carries over to the FR/DR/FG and CDL pages. The FV page always shows the whole division, because FV saves the division's list as a whole.

## Setup (once)

The sheets are already made, in Drive → **AranyaHR** (owned by aranyahr.pmc@gmail.com). Their IDs are in the private `apps-script/Config.local.gs`.

### 1. Apps Script API
1. Go to https://script.google.com, signed in as aranyahr.pmc@gmail.com. Click **New project** and rename it `AranyaHR API`. Move it into the AranyaHR folder in Drive (optional).
2. Add the script files and paste in the contents of `apps-script/`: `Core.gs` (replace the default `Code.gs` with it), `Locations.gs`, `Officers.gs`, `Volunteers.gs`, `Cdlbs.gs`, `Refresh.gs`, and the private `Config.local.gs` from this computer (`Config.example.gs` is the blank template).
3. In **Project Settings (⚙)**, tick **Show "appsscript.json" manifest file in editor**, then replace it with `apps-script/appsscript.json`.
4. Select **hrSetup** and click **Run**. Allow the permissions (Sheets, Drive read-only, the timer). For "Google hasn't verified this app", click **Advanced → Go to AranyaHR API (unsafe)**; it is your own script. The log shows each sheet, the number of divisions and users, and sets up the 10-minute `warm` timer.
5. Check the **Divisions** and **Ranges** tabs of AranyaHR · Users (see above).
6. **Deploy → New deployment → ⚙ → Web app**: Execute as **Me**, Who has access **Anyone**. Copy the URL that ends in `/exec`.

### 2. Website
1. Put the `/exec` URL in `docs/js/config.js` (`API_URL`).
2. Push to GitHub (`aranyahr/aranyahr`). In **Settings → Pages**: Source **Deploy from a branch**, branch `main`, folder `/docs`.
3. For **aranyahr.forestwb.in**: add a DNS CNAME record `aranyahr` → `aranyahr.github.io`, then put `aranyahr.forestwb.in` in `docs/CNAME` and push.

### Changing the script later
Paste the changed files, run **hrSetup** once, then **Deploy → Manage deployments → ✎ → Version: New version → Deploy**. The `/exec` URL stays the same.

### Admin password
In `Config.local.gs`, set `password: '…'` in the admin's entry (or keep the `salt` and `hash` copied from UPMC2, which still work). No redeploy is needed.

## Posting places

Each division's ranges, beats and places (towers, camps, check posts, rest houses, nurseries, depots, research sites…) are in the **Locations** tab of AranyaHR · Users, with every change in **Location changes** (`apps-script/Locations.gs`).
- **Posting places page** (`#/places`; home page button, and the Lists ▾ / user menu): the division's Division HQ, ranges (with how many staff are posted in each), Range HQs, beats and places. The division keeps it right:
  - **add** right where a thing belongs (“+ Add a place” under a beat): Enter adds it and the box stays open for the next; **paste a list**, one per line, to add many at once;
  - **rename** in place (✎); renaming a range or beat moves its beats and places with it, and the old name stays as a spelling of the range;
  - **remove** (×) with **Undo**; **⋯** changes a place's kind and details, or moves it to another beat or range;
  - every change shows at once and is saved in the background (“Saving…” / “All changes saved”);
  - **confirm** the list is correct. Circle and state accounts view; admins can change any division's list.
- **Ranges in the staff lists that are not in the list** are shown on that page: the division says which range each is, or adds it as a new range. (This is what the admin's Ranges page did; it now writes to Locations too.)
- **Matching:** each person's range is matched to a Locations range by its name or one of its other spellings. Until the Locations tab has rows, the Ranges tab is used as before.
- **Cadre pages:** where a person is posted is one line of three dropdowns (`docs/js/locpick.js`): **Posted at** (Division HQ, or a range) → **Beat** (Range HQ, or a beat) → **Place** (Beat office, or a place in the beat, shown with its kind). Each ends with **＋ Add …**, which opens a pop-up (Division › Range › Beat › kind of place › name) listing **similar names already in the division** with a "Use this one" button, so nothing is added twice; the similarity is a fixed formula (generic words left out, spelling variations evened out, letter pairs and edit distance), not AI. The new entry goes into Posting places at once. On the DL / BS / AS / DEO form the place of work follows from the kind of place; the FV form keeps Div HQ, Range HQ, "Beat: …", "Camp: …" or "Place: …". A value not in the list yet is shown "as written now".

## Rebuilding the lists from the November 2026 returns

`python3 scripts/make_locations.py` then `python3 scripts/make_import.py` make `private/import/` (never in GitHub): one CSV per tab, each with its heading row, and `Import check.xlsx` (counts by division, range spellings not in Locations, possible double entries, FV app vs return). Posting places use the division's names from the location mapping where they match; everyone starts unverified (FV keeps the verification done in the FV app).

**Test everything on this computer first: see [TESTING.md](TESTING.md)** (automatic checks on the real lists with `node tests/real.test.js`, and a checklist to try by hand). In short: `node tests/devserver.js 8782 --real`, then open http://localhost:8782. It runs the real Apps Script files on in-memory sheets filled from `private/import/`, as the live sheets will be after loading. Sign in as the admin of `Config.local.gs`, or as any division with the test user it prints (`dfo.<n>@test.local`, password `testpass1`). Changes are kept in memory only and are gone when it stops; nothing is sent to Google.

**Code first:** paste `Core.gs`, the new `Locations.gs`, `Volunteers.gs`, `Cdlbs.gs` and `Officers.gs` into the Apps Script project, run **hrSetup** (it adds the Locations and Location changes tabs), deploy a new version, and push `docs/`.

Then load one file at a time, smallest first:

| Order | File | Sheet → tab | Notes |
|---|---|---|---|
| 0 | `Other Offices - Divisions tab.csv`, `Other Offices - CDL+BS Lists tab.csv`, `Other Offices - FV Lists tab.csv` | AranyaHR · Users → Divisions; AranyaHR · CDL+BS → Lists; AranyaHR · FV → Lists | **append** these rows (Import location: *Append to current sheet*): the "Other Offices" circle and its 13 offices as UPMC2 lists them (PCCF HoFF, the Forest Development Corporations, GTA SF, the zoos, PGLI, DCF Legal, Sundarban Development Board…), so their 25 officers and Alipore Zoo's 61 Ban Sahayaks have a division |
| 1 | `Locations.csv` (about 2,900) | AranyaHR · Users → Locations | every division's ranges (each with its HQ beat), beats and places, with the other spellings the lists use |
| 1 | `Officers FR.csv`, `Officers DFR.csv`, `Officers FG-HFG.csv`, `Officers Change Log.csv`, `Officers Lists.csv` | AranyaHR · FR DFR FG → FR, DFR, FG-HFG, Change Log, Lists | the UPMC2 sheet (`raw_data/UPMC2*.xlsx`) as it is: 458 FR, 592 DR/Fr, 679 FG/HFG with their verification. Paste `Officers.gs` (UPMC2's "Remove from cadre", 04-11-2026) |
| 2 | `Volunteers.csv` (577) and `FV Change Log.csv` | AranyaHR · FV → Volunteers, Change Log | the FV app's sheet (`raw_data/Forest Volunteers.xlsx`, with its verification) + HRMS ID, missing postings and 4 new names from the FV return |
| 3 | `Aranya Sathi.csv` (1,542) | AranyaHR · AS+DEO → Aranya Sathi | |
| 4 | `Ban Sahayak.csv` (1,500) | AranyaHR · CDL+BS → Ban Sahayak | |
| 5 | `DL-CDL.csv` (3,894, with the Agency return) | AranyaHR · CDL+BS → DL-CDL | |

To load a file: open the tab, **File → Import → Upload**, choose the file, set **Import location: Replace current sheet**, **untick "Convert text to numbers, dates, and formulas"**, then **Import data**. DEO is not rebuilt (no new return).

## Loading the Aranya Sathi (PDL) and DEO lists

`python3 scripts/make_asdeo_import.py raw_data` makes `private/AS_import.csv` and `private/DEO_import.csv`. Both folders are on this computer only and never in GitHub.
- **Aranya Sathi:** from `PDL List.xlsx`, sheet "Final Remuneration (1555)": all 1,555 people.
  - Mode is Direct; the engagement date and the pay as on 01-01-2026 are filled in.
  - Remarks carry category, G.O., date of birth and retirement.
  - The 3 marked "Died" are *Removal pending, reason Deceased*, waiting for the admin.
  - People with an unclear status in the list are marked "please check" in Remarks.
- **DEO:** from `DEO.xlsx`: all 184 people.
  - Project staff (WBFBCP, SFDA, CAMPA, watershed) and PCCF HoFF are under **APM Circle HQ**; the others are in their own division.
  - Main duty is Others (data entry / software support). The 2020 pay is in Remarks.
- Divisions then fill in district, range, place and duty, and verify, as for DL / CDL.

To load them:
1. Open **AranyaHR · AS+DEO** and click the **Aranya Sathi** tab.
2. Go to **File → Import → Upload**, choose `private/AS_import.csv`, and set:
   - Import location: **Append to current sheet**;
   - Separator type: **Comma**;
   - **untick "Convert text to numbers, dates, and formulas"**.

   Then click **Import data**.
3. Do the same on the **DEO** tab with `private/DEO_import.csv`.
4. In Apps Script, run **hrSetup**, which reads the new rows into the cache.

## Bringing in work done in the old apps (FV and Ban Sahayak)

`apps-script/Refresh.gs` copies into AranyaHR what divisions entered in the old FV and CDL+BS apps since the copies were made (29-10-2026 12:41). It only reads the old sheets.
1. In Apps Script, add `Refresh.gs`, and put `OLD_SHEET_IDS` in `Config.local.gs` (see `Config.example.gs`).
2. Run **refreshFromOldCheck**. The log (View → Execution log) says, for FV and for Ban Sahayaks, how many people would be added, updated, removed and kept, with examples. Nothing is written.
3. If that looks right, run **refreshFromOld**. It matches people by ID:
   - when a person is in both sheets, the later "last updated" wins;
   - people added in the old app come in;
   - people the old app removed go out;
   - people saved in AranyaHR after the copy stay.

   It also adds the old Change Log and certificate rows that AranyaHR doesn't have yet, and rebuilds the cache.

You can run it as often as needed (again on cut-over day). A second run changes nothing. Tested by `node tests/refresh.test.js`.

## Before going live (cut-over)

The old apps still write to the old sheets, so the copies in the AranyaHR folder fall behind. On the day:
1. Replace `docs/index.html` in the upmc2, fv and cdlbs repos with a short page that links to AranyaHR.
2. Copy the latest people tabs, Change Log and Certificates from the old sheets into the AranyaHR copies, then run **hrSetup** to rebuild the caches.
3. Anyone who signed up on CDL+BS since the copy: add them to the Users tab (or clear the Users tab and run hrSetup, which moves them all again).

The old sheets stay as they are, as a backup.

## Local preview and tests
```bash
node tests/test.js
```
This runs the real `.gs` files against made-up sheets and checks sign-up, approval, the division lock, ranges, AS/DEO and settings.

```bash
node tests/devserver.js 8780
```
This serves the website at http://localhost:8780 on the same made-up sheets. Sign in as the admin in your private `Config.local.gs` (if it is not on the computer: `grv` / `admin-pass-1`) or `old@x.in` / `oldpassword` (a Kurseong division user moved from CDL+BS). With `API_URL` empty, or `?demo` in the address, the cadre pages run on their own demo data instead.
