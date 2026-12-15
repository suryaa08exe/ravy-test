"""Build the NCT of Delhi catalogue from the pinned AISHE snapshot."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
from runpy import run_path

HERE = Path(__file__).resolve().parent
BASE = run_path(str(HERE / 'import-bengaluru-colleges.py'))
words, compile_aliases, parts, base_safe = (BASE[k] for k in ('words', 'compile_aliases', 'parts', 'safe'))
FIELDS = {'colleges.json': 'College', 'universities.json': 'University-level', 'standalones.json': 'Standalone'}
# The official GGSIPU 2026 prospectus confirms this campus is in Greater Noida.
EXCLUDE = {'C-32909'}
# GGSIPU's Nov 2026 affiliation notice gives the Najafgarh campus address.
ADDRESS_OVERRIDE = {'C-32849':'Gopal Nagar, Najafgarh, New Delhi 110043'}
DELAND = re.compile(r'(?<!\d)(?:\+?91[ .-]*)?\(?011\)?[ .-]*\d{4}[ .-]*\d{4}(?!\d)')
LOCALITIES = '''North Campus|DU North Campus|North Delhi Campus;South Campus|DU South Campus;Dwarka;Rohini;Pitampura|Pitampura;Shalimar Bagh;Ashok Vihar;Model Town;Mukherjee Nagar;Kingsway Camp;Mall Road;Civil Lines;Tis Hazari;Kamla Nagar;Malka Ganj|Malkaganj;Maurice Nagar;Vijay Nagar;Wazirabad;Burari;Narela;Bawana;Shahbad Daulatpur;Alipur;Jahangirpuri;Delhi Cantonment|Delhi Cantt;Dhaula Kuan;Chanakyapuri;Moti Bagh;Netaji Nagar;R.K. Puram|RK Puram|R K Puram;Vasant Vihar;Vasant Kunj;Munirka;Hauz Khas|Hauzkhas;Safdarjung;Ansari Nagar;Green Park;Saket;Mehrauli;Chhatarpur|Chattarpur;Lado Sarai;Govindpuri;Kalkaji;Okhla;Jamia Nagar|Jamia Millia Nagar;New Friends Colony;Jasola;Sarita Vihar;Badarpur;Tughlakabad;Nehru Place;Greater Kailash;Lajpat Nagar;Defence Colony;Lodhi Road|Lodi Road;Jangpura;Siri Fort;South Extension;Kotla Mubarakpur;Mayur Vihar;Patparganj;Preet Vihar;Laxmi Nagar|Lakshmi Nagar;Shakarpur;Nirman Vihar;Karkardooma|Karkarduma;Shahdara;Dilshad Garden;Vivek Vihar;Seelampur;Yamuna Vihar;Bhajanpura;Karawal Nagar;Geeta Colony;Krishna Nagar;Vasundhara Enclave;Vishwas Nagar;Trilokpuri;Kondli;Vikaspuri|Vikas Puri;Uttam Nagar;Janakpuri|Janak Puri;Tilak Nagar;Subhash Nagar;Rajouri Garden;Tagore Garden;Punjabi Bagh;Paschim Vihar;Peeragarhi;Nangloi;Mundka;Najafgarh;Palam;Dabri;Mahavir Enclave;Kapashera;Bijwasan;Chhawla;Jharoda Kalan;Matiala;Karol Bagh;Patel Nagar;Rajendra Place;Rajinder Nagar|Rajendra Nagar;Paharganj|Pahar Ganj;Connaught Place;Mandi House;Pragati Maidan;I.T.O.|ITO;Bahadur Shah Zafar Marg;Daryaganj;Chandni Chowk;Kashmere Gate|Kashmiri Gate;Jama Masjid;Jhandewalan;R.K. Ashram Marg|RK Ashram Marg'''
RULES = compile_aliases(LOCALITIES)
AREA_OVERRIDE = {'U-0100':'Hauz Khas', 'U-0109':'Munirka', 'U-0120':'North Campus',
                 'C-6355':'North Campus', 'C-6371':'North Campus', 'C-6419':'North Campus',
                 'C-6425':'Malka Ganj', 'U-0098':'Shahbad Daulatpur', 'U-0096':'Ansari Nagar'}
ALIASES = {'C-6419':'SRCC', 'U-0100':'IIT Delhi IITD', 'U-0109':'JNU', 'U-0120':'DU Delhi University',
           'C-6425':'Hansraj College', 'U-0098':'DTU DCE Delhi College of Engineering',
           'U-0099':'GGSIPU IP University', 'U-0105':'IIIT Delhi IIITD', 'U-1056':'NSUT NSIT',
           'C-6411':'SSCBS', 'C-6415':'LSR', 'C-6376':'DCAC', 'C-22470':'St Stephens College',
           'U-0108':'JMI Jamia Millia Islamia', 'U-0096':'AIIMS Delhi'}
def clean(value):
    return base_safe(DELAND.sub('', value)) if isinstance(value, str) else ''

def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('source_dir',type=Path)
    args.add_argument('--output',type=Path,default=HERE.parent/'web'/'delhi-colleges.js')
    opts = args.parse_args()
    rows, counts, excluded = {}, Counter(), set()
    for fname, group in FIELDS.items():
        for raw in json.loads((opts.source_dir/fname).read_text()):
            if raw.get('stateName') != 'Delhi': continue
            code = clean(raw.get('aisheCode'))
            if code in EXCLUDE: excluded.add(code); continue
            name = clean(raw.get('name'))
            assert re.fullmatch(r'[CUS]-\d+',code) and name and code not in rows, code
            district = clean(raw.get('districtName'))
            address = ADDRESS_OVERRIDE.get(code) or clean(raw.get('address1'))
            area = AREA_OVERRIDE.get(code) or next((label for label,rx in RULES if rx.search(words(address))), None)
            area = area or (district+' Delhi district' if district!='New Delhi' and district else 'New Delhi district' if district else 'Delhi NCT')
            address = ' · '.join(parts(address)) or (area+' · Campus address not published')
            row = dict(id=code.lower(),city='delhi',area=area,name=name,address=address,code=code,
                       kind=clean(raw.get('institutionType')) or group)
            if code in ALIASES: row['aliases']=ALIASES[code]
            rows[code]=row; counts[group]+=1
    assert excluded == EXCLUDE and counts == {'College':217,'University-level':32,'Standalone':123}, counts
    result=sorted(rows.values(),key=lambda x:(words(x['name']),x['code']))
    for row in result:
        assert all(not rx.search(row[k]) for k in ('name','address') for rx in [BASE['MAIL'],BASE['MOBILE'],BASE['LOCAL_NUMBER'],BASE['URL'],DELAND]), row['code']
    opts.output.write_text('// AISHE NCT of Delhi snapshot. See COLLEGES.md.\nexport const delhiColleges = '+json.dumps(result,ensure_ascii=False,separators=(',',':'))+';\n')
    print(counts, 'total:',len(result), 'outside-Delhi exclusions:',len(excluded))
if __name__=='__main__': main()
