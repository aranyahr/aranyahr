"""Locations list from the proposed location mapping.

    python3 scripts/make_locations.py "../CDL/PROPOSED LOCATION MAPPING-2.xlsx"

Writes private/Locations.xlsx: one row per place (Circle, Division, Range, Beat, Place type, Place name),
with circle and division names as AranyaHR uses them (private/lists.json). The app is not changed.

Source: the "ALL CIRCLE" sheet (the circle sheets compiled). Merged cells are read as merged;
other blank Circle / Division / Range cells take the value above. NIL, NA, "-" and the like are dropped.
A cell is split only where it is a numbered list (1. … 2. …); coordinates are moved to their own column.
Cells that may still hold more than one place (",", "&", " and ") are kept whole and marked in "Check".
"""
import json, re, sys
from pathlib import Path
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment

HERE = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / 'CDL' / 'PROPOSED LOCATION MAPPING-2.xlsx'
OUT = HERE / 'private' / 'Locations.xlsx'

# facility columns of "ALL CIRCLE" (0-based) -> place type
TYPES = {4: 'Protection tower', 5: 'Protection camp', 6: 'Floating camp', 7: 'Forest check post (IFA)',
         8: 'PA entry check post', 9: 'Forest rest house', 10: 'Nursery', 11: 'Timber depot', 12: 'Nature interpretation centre',
         13: 'Ecotourism centre / camp', 14: 'Wild animal rescue centre', 15: 'Entry ticket counter', 16: 'Other',
         17: 'Training camp', 18: 'Training hostel'}

# mapping's division -> AranyaHR (circle, division)
DIV = {
    'Working Plan (South)-I Division': ('WP & GIS', 'WP South I'),
    'Working Plans (South)-II Division, Bankura': ('WP & GIS', 'WP South II'),
    'Working Plan (North)': ('WP & GIS', 'WP North'),
    'Darjeeling Forest Division': ('Hill', 'Darjeeling'),
    'Kalimpong Forest Division': ('Hill', 'Kalimpong'),
    'Kurseong Forest Division': ('Hill', 'Kurseong Dn.'),
    'Kurseong S.C.': ('Soil Con (N)', 'Kurseong SC'),
    'Jalpaiguri S.C.': ('Soil Con (N)', 'Jalpaiguri SC'),
    'Raiganj': ('North West', 'Raiganj'),
    'Malda': ('North West', 'Malda'),
    'Siliguri Social Forestry': ('North West', 'Siliguri S.F'),
    'Jalpaiguri Social Forestry': ('North West', 'Jalpaiguri S.F.'),
    'Purulia': ('South West', 'Purulia'),
    'Kangsabati South': ('South West', 'Kangsabati (S)'),
    'Kangsabati North': ('South West', 'Kangsabati (N)'),
    'Extension Forestry': ('South West', 'Extn. Forestry'),
    'Rupnarayan': ('Western', 'Rupnarayan'),
    'Jhargram': ('Western', 'Jhargram'),
    'Purba Medinipur': ('Western', 'Purba Medinipur'),
    'Medinipur': ('Western', 'Medinipur'),
    'Kharagpur': ('Western', 'Kharagpur'),
    'Baikunthapur': ('Northern', 'Baikunthapur'),
    'Coochbehar': ('Northern', 'Coochbehar'),
    'NTFP': ('Northern', 'NTFP'),
    'Jalpaiguri': ('Northern', 'Jalpaiguri'),
    'Wildlife (HQ)': ('WL HQ', 'WL HQ Division'),
    'Panchet': ('Central', 'Panchet'),
    'Bankura North': ('Central', 'Bankura (N)'),
    'Bankura South': ('Central', 'Bankura (S)'),
    'URF': ('Parks & Gardens', 'URF'),
    'Howrah': ('Parks & Gardens', 'Howrah'),
    'Parks & Gardens North': ('Parks & Gardens', 'Parks & Gardens North'),
    'SILVICULTURE HILLS': ('Research', 'Silviculture Hill'),
    'SILVICULTURE NORTH': ('Research', 'Silviculture North'),
    'SILVICULTURE SOUTH': ('Research', 'Silviculture South'),
    'Darjeeling Wildlife Division': ('Wild Life North', 'Darjeeling WL'),
    'Gorumara Wildlife Division': ('Wild Life North', 'Gorumara WL'),
    'Jaldapara Wildlife Division': ('Wild Life North', 'Jaldapara WL'),
    'Buxa Tiger Reserve (East)': ('BTR', 'B.T.R (East)'),
    'Buxa Tiger Reserve (West)': ('BTR', 'B.T.R (West)'),
    'Nadia Murshidabad Division': ('SBR', 'Nadia-Murshidabad'),
    '24 Parganas (South)': ('SBR', '24 Parganas (S)'),
    '24 Parganas (North)': ('SBR', '24 Parganas (N)'),
    'Birbhum': ('South East', 'Birbhum'),
    'State Forest Training Institute Hijli, Kharagpur': ('Development', 'SFTI Hizli'),
    'West Bengal Forest School, Dowhill, Kurseong': ('Development', 'WB Forest School'),
    'Forest Utilisation Division': ('APM', 'Utilization'),
    'Publicity': ('APM', 'Publicity'),
    'Administration (General Direction)': ('APM', 'Admin'),   # GDD stays a division of its own (28-11-2026)
    'Sundarban Tiger Reserve': ('STR', 'S.T.R'),
}
DIV_NOTE = {}

NIL = {'', 'nil', 'nill', 'na', 'n.a', 'n.a.', 'n/a', '-', '--', '…', '...', 'none', 'no', 'not applicable', 'no beat', 'nil.', 'ni', 'nio', 'nip', 'nii', 'nl', 'n.i.l'}
DMS = r"""[NSEW]?\s*\d{1,3}\s*°\s*\d{1,2}\s*['′’]\s*\d{1,2}(?:\.\d+)?\s*(?:"|''|″|’’|′′|')?\s*[NSEW]?"""
DEC = r"""[NSEW]?\s*\d{1,3}\.\d{3,}\s*°?\s*[NSEW]?"""
COORD = re.compile('(?:%s)|(?:%s)' % (DMS, DEC))
# a list number: "1." "2)" "(3)" not followed by a digit (so "19.5th" and "1/4" stay)
NUM = re.compile(r'(?:^|(?<=[\s,.;]))\(?(\d{1,2})\s*[.)](?!\d(?!\d*(?:st|nd|rd|th)\b))\s*')


def clean(s):
    return re.sub(r'\s+', ' ', str(s if s is not None else '')).strip()


def is_nil(s):
    return clean(s).lower().strip(' .') in NIL or clean(s).lower() in NIL


def split_cell(raw):
    """-> list of (name, coordinates, check-note)."""
    text = str(raw).replace('\r', '\n')
    # numbered list: "1. A\n 2. B", "1) A , 2) B 3) C", "1.A 2.B"; only numbers that run 1, 2, 3 ...
    keep, want = [], 1
    for m in NUM.finditer(text):
        n = int(m.group(1))
        if n == want or (keep and n == want - 1) or (not keep and m.start() == 0) or (not keep and n == 2 and text[:m.start()].strip()):
            keep.append(m)
            want = max(want, n + 1)
    if keep:
        cuts = [m.start() for m in keep] + [len(text)]
        parts = [text[:cuts[0]]] + [text[keep[i].end():cuts[i + 1]] for i in range(len(keep))]
    else:
        parts = [text]
    out = []
    for p in parts:
        coords = ' '.join(clean(m.group(0)) for m in COORD.finditer(p) if re.search(r'\d{2}', m.group(0)))
        name = clean(COORD.sub(' ', p)) if coords else clean(p)
        name = name.strip(' ,;:-')
        if not name or is_nil(name):
            continue
        note = []
        if re.search(r',| & | and |;|\+', name):
            note.append('May hold more than one place')
        if len(name) < 4:
            note.append('Too short: check')
        if len(name) > 70:
            note.append('Long text: shorten to a place name')
        out.append((name, coords, '; '.join(note)))
    return out


# beat cells that are no beat at all ("NS" in NTFP). A beat named "Range HQ" or "HQ" IS a beat:
# being posted in that beat is not the same as being posted at the range HQ (the "Range HQ" level row).
RANGE_OFFICE = {'ns'}
# the same range spelt two ways in one division: (AranyaHR division, as written) -> spelling used
RANGE_FIX = {('Coochbehar', 'Cochbehar-I'): 'Coochbehar-I', ('Coochbehar', 'Cochbehar-II'): 'Coochbehar-II',
             ('Coochbehar', 'MPP Cochbehar'): 'MPP Coochbehar', ('Jalpaiguri', 'chalsa'): 'Chalsa',
             ('Kangsabati (S)', 'Manbazar-ll'): 'Manbazar-II'}   # "ll" for II
ROMAN = re.compile(r'^(?:I{1,3}|IV|V|VI{0,3}|IX|X)$')


def split_beats(text):
    """'Murlu, Tiluri, Saltora' / 'Barjora, Sangrampur & Shitla' / 'Salboni.Belboni.Kanchanpur' / 'Balurghat -I & II'."""
    parts = [clean(x) for x in re.split(r',|&|(?<=[a-z])\.(?=[A-Z])', text) if clean(x)]
    out = []
    for x in parts:
        if ROMAN.match(x) and out:
            base = re.sub(r'\s*-?\s*(?:I{1,3}|IV|V|VI{0,3}|IX|X)$', '', out[-1])
            x = base + '-' + x
        out.append(re.sub(r'\s+-\s*(?=(?:I{1,3}|IV|V|VI{0,3}|IX|X)$)', '-', x))
    return out


# Decisions taken on the rows marked "Check" (28-11-2026), by (AranyaHR division, row in "ALL CIRCLE", place name).
#   'ok'                          -> the place stays as it is; the mark is cleared
#   [(name, type, beat, detail)]  -> the place is replaced by these. type None: as before. beat None: as before,
#                                    '' : the range itself (beat not known), 'X': beat X of that range. detail: where it is.
#   'check: …'                    -> left marked, with this question
X = None
PC, TD, FRH, ETC, NIC, TC, OTH = 'Protection camp', 'Timber depot', 'Forest rest house', 'Entry ticket counter', 'Nature interpretation centre', 'Training camp', 'Other'
FIX = {
    ('Bankura (N)', 466, 'Saltora Range Depot under Murlu Beat'): [('Saltora Range Depot', X, 'Murlu', 'under Murlu Beat')],
    ('Bankura (N)', 466, 'Murlu FRH under Murlu Beat'): [('Murlu FRH', X, 'Murlu', '')],
    ('Bankura (N)', 466, 'Biharinath ETC under Tiluri Beat'): [('Biharinath ETC', X, 'Tiluri', '')],
    ('Bankura (N)', 467, 'Mana Camp (Mejia Beat)'): [('Mana Camp', X, 'Mejia', '')],
    ('Bankura (N)', 467, 'Mejia Depot'): 'ok',
    ('Bankura (N)', 470, 'Barjora & shitla'): [('Barjora', X, 'Barjora', ''), ('Shitla', X, 'Shitla', '')],
    ('Bankura (N)', 470, 'Manachar Camp'): [('Manachar Camp', X, 'Barjora', '')],
    ('Bankura (N)', 470, 'Barjora Central Nursery'): 'ok',
    ('Bankura (N)', 470, 'Barjora Beat Timber Depot'): 'ok',
    ('Bankura (N)', 474, 'Sityarampur & Hamirhati'): [('Sityarampur', X, X, ''), ('Hamirhati', X, X, '')],
    ('Bankura (N)', 481, 'Keshiakole of Salboni Beat'): [('Keshiakole', X, 'Salboni', 'of Salboni Beat')],
    ('Bankura (N)', 481, 'SALBONI Central Nursery'): [('Salboni Central Nursery', X, 'Salboni', '')],
    ('Bankura (N)', 481, 'Belboni Timber Depot'): 'ok',
    ('Bankura (S)', 498, 'Khatra Jibanpur Central Nursery, Khatra-I Beat'): [('Khatra Jibanpur Central Nursery', X, X, 'Khatra-I Beat')],
    ('Bankura (S)', 498, 'Khatra Range Timber Depot , Khatra-I Beat'): [('Khatra Range Timber Depot', X, X, 'Khatra-I Beat')],
    ('Medinipur', 313, 'Chandra Range Complex & Chandra Beat'): 'ok',
    ('Medinipur', 319, 'Priya & Pathik'): [('Priya', X, X, 'Gopegarh'), ('Pathik', X, X, 'Gopegarh')],
    ('Medinipur', 319, 'Gate-1 & Gate-2'): [('Gopegarh Gate-1', X, X, ''), ('Gopegarh Gate-2', X, X, '')],
    ('Medinipur', 325, 'Podiha and Santra Bridge (JK-779)'): [('Podiha', X, X, ''), ('Santra Bridge (JK-779)', X, X, '')],
    ('Medinipur', 330, 'Bhangabandh and Pathri'): [('Bhangabandh', X, X, ''), ('Pathri', X, X, '')],
    ('Rupnarayan', 244, 'Pathrisole Protection Tower (Pathrisole Beat, Amlagora Range'): [('Pathrisole Protection Tower', X, X, '')],
    ('Rupnarayan', 245, 'Raskundu More Forest Check Post (Pathrisole Beat, Amlagora Range'): [('Raskundu More Forest Check Post', X, X, '')],
    ('Rupnarayan', 246, 'Pathrisole Forest Rest House (Pathrisole Beat Compound, Amlagora Range'): [('Pathrisole Forest Rest House', X, X, 'Pathrisole Beat compound')],
    ('Rupnarayan', 246, 'Amlagora Forest Rest House ( Amlagora Range Office Compound, Pathrisole Beat)'): [('Amlagora Forest Rest House', X, X, 'Amlagora Range Office compound')],
    ('Rupnarayan', 247, 'Pathrisole Central Nursery (Pathrisole Beat Office Compound, Amlagora Range)'): [('Pathrisole Central Nursery', X, X, 'Pathrisole Beat Office compound')],
    ('Rupnarayan', 247, 'Amlagora Modern Nursery (Amlagora Range Office Compound, pathrisole Beat)'): [('Amlagora Modern Nursery', X, X, 'Amlagora Range Office compound')],
    ('Rupnarayan', 248, 'Pathrisole Timber Depot ( Pathrisole Beat Office Compound, Amlagora Range)'): [('Pathrisole Timber Depot', X, X, 'Pathrisole Beat Office compound')],
    ('Birbhum', 790, 'Baromesia Outpost and Tarapith Outpost'): [('Baromesia Outpost', X, X, ''), ('Tarapith Outpost', X, X, '')],
    ('Birbhum', 792, 'Sultanpur Outpost and Chandrapara (Rajgram) Outpost'): [('Sultanpur Outpost', X, X, ''), ('Chandrapara (Rajgram) Outpost', X, X, '')],
    ('Purulia', 162, 'Arsha Range H/Q timber depot & Goradag out post'): [('Arsha Range H/Q Timber Depot', X, X, ''), ('Goradag Out Post', PC, X, '')],
    ('Purulia', 170, 'Kotshila Range timber depot and Nowahatu Beat temporary timber depot'): [('Kotshila Range Timber Depot', X, X, ''), ('Nowahatu Beat Temporary Timber Depot', X, X, '')],
    ('Howrah', 544, 'Paradra Out Post and Babla Out Post'): [('Paradra Out Post', X, X, ''), ('Babla Out Post', X, X, '')],
    ('Howrah', 544, 'Chandur Timber Depot and Paradra Timber Depot (Temporary)'): [('Chandur Timber Depot', X, X, ''), ('Paradra Timber Depot (Temporary)', X, X, '')],
    ('Parks & Gardens North', 545, 'Balurghat'): [('Balurghat', X, 'Balurghat-I', '')],
    ('Parks & Gardens North', 545, 'Balurghat park'): [('Balurghat Park', X, 'Balurghat-I', '')],
    ('Parks & Gardens North', 548, 'Mal'): 'ok',
    ('Siliguri S.F', 149, 'Malivita Cnetral Nusery'): [('Malivita Central Nursery', X, 'Malivita', '')],
    ('Darjeeling', 23, '7th Miledepot,Lepchajagat'): [('7th Mile Depot', X, X, 'Lepchajagat')],
    ('Darjeeling', 23, 'Pine View point,Lepchajagat View point and Majidhura Salamander Point'): [('Pine View Point', X, X, ''), ('Lepchajagat View Point', X, X, ''), ('Majidhura Salamander Point', X, X, '')],
    ('Kalimpong', 57, 'Noam Range Depot, Manabari'): [('Noam Range Depot', X, X, 'Manabari')],
    ('Kalimpong', 60, 'NIC,Kalimpong'): [('Kalimpong NIC', X, X, '')],
    ('Kurseong Dn.', 61, 'Teen Patti , Naya Tower, Arun Tower, EK No. Tower'): [('Teen Patti', X, X, ''), ('Naya Tower', X, X, ''), ('Arun Tower', X, X, ''), ('Ek No. Tower', X, X, '')],
    ('Kurseong Dn.', 61, 'Gossainpur CP & Canal Road CP'): [('Gossainpur CP', X, X, ''), ('Canal Road CP', X, X, '')],
    ('Kurseong Dn.', 63, 'Tree Land & M M Terai'): [('Tree Land', X, X, ''), ('M M Terai', X, X, '')],
    ('Kurseong Dn.', 66, 'Subal, NepaliBusty, Garamthan'): [('Subal', X, X, ''), ('Nepali Busty', X, X, ''), ('Garamthan', X, X, '')],
    ('Kurseong Dn.', 67, 'Rambhola, Raghujote , Jharujote, LimbhuBhita'): [('Rambhola', X, X, ''), ('Raghujote', X, X, ''), ('Jharujote', X, X, ''), ('Limbhu Bhita', X, X, '')],
    ('Jalpaiguri', 416, 'Huldibari WT, NMG-4 Compt.'): [('Huldibari WT', X, X, 'NMG-4 Compt.')],
    ('Jalpaiguri', 423, 'HQ'): [('AFR HQ Tower', X, X, '')],
    ('Jalpaiguri', 424, 'MPP'): [('MPP Tower', X, X, '')],
    ('Darjeeling WL', 614, 'Maneybhanjyang NIC and Maneybhanjyang Ticket counter at Range HQ at Maneybhanjyang'): [('Maneybhanjyang NIC', NIC, X, 'at Range HQ, Maneybhanjyang'), ('Maneybhanjyang Ticket Counter', ETC, X, 'at Range HQ, Maneybhanjyang')],
    ('Jaldapara WL', 679, 'South Khairbari Leopard Rescue Centre and Mini Zoo'): 'ok',
    ('B.T.R (East)', 688, 'Buxaduar FRH, Buxaduar Beat'): [('Buxaduar FRH', X, X, 'Buxaduar Beat')],
    ('B.T.R (East)', 690, 'Jayanti FRH , North Jainty Beat'): [('Jayanti FRH', X, X, 'North Jayanti Beat')],
    ('B.T.R (East)', 694, 'Hatipota FRH, Hatipota Beat'): [('Hatipota FRH', X, X, 'Hatipota Beat')],
    ('B.T.R (East)', 707, 'Kartika Depot, North Rydak Range Office Campus'): [('Kartika Depot', X, X, 'North Rydak Range Office campus')],
    ('B.T.R (East)', 696, 'Rydak FRH, South Rydak Beat'): [('Rydak FRH', X, X, 'South Rydak Beat')],
    ('B.T.R (East)', 696, 'South Rydak Central Nursery , South Rydak Range HQ'): [('South Rydak Central Nursery', X, X, 'South Rydak Range HQ')],
    ('B.T.R (East)', 696, 'Samuktala Depot, South Rydak Range office Campus'): [('Samuktala Depot', X, X, 'South Rydak Range Office campus')],
    ('B.T.R (East)', 702, 'Sil Bungalow FRH, Barobisha Beat'): [('Sil Bungalow FRH', X, X, 'Barobisha Beat')],
    ('B.T.R (East)', 702, 'Dakshin Rampur Depot, Bholka Range Office Campus'): [('Dakshin Rampur Depot', X, X, 'Bholka Range Office campus')],
    ('B.T.R (East)', 704, 'Kumargram FRH, Kumargram Range HQ'): [('Kumargram FRH', X, X, 'Kumargram Range HQ')],
    ('B.T.R (East)', 704, 'Kumargram Depot, Kumargram Range Office Campus'): [('Kumargram Depot', X, X, 'Kumargram Range Office campus')],
    ('B.T.R (East)', 709, 'Chakchaka Checkpost, NH31-C , Barobisha'): [('Chakchaka Checkpost', X, X, 'NH31-C, Barobisha')],
    ('B.T.R (West)', 722, 'Veterinary Unit, Rajabhatkhawa'): [('Rajabhatkhawa Veterinary Unit', X, X, '')],
    ('WL HQ Division', 425, 'Wild Animal Rescue & Transit Facility Centre, Salt Lake'): [('Wild Animal Rescue & Transit Facility Centre', X, X, 'Salt Lake')],
    ('S.T.R', 821, 'Jhilla (Range HQ & Beat Office), Bagna Camp, Kaksa Satellite Camp'): [('Jhilla Camp', X, X, 'Range HQ & Beat Office'), ('Bagna Camp', X, X, ''), ('Kaksa Satellite Camp', X, X, '')],
    ('S.T.R', 821, 'Chilmari Floating Camp, Kakmari Floating Camp'): [('Chilmari Floating Camp', X, X, ''), ('Kakmari Floating Camp', X, X, '')],
    ('S.T.R', 821, 'Joint BSF–STR Camp at Bagna, Joint SAP Camp at Jhila, Assurance colony and new nursery of Batagur baska at Jhila'): [
        ('Joint BSF–STR Camp', PC, X, 'Bagna'), ('Joint SAP Camp', PC, X, 'Jhila'), ('Batagur baska Assurance Colony and Nursery', X, X, 'Jhila')],
    ('S.T.R', 822, 'Jhingekhali Beat Camp, Samshernagar Satellite Camp'): [('Jhingekhali Beat Camp', X, X, ''), ('Samshernagar Satellite Camp', X, X, '')],
    ('S.T.R', 826, 'Sajnekhali Watch Tower, Sudhanyakhali Watch Tower'): [('Sajnekhali Watch Tower', X, X, ''), ('Sudhanyakhali Watch Tower', X, X, '')],
    ('S.T.R', 826, 'Sajnekhali Beat Camp, Pakhiralaya (Range HQ), Sudhanyakhali Surface Camp'): [('Sajnekhali Beat Camp', X, X, ''), ('Pakhiralaya Camp', X, X, 'Range HQ'), ('Sudhanyakhali Surface Camp', X, X, '')],
    ('S.T.R', 826, 'Sajnekhali, Sudhanyakhali'): [('Sajnekhali', X, X, ''), ('Sudhanyakhali', X, X, '')],
    ('S.T.R', 826, 'Captive Breeding Facility for Northern River Terrapin (Batagur baska) at Sajnekhali'): [('Batagur baska Captive Breeding Facility', X, X, 'Sajnekhali')],
    ('S.T.R', 827, 'Sadakkhali Floating Camp, Bijoybharani Floating Camp'): [('Sadakkhali Floating Camp', X, X, ''), ('Bijoybharani Floating Camp', X, X, '')],
    ('S.T.R', 829, 'Gosaba Beat & Range HQ Camp'): 'ok',
    ('S.T.R', 833, 'Bidya Beat & Range HQ Camp'): 'ok',
    ('S.T.R', 834, 'UNESCO World Heritage Site Monument inside Netidhopani Camp, Assurance Colony of Batagur baska at Netidhopani'): [
        ('UNESCO World Heritage Site Monument', X, X, 'inside Netidhopani Camp'), ('Batagur baska Assurance Colony', X, X, 'Netidhopani')],
    ('S.T.R', 837, 'FD Office & Canning HQ Camp'): 'ok',
    ('24 Parganas (S)', 758, 'Kalash Tower & Chulkati Tower'): [('Kalash Tower', X, X, ''), ('Chulkati Tower', X, X, '')],
    ('24 Parganas (S)', 758, 'Kalash Camp & Chulkati Camp'): [('Kalash Camp', X, X, ''), ('Chulkati Camp', X, X, '')],
    ('24 Parganas (S)', 762, 'Maynapara Camp, Kakramari Camp'): [('Maynapara Camp', X, X, ''), ('Kakramari Camp', X, X, '')],
    ('24 Parganas (S)', 762, 'Maynapara Nursery, Namkhana Nursery'): [('Maynapara Nursery', X, X, ''), ('Namkhana Nursery', X, X, '')],
    ('24 Parganas (N)', 781, 'Parmadan Beat Office Compound Nuresry, BBWLS'): [('Parmadan Beat Office Nursery', X, X, 'Beat Office compound, BBWLS')],
    ('Nadia-Murshidabad', 733, 'Bahadurpur Mayakole outpost & Kulgachi out post'): [('Bahadurpur Mayakole Outpost', X, X, ''), ('Kulgachi Outpost', X, X, '')],
    ('Silviculture Hill', 562, 'Llyod Botanic Satellite Garden , Ghoom Bhanjyang'): [('Lloyd Botanic Satellite Garden', X, X, 'Ghoom Bhanjyang')],
    ('Silviculture Hill', 569, 'Bio diversity Park, Delo'): [('Biodiversity Park', X, X, 'Delo')],
    ('Silviculture Hill', 582, 'Llyod Botanic Garden , Darjeeling'): [('Lloyd Botanic Garden', X, X, 'Darjeeling')],
    ('Silviculture Hill', 582, 'Large Conservatory, Orchid House, Cacti House, Herbarium'): [('Large Conservatory', X, X, 'Lloyd Botanic Garden'), ('Orchid House', X, X, 'Lloyd Botanic Garden'), ('Cacti House', X, X, 'Lloyd Botanic Garden'), ('Herbarium', X, X, 'Lloyd Botanic Garden')],
    ('Silviculture South', 594, '1 no Soil Testing Lab (Non-functional), District- Paschim Medinipur'): [('Soil Testing Lab (non-functional)', X, X, 'Paschim Medinipur')],
    ('WB Forest School', 812, 'Forest Rest House, Dowhill'): [('Dowhill Forest Rest House', X, X, '')],
    ('SFTI Hizli', 809, 'Bishnupur barrack at Panchet Division office complex, Sutan Forest Camp at Bankura (South) Division'): [
        ('Bishnupur Barrack', X, X, 'Panchet Division office complex'), ('Sutan Forest Camp', X, X, 'Bankura (South) Division')],
    ('SFTI Hizli', 811, 'Executive Hostel 30 nos. rooms, Skill Development Centre 5 nos. rooms'): [('Executive Hostel (30 rooms)', X, X, ''), ('Skill Development Centre (5 rooms)', X, X, '')],
}
# Research sites of the three Silviculture divisions ("Any other" column), decided 28-11-2026: one row per site.
# (AranyaHR division, row in "ALL CIRCLE") -> [(kind, [(site, detail), ...]), ...]; [] drops the cell.
# Place name = "<kind> – <site>"; the count as written goes into the detail. Hill counts are numbers of plots;
# North numbers after a place (SRVK 15, DG 9) are compartments. Rows with a beat keep it; the rest sit at the range.
SS, PP, MP, AR, HG, PRP, SSO, CSO = ('Seed Stand', 'Preservation Plot', 'MPCA', 'Arboretum', 'Herbal Garden',
                                    'Permanent Research Plot', 'Seedling Seed Orchard', 'Clonal Seed Orchard')
def _n(*pairs):  # ('Rimbick', 2) -> ('Rimbick', '2 nos')
    return [(p, '' if n is None else ('%d no' % n if n == 1 else '%d nos' % n) if isinstance(n, int) else n) for p, n in pairs]
RESEARCH = {
    ('Silviculture Hill', 562): [(AR, _n(('Sonada', 1)))],
    ('Silviculture Hill', 563): [(SS, _n(('Rimbick', 2), ('Bagora', 1), ('Batasi', 2), ('Sonada', 4)))],
    ('Silviculture Hill', 564): [(PP, _n(('Rimbick', 4), ('Singalila', 1), ('Dhodrey', 3), ('Bagora', 3)))],
    ('Silviculture Hill', 565): [(MP, _n(('Tonglu', '1 no (old)'), ('Dhodrey', '1 no (old)'), ('Phalut', 1)))],
    ('Silviculture Hill', 566): [(SS, _n(('Simkona', 1), ('Takdah', 1), ('Lopchu', 3), ('Rangoroom', 1)))],
    ('Silviculture Hill', 567): [(PP, _n(('Takdah', 1), ('Badamtam', 1)))],
    ('Silviculture Hill', 569): [(SS, _n(('Tashiding', 1), ('Alagarah', 3), ('C Plot', 1), ('Tarkhola', 1), ('Sangser', 1)))],
    ('Silviculture Hill', 570): [],   # "Preservatio Plot - 0": none
    ('Silviculture Hill', 571): [(SS, _n(('Lava', 5), ('Chumong', 1), ('Bokhim', 1)))],
    ('Silviculture Hill', 572): [(PP, _n(('Loleygaon', 1)))],
    ('Silviculture Hill', 573): [(SS, _n(('Neora', 2), ('Paren', 2), ('Khumani', 1), ('Chel', 2)))],
    ('Silviculture Hill', 574): [(MP, _n(('Rachela', 1)))],
    ('Silviculture Hill', 575): [(PP, _n(('Jaldhaka', 2)))],
    ('Silviculture Hill', 576): [(AR, _n(('Kynakuna', None), ('Panchanai', None)))],
    ('Silviculture Hill', 577): [(SS, _n(('Sukna', 5), ('Bamanpokhri', 2)))],
    ('Silviculture Hill', 578): [(PP, _n(('Bamanpokhri', 1)))],
    ('Silviculture Hill', 579): [(MP, _n(('Panchanai', 1)))],
    ('Silviculture Hill', 580): [(SS, _n(('Latpanchar', 1), ('Kandung', 1)))],
    ('Silviculture Hill', 581): [(PP, _n(('Sevoke', 3)))],
    ('Silviculture North', 583): [(HG, _n(('DG 9', 1))), (PRP, _n(('DG 9', 1))), (MP, _n(('North Sevoke', 1))),
                                  (SSO, _n(('DG 9', 1))), (CSO, _n(('DG 9', 1))), ('Soil Testing Laboratory', _n(('Salugara', 1)))],
    ('Silviculture North', 584): [('Medicinal Herbal Garden', _n(('Lataguri', 1))),
                                  (AR, _n(('Khunia', None), ('Khuntimari', None))),
                                  (MP, _n(('Sursuti 4', None), ('Bichabhanga 1', None))),
                                  (PP, _n(('Gorumara 2', None), ('Lataguri 1', None))),
                                  (SS, _n(*[(x, 'mapping says 11 in all') for x in ('C.Mor 7', 'S Mor 5', 'Rehti', 'Rehti 1', 'Ramsai', 'Sursuti 2', 'Lataguri 2', 'Lataguri 3')])),
                                  (SSO, _n(*[(x, 'mapping says 9 in all') for x in ('Sursuti 3', 'Sursuti 4', 'Khairbanda 1', 'Lataguri 2')])),
                                  (CSO, _n(('Lataguri 2', 1)))],
    ('Silviculture North', 585): [(HG, _n(('SRVK 15', 1))), (AR, _n(('SRVK 10', 1))), (PRP, _n(('Poro 11', 1))),
                                  (MP, _n(('NRVK 11', None), ('NRVK 8, 9', None))),
                                  (PP, _n(('Jayanti Panbari', None), ('Chilapata Bania 2, 7', None), ('Raimatang', None), ('Bhutan Ghat 2', None))),
                                  (SS, _n(*[(x, 'mapping says 13 in all') for x in ('DPO 3', 'Gadadhar 3', 'Atiamachor', 'SRVK 8', 'SRVK 9', 'SRVK 10', 'SRVK 15', 'S Khairbari', 'N Khairbari', 'Dima 4')])),
                                  (CSO, _n(('SRVK 9', 7))),
                                  (SSO, _n(*[(x, 'mapping says 29 in all') for x in ('SRVK 7', 'SRVK 9', 'SRVK 10', 'SRVK 15', 'Rashikbill', 'Bania 6', 'MB 1a', 'Poro 5', 'DPO 6')]))],
    ('Silviculture North', 586): [(SS, _n(('Hurulia Bagdogra', None), ('Tukriajhar', None), ('Khairbanda 2 Panighata', None)))],
    ('Silviculture South', 588): [(SS, _n(('Ghagra', 'Ghagra mouza, Paschim Medinipur'), ('Arabari', 'Arabari mouza, Paschim Medinipur')))],
    ('Silviculture South', 589): [(SS, _n(('Rupapatia', 'mouza Rupapatia, Barabazar Range, Purulia'))),
                                  (PP, _n(('Balarampur', 'Purulia'), ('Matha', 'Purulia'))),
                                  (MP, _n(('Garhpanchakot', 'Purulia')))],
    ('Silviculture South', 590): [(SS, _n(('Adkata Bishnupur', 'Bankura'), ('Mahatpur Krishnanagar', 'Nadia'), ('Baharakhulla', 'Bankura'),
                                          ('Dharampur', 'Bankura'), ('Ayushgram', '2 nos, Burdwan'))),
                                  (MP, _n(('Susunia', 'Bankura'))), (HG, _n(('Bahadurpur', 'Bankura')))],
    ('Silviculture South', 591): [(HG, _n(('Digha', 'Khadalgobra mouza, Purba Medinipur'))),
                                  (AR, _n(('Khasjungle', 'Khasjungle mouza, Paschim Medinipur'))),
                                  (MP, _n(('Bonnie Camp', 'South 24 Parganas')))],
    ('Silviculture South', 592): [('Medicinal Plant Garden', _n(('Amlachati (ex-situ)', 'Jhargram'))),
                                  (HG, _n(('Barrackpore Police Training Institute', 'North 24 Parganas'))),
                                  (AR, _n(('Jhargram Kadamkanan', 'Jhargram'))),
                                  (PP, _n(('Kankrajhore', '2 nos, Jhargram'))),
                                  (MP, _n(('Kankrajhore', 'Jhargram')))],
    ('Silviculture South', 593): [(PP, _n(('Sutan', 'Bankura')))],
}
RESEARCH_COL = 16   # "Any other"
# divisions with no range in the mapping at all
NO_RANGES = 'check: No ranges or beats for this division in the mapping'
NO_RANGES_OK = {'GDD', 'Monitoring North', 'Monitoring South'}   # no field ranges; Burdwan and Durgapur have ranges the mapping lacks


def main():
    lists = json.load(open(HERE / 'private' / 'lists.json'))
    app = [(c['circle'], d) for c in lists['circles'] for d in c['divisions']]
    appset = set(app)
    bad = [v for v in DIV.values() if v not in appset]
    if bad:
        sys.exit('Not AranyaHR names: %s' % bad)

    wb = openpyxl.load_workbook(SRC, data_only=True)
    ws = wb['ALL CIRCLE']
    merged = {}   # (row, col) -> (value, top row, bottom row)
    for rg in ws.merged_cells.ranges:
        v = ws.cell(rg.min_row, rg.min_col).value
        for r in range(rg.min_row, rg.max_row + 1):
            for c in range(rg.min_col, rg.max_col + 1):
                merged[(r, c)] = (v, rg.min_row, rg.max_row)

    def val(r, c):  # 1-based
        return merged[(r, c)][0] if (r, c) in merged else ws.cell(r, c).value

    tree = {d: {'places': [], 'ranges': {}, 'src': '', 'seen': False} for d in app}
    unknown, seen_merge, used_fix, used_research, fixlog = {}, set(), set(), set(), []
    cur_div = cur_rng = None

    def node(dct, key, **init):
        if key not in dct:
            dct[key] = dict(init)
        return dct[key]

    for r in range(2, ws.max_row + 1):
        v = val(r, 2)
        if v is not None and clean(v):
            if clean(v) != cur_div:
                cur_rng = None
            cur_div = clean(v)
        v = val(r, 3)
        if v is not None and clean(v):
            cur_rng = clean(v)
        if not any(val(r, c) is not None and clean(val(r, c)) for c in range(3, 20)):
            continue
        if cur_div not in DIV:
            unknown[cur_div] = unknown.get(cur_div, 0) + 1
            continue
        circle, division = DIV[cur_div]
        D = tree[(circle, division)]
        D['src'], D['seen'] = cur_div, True
        dcheck = ('check: ' + DIV_NOTE[cur_div]) if cur_div in DIV_NOTE else ''

        R = None
        if cur_rng and not is_nil(cur_rng):
            name = RANGE_FIX.get((division, cur_rng), cur_rng)
            R = node(D['ranges'], name.lower(), name=name, places=[], beats={}, row=r, src=cur_rng, note=[])
            if dcheck and dcheck not in R['note']:
                R['note'].append(dcheck)
            if name != cur_rng and f'Written "{cur_rng}" in row {r}; joined with "{name}"' not in R['note']:
                R['note'].append(f'Written "{cur_rng}" in row {r}; joined with "{name}"')
        braw = val(r, 4)
        braw = '' if braw is None or is_nil(braw) else clean(braw)
        beats = []
        if braw and braw.lower() not in RANGE_OFFICE and R is not None:
            parts = split_beats(braw) if re.search(r',|&|(?<=[a-z])\.(?=[A-Z])', braw) else [braw]
            for b in parts:
                B = node(R['beats'], b.lower(), name=b, places=[], row=r, src=braw, note=[])
                if len(parts) > 1 and not B['note']:
                    B['note'].append(f'Split from one cell "{braw}"')
                beats.append(B)

        for c0, ptype in TYPES.items():
            c = c0 + 1
            v = val(r, c)
            if v is None or is_nil(v):
                continue
            if (r, c) in merged:
                _, top, bot = merged[(r, c)]
                if (top, c) in seen_merge:
                    continue
                seen_merge.add((top, c))
            if c0 == RESEARCH_COL and (division, r) in RESEARCH:
                used_research.add((division, r))
                base = beats[0] if len(beats) == 1 else R if R is not None else D
                for kind, sites in RESEARCH[(division, r)]:
                    for site, det in sites:
                        nm = '%s – %s' % (kind, site)
                        base['places'].append(dict(type=ptype, name=nm, coords='', detail=det,
                                                   note=['Research site'], src=clean(v), row=r))
                        fixlog.append([division, r, clean(v)[:60], ptype, nm, ptype, base.get('name', '(division)'), det])
                if not RESEARCH[(division, r)]:
                    fixlog.append([division, r, clean(v), ptype, '(dropped: none)', '', '', ''])
                continue
            for name, coords, note in split_cell(v):
                # default: beat of the row; a place name naming one of several beats goes to that beat
                hit, notes = None, []
                if len(beats) > 1:
                    hits = [b for b in beats if re.search(r'\b%s\b' % re.escape(b['name']), name, re.I)]
                    hit = hits[0] if len(hits) == 1 else None
                    notes.append('check: Beat cell lists more than one beat ("%s"): pick the beat' % braw if not hit
                                 else 'Beat taken from the place name (cell lists "%s")' % braw)
                if note:
                    notes.append('check: ' + note)
                if dcheck:
                    notes.append(dcheck)
                base = hit or (beats[0] if len(beats) == 1 else R if R is not None else D)
                fx = FIX.get((division, r, name))
                if fx is not None:
                    used_fix.add((division, r, name))
                if fx is None or isinstance(fx, str):
                    if fx == 'ok':
                        notes = [n for n in notes if not n.startswith('check:')] + ['Checked: kept as written']
                    elif fx:
                        notes = [n for n in notes if not n.startswith('check:')] + [fx]
                    item = dict(type=ptype, name=name, coords=coords, detail='', note=notes, src=clean(v), row=r)
                    if len(beats) > 1 and not hit:
                        item['beat'] = braw
                    base['places'].append(item)
                    if fx:
                        fixlog.append([division, r, name, ptype, fx if fx != 'ok' else 'Kept as written', ''])
                    continue
                keep = [n for n in notes if not n.startswith('check:') and not n.startswith('Beat taken')]
                for (nm, ty, bt, det) in fx:
                    tgt = base
                    if bt == '':
                        tgt = R or D
                    elif bt:
                        tgt = R['beats'][bt.lower()]
                    tgt['places'].append(dict(type=ty or ptype, name=nm, coords=coords, detail=det,
                                              note=keep + ['Checked: from "%s"' % name], src=clean(v), row=r))
                    fixlog.append([division, r, name, ptype, nm, ty or ptype, tgt.get('name', '(range)') if tgt is not D else '(division)', det])

    if unknown:
        sys.exit('Divisions not mapped: %s' % unknown)
    stale = (set(FIX) - used_fix) | (set(RESEARCH) - used_research)
    if stale:
        sys.exit('Fixes that matched nothing (the mapping changed?): %s' % sorted(stale))

    out = []
    def put(c, d, rng, beat, level, ptype='', name='', coords='', detail='', note=(), src='', srcdiv='', row=''):
        chk = '; '.join(n[7:] for n in note if n.startswith('check: '))
        info = '; '.join(n for n in note if not n.startswith('check: '))
        out.append([c, d, rng, beat, level, ptype, name, detail, coords, chk, info, src, srcdiv, row])

    def places(c, d, rng, beat, lst, srcdiv):
        seen = set()
        for p in lst:
            k = (p['type'], p['name'].lower())
            if k in seen:
                continue
            seen.add(k)
            put(c, d, rng, p.get('beat', beat), 'Place', p['type'], p['name'], p['coords'], p['detail'], p['note'], p['src'], srcdiv, p['row'])

    for (c, d) in app:
        D = tree[(c, d)]
        sd = D['src']
        note = []
        if not D['ranges'] and not d.endswith('Circle HQ'):
            note = ['In the mapping, but with no ranges (N.A / NIL)'] if D['seen'] else ['No ranges (none in the field)'] if d in NO_RANGES_OK else [NO_RANGES + ': the division to add them']
        put(c, d, '', '', 'Division HQ', note=note, srcdiv=sd)
        places(c, d, '', '', D['places'], sd)
        for R in D['ranges'].values():
            put(c, d, R['name'], '', 'Range HQ', note=R['note'], src=R['src'], srcdiv=sd, row=R['row'])
            places(c, d, R['name'], '', R['places'], sd)
            for B in R['beats'].values():
                put(c, d, R['name'], B['name'], 'Beat', note=B['note'], src=B['src'], srcdiv=sd, row=B['row'])
                places(c, d, R['name'], B['name'], B['places'], sd)

    wo = openpyxl.Workbook()
    head = Font(bold=True, color='FFFFFF')
    fill = PatternFill('solid', fgColor='2E5E3A')
    warn = PatternFill('solid', fgColor='FFF2CC')
    lvl_fill = {'Division HQ': PatternFill('solid', fgColor='C6E0B4'), 'Range HQ': PatternFill('solid', fgColor='DDEBF7'),
                'Beat': PatternFill('solid', fgColor='F2F2F2')}

    def sheet(ws_, header, data, widths):
        ws_.append(header)
        for cl in ws_[1]:
            cl.font, cl.fill = head, fill
            cl.alignment = Alignment(wrap_text=True, vertical='center')
        for x in data:
            ws_.append(x)
        for i, w in enumerate(widths):
            ws_.column_dimensions[openpyxl.utils.get_column_letter(i + 1)].width = w
        ws_.freeze_panes = 'A2'
        ws_.auto_filter.ref = ws_.dimensions

    s = wo.active
    s.title = 'Locations'
    sheet(s, ['Circle', 'Division', 'Range', 'Beat', 'Level', 'Place type', 'Place name', 'Where (detail)', 'Coordinates',
              'Check (open)', 'Note', 'As written in the mapping', 'Division in the mapping', 'Row in "ALL CIRCLE"'],
          out, [14, 20, 26, 24, 11, 24, 40, 28, 26, 40, 36, 50, 30, 10])
    for row in s.iter_rows(min_row=2):
        f = lvl_fill.get(row[4].value)
        if f:
            for cl in row[:9]:
                cl.fill = f
        if row[4].value in ('Division HQ', 'Range HQ'):
            for cl in row[:9]:
                cl.font = Font(bold=True)
        if row[9].value:
            row[9].fill = warn

    tl = list(TYPES.values())
    cnt = {}
    for x in out:
        k = cnt.setdefault((x[0], x[1]), {'Range HQ': 0, 'Beat': 0})
        if x[4] in ('Range HQ', 'Beat'):
            k[x[4]] += 1
        elif x[4] == 'Place':
            k[x[5]] = k.get(x[5], 0) + 1
    s2 = wo.create_sheet('By division')
    data = [[c, d, cnt[(c, d)]['Range HQ'], cnt[(c, d)]['Beat']] + [cnt[(c, d)].get(t, 0) for t in tl]
            + [sum(cnt[(c, d)].get(t, 0) for t in tl)] for c, d in app]
    sheet(s2, ['Circle', 'Division', 'Ranges', 'Beats'] + tl + ['Places'], data, [14, 22, 8, 8] + [11] * len(tl) + [8])
    for row in s2.iter_rows(min_row=2):
        if not row[2].value and not row[-1].value:
            for cl in row:
                cl.fill = warn

    s4 = wo.create_sheet('Fixes applied')
    sheet(s4, ['Division', 'Row in "ALL CIRCLE"', 'As it came out', 'Place type', 'Now', 'Place type now', 'Beat now', 'Where (detail)'],
          [x + [''] * (8 - len(x)) for x in fixlog], [20, 10, 50, 20, 36, 20, 20, 30])

    s3 = wo.create_sheet('Division names')
    sheet(s3, ['Division in the mapping', 'Circle (AranyaHR)', 'Division (AranyaHR)', 'Note'],
          [[k, v[0], v[1], DIV_NOTE.get(k, '')] for k, v in DIV.items()], [44, 18, 24, 50])

    OUT.parent.mkdir(exist_ok=True)
    wo.save(OUT)
    lv = {}
    for x in out:
        lv[x[4]] = lv.get(x[4], 0) + 1
    print(' · '.join(f'{k}: {v}' for k, v in lv.items()), f'· open checks: {sum(1 for x in out if x[9])}', f'· fixes: {len(fixlog)}')
    print('Wrote', OUT)


if __name__ == '__main__':
    main()
