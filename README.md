# AranyaHR

One web app for the staff of the Directorate of Forests, West Bengal: **FR, DR/Fr, FG/HFG, Forest Volunteers, DL/CDL, Ban Sahayak, Aranya Sathi and DEO**. A user signs in for their division, circle or the state. The home page shows everyone in the division in every cadre, and can be filtered by range. Admins get an overview of every division, approvals for each cadre, users, ranges and settings.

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
 index.html   sign-in · home · admin       Core.gs  sign-in, users, divisions, ranges        AranyaHR · Users      Users · Divisions · Ranges · Settings
 officers.html  UPMC2's screens            Officers.gs    (UPMC2's code)                     AranyaHR · FR DFR FG  FR · DFR · FG-HFG · Change Log · Lists
 fv.html        FV's screens               Volunteers.gs  (FV's code)                        AranyaHR · FV         Volunteers · Change Log · Lists
 cdl.html       CDL+BS's screens           Cdlbs.gs       (CDL+BS's code, + AS and DEO)      AranyaHR · CDL+BS     DL-CDL · Ban Sahayak · Change Log · Certificates · Lists
                                                                                             AranyaHR · AS+DEO     Aranya Sathi · DEO
```

## Accounts

| Account for | Sees | Can change | Works |
|---|---|---|---|
| Division | their own division | their own division, every cadre | after the admin approves |
| Circle | every division of the circle | nothing | after the admin approves |
| State | everything | nothing | after the admin approves |
| **Superadmin** `grv` (`Config.local.gs`) | everything | everything; the only one who creates users and admins, and changes admins' accounts | always |
| **Admin** (made by the superadmin on the Users page) | everything | everything: approvals, users (not admins), ranges, settings | as soon as it is made |

- **Sign-up** is on the AranyaHR page. Every new account waits on the admin's **Users** page until it is approved; the person is emailed when it is. When a division already has a user, the form tells the new person that they will be the second user and must ask the admin to approve the account.
- **Passwords are kept as plain text**, as decided: in the Password column of the Users tab, and admins' in `Config.local.gs`. Keep the **AranyaHR · Users** sheet shared with nobody, and hide and protect its Users tab. The website shows a password only to an admin, on the Users page.
- **Users moved from CDL+BS** keep their old password. CDL+BS kept only a hash, so the hash is checked once at their next sign-in; the typed password is saved then and the hash is removed.
- **Email verification is optional.** Settings → "Email code at sign-up" (off by default) asks for a 6-digit code before the account is made. On the Users page, **Send email** mails anyone a link that marks their address as verified. "Forgot password" always sends a code.
- The server enforces all of this. A division user's request is always for their own division, whatever the website sends.

## Header

Every page has the same AranyaHR header:
- **Home**.
- **Dashboard ▾**:
  - **Division wise**: state, circle and division;
  - **Cadre wise ›** FR · DR/Fr · FG/HFG, DL / CDL and Ban Sahayak, Forest Volunteers, Aranya Sathi and DEO, or all cadres at a glance.
- **Approvals** and **Users** (admins).
- The user menu, with Ranges, Settings and Sign out.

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
- FR / DR / FG as UPMC2's information sheets, one PDF;
- every cadre as one Excel workbook, with a sheet each for officers, FV, DL - CDL, Ban Sahayak, Aranya Sathi and DEO.

Both files are made in the browser; the PDF and Excel tools load only when needed.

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
2. Add five script files and paste in the contents of `apps-script/`: `Core.gs` (replace the default `Code.gs` with it), `Officers.gs`, `Volunteers.gs`, `Cdlbs.gs`, and the private `Config.local.gs` from this computer (`Config.example.gs` is the blank template).
3. In **Project Settings (⚙)**, tick **Show "appsscript.json" manifest file in editor**, then replace it with `apps-script/appsscript.json`.
4. Select **hrSetup** and click **Run**. Allow the permissions (Sheets, sending email, the timer). For "Google hasn't verified this app", click **Advanced → Go to AranyaHR API (unsafe)**; it is your own script. The log shows each sheet, the number of divisions and users, and sets up the 10-minute `warm` timer.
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
