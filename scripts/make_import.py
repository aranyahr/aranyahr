"""Rebuilds the AranyaHR lists from the November 2026 returns in raw_data/, and the Locations tab from private/Locations.xlsx.

    python3 scripts/make_import.py            (needs openpyxl; run scripts/make_locations.py first)

Writes private/import/ (real names: never in GitHub):
    DL-CDL.csv        -> AranyaHR · CDL+BS, tab DL-CDL       DL file + the Agency file (mode "Through agency")
    Ban Sahayak.csv   -> AranyaHR · CDL+BS, tab Ban Sahayak  Banasahayak file
    Aranya Sathi.csv  -> AranyaHR · AS+DEO, tab Aranya Sathi PDL (Aranyasathi) file, with date, pay and remarks from old/PDL List.xlsx
    Volunteers.csv    -> AranyaHR · FV, tab Volunteers       the FV app's sheet (Forest Volunteers.xlsx) + HRMS ID, postings and new names from the FV return
    FV Change Log.csv -> AranyaHR · FV, tab Change Log       the FV app's change log
    Locations.csv     -> AranyaHR · Users, tab Locations     ranges (with the other spellings the lists use), beats and places of every division
    Import check.xlsx    what to look at: counts by division, ranges not in Locations, possible double entries
Each CSV has its heading row: import it with "Replace current sheet". DEO is not rebuilt (no new file).
Everyone starts unverified; divisions check and verify. Posting places use the division's Locations names where they match.
"""
import csv, datetime, json, os, re, secrets, sys
from collections import Counter, defaultdict
from pathlib import Path
import openpyxl

HERE = Path(__file__).resolve().parent.parent
RAW, PRIV = HERE / 'raw_data', HERE / 'private'
OUT = PRIV / 'import'
sys.path.insert(0, str(Path(__file__).resolve().parent))
from duty_classify import classify   # noqa: E402  (the DL duty classifier made for the first DL list)

NOW = datetime.datetime.now().strftime('%d-%m-%Y %H:%M:%S')
BY = 'Import: returns of Nov 2026'
clean = lambda s: re.sub(r'\s+', ' ', str(s if s is not None else '')).strip()
NIL = re.compile(r'^(nil+|na|n\.?a\.?|n/a|-+|_+|\.{2,}|…|x|nr|range|no|none|nill|not applicable|ni|0|yes|y|ü|√|✓)$', re.I)
def nil(s):
    t = clean(s).strip(' .')
    return not t or bool(NIL.match(t))
def money(v):
    """8580, "8,580/-", "Rs. 6600/-" -> 8580 / 6600; anything else (two amounts, words) -> None"""
    if isinstance(v, (int, float)): return int(round(v)) if v else None
    t = re.sub(r'(?i)rs\.?|/-|,|\s', '', clean(v))
    return int(round(float(t))) if re.fullmatch(r'\d+(\.\d+)?', t) else None
key = lambda s: re.sub(r'[^a-z]', '', re.sub(r'^(sri|shri|swmt|smt|sm|mr|mrs|ms|kumari|md)\b\.?\s*', '', re.sub(r'\([^)]*\)', '', clean(s).lower())))
mark = lambda v: clean(v) and not re.match(r'^(na|n/a|nil|-|no)$', clean(v), re.I)   # a ticked / filled cell

# ------------------------------------------------------------------ divisions (AranyaHR names = the CDL+BS sheet's names)
LISTS = json.load(open(PRIV / 'lists.json'))['circles']
APP = {(c['circle'], d) for c in LISTS for d in c['divisions']}
CIRCLE = {'P&G': 'Parks & Gardens', 'Parks & Gardens Circle': 'Parks & Gardens', 'SC (N)': 'Soil Con (N)', 'SC (North)': 'Soil Con (N)',
          'Wildlife (N)': 'Wild Life North', 'Wildlife (North)': 'Wild Life North', 'Wildlife North': 'Wild Life North', 'WL North': 'Wild Life North',
          'WL (HQ)': 'WL HQ', 'Wildlife HQ': 'WL HQ', 'CF Research': 'Research', 'CF WP & GIS': 'WP & GIS', 'CCF & FD BTR': 'BTR', 'Dev': 'Development',
          'Hill Circle': 'Hill', 'NWC': 'North West', 'North-West circle': 'North West', 'SEC': 'South East', 'South- East': 'South East',
          'South-East': 'South East', 'SWC': 'South West', 'South- West': 'South West'}
DIVISION = {'Administration': 'Admin', 'Forest Utilisation Division': 'Utilization', 'Utilisation': 'Utilization',
  'BTR (EAST)': 'B.T.R (East)', 'BTR (East)': 'B.T.R (East)', 'BTR (West)': 'B.T.R (West)', 'Bankura (North)': 'Bankura (N)', 'Bankura North': 'Bankura (N)',
  'Bankura (South)': 'Bankura (S)', 'Bankura South': 'Bankura (S)', 'Director - S.F.T.I': 'SFTI Hizli', 'SFTI, Hijli': 'SFTI Hizli', 'WBFS, Dow Hill': 'WB Forest School',
  'Kurseong': 'Kurseong Dn.', 'Monitoring (N)': 'Monitoring North', 'Monitoring (North)': 'Monitoring North', 'Monitoring (S)': 'Monitoring South',
  'Monitoring (South)': 'Monitoring South', 'Monitoring(South)': 'Monitoring South', 'Jalpaiguri S.F': 'Jalpaiguri S.F.', 'Jalpaiguri SF': 'Jalpaiguri S.F.',
  'Siliguri SF': 'Siliguri S.F', 'BKP': 'Baikunthapur', 'Cooch Behar': 'Coochbehar', 'P&G (N)': 'Parks & Gardens North', 'P&G (North)': 'Parks & Gardens North',
  'P&G North': 'Parks & Gardens North', 'Parks & Gardens (North) Division': 'Parks & Gardens North', 'Howrah Division': 'Howrah',
  'Silviculture Hills': 'Silviculture Hill', 'Silviculture (Hills)': 'Silviculture Hill', 'Silviculture (North)': 'Silviculture North',
  'Silviculture (South)': 'Silviculture South', 'Working Plan North': 'WP North', 'Working Plan South-I': 'WP South I', 'Working Plan South-II': 'WP South II',
  'WP & GIS (North)': 'WP North', 'WP & GIS (South-I)': 'WP South I', 'WP & GIS (South-II)': 'WP South II', 'WP (N)': 'WP North', 'WP (South)-I': 'WP South I',
  'WP (South)-II': 'WP South II', '24 PGS (S)': '24 Parganas (S)', '24 Parganas (North)': '24 Parganas (N)', '24 Parganas North': '24 Parganas (N)',
  '24 Parganas South': '24 Parganas (S)', '24 Pgs North': '24 Parganas (N)', '24 Pgs South': '24 Parganas (S)', '24-PARGANA (N)': '24 Parganas (N)',
  '24-Parganas (S)': '24 Parganas (S)', 'Nadia & Murshidabad': 'Nadia-Murshidabad', 'Nadia Murshidabad': 'Nadia-Murshidabad', 'SBR HQ': 'SBR Circle HQ',
  'Jalpaiguir SC': 'Jalpaiguri SC', 'STR': 'S.T.R', 'STR/South 24 Parganas': 'S.T.R', 'Extension Forestry': 'Extn. Forestry',
  'Kangsabati North': 'Kangsabati (N)', 'Kangsabati (North)': 'Kangsabati (N)', 'Kangsabati South': 'Kangsabati (S)', 'Wildlife (HQ)': 'WL HQ Division',
  'Wildlife HQ': 'WL HQ Division', 'WL HQ': 'WL HQ Division', 'Darjeeling Wildlife': 'Darjeeling WL', 'Gorumara Wildlife': 'Gorumara WL',
  'Jaldapara Wildlife': 'Jaldapara WL', 'Jaldapara WL': 'Jaldapara WL'}
NA_DIV = {'Baikunthapur': ('Northern', 'Baikunthapur'), 'Cooch Behar': ('Northern', 'Coochbehar'), 'Jalpaiguri': ('Northern', 'Jalpaiguri'),
          'CCF NC': ('Northern', 'Northern Circle HQ')}   # Agency file rows with circle "na"
# offices outside the territorial divisions, as UPMC2 lists them: an "Other Offices" circle in AranyaHR (28-11-2026)
OTHER_OFFICES = ['PCCF HoFF', 'APCCF North Bengal', 'DCF Legal', 'PGLI', 'WB Zoo Authority', 'Zoo Garden Alipore', 'PNHZP Darjeeling', 'Sundarban Development Board',
                 'GTA SF', 'Bankura Forest Corp.', 'Medinipur Forest Corp.', 'Purulia Forest Corp.', 'Alipurduar Forest Corp.']
ZOO = ('Other Offices', 'Zoo Garden Alipore')   # Alipore Zoo's Ban Sahayaks


def division(c0, d0):
    c0, d0 = clean(c0), clean(d0)
    if c0 == 'Zoo Garden Alipore': return ZOO
    if c0.lower() == 'na': return NA_DIV.get(d0)
    if c0 == 'Northern' and d0 == 'Darjeeling WL': return ('Wild Life North', 'Darjeeling WL')
    c = CIRCLE.get(c0, c0)
    if d0 in ('Direction', 'Circle HQ', 'DIR(N)'):
        return ('APM', 'APM Circle HQ') if c == 'APM' else (c, c + ' Circle HQ')
    return (c, DIVISION.get(d0, d0))


# ------------------------------------------------------------------ Locations: the ranges each division has, to match the returns' spellings
def norm_range(s):
    t = clean(s).lower().replace('–', '-').replace('—', '-')
    t = re.sub(r'\(\s*n\s*\)', ' north ', re.sub(r'\(\s*s\s*\)', ' south ', re.sub(r'\(\s*e\s*\)', ' east ', re.sub(r'\(\s*w\s*\)', ' west ', t))))
    t = re.sub(r'\bll\b', 'ii', re.sub(r'-ll\b', '-ii', t))
    t = re.sub(r'\battached forest range\b|\ba\.?f\.?r\.?\b', ' afr ', t)
    t = re.sub(r'\bsocial forestry\b', ' sf ', t)
    return re.sub(r'[^a-z0-9]+', '', re.sub(r'\b(range|rng|r|forest|office)\b', ' ', t))
HQ_WORDS = re.compile(r'^(div(ision|n)?\.?\s*(hq|h\.q\.?|head ?quarters?|office)|hq|h\.q\.?|dfo\s*office|d\.?f\.?o\.?|division|direction|circle office|fd office)$', re.I)
LOC = defaultdict(list)   # (circle, division) -> rows
lw = openpyxl.load_workbook(PRIV / 'Locations.xlsx', read_only=True)['Locations']
for r in list(lw.iter_rows(values_only=True))[1:]:
    LOC[(r[0], r[1])].append(r)
RANGES = {d: {norm_range(r[2]): r[2] for r in rows if r[4] == 'Range HQ'} for d, rows in LOC.items()}
BEATS = {d: {(norm_range(r[2]), key(r[3])): r[3] for r in rows if r[4] == 'Beat'} for d, rows in LOC.items()}
# short forms and other spellings the returns use, by division: written -> the range in Locations (also kept as its aliases)
ALIAS = {
    'S.T.R': {'BHT': 'Basirhat Range', 'SWLS': 'Sajnekhali Wildlife Sanctuary (SWLS) Range', 'NPE': 'National Park (East) Range',
              'Head Quarter Range': 'Head Quarter Range (Functional Range, HQ: Canning)'},
    'B.T.R (East)': {'SRD': 'South Rydak', 'SRD Range': 'South Rydak', 'NRD': 'North Rydak', 'NRD Range': 'North Rydak', 'Jainti': 'Jayanti', 'Jainty': 'Jayanti'},
    'B.T.R (West)': {'ERVK': 'East Rajabhatkhawa', 'WRVK': 'West Rajabhatkhawa', 'NMT': 'Nimati', 'HTG': 'Hamiltonganj', 'EDPO': 'East Damanpur Range', 'WDPO': 'West Damanpur Range', 'ERBK': 'East Rajabhatkhawa',
                     'WRBK': 'West Rajabhatkhawa'},
    'Jaldapara WL': {'CTTL': 'Chilapata'},
    'Silviculture Hill': {'KRR': 'Kurseong Reserach Range', 'KUHR': 'Kalimpong Upper Reserach Range', 'KLHR': 'Kalimpong Lower Reserach Range',
                          'HRR – II': 'Hill Rresearch Range II', 'HRR-II': 'Hill Rresearch Range II', 'HRR II': 'Hill Rresearch Range II', 'LBG': 'Llyod Botanic Garden'},
    'Extn. Forestry': {'PLANNING': 'Planning EF', 'PURULIA': 'Purulia EF', 'RAGHUNATHPUR': 'Raghunathpur EF', 'JOYPUR': 'Joypur EF', 'HURA': 'Hura EF', 'BARABAZAR': 'Barabazar EF'},
    'Kangsabati (S)': {'Manbazar-I': 'Manbazar-I', 'Manazar-II': 'Manbazar-ll', 'Barabazar': 'Barbazar'},
    'Nadia-Murshidabad': {'Krishnagar': 'Krishnanagar Range'},
    'URF': {'Eden Garden': 'Eden Gardens', 'Midnapore': 'Medinipur'},
    'Parks & Gardens North': {'Coochbehar P&G': 'Coochbehar', 'Siliguri P&G': 'Siliguri', 'BALURGHAT P&G RANGE': 'Balurghat'},
    'Darjeeling WL': {'Sukna Range, MWLS': 'Sukna', 'North Range, MWLS': 'Mahananda North', 'West Range, MWLS': 'Mahananda West', 'South Range, MWLS': 'Mahananda South'},
    'Kurseong Dn.': {'Goshpukur': 'GHOSHPUKUR'},
    'Medinipur': {'MEDINIPUR': 'Midnapore'},
    'Darjeeling WL': {'Sukna Range, MWLS': 'Sukna', 'North Range, MWLS': 'Mahananda North', 'West Range, MWLS': 'Mahananda West', 'South Range, MWLS': 'Mahananda South',
                      'North': 'Mahananda North', 'West': 'Mahananda West', 'South': 'Mahananda South'},
    'Raiganj': {'Kushmandi Range': 'Kushmondi', 'Kushmandi': 'Kushmondi'},
    'Jalpaiguri': {'Banahat': 'Banarhat', 'AFR-II': 'AFR', 'AFR II': 'AFR'},
    'Kurseong SC': {'WBCR': 'West Belason Catchment', 'UMCR': 'Upper Mahanadi Catchment', 'UTCR': 'Upper Teesta Catchment', 'EBCR': 'East Balason Catchment',
                    'LMCR': 'Lower Mahanadi Catchment', 'RCR': 'Ramam Catchment'},
    'Silviculture South': {'Amlachati under Jhargram Research Range': 'Jhargram Research Range'},
}
REMARK = re.compile(r'quit|transfer|withheld|arrest|resign|died|deceased|retired|absent|absence|not working|left the', re.I)
# also the Division HQ, as the returns write it in the range column
HQ_MORE = re.compile(r'^(division(al)?\s+(forest\s+)?office\b.*|division office head ?quarters?|head ?quarters?|circle hq|apccf office|awlw( office)?|.*cf\s*/\s*wln.*'
                     r'|attach(ed)?\s+(officer\s+)?(to|with)\s+(the\s+)?(division|div\.?|h\.?\s*q|office of the awlw|awlw)\b.*|div\.?\s*attached|leave reserve.*'
                     r'|.*\btraining\b.*|.*,\s*hq|hq\s*/.*|.*\bwildlife division)$', re.I)
DESIG = re.compile(r'\b(accountant|office assistant|clerk|peon|driver|caretaker)\b', re.I)   # a designation written in the range column
NOTE = ['']   # remark text found in a place column, for the person's Remarks
AFR_ADD = set()   # divisions whose staff are posted to AFR but whose Locations have no AFR
# Ranges and units the staff lists use that the location mapping does not have (checked against the mapping, 28-11-2026):
# division -> [(range, [other spellings in the returns])]. They go into Locations marked for the division to check.
NEW_RANGES = {
    'NTFP': [('Lataguri NTFP Range', []), ('Gairkata NTFP Range', []), ('Sukna NTFP Range', []), ('Siliguri NTFP Range', []), ('Nilpara NTFP Range', ['Nilpara NTFP'])],
    'Howrah': [('Howrah Urban SF Range', []), ('Howrah Rural SF Range', ['Howrah Rural']), ('Hooghly SF Range', []), ('Garchumuk Zoo', ['Gorchumuk Zoo'])],
    'Gorumara WL': [('Wildlife Squad-I, Khunia', ['khunia Wildlife Squad', 'Khunia Wildlife Squad', 'WLS-I, Khunia Squad Range', 'Khunia Squad Range']),
                    ('Wildlife Squad-II, Mal', ['Wildlife Squad II, Mal', 'Wildlife squad-II, Mal', 'Wildlife Squad-II,Mal', 'WLS-II, Mal Squad Range', 'Mal Squad Range']),
                    ('Wildlife Squad-III, Binnaguri', ['Wildlife Squad III, Binnaguri', 'Wildlife squad-III, Binnaguri', 'WLS-III,Binnaguri', 'WLS-III, Binnaguri Squad Range', 'Binnaguri Squad Range']),
                    ('Ramsai Mobile Range', ['Ramsai Mobile Squad Range', 'Ramsai Squad']), ('Land & Law Cell', ['Land and Law Cell'])],
    'Jaldapara WL': [('Eco Tourism & Research Range', ['Eco Tourism & Research']), ('Elephant Squad', ['Elephant Squard', 'ESQ']),
                     ('Rapid Response Team', ['Rapid Respose Team Range', 'RRT'])],
    'B.T.R (East)': [('Mobile (East)', []), ('Land & Law Cell', [])],
    'B.T.R (West)': [('Wildlife Mobile Squad-I', ['Wildlife Mobile Squad -I', 'WLMSQ-I']), ('Wildlife Mobile Squad-II', ['Wildlife Mobile Squad -II'])],
    'Baikunthapur': [('MPP-III', []), ('MPP-I', [])],
    'Bankura (N)': [('Gangajalghati', ['G.Ghati']), ('Bankura Wildlife Squad', [])],
    'Darjeeling WL': [('Wildlife Squad-I', ['Squad I', 'Squad 1 Range Sukna', 'Squad 1 Range'])],
    'Jalpaiguri': [('Birpara Squad Range', ['Birpara Squad']), ('Land & Law Cell', [])],
    'Jalpaiguri S.F.': [('Jalpaiguri SF', ['Jalpaiguri S.F'])],
    'Kangsabati (S)': [('Manbazar-I', [])],
    'Kurseong Dn.': [('Elephant Squad', [])],
    'Kangsabati (N)': [('Land & Law Cell', ['LLC'])],
    'Rupnarayan': [('MPP', [])],
    'PCCF HoFF': [('AFR-I', ['AFR I', 'AFR 1']), ('AFR-IV', ['AFR IV', 'AFR 4'])],
    'Nadia-Murshidabad': [('Mobile & Law Cell', [])],
    'S.T.R': [('National Park (West) Range', ['NPW', 'National Park (West)', 'National Park West', 'Natioal Park West', 'Attach Officer , NPW']), ('Eco-Tourism Range', ['Eco- Tourism Range'])],
    'WP South II': [('Camp-I Range', []), ('Camp-III Range', ['Camp-III Range Office']), ('Camp-IV Range', []), ('Data Base Range', ['Data Base Range Office'])],
    'WP North': [('Data Base Range', ['Data Base'])],
    'Monitoring North': [('Buxa Monitoring Range', ['Buxa']), ('Coochbehar Monitoring Range', ['Coochbehar']), ('Jalpaiguri Monitoring Range', ['Jalpaiguri']),
                         ('Siliguri Monitoring Range', ['Siliguri']), ('Kalimpong Monitoring Range', ['Kalimpong']), ('Raiganj Monitoring Range', ['Raiganj'])],
    'Monitoring South': [('Bardhaman Monitoring Range', ['Bardhaman']), ('Purulia Monitoring Range', ['Purulia']), ('Midnapore Monitoring Range', ['Midnapore']),
                         ('Bankura Monitoring Range', ['Bankura']), ('Howrah Monitoring Range', ['Howrah']), ('Data Bank', [])],
    'Malda': [('Kaliachak', [])],
    'Jhargram': [('Mobile Balivasa', []), ('Jangal Mahal Zoological Park', ['Zangal Mahal Zoological Park'])],
    'Publicity': [('Planning-1', []), ('Planning-2', [])],
    'Bankura (S)': [('Protected Forest Range', [])],
    'Kharagpur': [('MPP Panchkhuri', ['MPP Panchkahania'])],
    'Medinipur': [('MPP', []), ('Wildlife Squad', ['Wildlife Squard'])],
    'URF': [('Kalyani', [])],
}
NEW_NOTE = 'Not in the location mapping; used in the staff lists (Nov 2026): please check'
for (c_, d_) in sorted(APP):
    for name, al in NEW_RANGES.get(d_, []):
        RANGES.setdefault((c_, d_), {})[norm_range(name)] = name
        for a in al: ALIAS.setdefault(d_, {})[a] = name
# spellings of ranges the mapping has
for d_, al in {'B.T.R (East)': {}, 'Coochbehar': {'MPP Range': 'MPP Coochbehar', 'MPP': 'MPP Coochbehar'},
               'Jaldapara WL': {'JPN Range': 'Jaldapara North', 'JPN': 'Jaldapara North'},
               'Jalpaiguri': {'TBCP & MPP': 'MPP'}, 'Kangsabati (S)': {'Manazar-II': 'Manbazar-II', 'Manbazar-ll': 'Manbazar-II'},
               'Kurseong SC': {'RC': 'Ramam Catchment', 'EB': 'East Balason Catchment'}, 'Purba Medinipur': {'EGRA': 'Egra SF Range'},
               'S.T.R': {'Rampura Patrol Range': 'Rampura Mobile Range (Functional Range, HQ: Jhila)'}, 'Siliguri S.F': {'Mal SF Range': 'Malbazar SF'},
               'B.T.R (East)': {'Jainti Rnage': 'Jayanti', 'Jainti Range, BTR(East)': 'Jayanti'},
               'B.T.R (West)': {'Wast Damanpur': 'West Damanpur Range'},
               'Darjeeling WL': {'Sinchel West Range': 'Senchal West', 'Sinchel East Range': 'Senchal East'},
               'Kurseong Dn.': {'Bagodgra': 'Bagdogra'},
               'Utilization': {'KNR Range': 'Kolkata North Range', 'KMR Range': 'Kolkata Marketing Range', 'KSR Range': 'Kolkata South Range'},
               'Siliguri S.F': {'Mal SF Range': 'Malbazar SF', 'Eastern Terai SF Range': 'ETSF'},
               'Jalpaiguri SC': {'Jalpaiguri Soil Conservation Range,Jalpaiguri': 'Jalpaiguri Soil Conservtion'},
               'WB Forest School': {'West Bengal Forest School, Dowhill': 'Headquarter (Dowhill)', 'West Bengal Forest School Dowhill': 'Headquarter (Dowhill)',
                                    'West Bengal Forest School Dow-hill': 'Headquarter (Dowhill)'},
               'Silviculture Hill': {'HRR – I/ AFR': 'Attached Forest Range/HRR I', 'HRRI': 'Attached Forest Range/HRR I', 'HRR-I': 'Attached Forest Range/HRR I'}}.items():
    ALIAS.setdefault(d_, {}).update({k: v for k, v in al.items() if k not in ALIAS.get(d_, {}) or d_ != 'Siliguri S.F'})
UNITS = [(re.compile(r'^(land\s*(&|and)?\s*(law|legal)|land\s*cell|law\s*cell|llc|land|law)\b|law cell', re.I), 'Land & Law Cell'),
         (re.compile(r'^revenue(\s+range)?$', re.I), 'Revenue Range'),
         (re.compile(r'^mobile(\s+range)?$', re.I), 'Mobile Range'),
         (re.compile(r'^rapid response force(\s+range)?$', re.I), 'Rapid Response Force'),
         (re.compile(r'^(wood based industr(y|ies)|wbi)$', re.I), 'Wood Based Industries'),
         (re.compile(r'^transit pass cell$', re.I), 'Transit Pass Cell'),
         (re.compile(r'^(afr\b|attached forests? range(r)?\b|attached range\b|hill research range - i / afr)', re.I), 'AFR')]
UNIT_ADD = defaultdict(set)   # division -> units added to its Posting places (no HQ beat for them)
ALIAS_USED = defaultdict(set)   # (division, range) -> spellings to keep as aliases
def canon_range(div, raw):
    """The Locations range for a spelling in a division, or None."""
    rs = RANGES.get(div, {})
    a = ALIAS.get(div[1], {})
    hit = a.get(raw) or next((v for k, v in a.items() if norm_range(k) == norm_range(raw)), None)
    if hit and hit in rs.values():
        ALIAS_USED[(div, hit)].add(raw); return hit
    k = norm_range(raw)
    if k.startswith('afr') and len(k) <= 10: k = 'afr'   # AFR (W), AFR(East) Range, AFR NTFP Range
    if k == 'afr' and k not in rs:
        AFR_ADD.add(div); rs[k] = 'AFR'
    if k in rs:
        if rs[k] != raw: ALIAS_USED[(div, rs[k])].add(raw)
        return rs[k]
    import difflib
    # never join names that differ in a direction or a number (National Park East / West, Bandwan-I / II)
    marks = lambda t: (set(re.findall(r'north|south|east|west|upper|lower|central', t)), set(re.findall(r'\d+|(?<![a-z])(?:i{1,3}|iv|v|vi{0,3})(?![a-z])', re.sub(r'(?<![a-z])ll(?![a-z])', 'ii', clean(t).lower()))))
    rk = {kk: v for kk, v in rs.items() if marks(norm_range(raw) if False else clean(raw).lower()) == marks(clean(v).lower())}
    close = difflib.get_close_matches(k, list(rk), n=2, cutoff=0.84) if len(k) >= 5 else []
    if len(close) == 1 or (len(close) == 2 and difflib.SequenceMatcher(None, k, close[0]).ratio() - difflib.SequenceMatcher(None, k, close[1]).ratio() > 0.06):
        ALIAS_USED[(div, rs[close[0]])].add(raw); return rs[close[0]]
    for rx, unit in UNITS:   # a unit written its own way ("LLC", "Law Cell", "AFR of Durgapur Division"…)
        if rx.search(raw):
            have = next((v for v in rs.values() if norm_range(v) == norm_range(unit) or (unit == 'AFR' and norm_range(v) == 'afr')), None)
            if not have: rs[norm_range(unit)] = unit; UNIT_ADD[div].add(unit); have = unit
            ALIAS_USED[(div, have)].add(raw); return have
    pre = [v for kk, v in rk.items() if len(k) >= 5 and (kk.startswith(k) or k.startswith(kk)) and len(kk) >= 5]
    if len(pre) == 1:
        ALIAS_USED[(div, pre[0])].add(raw); return pre[0]
    return None
unmatched = Counter()   # (division, range as written) -> people
UNMATCHED_BY = defaultdict(Counter)   # cadre -> the same
CUR = ['DL']


def place_of(div, rng, beat, cells, other_hq=False):
    """The returns' place columns -> (range, beat, place, placeName). cells: [(kind, value)] in the file's order."""
    rng, beat = ('' if nil(rng) else clean(rng)), ('' if nil(beat) else clean(beat))
    if rng and REMARK.search(rng): NOTE[0] = rng; rng = ''
    got = [(k, clean(v)) for k, v in cells if mark(v)]
    named = lambda v: '' if re.match(r'^(yes|y|ü|√|✓)$', v, re.I) else v
    hq = any(k in ('Division HQ', 'FD office') for k, _ in got) and not rng
    if rng and DESIG.search(rng): NOTE[0] = 'Designation in the return: ' + rng; rng, hq = '', True
    if rng and (HQ_WORDS.match(rng) or HQ_MORE.match(rng)): rng, hq = '', True
    m = re.match(r'^(.*?)\s+under\s+(.+)$', rng, re.I) if rng else None   # "Bunglow complex under AFR": the place, under its range
    under = ''
    if m and canon_range(div, m[2]): under, rng = m[1], m[2]
    canon = ''
    if rng:
        canon = canon_range(div, rng)
        if not canon: unmatched[(div, rng)] += 1; UNMATCHED_BY[CUR[0]][(div, rng)] += 1; canon = rng
    if beat and canon:
        beat = BEATS.get(div, {}).get((norm_range(canon), key(beat)), beat)
    place, pname = '', ''
    for k, v in got:
        if k in ('Division HQ', 'FD office'):
            if not canon: place, pname = 'Division office', named(v) if not re.match(r'^(division hq|div hq)$', v, re.I) else ''
            break
        if k == 'Range HQ': place, pname = 'Range office', ''; break
        if k == 'Beat HQ': place = 'Beat'; beat = beat or named(v); break
        if k in ('Camp', 'Floating camp'): place, pname = 'Camp', named(v) + (' (floating camp)' if k == 'Floating camp' and named(v) else ''); break
        if k == 'Check post': place, pname = 'Check post', named(v); break
        if k == 'Watch tower': place, pname = 'Watch tower', named(v); break
        if k == 'FRH': place, pname = 'Rest house', named(v); break
        if k == 'Other':
            low = v.lower()
            place = ('Timber depot' if re.search(r'depot', low) else 'Nursery' if re.search(r'nurs', low) else
                     'Rest house' if re.search(r'\bfrh\b|rest house|bungalow|bunglow', low) else
                     'Division office' if not canon and re.search(r'office|bhaw|bhav|hq|dfo|ccf|cf\b', low) else 'Other')
            pname = v; break
    if not place and under: place, pname = 'Other', under
    if not place:
        place = 'Beat' if beat else 'Range office' if canon else 'Division office' if hq or other_hq else ''
    rng_out = 'Division HQ' if not canon and (hq or place == 'Division office') else canon
    if rng_out == 'Division HQ': beat = ''
    return rng_out, beat, place, pname


# ------------------------------------------------------------------ duties (the DL list's classifier and the app's 9 duties)
DUTY = {'Cleaning / sweeping': 'Cleaning/Sweeping/Maintenance', 'Maintenance & utilities': 'Cleaning/Sweeping/Maintenance',
        'Rest house / bungalow': 'Cleaning/Sweeping/Maintenance', 'Nursery': 'Nursery Operations', 'Plantation work': 'Nursery Operations',
        'Timber depot': 'Timber Depot', 'Driver': 'Driver', 'Garden / park': 'Mali/Gardener', 'Patrolling & forest protection': 'Forest Protection and Patrolling',
        'Plantation watch & ward': 'Forest Protection and Patrolling', 'Check post / gate': 'Forest Protection and Patrolling',
        'Fire / watch tower': 'Forest Protection and Patrolling', 'Elephant / wildlife conflict': 'Human-Animal Conflict Management',
        'Wildlife rescue & release': 'Human-Animal Conflict Management', 'Night guard / security': 'Night Guard/Security'}


def duty_of(text):
    t = clean(text)
    cat, sub, also = classify(t.lower())
    if cat in ('Unclear', 'Not reported'): return ('Others' if t else ''), [], t[:120]
    d = DUTY.get(sub, 'Others')
    other = []
    for s in also:
        c = DUTY.get(s, 'Others')
        if c != d and c not in other and c != 'Others': other.append(c)
    return d, other, (t[:120] if d == 'Others' else '')


DISTRICT = [('Alipurduar', r'alipur ?duar'), ('Bankura', r'bankura'), ('Birbhum', r'birbhum'), ('Cooch Behar', r'cooch|coch'),
            ('Dakshin Dinajpur', r'dakshin|south dinaj'), ('Darjeeling', r'darjeel'), ('Hooghly', r'hoog|hugl'), ('Howrah', r'howrah'),
            ('Jalpaiguri', r'jalpai'), ('Jhargram', r'jhargram'), ('Kalimpong', r'kalimpong'), ('Kolkata', r'kolkata|calcutta'), ('Malda', r'mal(da|dah)'),
            ('Murshidabad', r'murshid'), ('Nadia', r'nadia'), ('North 24 Parganas', r'(north|n)\.? ?24|24 ?p(gs|arganas?)\.? ?\(?n'),
            ('Paschim Bardhaman', r'paschim (bardh|burd)|west (bardh|burd)'), ('Paschim Medinipur', r'paschim medi|west medi|pashchim medi'),
            ('Purba Bardhaman', r'purba (bardh|burd)|east (bardh|burd)|^(bardh|burd)'), ('Purba Medinipur', r'purba medi|east medi'),
            ('Purulia', r'purulia'), ('South 24 Parganas', r'(south|s)\.? ?24|24 ?p(gs|arganas?)\.? ?\(?s'), ('Uttar Dinajpur', r'uttar|north dinaj')]


def district(s):
    t = clean(s).lower()
    return next((d for d, p in DISTRICT if re.search(p, t)), '')


def day(v):
    if isinstance(v, datetime.datetime): return v.strftime('%d-%m-%Y')
    t = clean(v)
    m = re.match(r'^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$', t)
    if m and 1 <= int(m[1]) <= 31 and 1 <= int(m[2]) <= 12: return '%02d-%02d-%s' % (int(m[1]), int(m[2]), m[3])
    m = re.match(r'^(19[5-9]\d|20[0-2]\d)$', t)
    return m[1] if m else ''


SHIFTED = Counter()
NOTE_PAY = [0]   # pay written so that it cannot be read as one amount (kept in Remarks)
ids = set()
def new_id(pre):
    while True:
        x = pre + '-' + secrets.token_hex(4).upper()
        if x not in ids: ids.add(x); return x


def rows_of(fname, sheet):
    """Data rows (a number in Sl No and a name), with circle and division carried down."""
    ws = openpyxl.load_workbook(RAW / fname, read_only=True, data_only=True)[sheet]
    c = d = None
    for r in ws.iter_rows(values_only=True):
        if not (r and isinstance(r[0], (int, float)) and clean(r[3])): continue
        if clean(r[1]): c, d = r[1], None
        if clean(r[2]): d = r[2]
        if key(r[3]) and key(r[3]) == key(d) and len(r) > 4 and clean(r[4]):   # the division written again before the name: every column one to the right
            r = r[:3] + r[4:]; SHIFTED[fname] += 1
        yield (c, d, r)


# ------------------------------------------------------------------ CDL+BS columns (Cdlbs.gs COLS) and FV columns (Volunteers.gs COLS)
CDL_COLS = [('id', 'ID'), ('circle', 'Circle'), ('division', 'Division'), ('name', 'Name'), ('hrms', 'HRMS ID'), ('mode', 'Mode of engagement'),
            ('agency', 'Agency name'), ('date', 'Engagement date'), ('district', 'District'), ('range', 'Range (or Division HQ)'), ('beat', 'Beat'),
            ('place', 'Place of work'), ('placeName', 'Name of the place'), ('duty', 'Main duty'), ('other', 'Other duties'), ('details', 'Duty details'),
            ('pay', 'Monthly pay (Rs)'), ('remarks', 'Remarks'), ('ver', 'Verification'), ('state', 'Status'), ('flag', 'Problem'),
            ('removal', 'Removal request'), ('updOn', 'Last updated on'), ('updBy', 'Last updated by'), ('orig', 'As in the return (do not edit)')]
TRACK = ['name', 'mode', 'agency', 'date', 'district', 'range', 'beat', 'place', 'placeName', 'duty', 'other', 'details', 'pay', 'remarks']
FV_COLS = ['Volunteer ID', 'Circle', 'Division', 'Sl No', 'Name of Forest Volunteer Engaged', 'HRMS ID', 'Date of Birth', 'Educational Qualification',
           "Forest Dept.'s approval ref", "Forest Directorate's Ref no sent to the Circle in Charge", 'Appointment Order issued by / reference',
           'Date of Joining', 'Posted at (Div HQ / Range)', 'Range name', 'Within the range (Range HQ / Beat / Camp)', 'Nature of Works assigned',
           'Verification', 'Verified On', 'Verified By', 'Last Updated On', 'Last Updated By']
# the place columns of the BS, PDL, FV and Agency files, from the first place column on
PLACE11 = ['Range', 'Beat', 'Camp', 'Floating camp', 'Check post', 'FRH', 'Range HQ', 'Beat HQ', 'Division HQ', 'FD office', 'Other']


def person(div, name, pre, **f):
    o = {'id': new_id(pre), 'circle': div[0], 'division': div[1], 'name': name, 'hrms': '', 'mode': 'Direct', 'agency': '', 'date': '',
         'district': '', 'range': '', 'beat': '', 'place': '', 'placeName': '', 'duty': '', 'other': [], 'details': '', 'pay': None, 'remarks': '',
         'ver': '', 'state': 'Working', 'flag': '', 'removal': '', 'updOn': '', 'updBy': BY}
    o.update(f)
    return o


def from_places(div, r, at, work_col):
    """Range, beat, place and duty from a file with the 11 place columns starting at column `at`."""
    v = dict(zip(PLACE11, r[at:at + 11]))
    rng, beat, place, pname = place_of(div, v['Range'], v['Beat'], [(k, v[k]) for k in PLACE11[2:]])
    duty, other, details = duty_of(r[work_col])
    out = dict(range=rng, beat=beat, place=place, placeName=pname, duty=duty, other=other, details=details)
    if NOTE[0]: out['remarks'] = 'In the return: ' + NOTE[0]; NOTE[0] = ''
    return out


bad_div = Counter()
def check_div(div, src):
    if div is None or (div not in APP and div != ZOO): bad_div[(src, div)] += 1; return False
    return True


# ------------------------------------------------------------------ DL / CDL
CUR[0] = 'DL'
DL = []
for c, d, r in rows_of('DL (Not covered under 9008-F).xlsx', 'DL Compiled Report'):
    div = division(c, d)
    if not check_div(div, 'DL'): continue
    mode = 'Through agency' if mark(r[5]) and not mark(r[4]) else 'Direct' if mark(r[4]) else ''
    rng, beat, place, pname = place_of(div, r[8], r[9], [('Camp', r[10]), ('Check post', r[11]), ('Watch tower', r[12]), ('Other', r[13])])
    duty, other, details = duty_of(r[14])
    pay = money(r[15])
    if pay is None and clean(r[15]) and not nil(r[15]): NOTE_PAY[0] += 1
    note, NOTE[0] = NOTE[0], ''
    o = person(div, clean(r[3]), 'DL', mode=mode, date=day(r[6]), district=district(r[7]), range=rng, beat=beat, place=place, placeName=pname,
               duty=duty, other=other, details=details, pay=pay, remarks=clean(r[16]))
    if pay is None and clean(r[15]) and not nil(r[15]): o['remarks'] = '; '.join(x for x in [o['remarks'], 'Pay in the return: ' + clean(r[15])] if x)
    if note: o['remarks'] = '; '.join(x for x in [o['remarks'], 'In the return: ' + note] if x)
    if not o['date'] and clean(r[6]): o['remarks'] = '; '.join(x for x in [o['remarks'], 'Engagement date in the return: ' + clean(r[6])] if x)
    DL.append(o)

# Agency workers: into DL / CDL with mode "Through agency"
by_name = defaultdict(list)
for o in DL: by_name[key(o['name'])].append(o)
ag = Counter()
CUR[0] = 'Agency'
for c, d, r in rows_of('Agency.xlsx', 'Agency'):
    div = division(c, d)
    if not check_div(div, 'Agency'): continue
    agency, since = clean(r[4]), day(r[5])
    agency = '' if nil(agency) else re.sub(r',.*$', '', agency).strip()
    same = [o for o in by_name.get(key(r[3]), []) if o['division'] == div[1]]
    if same:
        o = same[0]
        said = o['mode']
        o['mode'], o['agency'] = 'Through agency', agency or o['agency']
        if not o['date'] and since: o['date'] = since
        if said != 'Through agency':
            o['remarks'] = '; '.join(x for x in [o['remarks'], 'In the Agency return (%s); the DL return said "%s"' % (agency or 'agency not named', said or 'blank')] if x)
        ag['matched'] += 1
        continue
    o = person(div, clean(r[3]), 'DL', mode='Through agency', agency=agency, date=since, **from_places(div, r, 6, 17))
    o['remarks'] = 'From the Agency return'
    elsewhere = [x['division'] for x in by_name.get(key(r[3]), [])]
    if elsewhere:
        o['flag'] = 'Possible double entry: the DL return has the same name under %s.' % ', '.join(sorted(set(elsewhere)))
        ag['other division'] += 1
    else:
        ag['new'] += 1
    DL.append(o)

# ------------------------------------------------------------------ Ban Sahayak
CUR[0] = 'BS'
BS = []
for c, d, r in rows_of('Banasahayak.xlsx', 'Banasahayak'):
    div = division(c, d)
    if not check_div(div, 'BS'): continue
    BS.append(person(div, clean(r[3]), 'BS', date=day(r[4]), hrms='' if nil(r[17]) else clean(r[17]), pay=12000, **from_places(div, r, 5, 16)))

# ------------------------------------------------------------------ Aranya Sathi: the PDL return, with date, pay and remarks from the PDL list
PDL_DIV = {'Direction': None, 'BTR (East)': 'B.T.R (East)', 'BTR (West)': 'B.T.R (West)', 'SFTI, Hijli': 'SFTI Hizli', 'WBFS, Dow Hill': 'WB Forest School',
  'Kurseong': 'Kurseong Dn.', 'Monitoring (N)': 'Monitoring North', 'Monitoring (S)': 'Monitoring South', 'Jalpaiguri SF': 'Jalpaiguri S.F.', 'Siliguri SF': 'Siliguri S.F',
  'Cooch Behar': 'Coochbehar', 'P&G (N)': 'Parks & Gardens North', '24 Parganas North': '24 Parganas (N)', '24 Parganas South': '24 Parganas (S)',
  'Nadia Murshidabad': 'Nadia-Murshidabad', 'Jalpaiguir SC': 'Jalpaiguri SC', 'STR': 'S.T.R', 'Extension Forestry': 'Extn. Forestry', 'Kangsabati North': 'Kangsabati (N)',
  'WL HQ': 'WL HQ Division', 'WP (N)': 'WP North', 'WP (South)-I': 'WP South I', 'WP (South)-II': 'WP South II'}
old = {}
ws = openpyxl.load_workbook(RAW / 'old' / 'PDL List.xlsx', read_only=True, data_only=True)['Final Remuneration (1555)']
rows = list(ws.iter_rows(values_only=True))
hi = next(i for i, r in enumerate(rows) if r and r[3] and 'Name of the listed' in str(r[3]))
head = [clean(h).lower() for h in rows[hi]]
col = lambda words: next(i for i, h in enumerate(head) if all(w in h for w in words))
C = {'circle': col(['circle']), 'div': col(['division']), 'name': col(['name of the listed']), 'cat': col(['category']), 'go': col(['engaged vide']),
     'gosl': col(['sl. no. in list']), 'dob': col(['date of birth']), 'dor': col(['date of retirement']), 'st': col(['retired']), 'doe': col(['date of engagement']),
     'pay': col(['remuneration as on 01/01/2026'])}
for r in rows[hi + 2:]:
    name = clean(r[C['name']]) if r and len(r) > C['name'] else ''
    if not name or name.lower() == 'nil': continue
    c0, d0 = clean(r[C['circle']]), clean(r[C['div']])
    div = division(c0, d0) if d0 not in PDL_DIV else (('APM', 'APM Circle HQ') if d0 == 'Direction' else (CIRCLE.get(c0, c0), PDL_DIV[d0]))
    notes = ['Category ' + clean(r[C['cat']])] if clean(r[C['cat']]) else []
    if clean(r[C['go']]): notes.append('G.O. ' + clean(r[C['go']]) + (' (sl. ' + clean(r[C['gosl']]) + ')' if clean(r[C['gosl']]) else ''))
    if day(r[C['dob']]): notes.append('born ' + day(r[C['dob']]))
    if day(r[C['dor']]): notes.append('retires ' + day(r[C['dor']]))
    pay = r[C['pay']]
    old.setdefault(key(name), []).append({'div': div, 'date': day(r[C['doe']]), 'pay': int(round(pay)) if isinstance(pay, (int, float)) else None,
                                           'notes': notes, 'st': clean(r[C['st']]), 'used': False})
AS, as_found = [], Counter()
CUR[0] = 'AS'
for c, d, r in rows_of('PDL (Aranyasathi) with abstract.xlsx', 'PDL'):
    div = division(c, d)
    if not check_div(div, 'AS'): continue
    o = person(div, clean(r[3]), 'AS', hrms='' if nil(r[16]) else clean(r[16]), **from_places(div, r, 4, 15))
    cand = [x for x in old.get(key(r[3]), []) if not x['used']]
    hit = next((x for x in cand if x['div'] == div), None) or (cand[0] if len(cand) == 1 else None)
    if hit:
        hit['used'] = True
        o.update(date=hit['date'], pay=hit['pay'])
        notes = list(hit['notes'])
        if hit['div'] != div: notes.append('PDL list had %s' % hit['div'][1])
        if hit['st'] == 'Died':
            o['state'] = 'Removal pending'
            o['removal'] = json.dumps({'reason': 'Deceased', 'remark': 'Marked "Died" in the PDL list', 'by': 'Import: PDL list', 'on': NOW}, separators=(',', ':'))
            notes.append('deceased (PDL list)')
        elif hit['st'] and hit['st'] != 'In Service':
            notes.append('status in the PDL list: %s (please check)' % hit['st'])
        o['remarks'] = '; '.join(notes)
        as_found['with PDL list details'] += 1
    else:
        o['remarks'] = 'Not found in the PDL list (date and pay not known)'
        as_found['not in the PDL list'] += 1
    AS.append(o)
as_missing = [(x['div'][1], n) for n, xs in old.items() for x in xs if not x['used'] and x['st'] == 'In Service']

# ------------------------------------------------------------------ Forest Volunteers (FV sheet names: "Circle HQ" and "Division HQ" as in its Lists tab)
fv_div = lambda div: (div[0], 'Circle HQ' if div[1].endswith(' Circle HQ') else 'Division HQ' if div[1] == 'WL HQ Division' else div[1])
CUR[0] = 'FV'
FV, FV_NOTES = [], []
for c, d, r in rows_of('ALL FOREST VOLUNTEER LIST AS ON 20.11.2026.xlsx', 'total list'):
    div = division(c, d)
    if not check_div(div, 'FV'): continue
    p = from_places(div, r, 4, 15)
    if p['range'] == 'Division HQ' or not p['range']:
        ptype, pname, sub = ('Div HQ', '', '') if p['range'] == 'Division HQ' else ('', '', '')
    else:
        ptype, pname = 'Range', p['range']
        sub = ('Range HQ' if p['place'] == 'Range office' else 'Camp: ' + p['placeName'] if p['place'] == 'Camp' and p['placeName']
               else 'Beat: ' + p['beat'] if p['beat'] else p['placeName'])
    # "Duty: details" as the FV page keeps it; details only for Others (the work as written) or for the other duties named
    works = (p['duty'] + ': ' + p['details'] if p['duty'] == 'Others' and p['details'] else
             p['duty'] + (': also ' + ', '.join(p['other']) if p['other'] else '')) if p['duty'] else ''
    if p.get('remarks'): FV_NOTES.append((div[1], clean(r[3]), p['remarks']))
    FV.append({'id': new_id('FV'), 'div': div, 'name': clean(r[3]), 'hrms': '' if nil(r[16]) else clean(r[16]),
               'ptype': ptype, 'pname': pname, 'sub': sub, 'works': works, 'range': p['range'], 'beat': p['beat']})

if bad_div:
    sys.exit('Divisions not in AranyaHR (add them to DIVISION / CIRCLE): %s' % dict(bad_div))


# ------------------------------------------------------------------ possible double entries (same name twice in one division)
def flag_twice(people, cadre):
    k = lambda o: (o['division'], key(o['name']))
    n = Counter(k(o) for o in people)
    for o in people:
        if n[k(o)] > 1 and not o['flag']:
            o['flag'] = 'Possible double entry: the same name appears twice in this division.'
    return sum(1 for o in people if n[k(o)] > 1)
dups = {'DL / CDL': flag_twice(DL, 'CDL'), 'Ban Sahayak': flag_twice(BS, 'BS'), 'Aranya Sathi': flag_twice(AS, 'AS')}

# ------------------------------------------------------------------ Locations: from Locations.xlsx; Burdwan and Durgapur get the ranges and beats of their staff
LOC_COLS = ['ID', 'Circle', 'Division', 'Range', 'Beat', 'Level', 'Place type', 'Place name', 'Detail', 'Aliases (other spellings, separated by ;)',
            'Note', 'Updated on', 'Updated by']
loc_out = []
for (c, d), rows in LOC.items():
    for r in rows:
        level = {'Range HQ': 'Range', 'Beat': 'Beat', 'Place': 'Place'}.get(r[4])
        if not level: continue
        detail = '; '.join(x for x in [clean(r[7]), clean(r[8])] if x)
        note = 'Research site' if 'Research site' in clean(r[10]) else ''
        al = '; '.join(sorted(ALIAS_USED.get(((c, d), r[2]), ()))) if level == 'Range' else ''
        loc_out.append([new_id('L'), c, d, clean(r[2]), clean(r[3]), level, clean(r[5]), clean(r[6]), detail, al, note, NOW, 'Import: location mapping'])
for (c_, d_) in sorted(RANGES):
    for name, al in NEW_RANGES.get(d_, []):
        loc_out.append([new_id('L'), c_, d_, name, '', 'Range', '', '', '', '', NEW_NOTE, NOW, BY])
for div in sorted(AFR_ADD):
    loc_out.append([new_id('L'), div[0], div[1], 'AFR', '', 'Range', '', '', 'Attached Forest Range', 'Attached Forest Range', 'Staff are posted here (returns of Nov 2026); not in the location mapping', NOW, BY])
ADD_FROM_STAFF = {('South East', 'Burdwan'), ('South East', 'Durgapur')} | {('Other Offices', d) for d in OTHER_OFFICES}
seen_r, seen_b = set(), set()
for o in DL + BS + AS + FV:
    div = (o['circle'], o['division']) if 'division' in o else o['div']
    if div not in ADD_FROM_STAFF or not o['range'] or o['range'] == 'Division HQ': continue
    if (div, norm_range(o['range'])) not in seen_r:
        seen_r.add((div, norm_range(o['range'])))
        loc_out.append([new_id('L'), div[0], div[1], o['range'], '', 'Range', '', '', '', '', 'From the staff lists (Nov 2026): please check', NOW, BY])
    # their beats are added with every other division's, below (spellings merged, HQ written as a beat left out)
# those ranges now match: drop them from the "not in Locations" report
for k in [k for k in unmatched if k[0] in ADD_FROM_STAFF]: del unmatched[k]

# ------------------------------------------------------------------ write
OUT.mkdir(parents=True, exist_ok=True)


def cell(o, k):
    if k == 'other': return '; '.join(o['other'])
    if k == 'orig': return json.dumps({f: o.get(f, '') if f != 'other' else o['other'] for f in TRACK}, ensure_ascii=False, separators=(',', ':'))
    v = o.get(k, '')
    return '' if v is None else str(v)


DASHES = re.compile(r'^[\s\-\u2013\u2014_.,/\\*#~=+:;|`\'"?]+$')
def write(name, header, rows):
    with open(OUT / name, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(header)
        if 'Lists' not in name and 'Change Log' not in name:   # "-", "--", "---", "_", "...": blank, for the division to fill (settings and logs as they are)
            rows = [['' if isinstance(v, str) and v and DASHES.match(v) else v for v in r] for r in rows]
        w.writerows(rows)


write('DL-CDL.csv', [h for _, h in CDL_COLS], [[cell(o, k) for k, _ in CDL_COLS] for o in DL])
write('Ban Sahayak.csv', [h for _, h in CDL_COLS], [[cell(o, k) for k, _ in CDL_COLS] for o in BS])
write('Aranya Sathi.csv', [h for k, h in CDL_COLS if k != 'orig'], [[cell(o, k) for k, _ in CDL_COLS if k != 'orig'] for o in AS])
# FV: the FV app's sheet (raw_data/Forest Volunteers.xlsx: what divisions entered and verified) is kept as it is;
# the return adds each volunteer's HRMS ID, a posting where the sheet has none, and the volunteers the sheet does not have
import difflib
fvw = openpyxl.load_workbook(RAW / 'Forest Volunteers.xlsx', read_only=True, data_only=True)['Volunteers']
fv_all = list(fvw.iter_rows(values_only=True))
FH = [clean(h) for h in fv_all[0]]
txt = lambda v: v.strftime('%d-%m-%Y') if isinstance(v, datetime.datetime) else clean(v)
sheet = [dict(zip(FH, [txt(v) for v in r])) for r in fv_all[1:] if r and clean(r[0])]
by_div = defaultdict(list)
for x in sheet: x['HRMS ID'] = ''; by_div[(x['Circle'], x['Division'])].append(x)
fv_stat, FV_SHEET_UNMATCHED = Counter(), Counter()
fv_rows_out = list(sheet)
for o in FV:
    c, d = fv_div(o['div'])
    pool = [x for x in by_div[(c, d)] if not x.get('_hit')]
    hit = next((x for x in pool if key(x['Name of Forest Volunteer Engaged']) == key(o['name'])), None)
    if not hit:
        close = difflib.get_close_matches(key(o['name']), [key(x['Name of Forest Volunteer Engaged']) for x in pool], n=2, cutoff=0.78)
        r_ = lambda c: difflib.SequenceMatcher(None, key(o['name']), c).ratio()
        if len(close) == 1 or (len(close) == 2 and r_(close[0]) - r_(close[1]) > 0.05):
            hit = next(x for x in pool if key(x['Name of Forest Volunteer Engaged']) == close[0])
    if hit:
        hit['_hit'] = 1; fv_stat['matched'] += 1
        if o['hrms']: hit['HRMS ID'] = o['hrms']; fv_stat['HRMS ID added'] += 1
        if not hit['Posted at (Div HQ / Range)'] and o['ptype']:
            hit.update({'Posted at (Div HQ / Range)': o['ptype'], 'Range name': o['pname'], 'Within the range (Range HQ / Beat / Camp)': o['sub']}); fv_stat['posting added'] += 1
        if not hit['Nature of Works assigned'] and o['works']: hit['Nature of Works assigned'] = o['works']; fv_stat['works added'] += 1
        continue
    fv_stat['added from the return'] += 1
    x = {'Volunteer ID': o['id'], 'Circle': c, 'Division': d, 'Name of Forest Volunteer Engaged': o['name'], 'HRMS ID': o['hrms'],
         'Posted at (Div HQ / Range)': o['ptype'], 'Range name': o['pname'], 'Within the range (Range HQ / Beat / Camp)': o['sub'],
         'Nature of Works assigned': o['works'], 'Last Updated On': NOW, 'Last Updated By': BY + ' (not in the FV app)'}
    by_div[(c, d)].append(x); fv_rows_out.append(x)
# the range names typed in the FV app join their Locations range as aliases (the sheet keeps them as typed)
for x in sheet:
    if x['Posted at (Div HQ / Range)'] == 'Range' and HQ_MORE.match(x['Range name'] or ''):   # an office of the division typed as a range (AWLW Office)
        fv_stat['range name that is the Division HQ'] += 1
        x.update({'Posted at (Div HQ / Range)': 'Div HQ', 'Range name': '', 'Within the range (Range HQ / Beat / Camp)': ''})
    if x['Posted at (Div HQ / Range)'] == 'Range' and x['Range name']:
        c, d = x['Circle'], x['Division']
        div = (c, c + ' Circle HQ') if d == 'Circle HQ' else (c, 'WL HQ Division') if d == 'Division HQ' else (c, d)
        if not canon_range(div, x['Range name']): FV_SHEET_UNMATCHED[(d, x['Range name'])] += 1
fv_stat['in the FV app, not in the return'] = sum(1 for x in sheet if not x.get('_hit'))
fv_rows_out.sort(key=lambda x: (x['Circle'], x['Division']))
sl = Counter()
fv_rows = []
for x in fv_rows_out:
    sl[(x['Circle'], x['Division'])] += 1
    x['Sl No'] = str(sl[(x['Circle'], x['Division'])])
    fv_rows.append([x.get(h, '') for h in FV_COLS])
FV_NOT_IN_RETURN = [(x['Division'], x['Name of Forest Volunteer Engaged']) for x in sheet if not x.get('_hit')]
FV_ADDED = [(x['Division'], x['Name of Forest Volunteer Engaged']) for x in fv_rows_out if 'not in the FV app' in x.get('Last Updated By', '')]
write('Volunteers.csv', FV_COLS, fv_rows)
# and the FV app's Change Log, so the history comes along
fl = list(openpyxl.load_workbook(RAW / 'Forest Volunteers.xlsx', read_only=True, data_only=True)['Change Log'].iter_rows(values_only=True))
write('FV Change Log.csv', [clean(h) for h in fl[0]], [[txt(v) for v in r] for r in fl[1:] if r and clean(r[0])])
# ------------------------------------------------------------------ FR, DR/Fr, FG/HFG: the UPMC2 app's sheet (raw_data/UPMC2*.xlsx) as it is
# Every officer, their verification and the Change Log are kept unchanged; the officers' range names join their Posting places range
# as aliases (the home page matches them that way), and the names that match nothing are listed in Import check.xlsx.
OFF_TABS = ['FR', 'DFR', 'FG-HFG', 'Change Log', 'Lists']
off_src = sorted(RAW.glob('UPMC2*.xlsx'), key=lambda f: f.stat().st_mtime)
OFF_OUT, OFF_ODD, OFF_STAT, OFF_NODIV = {}, Counter(), Counter(), Counter()
if off_src:
    ow = openpyxl.load_workbook(off_src[-1], read_only=True, data_only=True)
    TS = re.compile(r'(Updated On|Submitted On|Reviewed On)$')
    def otxt(h, v):
        if isinstance(v, datetime.datetime): return v.strftime('%d-%m-%Y %H:%M:%S' if TS.search(h) else '%d-%m-%Y')
        return '' if v is None else str(v).strip() if not isinstance(v, float) or not v.is_integer() else str(int(v))
    off_div = lambda c, d: (c, c + ' Circle HQ') if d == 'Circle HQ' else (c, 'WL HQ Division') if d == 'Division HQ' and c == 'WL HQ' else (c, d)
    for tab in OFF_TABS:
        rows = list(ow[tab].iter_rows(values_only=True))
        head = [clean(h) for h in rows[0]]
        while head and not head[-1]: head.pop()
        data = [[otxt(h, v) for h, v in zip(head, r)] for r in rows[1:] if r and any(x not in (None, '') for x in r[:len(head)])]
        OFF_OUT[tab] = (head, data)
        if tab in ('FR', 'DFR', 'FG-HFG'):
            I = {h: i for i, h in enumerate(head)}
            for r in data:
                if not r[I['Employee ID']]: continue
                OFF_STAT[(tab, r[I['Verification']] or 'Not verified')] += 1
                if r[I['Verification']].startswith('Removed'): continue
                div = off_div(r[I['Circle']], r[I['Division']])
                if div not in APP: OFF_NODIV[div] += 1; continue
                rng = r[I['Present Range / Office']]
                if not rng or nil(rng) or HQ_WORDS.match(rng) or HQ_MORE.match(rng): continue
                rng = rng.strip(' ,;')
                if div[0] == 'Other Offices' and (re.search(r'\bdivision$', rng, re.I) or norm_range(rng) == norm_range(div[1])): continue   # the office itself
                if div in ADD_FROM_STAFF and not canon_range(div, rng):   # Burdwan, Durgapur, Other Offices: their ranges come from the lists
                    k = norm_range(rng.replace('GUSKARA', 'Guskara'))
                    if k and k not in RANGES.setdefault(div, {}):
                        RANGES[div][k] = rng.title() if rng.isupper() else rng
                        loc_out.append([new_id('L'), div[0], div[1], RANGES[div][k], '', 'Range', '', '', '', '', 'From the staff lists (Nov 2026): please check', NOW, BY])
                    continue
                if not canon_range(div, rng): OFF_ODD[(div[1], rng)] += 1
    for div, units in UNIT_ADD.items():
        for u in sorted(units):
            if u == 'AFR' and any(r[1:4] == [div[0], div[1], 'AFR'] and r[5] == 'Range' for r in loc_out): continue
            loc_out.append([new_id('L'), div[0], div[1], u, '', 'Range', '', '', '', '', "Used in the officers' list (UPMC2): please check", NOW, BY])

# ranges built from the staff lists (Burdwan, Durgapur, Other Offices) come in several spellings: one row each, the others its aliases
def rng_key(n): return re.sub(r'[^a-z0-9]', '', re.sub(r'range\s*-?\s*h\.?\s*q\.?|\brange\b|\bh\.?\s*q\.?\b', ' ', clean(n).lower()))
def rng_near(a, b):
    if a == b: return True
    if re.sub(r'\D', '', a) != re.sub(r'\D', '', b) or min(len(a), len(b)) < 6 or abs(len(a) - len(b)) > 1: return False
    i = 0
    while i < min(len(a), len(b)) and a[i] == b[i]: i += 1
    return a[i + 1:] == b[i + 1:] or a[i + 1:] == b[i:] or a[i:] == b[i + 1:]
n_rm = 0
used = Counter()   # (division, range key) -> people who write it that way
for o in DL + BS + AS: used[((o['circle'], o['division']), rng_key(o['range']))] += 1
for x in fv_rows_out:
    c, d = x['Circle'], x['Division']; used[(((c, c + ' Circle HQ') if d == 'Circle HQ' else (c, d)), rng_key(x.get('Range name') or ''))] += 1
for tab in ('FR', 'DFR', 'FG-HFG'):
    if tab in OFF_OUT:
        head, data = OFF_OUT[tab]; I = {h: i for i, h in enumerate(head)}
        for r in data: used[(off_div(r[I['Circle']], r[I['Division']]), rng_key(r[I['Present Range / Office']]))] += 1
for div in sorted(ADD_FROM_STAFF):
    rows = [r for r in loc_out if r[5] == 'Range' and (r[1], r[2]) == div]
    for r in [r for r in rows if not rng_key(r[3]) or HQ_WORDS.match(r[3].strip(' .'))]:   # "Division HQ." is not a range
        loc_out.remove(r); rows.remove(r); n_rm += 1
        for kk in [kk for kk, v in RANGES.get(div, {}).items() if v == r[3]]: del RANGES[div][kk]
    groups = []   # spellings that are one range: near to any spelling already in the group
    for r in rows:
        g = next((g for g in groups if any(rng_near(rng_key(x[3]), rng_key(r[3])) for x in g)), None)
        g.append(r) if g else groups.append([r])
    for g in groups:
        if len(g) < 2: continue
        g.sort(key=lambda r: (-used[(div, rng_key(r[3]))], bool(re.search(r'\bh\.?\s*q|rangehq', r[3], re.I)), r[12] == BY))
        same = g[0]
        if same[3].isupper() and len(same[3]) > 4: same[3] = same[3].title()
        for r in g[1:]:
            loc_out.remove(r); n_rm += 1
            ALIAS_USED[(div, same[3])].add(r[3]); ALIAS_USED[(div, same[3])] |= ALIAS_USED.pop((div, r[3]), set())
            for kk, v in list(RANGES.get(div, {}).items()):
                if v == r[3]: RANGES[div][kk] = same[3]
            for x in loc_out:   # its beats and places move with it
                if (x[1], x[2]) == div and x[3] == r[3]: x[3] = same[3]
print('Ranges from the staff lists merged or left out: %d' % n_rm)
# every range has an HQ beat: "<range> HQ Beat" ("Basirhat Range" -> "Basirhat HQ Beat"), unless it has one already (HQ, Head Quarter Beat, Rampura HQ Beat…)
HQ_BEAT = re.compile(r'\b(hq|h\.q\.?|head ?quarters?)\b', re.I)
def hq_beat(rng):
    base = re.sub(r'\s*\((?![^)]*\b(east|west|north|south|[ivx]+|\d+)\b)[^)]*\)', '', rng, flags=re.I).strip()   # keeps (West), (II)
    base = re.sub(r'\s+range$', '', base, flags=re.I).strip() or rng
    return base + ' HQ Beat'
have_hq = {(r[1], r[2], r[3]) for r in loc_out if r[5] == 'Beat' and HQ_BEAT.search(r[4])}
# only a territorial range has an HQ beat (the same rule as locTerritorial_ in apps-script/Locations.gs)
NOT_TERR_CIRCLES = {'APM', 'WP & GIS', 'Research', 'Development', 'Monitoring', 'Soil Con (N)', 'WL HQ', 'Other Offices'}
NOT_TERR_RANGE = re.compile(r'\b(afr|attached|mobile|squad|squed|cell|response|rrf|rrt|eco[\s-]*tourism|research|reserach|rresearch|lab|laboratory|zoo|zoological|(?<!national )park|botanic|garden|monitoring|data\s*(base|bank)|database|planning|mpp|wood\s*based|transit|revenue|protected forest range|check\s*-?\s*post|functional|camp|catchment|legal|corp)', re.I)
def territorial(c, d, rng):
    if c in NOT_TERR_CIRCLES or (c == 'Parks & Gardens' and d != 'Howrah'): return False
    if d.endswith('Circle HQ') or d in ('Extn. Forestry', 'NTFP'): return False
    return not NOT_TERR_RANGE.search(rng)
n_hq = n_renamed = 0
NO_HQ_BEAT = {'Land & Law Cell', 'Revenue Range', 'Rapid Response Force', 'Wood Based Industries', 'Transit Pass Cell', 'Data Bank', 'Data Base Range', 'Planning-1', 'Planning-2'}
bare = lambda t: re.sub(r'[^a-z0-9]', '', re.sub(r'\b(range|beat)\b', ' ', clean(t).lower()))
n_merged = 0
for r in [x for x in loc_out if x[5] == 'Range']:
    if not territorial(r[1], r[2], r[3]) or r[3] in NO_HQ_BEAT: continue
    # its HQ beat is a beat called HQ (Hatibari H.Q, Range H.Q…) or one with the range's own name (Kodalbasti in Kodalbasti):
    # one row named "<range> HQ Beat", the other names kept as aliases, their places moved to it
    beats = [b for b in loc_out if b[5] == 'Beat' and b[1:4] == r[1:4]]
    hqs = [b for b in beats if bare(b[4]) == bare(re.sub(r'\s*\([^)]*\)', '', r[3]))] + [b for b in beats if HQ_BEAT.search(b[4])]
    hqs = list({id(b): b for b in hqs}.values())
    if not hqs:
        loc_out.append([new_id('L'), r[1], r[2], r[3], hq_beat(r[3]), 'Beat', '', '', '', '', "The range's HQ beat", NOW, BY]); n_hq += 1; continue
    keep, name = hqs[0], hq_beat(r[3])
    olds = [b[4] for b in hqs if b[4] != name]
    for b in hqs[1:]:
        loc_out.remove(b); n_merged += 1
        olds += [a for a in b[9].split('; ') if a]
    for x in loc_out:
        if x[5] == 'Place' and x[1:4] == r[1:4] and x[4] in [b[4] for b in hqs]: x[4] = name
    if olds:
        keep[4] = name; n_renamed += 1
        keep[9] = '; '.join(dict.fromkeys([a for a in keep[9].split('; ') if a] + olds))
        keep[10] = (keep[10] + '; ' if keep[10] else '') + "The range's HQ beat (was " + ', '.join(dict.fromkeys(olds)) + ')'
print('HQ beats added: %d · renamed to "<range> HQ Beat" (a beat named as its range, or H.Q / HQ): %d · merged into it: %d' % (n_hq, n_renamed, n_merged))
# ------------------------------------------------------------------ beats and places the staff lists name (every cadre) join Posting places
# A beat or place is matched to the listed one by the same rules as the Explorer: the same letters, else the same consonants
# (Holong = Hollong), else one letter added, dropped or changed (Harindana = Harindanga), never across different numbers.
# A matched spelling becomes an alias of the listed row; one that matches nothing is added (its other spellings as aliases), to be checked.
FROM_STAFF = 'From the staff lists (Nov 2026): please check'
OFFICE_WORDS = re.compile(r'^(range\s*(hq|h\.?q\.?|office|head ?quarters?)?|beat\s*(hq|h\.?q\.?|office)|hq|h\.?q\.?|r\.?\s*o\.?|office|div(ision)?\s*(hq|office)|na|nil|none|no|yes|-+|do|same|attached.*|on leave.*|leave reserve.*)$', re.I)
def loc_key(s):
    t = clean(s).lower().replace('&', ' and ')
    t = re.sub(r'watch\s*tower|w\.\s*t\.?|\btower\b', ' wt ', t)
    t = re.sub(r'\b(beat|bit)\b', ' ', t)
    return re.sub(r'[^a-z0-9]', '', t)
def bone(k): return re.sub(r'(?!^)[aeiou]', '', re.sub(r'(.)\1+', r'\1', k))
def near(a, b):
    if a == b: return True
    if re.sub(r'\D', '', a) != re.sub(r'\D', '', b): return False
    if bone(a) == bone(b) and len(bone(a)) >= 3: return True
    if min(len(a), len(b)) < 6 or abs(len(a) - len(b)) > 1: return False
    i = 0
    while i < min(len(a), len(b)) and a[i] == b[i]: i += 1
    return a[i + 1:] == b[i + 1:] or a[i + 1:] == b[i:] or a[i:] == b[i + 1:]
def tidy(s):
    s = clean(s).strip(' ,;.-')
    return s.title() if s.isupper() or s.islower() else s
PTYPE = {'Watch tower': 'Protection tower', 'Camp': 'Protection camp', 'Check post': 'Forest check post (IFA)', 'Rest house': 'Forest rest house',
         'Nursery': 'Nursery', 'Timber depot': 'Timber depot'}
def guess_type(name, given=''):
    if given in PTYPE: return PTYPE[given]
    n = (name + ' ' + given).lower()
    for rx, t in [(r'floating', 'Floating camp'), (r'tower|\bw\.?\s*t\b|machan', 'Protection tower'), (r'check\s*-?\s*post|\bcp\b|naka|chowki|checkpost', 'Forest check post (IFA)'),
                  (r'camp', 'Protection camp'), (r'nurs', 'Nursery'), (r'depot|\bdepo\b', 'Timber depot'), (r'\bfrh\b|rest house|bungalow|bunglow|lodge', 'Forest rest house'),
                  (r'interpretation|\bnic\b', 'Nature interpretation centre'), (r'eco|tourism|resort', 'Ecotourism centre / camp'), (r'rescue', 'Wild animal rescue centre'),
                  (r'ticket|counter', 'Entry ticket counter'), (r'office|bhaw|bhav', 'Office')]:
        if re.search(rx, n): return t
    return 'Other'
HQ_LIKE = re.compile(r'\b(hq|h\s*/\s*q|h\.\s*q\.?|head\s*-?\s*quarters?|range\s*office|attached|range\s*hq)\b', re.I)
NOT_A_BEAT = re.compile(r'^beat\s+under\b|\bunder\s+range\b|^all\b|^different\b', re.I)
NOT_A_PLACE = re.compile(r'transfer|rotation|\bduty\b|duties|as per|requirement|different|jurisdiction|whole|entire|^all\b|various|\bn/?a\b|not applicable|'
                         r'\bon leave\b|deput|attached|residence|quarters?$|\boffice\b|\bh\.?\s*q\b|\bhqr?\b|\bbhawan\b', re.I)
GENERIC = re.compile(r'^(beat camp|beat tower|nursery|camp|frh|rest house|depot|timber depot|tower|wt|watch tower|check ?post|cp|naka|protection camp|protection tower|bungalow|office)$', re.I)
def spot_clean(name, beat, rng):
    """A place as written -> (name, type hint) or None when it is not a place."""
    name, hint = clean(name), ''
    if ':' in name:   # "Protection Tower: Hilley Khola" / "Protection Tower: N/A; Parks & Gardens: Kalyani Central Garden"
        for part in name.split(';'):
            lab, _, val = part.partition(':')
            if val.strip() and not nil(val.strip()) and not re.search(r'\bn/?a\b', val, re.I): name, hint = val.strip(), lab.strip(); break
        else: return None
    name = tidy(re.sub(r'^other\s*\((.*)\)$', r'\1', name, flags=re.I))
    if loc_key(name) in (loc_key(rng), loc_key(re.sub(r'\s*range$', '', rng, flags=re.I))) or DESIG.search(name) or re.match(r'^(driver|guard|cook|helper|watchman|chowkidar|labour|mahout|patta ?wala)s?$', name, re.I): return None
    if not re.search(r'[A-Za-z]{2}', name) or len(name) > 40 or REMARK.search(name) or NOT_A_PLACE.search(name) or OFFICE_WORDS.match(name): return None
    if GENERIC.match(name): name = tidy(re.sub(r'\s*\bbeat$', '', beat or re.sub(r'\s*range$', '', rng, flags=re.I), flags=re.I)) + ' ' + name   # "Nursery" -> "Dalapchand Nursery"
    return name, hint
# what every person says: (division, range as written, beat, place, place type)
said = []
for o in DL + BS + AS:
    if o['range'] and o['range'] != 'Division HQ':
        sp = o['placeName'] if o['place'] not in ('Beat', 'Range office', 'Division office', '') else ''
        said.append(((o['circle'], o['division']), o['range'], o['beat'], sp, o['place']))
for x in fv_rows_out:
    if x.get('Posted at (Div HQ / Range)') == 'Range' and x.get('Range name'):
        c, d = x['Circle'], x['Division']
        div = (c, c + ' Circle HQ') if d == 'Circle HQ' else (c, 'WL HQ Division') if d == 'Division HQ' else (c, d)
        sub_ = x.get('Within the range (Range HQ / Beat / Camp)') or ''
        m = re.match(r'^(Beat|Camp|Place):\s*(.*)$', sub_)
        said.append((div, x['Range name'], m[2] if m and m[1] == 'Beat' else '', m[2] if m and m[1] != 'Beat' else '', ''))
for tab in ('FR', 'DFR', 'FG-HFG'):
    if tab not in OFF_OUT: continue
    head, data = OFF_OUT[tab]; I = {h: i for i, h in enumerate(head)}
    for r in data:
        if not r[I['Employee ID']] or r[I['Verification']].startswith('Removed'): continue
        div = off_div(r[I['Circle']], r[I['Division']])
        said.append((div, r[I['Present Range / Office']], r[I.get('Present Beat', 0)] if 'Present Beat' in I else '', r[I['Camp / Checkpost (if any)']] if 'Camp / Checkpost (if any)' in I else '', ''))
LR = {(r[1], r[2], r[3]): r for r in loc_out if r[5] == 'Range'}
def aliases_add(row, name):
    al = [a.strip() for a in row[9].split(';') if a.strip()]
    if loc_key(name) != loc_key(row[4 if row[5] == 'Beat' else 7]) and all(loc_key(a) != loc_key(name) for a in al): al.append(name); row[9] = '; '.join(al)
def match_in(rows, name, col):
    k = loc_key(name)
    if not k: return None
    exact = [r for r in rows if loc_key(r[col]) == k or any(loc_key(a) == k for a in r[9].split(';'))]
    if exact: return exact[0]
    close = [r for r in rows if near(loc_key(r[col]), k)]
    return close[0] if len(close) == 1 else None
beat_new, place_new = defaultdict(Counter), defaultdict(Counter)
NB = Counter()
for div, rng, beat, spot, ptype in said:
    if not rng or nil(rng): continue
    canon = canon_range(div, clean(rng))
    if not canon or (div[0], div[1], canon) not in LR: continue
    beat, spot = clean(beat), clean(spot)
    b_out = ''
    rows_b = [r for r in loc_out if r[5] == 'Beat' and r[1:4] == [div[0], div[1], canon]]
    if beat and not nil(beat) and (OFFICE_WORDS.match(beat) or HQ_LIKE.search(beat)) and not NOT_A_BEAT.search(beat):   # the range's HQ beat written another way
        hq = next((r for r in rows_b if HQ_BEAT.search(r[4])), None)
        if hq and not OFFICE_WORDS.match(beat): aliases_add(hq, tidy(beat)); NB['beat = HQ beat'] += 1
        b_out = hq[4] if hq else ''; beat = ''
    if beat and NOT_A_BEAT.search(beat): beat = ''
    if beat and not nil(beat) and not OFFICE_WORDS.match(beat) and norm_range(beat) != norm_range(canon):
        rows = [r for r in loc_out if r[5] == 'Beat' and r[1:4] == [div[0], div[1], canon]]
        hit = match_in(rows, beat, 4)
        if hit: aliases_add(hit, tidy(beat)); b_out = hit[4]; NB['beat matched'] += 1
        else: beat_new[(div, canon)][tidy(beat)] += 1; b_out = '?' + tidy(beat); NB['beat new (people)'] += 1
    sc = spot_clean(spot, b_out.lstrip('?'), canon) if spot and not nil(spot) and loc_key(spot) != loc_key(beat) else None
    if sc: place_new[(div, canon, b_out)][(sc[0], ptype or sc[1])] += 1
    elif spot and not nil(spot): NB['place text skipped'] += 1
# new beats: one row each, the most written spelling; the others are its aliases
beat_named = {}   # (div, range, '?spelling') -> the beat row's name
for (div, canon), cnt in beat_new.items():
    rows = [r for r in loc_out if r[5] == 'Beat' and r[1:4] == [div[0], div[1], canon]]
    suffix = sum(1 for r in rows if re.search(r'\bbeat$', r[4], re.I)) > len(rows) / 2
    made = []
    for name, n in cnt.most_common():
        hit = match_in(made, name, 4)
        if not hit:
            nm = name if not suffix or re.search(r'\bbeat$', name, re.I) else name + ' Beat'
            hit = [new_id('L'), div[0], div[1], canon, nm, 'Beat', '', '', '', '', FROM_STAFF, NOW, BY]
            made.append(hit); loc_out.append(hit); NB['beats added'] += 1
        else: aliases_add(hit, name); NB['beat spellings merged'] += 1
        beat_named[(div, canon, '?' + name)] = hit[4]
# places, under their beat (or at the Range HQ when no beat is given)
for (div, canon, b), cnt in place_new.items():
    beat = beat_named.get((div, canon, b), b)
    pool = [r for r in loc_out if r[5] == 'Place' and r[1:5] == [div[0], div[1], canon, beat]]
    wide = [r for r in loc_out if r[5] == 'Place' and r[1:4] == [div[0], div[1], canon]]
    for (name, ptype), n in sorted(cnt.items(), key=lambda kv: -kv[1]):
        hit = match_in(pool, name, 7) or next((r for r in wide if loc_key(r[7]) == loc_key(name)), None)
        if hit: aliases_add(hit, name); NB['place matched' if hit[12] != BY else 'place spellings merged'] += 1; continue
        row = [new_id('L'), div[0], div[1], canon, beat, 'Place', guess_type(name, ptype), name, '', '', FROM_STAFF, NOW, BY]
        loc_out.append(row); pool.append(row); NB['places added'] += 1
print('Beats and places from the staff lists: ' + ', '.join('%s %d' % kv for kv in sorted(NB.items())))
for r in loc_out:   # aliases as found by every match above (the FV app's names are matched late)
    if r[5] == 'Range' and r[3] != 'AFR':   # never another range's own name
        others = {norm_range(x[3]) for x in loc_out if x[5] == 'Range' and x[1:3] == r[1:3] and x[3] != r[3]}
        r[9] = '; '.join(sorted(a for a in ALIAS_USED.get(((r[1], r[2]), r[3]), ()) if norm_range(a) not in others and a != r[3]))
# ------------------------------------------------------------------ rationalise: one row for a beat written several ways, within its range
# Rules, all within one range (never across ranges or divisions):
#   same letters         Phuguri (Mirik) = Phuguri Beat              (brackets, "Beat", "Range", spaces and dots left out)
#   same sound           Kustholia = Kushtol, Rethi = Rehti          (doubled letters, h and vowels left out; four letters or more)
#   one letter           Harindanga = Harindana                     (six letters or more, and only one beat it could be)
#   short form           NEC Beat = North East Corner               (the initials of the other's words)
#   one starts the other Taipu Beat = Taipu NTFP, Panskura = Panskura SF HQ Beat   (only when one of them came from the staff lists or is the HQ beat)
# Never joined: names with different numbers or directions (Jalpaiguri-I / II, North / South Jayanti).
# Kept: the range's HQ beat, else the location mapping's beat, else the shortest name; the others become its aliases, their places move to it.
# Ranges are not joined automatically (Chandra and Chandrakona are two ranges): a doubtful pair, and a beat name used in two ranges, are marked to check.
def rt_toks(t):
    t = re.sub(r'\([^)]*\)', ' ', clean(t).lower()).replace('&', ' and ')
    return [w for w in re.split(r'[^a-z0-9]+', t) if w and w not in ('beat', 'range', 'bit', 'the', 'of')]
def rt_key(t): return ''.join(rt_toks(t))
def rt_bone(k): return re.sub(r'(?!^)[aeiouy]', '', re.sub(r'(.)\1+', r'\1', k.replace('h', '')))
RT_DIR = re.compile(r'\b(north|south|east|west|upper|lower|central|i{1,3}|iv|v|vi)\b', re.I)
def rt_lev1(a, b):
    if abs(len(a) - len(b)) > 1: return False
    i = 0
    while i < min(len(a), len(b)) and a[i] == b[i]: i += 1
    return a[i + 1:] == b[i + 1:] or a[i + 1:] == b[i:] or a[i:] == b[i + 1:]
def rt_abbr(a, b):
    ta, tb = rt_toks(a), rt_toks(b)
    if not ta or len(''.join(ta)) >= len(''.join(tb)): return False
    j = 0
    for t in ta:
        if j < len(tb) and t == tb[j]: j += 1; continue
        if not 2 <= len(t) <= 5 or j + len(t) > len(tb) or ''.join(x[0] for x in tb[j:j + len(t)]) != t: return False
        j += len(t)
    return j == len(tb)
def rt_why(a, b, loose):
    ka, kb = rt_key(a), rt_key(b)
    if not ka or not kb or re.sub(r'\D', '', ka) != re.sub(r'\D', '', kb): return None
    if set(RT_DIR.findall(a.lower())) != set(RT_DIR.findall(b.lower())): return None
    if ka == kb: return 'same letters'
    if min(len(ka), len(kb)) >= 4 and rt_bone(ka) == rt_bone(kb): return 'same sound'
    if min(len(ka), len(kb)) >= 6 and rt_lev1(ka, kb): return 'one letter'
    if rt_abbr(a, b) or rt_abbr(b, a): return 'short form'
    if loose and min(len(ka), len(kb)) >= 5 and (ka.startswith(kb) or kb.startswith(ka)): return 'one starts the other'
    return None
is_hq = lambda b: b[4].endswith('HQ Beat') or b[10].startswith("The range's HQ beat")
is_staff = lambda b: b[10].startswith(FROM_STAFF)
MERGED, TO_CHECK = [], []
groups = defaultdict(list)
for b in loc_out:
    if b[5] == 'Beat': groups[(b[1], b[2], b[3])].append(b)
for g, beats in groups.items():
    pairs = []
    for i in range(len(beats)):
        for j in range(i + 1, len(beats)):
            a, b = beats[i], beats[j]
            if is_hq(a) and is_hq(b): continue
            why = rt_why(a[4], b[4], is_staff(a) or is_staff(b) or is_hq(a) or is_hq(b))
            if why: pairs.append((a, b, why))
    # "one letter" only where the name could be one beat alone (Chadur: Bhadur or Chandur? neither)
    hits = Counter(id(x) for a, b, w in pairs if w == 'one letter' for x in (a, b))
    pairs = [(a, b, w) for a, b, w in pairs if w != 'one letter' or (hits[id(a)] == 1 and hits[id(b)] == 1)]
    parent = {id(b): b for b in beats}
    def top(b):
        while parent[id(b)] is not b: b = parent[id(b)]
        return b
    why_of = {}
    for a, b, w in pairs:
        ra, rb = top(a), top(b)
        if ra is not rb: parent[id(rb)] = ra; why_of[id(b)] = why_of[id(a)] = w
    clusters = defaultdict(list)
    for b in beats: clusters[id(top(b))].append(b)
    for c in clusters.values():
        if len(c) < 2: continue
        inside = lambda b: sum(1 for x in c if x is not b and rt_key(x[4]).startswith(rt_key(b[4])))   # Rethi: in "Rethi & Kalapani" too
        keep = sorted(c, key=lambda b: (not is_hq(b), is_staff(b), -inside(b), len(rt_key(b[4])), b[4]))[0]
        if sum(1 for b in c if is_hq(b)) > 1: continue
        for b in c:
            if b is keep: continue
            loc_out.remove(b)
            keep[9] = '; '.join(dict.fromkeys([a for a in keep[9].split('; ') if a] + [b[4]] + [a for a in b[9].split('; ') if a]))
            for x in loc_out:
                if x[5] == 'Place' and x[1:4] == list(g) and x[4] == b[4]: x[4] = keep[4]
            MERGED.append([g[1], g[2], keep[4], b[4], why_of.get(id(b), '')])
# a beat name used in two ranges of a division, and range pairs that may be one: marked for the division to check
by_div = defaultdict(list)
for b in loc_out:
    if b[5] == 'Beat' and not is_hq(b): by_div[(b[1], b[2], rt_key(b[4]))].append(b)
for (c, d, k), bs in by_div.items():
    if k and len({b[3] for b in bs}) > 1:
        for b in bs:
            if is_staff(b):
                b[10] += '; the same name is a beat of ' + ', '.join(sorted({x[3] for x in bs if x[3] != b[3]})) + ' too'
                TO_CHECK.append([d, b[3], b[4], 'Beat name also in ' + ', '.join(sorted({x[3] for x in bs if x[3] != b[3]}))])
rngs = defaultdict(list)
for r_ in loc_out:
    if r_[5] == 'Range': rngs[(r_[1], r_[2])].append(r_)
for (c, d), rs in rngs.items():
    for i in range(len(rs)):
        for j in range(i + 1, len(rs)):
            if rt_why(rs[i][3], rs[j][3], True):
                TO_CHECK.append([d, rs[i][3], rs[j][3], 'Two ranges that may be one: ' + rt_why(rs[i][3], rs[j][3], True)])
# one division's AFR written several ways ("AFR", "Attached Forest Range", "Attached Forest Range (AFR)") is one range "AFR"; numbered ones stay apart
for (c_, d_), rs in rngs.items():
    afr = [r_ for r_ in rs if re.fullmatch(r'\s*(afr|attached forest range)(\s*\(afr\))?\s*(office)?\s*', r_[3], re.I) and r_ in loc_out]
    if len(afr) < 2: continue
    keep = next((r_ for r_ in afr if r_[3] == 'AFR'), afr[0]); keep[3] = 'AFR'
    for r_ in afr:
        if r_ is keep: continue
        loc_out.remove(r_)
        for x in loc_out:
            if x[1:4] == [c_, d_, r_[3]]: x[3] = 'AFR'
        keep[9] = '; '.join(dict.fromkeys([a for a in keep[9].split('; ') if a] + [r_[3]] + [a for a in r_[9].split('; ') if a]))
        ALIAS_USED[((c_, d_), 'AFR')].add(r_[3]); MERGED.append([d_, '(range)', 'AFR', r_[3], 'the same unit'])
# an office written as a beat ("Divisional Office") is not a beat
for b in [b for b in loc_out if b[5] == 'Beat' and is_staff(b) and re.match(r'^(div(isional|ision)?\.?\s*office|d\.?f\.?o\.?\s*office|range\s*office|office)$', b[4].strip(), re.I)]:
    loc_out.remove(b); TO_CHECK[:] = [t for t in TO_CHECK if not (t[0] == b[2] and t[2] == b[4])]
# names in capitals or small letters only: "KALIMPONG" -> "Kalimpong" (the old form stays as an alias); short codes (AFR, MPP, PANA) as they are
CODES = {'AFR', 'MPP', 'ETSF', 'RRT', 'RRF', 'NTFP', 'SWLS', 'LLC', 'GIS', 'WAR', 'TFC', 'WCCC', 'DMU', 'HQ', 'SF', 'SC', 'EF', 'FC', 'WL', 'WLS', 'NEC', 'CC', 'TEC', 'RMT', 'JPN', 'KPG', 'PG', 'NH'}
def proper(n):
    if not (n.isupper() or n.islower()) or len(re.sub(r'[^A-Za-z]', '', n)) < 4: return n
    return re.sub(r'[A-Za-z]+', lambda m: m[0] if m[0].upper() in CODES or re.fullmatch(r'[ivxIVX]+', m[0]) else m[0].capitalize(), n)
n_case = 0
for r_ in [x for x in loc_out if x[5] == 'Range' and proper(x[3]) != x[3]]:
    old, new = r_[3], proper(r_[3])
    for x in loc_out:
        if x[1:4] == [r_[1], r_[2], old]: x[3] = new
    r_[9] = '; '.join(dict.fromkeys([a for a in r_[9].split('; ') if a] + [old])); n_case += 1
for b in [x for x in loc_out if x[5] == 'Beat' and proper(x[4]) != x[4]]:
    old, b[4] = b[4], proper(b[4])
    for x in loc_out:
        if x[5] == 'Place' and x[1:4] == b[1:4] and x[4] == old: x[4] = b[4]
    n_case += 1
print('Beats merged (other spellings of one beat): %d · marked to check: %d · names given capitals: %d' % (len(MERGED), len(TO_CHECK), n_case))
write('Locations.csv', LOC_COLS, loc_out)
for tab, (head, data) in OFF_OUT.items(): write('Officers ' + tab + '.csv', head, data)
# the "Other Offices" circle in each sheet that lists divisions (append these rows; the headings are each tab's own)
write('Other Offices - Divisions tab.csv', ['Circle', 'Division', 'In FR DFR FG', 'In FV', 'In CDL+BS'],
      [['Other Offices', d, 'Other Offices | ' + d, 'Other Offices | ' + d, 'Other Offices | ' + d] for d in OTHER_OFFICES])
write('Other Offices - CDL+BS Lists tab.csv', ['Circle', 'Division'], [['Other Offices', d] for d in OTHER_OFFICES])
write('Other Offices - FV Lists tab.csv', ['Circle', 'Office', 'Division'], [['Other Offices', '', d] for d in OTHER_OFFICES])

# the check workbook
wb = openpyxl.Workbook()
s = wb.active; s.title = 'By division'
s.append(['Circle', 'Division', 'DL / CDL', 'of them through agency', 'Ban Sahayak', 'Aranya Sathi', 'FV', 'Ranges', 'Beats', 'Places'])
cnt = defaultdict(Counter)
for o in DL: cnt[(o['circle'], o['division'])]['DL'] += 1; cnt[(o['circle'], o['division'])]['AG'] += o['mode'] == 'Through agency'
for o in BS: cnt[(o['circle'], o['division'])]['BS'] += 1
for o in AS: cnt[(o['circle'], o['division'])]['AS'] += 1
for o in FV: cnt[o['div']]['FV'] += 1
for r in loc_out: cnt[(r[1], r[2])][r[5]] += 1
for c in LISTS:
    for d in c['divisions']:
        k = cnt[(c['circle'], d)]
        s.append([c['circle'], d, k['DL'], k['AG'], k['BS'], k['AS'], k['FV'], k['Range'], k['Beat'], k['Place']])
s2 = wb.create_sheet('Ranges not in Locations')
s2.append(['Division', 'Range as written in the returns', 'People'])
for (d, r), n in sorted(unmatched.items(), key=lambda x: (x[0][0][1], -x[1])): s2.append([d[1], r, n])
s3 = wb.create_sheet('Possible double entries')
s3.append(['Cadre', 'Division', 'Name', 'Problem'])
for cad, L in (('DL / CDL', DL), ('Ban Sahayak', BS), ('Aranya Sathi', AS)):
    for o in L:
        if o['flag']: s3.append([cad, o['division'], o['name'], o['flag']])
s5 = wb.create_sheet('FV notes')
s5.append(['Division', 'Volunteer', 'Written in the place columns'])
for x in FV_NOTES: s5.append(list(x))
s6 = wb.create_sheet('FV app vs return')
s6.append(['Division', 'Volunteer', 'What'])
elsewhere = lambda d, n, L: [d2 for d2, n2 in L if d2 != d and difflib.SequenceMatcher(None, key(n), key(n2)).ratio() > 0.85]
for d, n in FV_NOT_IN_RETURN: s6.append([d, n, 'In the FV app, not in the return: kept' + ''.join('; the return has this name under ' + x for x in elsewhere(d, n, FV_ADDED))])
for d, n in FV_ADDED: s6.append([d, n, 'In the return, not in the FV app: added' + ''.join('; the FV app has this name under ' + x for x in elsewhere(d, n, FV_NOT_IN_RETURN))])
s7 = wb.create_sheet('Officers range not matched')
s7.append(['Division', 'Present Range / Office (as in UPMC2)', 'Officers'])
for (d, r), n in sorted(OFF_ODD.items(), key=lambda x: (x[0][0], -x[1])): s7.append([d, r, n])
for (c, d), n in sorted(OFF_NODIV.items()): s7.append([c + ' / ' + d, '(not an AranyaHR division)', n])
s8 = wb.create_sheet('Beats merged')
s8.append(['Division', 'Range', 'Beat kept', 'Merged into it (now an alias)', 'Rule'])
for x in sorted(MERGED): s8.append(x)
s9 = wb.create_sheet('Ranges and beats to check')
s9.append(['Division', 'Range', 'Beat / other range', 'Why'])
for x in sorted(TO_CHECK): s9.append(x)
s4 = wb.create_sheet('PDL list, not in return')
s4.append(['Division (PDL list)', 'Name (key)'])
for d, n in sorted(as_missing): s4.append([d, n])
for ws_ in wb.worksheets:
    ws_.freeze_panes = 'A2'
    for i, w in enumerate([18, 30, 40, 50, 14, 14, 10, 10, 10, 10]): ws_.column_dimensions[openpyxl.utils.get_column_letter(i + 1)].width = w
wb.save(OUT / 'Import check.xlsx')

matched = lambda L: sum(1 for o in L if o['range'] and o['range'] != 'Division HQ' and (o['circle'], o['division']) in RANGES and o['range'] in RANGES[(o['circle'], o['division'])].values())
print('DL / CDL: %d (%d through agency; Agency file: %d matched in the DL return, %d new, %d new but the name is in another division)'
      % (len(DL), sum(o['mode'] == 'Through agency' for o in DL), ag['matched'], ag['new'], ag['other division']))
print('Ban Sahayak: %d · Aranya Sathi: %d (%s; %d in service in the PDL list but not in the return) · FV: %d'
      % (len(BS), len(AS), dict(as_found), len(as_missing), len(FV)))
print('possible double entries:', dups)
for nm, L in (('DL', DL), ('BS', BS), ('AS', AS)):
    print('  %s: range filled %d of %d (%d match Locations, %d Division HQ) · place filled %d · duty filled %d'
          % (nm, sum(1 for o in L if o['range']), len(L), matched(L), sum(o['range'] == 'Division HQ' for o in L), sum(1 for o in L if o['place']), sum(1 for o in L if o['duty'])))
print('  FV app range names not in Locations: %d people (%d names)' % (sum(FV_SHEET_UNMATCHED.values()), len(FV_SHEET_UNMATCHED)))
print('  FV: %d in the FV app + return -> %d rows; %s; verified %d' % (len(sheet), len(fv_rows), dict(fv_stat), sum(1 for r in fv_rows if r[FV_COLS.index('Verification')])))
print('range spellings not in Locations: %d (%d people) · Locations rows: %d' % (len(unmatched), sum(unmatched.values()), len(loc_out)))
for cad in ('FV', 'AS', 'BS', 'Agency', 'DL'):
    u = UNMATCHED_BY[cad]
    print('  %s: %d people with a range not in Locations (%d spellings)' % (cad, sum(u.values()), len(u)))
print('pay: %d DL pays written as text now read; %d could not be read (kept in Remarks)' % (sum(1 for o in DL if o['pay']) - 0, NOTE_PAY[0]))
if OFF_OUT:
    print('FR / DR / FG from %s: %s' % (off_src[-1].name, ', '.join('%s %d' % (t, len(OFF_OUT[t][1])) for t in OFF_TABS)))
    print('  officers whose range is not in Posting places: %d (%d names); not in an AranyaHR division: %d' % (sum(OFF_ODD.values()), len(OFF_ODD), sum(OFF_NODIV.values())))
if SHIFTED: print('rows with the division written twice (shifted back): %s' % dict(SHIFTED))
print('Wrote', OUT)
if os.environ.get('SHOW'):
    for (d, r), n in UNMATCHED_BY[os.environ['SHOW']].most_common():
        print('%3d %-22s | %-32s | %s' % (n, d[1], r, ', '.join(RANGES.get(d, {}).values())[:110]))
