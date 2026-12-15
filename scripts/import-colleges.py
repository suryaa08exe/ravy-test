"""Build RAVY's city catalog from AISHE directory data, not admissions claims.
Input names are backup.json, universities-backup.json and standalones-backup.json.
See COLLEGES.md for source and coverage.
"""
import json, re, sys
from pathlib import Path
from collections import Counter

AREAS = {
'navi-mumbai': '''Kharghar|Kharghar Village;Nerul;Vashi;Sanpada;Airoli;Ghansoli;Kopar Khairane|Koparkhairane|Koper Khairane|Kopar Khairne;CBD Belapur|C B D Belapur|Belapur;Seawoods|Sea Woods;Turbhe;Juinagar|Jui Nagar;Rabale;Dighe;Bonkode;Kukshet;Karave;Darave;Khandeshwar;New Panvel|New Panwell|Navin Panvel;Khanda Colony;Old Panvel;Panvel|Panwell;Kamothe;Kalamboli;Roadpali;Taloja|Taloje;Ulwe;Dronagiri|Dronagir;Uran;Pushpak Nagar;Karanjade;Bamandongri;Kharakopar;Adai;Palaspe;Chikhale;Pale Budruk|Pale Bk;Shirdhon;Sukapur;Ghot;Pendhar;Bamandongri''',
'mumbai': '''Powai;Vile Parle West|Vile Parle W|Vileparle W|Ville Parle W|Vile Parle (W;Vile Parle East|Vile Parle E|Vileparle E|Vile Parle (E;Vile Parle|Vileparle;Churchgate|Church Gate|Backbay Reclamation;Fort|CST|CSMT;Colaba;Cuffe Parade;Nariman Point;Marine Lines;Grant Road;Girgaon;Charni Road;Tardeo;Byculla;Mazgaon|Mazagaon;Mahalaxmi|Mahalakshmi;Mumbai Central;Parel|Lower Parel;Worli;Prabhadevi;Sewri;Dadar;Matunga;Wadala|Vadala;Sion;Mahim;Kurla;Dharavi;Bandra;Khar West|Khar W|Khar (W;Khar East|Khar E|Khar (E;Santacruz|Santa Cruz;Vakola;Kalina;Juhu;Andheri East|Andheri E|Andheri (E;Andheri West|Andheri W|Andheri (W;Andheri;Versova;Jogeshwari;Goregaon;Malad;Kandivali|Kandivli;Borivali|Borivli;Dahisar;Vidyavihar|Vidya Vihar;Ghatkopar;Vikhroli|Vikroli;Kanjurmarg|Kanjur Marg;Bhandup;Nahur;Mulund;Chembur;Deonar;Govandi;Mankhurd;Trombay;Tilak Nagar;Sandhurst Road;Pydhonie;Dongri;Nagpada;Mandvi;Chinchpokli;Cotton Green;Antop Hill;King's Circle;Marol;Saki Naka|Sakinaka;Chandivali;Oshiwara''',
'pune': '''Shivajinagar|Shivaji Nagar;Deccan Gymkhana|Fergusson College Road|FC Road|Erandwane|Erandwana;Viman Nagar|Vimannagar;Kothrud;Karve Nagar|Karvenagar;Aundh;Baner;Balewadi;Pashan;Sutarwadi;Sus;Bavdhan;Bhugaon;Bhukum;Lavale|Lavle;Warje;Wakad|Wakd;Hinjawadi|Hinjewadi|Hinjwadi;Tathawade;Punawale;Ravet;Kiwale;Mamurdi;Akurdī|Akurdi;Nigdi;Pradhikaran;Pimpri;Chinchwad;Pimpri-Chinchwad|Pimpri Chinchwad|PCMC;Dapodi;Kasarwadi;Pimple Saudagar;Pimple Gurav;Pimple Nilakh;Sangvi|Sangavi;Bhosari;Indrayani Nagar;Moshi;Chikhali;Talawade;Chakan;Dehu Road|Dehuroad;Kharadi;Chandan Nagar|Chandannagar;Wagholi;Lohegaon|Lohgaon;Dhanori;Vishrantwadi;Tingre Nagar;Yerawada|Yerwada|Yeravada;Kalyani Nagar;Koregaon Park;Mundhwa;Keshav Nagar;Hadapsar;Magarpatta;Phursungi|Fursungi;Shewalewadi;Manjari|Manjri;Handewadi;Undri;Pisoli;Mohammed Wadi|Mohammadwadi;NIBM;Kondhwa;Wanowrie|Wanawadi|Wanwadi;Camp|Pune Cantonment;Fatima Nagar;Ghorpadi;Pune Station;Rasta Peth;Somwar Peth;Mangalwar Peth;Kasba Peth;Shaniwar Peth;Budhwar Peth|Budhwaar Peth;Shukrawar Peth;Raviwar Peth;Guruwar Peth;Ganesh Peth;Bhavani Peth;Sadashiv Peth;Narayan Peth;Nana Peth;Sangamwadi;Swargate;Mukund Nagar;Sahakar Nagar;Parvati|Parvathi;Bibwewadi|Bibvewadi;Model Colony;Senapati Bapat Road|S B Road;Gokhale Nagar;Range Hills;Khadki|Kirkee;Narhe;Ambegaon Budruk|Ambegaon Bk|Ambegaon (Bk;Katraj;Dhankawadi;Balaji Nagar;Dhayari;Nanded City;Sinhagad Road|Sinhgad Road;Vadgaon Budruk|Wadgaon Budruk|Vadgaon Bk|Wadgaon Bk|Vadgaon (Bk;Anand Nagar;Khadakwasla;Khadakmala;Kondhanpur;Undri;Yewalewadi;Market Yard;Gultekdi;Wanwadi;Rahatani;Dighi;Alandi;Charholi|Charoli;Chovisawadi;Marunji;Maan;Pirangut;Ghotawade;Nande;Kirkatwadi;Shivane;Uttam Nagar;Khadakwasla;Pune University|Ganeshkhind;Shivane'''
}
# Preserve stable IDs, current manual addresses and event relationships.
FEATURED = {'C-33695':'acpce','C-69992':'bvdu','U-1246':'itm','U-0321':'dyp','C-34217':'sies','C-33961':'pillai',
            'U-0319':'nmims-mumbai','C-34083':'jaihind','U-0306':'iitb','U-1257':'coep','C-41431':'fergusson',
            'C-19325':'symbiosis','U-0938':'mitwpu'}
def norm(s):
    return ' '.join(re.sub('[^a-z0-9]+',' ',s.casefold()).split())
def compile_areas(spec):
    rules=[]
    for row in spec.split(';'):
        parts=row.split('|')
        for alias in parts:
            x=norm(alias)
            rules.append((parts[0], re.compile(r'\b'+re.escape(x)+r'\b'),len(x)))
    return sorted(rules,key=lambda x:-x[2])
RULES={city:compile_areas(s) for city,s in AREAS.items()}
def area(city, address):
    return next((label for label,r,_ in RULES[city] if r.search(address)), '')
def val(r,key):
    v=r.get(key)
    if not isinstance(v,str): return ''
    v=' '.join(v.replace('\x92','’').split())
    return '' if v.lower() in ('null','nil','na','none','n/a','-') else v
def nice(s):
    return s.title() if s.isupper() else s
def place(r,name,raw):
    district=val(r,'districtName')
    addr=norm(raw)
    combined=norm(raw+' '+name)
    digits=' '.join(re.sub(r'(?<!\d)(\d{3})\s+(\d{3})(?!\d)',r'\1\2',raw).split())
    pins=re.findall(r'(?<!\d)\d{6}(?!\d)', digits)
    navi=area('navi-mumbai',addr)
    if district in {'Raigad','Thane','Mumbai','Mumbai Suburban'}:
        # Only local addresses, not other Raigad/Thane campuses with a Navi Mumbai
        # university name or "via Panvel" in the postal address.
        outside=re.search(r'\b(rasayani|khalapur|karjat|pen|alibag|roha|khopoli|neral|sud[h]?agad|kalyan|dombivli|bhiwandi|badlapur|ambarnath|ambernath|mira road|bhayandar|mumbra|kalwa|wagle estate|waghbil|shahapur|murbad|pelhar|vasai|virar|manor|tane|diva|dombivali|titwala)\b',addr)
        navipin=any(v in {'400614','400701','400702','400703','400704','400705','400706','400707','400708','400709','400710','410206','410207','410208','410209','410210','410218'} for v in pins)
        naviexplicit='navi mumbai' in addr or 'new mumbai' in addr
        if not outside and (navi or naviexplicit or navipin):
            return 'navi-mumbai',navi or area('navi-mumbai',combined) or 'Navi Mumbai'
    if district in {'Mumbai','Mumbai Suburban'}:
        if any(not p.startswith('400') for p in pins) and not any(p.startswith('400') for p in pins): return None
        if re.search(r'\b(khalapur|karjat|pen|alibag|roha|khopoli|bhiwandi|kalyan|dombivli|dombivali|badlapur|mira road|bhayandar|vasai|virar|thane west|thane east|mumbra|kalwa|wadi naka)\b',addr): return None
        return 'mumbai',area('mumbai',addr) or area('mumbai',combined) or ('Mumbai Suburban' if district=='Mumbai Suburban' else 'Mumbai City')
    if district=='Pune':
        if re.search(r'\b(baramati|daund|indapur|shirur|talegaon dabhade|vadgaon maval|lonavala|lonavla|kamshet|junnar|narayangaon|alephata|otur|manchar|ghodegaon|jejuri|saswad|purandar|bhor|nasrapur|velhe|paud village|rajgurunagar|rautwadi|mawal|maval|shikrapur|ranjangaon|sanaswadi|shindawane|yavat|kedgaon|uruli kanchan|rahu|talegaon dhamdhere|pedgaon|khed shivapur)\b',addr): return None
        pune=area('pune',addr)
        # Most Pune-city PINs are 411xxx. For the neighbouring urban areas,
        # require a locality in the recorded campus address, not the district name.
        pune_explicit=re.search(r'\bpune city\b|\bpune municipal corporation\b',addr)
        if not (pune or pune_explicit or any(v.startswith('411') for v in pins)): return None
        return 'pune',pune or area('pune',combined) or 'Pune'
    return None
def main():
    root=Path(sys.argv[1])
    out=[]
    matched={}
    seen_ids=set()
    for file in ('backup.json','universities-backup.json','standalones-backup.json'):
        for r in json.loads((root/file).read_text()):
            if val(r,'stateName')!='Maharashtra':continue
            code,name,raw=(val(r,k) for k in ('aisheCode','name','address1'))
            if not re.fullmatch(r'[CUS]-\d+',code) or not name or not raw or code in seen_ids:continue
            if code in FEATURED:
                matched[FEATURED[code]]=code
                continue
            raw=re.sub(r'[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}', '', raw)
            raw=re.sub(r'(?<!\d)(?:\+91[- .]?)?[6-9]\d{9}(?!\d)', '', raw)
            city=place(r,name,raw)
            if not city:continue
            seen_ids.add(code)
            address=' · '.join(dict.fromkeys(nice(x.strip(' ,.;')) for x in raw.split(',') if x.strip(' ,.;').lower() not in ('','na','null','n/a','same as above')))
            out.append(dict(id=code.lower(),city=city[0],area=city[1],name=nice(name),address=address,code=code,kind=val(r,'institutionType')))
    key=lambda x:(x['city'],norm(x['name']),norm(x['address']))
    clean={}
    for row in out:
        clean.setdefault(key(row),row)
    out=sorted(clean.values(),key=key)
    print('Counts without established profiles:',Counter(x['city'] for x in out))
    print('Established profile AISHE matches:',len(matched))
    data='// Generated with scripts/import-colleges.py. Refer to COLLEGES.md.\n'
    data+='export const directoryColleges = '+json.dumps(out,ensure_ascii=False,separators=(',',':'))+';\n'
    data+='export const featuredCodes = '+json.dumps(matched,separators=(',',':'))+';\n'
    Path('web/colleges.js').write_text(data)
if __name__=='__main__': main()
