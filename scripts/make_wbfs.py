"""
WBFS officers (DFO, ADFO and the rest) for the admins' "WBFS officers" page (#/wbfs).

Reads the WBFS civil list (Excel: Sl, Name..., ..., Present post held (col H), Remarks / phone / e-mail (col I)) and writes
apps-script/Wbfs.local.gs, which holds names, phones and e-mails. That file is git-ignored (the repo is public): it reaches
the server only by clasp push, and the server gives it to admins only.

Each serial number is placed in an AranyaHR division by hand (POSTS below: the civil list's post text is free-form).
A serial not in POSTS goes under "Other posts" with its post text as written.

    python3 scripts/make_wbfs.py "<civil list>.xlsx" [as-on text]
"""
import json, re, sys
from pathlib import Path
import openpyxl

ROOT = Path(__file__).resolve().parent.parent

# serial -> (AranyaHR division, role). Roles: DFO, ADFO, AWLW (Asst. Wildlife Warden), AFD (Asst. Field Director),
# DM (Divisional Manager, WBFDC), and others as in the list. ADFO/AD: Sl. 97-115, where the list gives only the division.
POSTS = {
    1: ('APCCF North Bengal', 'Officer (O/O APCCF)'), 2: ('WB Forest School', 'Director'), 3: ('Kurseong SC', 'DFO'),
    4: ('Coochbehar', 'DFO'), 5: ('Purba Medinipur', 'DFO'), 7: ('Medinipur Forest Corp.', 'DM'), 9: ('Silviculture Hill', 'DFO'),
    10: ('SFTI Hizli', 'Director'), 11: ('Utilization', 'DFO'), 13: ('Parks & Gardens North', 'DFO'), 15: ('DCF Legal', 'DCF'),
    16: ('24 Parganas (N)', 'DFO'), 17: ('GTA SF', 'DFO'), 18: ('Extn. Forestry', 'DFO'), 19: ('Rupnarayan', 'DFO'),
    20: ('Kharagpur', 'DFO'), 21: ('WP South I', 'DFO'), 22: ('Siliguri S.F', 'DFO'), 23: ('Durgapur', 'DFO'),
    24: ('WP South II', 'DFO'), 26: ('Jalpaiguri SC', 'DFO'), 28: ('Panchet', 'DFO'), 29: ('Bankura Forest Corp.', 'DM'),
    31: ('Howrah', 'DFO'), 32: ('PNHZP Darjeeling', 'Deputy Director'), 33: ('Raiganj', 'DFO'), 34: ('Jalpaiguri S.F.', 'DFO'),
    35: ('Publicity', 'DCF'), 36: ('Kangsabati (S)', 'DFO'), 38: ('Purulia Forest Corp.', 'DM'), 40: ('Alipurduar Forest Corp.', 'DM'),
    41: ('NTFP', 'DFO'),
    42: ('Medinipur', 'ADFO'), 43: ('Kurseong Dn.', 'ADFO'), 44: ('URF', 'ADFO'), 46: ('Burdwan', 'ADFO'), 47: ('Birbhum', 'ADFO'),
    48: ('Raiganj', 'ADFO'), 49: ('Kangsabati (N)', 'ADFO'), 50: ('Coochbehar', 'ADFO'), 51: ('Jalpaiguri', 'ADFO'),
    52: ('Zoo Garden Alipore', 'Asst. Director'), 53: ('B.T.R (West)', 'ADFO'), 54: ('Jaldapara WL', 'ADFO'), 55: ('S.T.R', 'AFD'),
    56: ('WB Zoo Authority', 'Asst. Director (Harinalaya)'), 57: ('WB Zoo Authority', 'Asst. Director (Bengal Safari)'),
    58: ('24 Parganas (S)', 'ADFO'), 59: ('Jaldapara WL', 'AWLW'), 60: ('24 Parganas (S)', 'ADFO'), 61: ('Monitoring South', 'ADFO'),
    62: ('Jhargram', 'ADFO'), 63: ('Durgapur', 'ADFO'), 64: ('Bankura (S)', 'ADFO'), 65: ('Howrah', 'ADFO'), 66: ('Utilization', 'ADFO'),
    67: ('B.T.R (East)', 'ADFO'), 68: ('Kharagpur', 'ADFO'), 69: ('Darjeeling WL', 'AWLW'), 70: ('Gorumara WL', 'ADFO'),
    71: ('Kalimpong', 'ADFO'), 72: ('Baikunthapur', 'ADFO'), 73: ('24 Parganas (N)', 'ADFO'), 74: ('Kurseong Dn.', 'ADFO'),
    75: ('Gorumara WL', 'ADFO'), 76: ('WP North', 'ADFO'), 77: ('WL HQ Division', 'AWLW-I'), 78: ('Sundarban Development Board', 'Forest Officer'),
    79: ('Silviculture South', 'ADFO'), 80: ('Kangsabati (S)', 'ADFO'), 81: ('B.T.R (West)', 'ADFO'), 82: ('Rupnarayan', 'ADFO'),
    83: ('S.T.R', 'AFD'), 84: ('Jalpaiguri', 'ADFO'), 85: ('Panchet', 'ADFO'), 86: ('B.T.R (East)', 'ADFO'), 87: ('Jhargram', 'ADFO'),
    88: ('Purulia', 'ADFO'), 89: ('Bankura (N)', 'ADFO'), 90: ('Baikunthapur', 'ADFO'), 91: ('Darjeeling', 'ADFO'),
    92: ('WL HQ Division', 'AWLW-II'), 93: ('Purba Medinipur', 'ADFO'), 94: ('Monitoring South', 'ADFO'), 95: ('Nadia-Murshidabad', 'ADFO'),
    96: ('SFTI Hizli', 'Asst. Director'),
    # 97-115: the list names only the division; marked ADFO/AD
    97: ('Darjeeling', 'ADFO/AD'), 98: ('Malda', 'ADFO/AD'), 99: ('Kalimpong', 'ADFO/AD'), 100: ('Bankura (S)', 'ADFO/AD'),
    101: ('Rupnarayan', 'ADFO/AD'), 102: ('Kharagpur', 'ADFO/AD'), 103: ('Medinipur', 'ADFO/AD'), 104: ('Panchet', 'ADFO/AD'),
    105: ('Nadia-Murshidabad', 'ADFO/AD'), 106: ('Kangsabati (S)', 'ADFO/AD'), 107: ('Purulia', 'ADFO/AD'), 108: ('WP South I', 'ADFO/AD'),
    109: ('Bankura (N)', 'ADFO/AD'), 110: ('Darjeeling WL', 'ADFO/AD'), 111: ('Kangsabati (N)', 'ADFO/AD'),
    112: ('WB Zoo Authority', 'ADFO/AD (deputation, Bengal Safari)'), 113: ('WP South II', 'ADFO/AD'), 114: ('Jalpaiguri S.F.', 'ADFO/AD'),
    115: ('WB Forest School', 'ADFO/AD'),
}

def clean(s):
    return re.sub(r'\s+', ' ', str(s or '')).strip()

def name_of(s):
    s = clean(s)
    n = re.split(r'[,\s]+\d', s, maxsplit=1)[0]
    n = re.sub(r'^(Shri|Smt\.?|Sri)\s+', '', n).strip(' ,')
    return re.sub(r'\s+', ' ', n)

def contact(s):
    s = str(s or '')
    m = re.search(r'[\w.+-]+@[\w-]+(\.[\w-]+)+', s)
    email = m.group(0).lower() if m else ''
    phones = []
    for x in re.finditer(r'(?<!\d)(0\d{2,4})\s*-\s*(\d{6,8})(?!\d)', s):   # landline, e.g. 0354 - 2332198
        phones.append(x.group(1) + '-' + x.group(2))
    for x in re.finditer(r'(?<!\d)([6-9]\d{9})(?!\d)', s):
        if x.group(1) not in phones: phones.append(x.group(1))
    dep = re.search(r'On\s+Deputation\s*-?\s*(\d+)', s, re.I)
    return email, phones, ('On deputation' if dep else '')

def main():
    src = sys.argv[1]
    as_on = sys.argv[2] if len(sys.argv) > 2 else ''
    ws = openpyxl.load_workbook(src, data_only=True).worksheets[0]
    if not as_on:
        t = clean(ws.cell(1, 1).value)
        m = re.search(r'AS ON\s+([\d.]+)', t, re.I)
        as_on = m.group(1) if m else ''
    rows, seen = [], set()
    for r in ws.iter_rows(min_row=3, values_only=True):
        if not isinstance(r[0], (int, float)): continue
        sl = int(r[0]); seen.add(sl)
        email, phones, dep = contact(r[8])
        post = clean(r[7])
        div, role = POSTS.get(sl, ('', ''))
        note = dep
        if sl == 89: note = 'Released from Darjeeling WL on 30/12/2025 to join Bankura (N)'
        if sl == 70: note = 'On PG diploma training, WII Dehradun'
        rows.append({'sl': sl, 'name': name_of(r[1]), 'role': role or 'Other', 'division': div, 'post': post,
                     'phones': phones, 'email': email, 'note': note})
    missing = [k for k in POSTS if k not in seen]
    if missing: print('In POSTS but not in the list:', missing, file=sys.stderr)
    out = ROOT / 'apps-script' / 'Wbfs.local.gs'
    out.write_text('// Made by scripts/make_wbfs.py from the WBFS civil list. Names, phones and e-mails: never in GitHub (git-ignored).\n'
                   'const WBFS_DATA = ' + json.dumps({'asOn': as_on, 'rows': rows}, ensure_ascii=False, indent=0) + ';\n')
    placed = sum(1 for x in rows if x['division'])
    print(f'{len(rows)} officers, {placed} placed in a division, {len(rows) - placed} under Other posts -> {out}')

if __name__ == '__main__':
    main()
