"""Generate RAVY Bengaluru Urban directory from the existing AISHE snapshot."""
from pathlib import Path
from collections import Counter
import re
import json
import unicodedata

ROOT = Path(__file__).resolve().parent
SOURCE_FILES = ('colleges.json','universities.json','standalones.json')
AREAS = '''Abbigere;Adugodi;Agara;Akshayanagar|Akshaya Nagar;Amruthahalli;Anand Nagar|Anandanagar;Anekal;Anjanapura|Anjanapur;Arekere|Arakere;Ashok Nagar|Ashoknagar;Attibele;Austin Town;Avalahalli|Avallalli;Bagalur|Bagaluru;Banaswadi|Banasawadi;Banashankari|Banashankari Stage;Bannerghatta Road|Bannerghatta Main Road|Bannerughatta Road|Bannerghata Road;Basavanagudi|Basavangudi;Basaveshwaranagar|Basaveshwara Nagar;Basavanapura|Basavanpura;Begur|Beguru;Bellandur|Belandur;Benson Town;Bilekahalli;Binnipete|Binny Pete;Bommanahalli|Bomanahalli;Bommasandra;Brookefield|Brookfield;BTM Layout|B T M Layout|BTM 1st Stage|BTM 2nd Stage;Byatarayanapura|Byatarayanpur|Byatarayanpura;C V Raman Nagar|CV Raman Nagar;C M H Road|CMH Road;Carmelaram|Carmelram|Karmelaram;Chamarajpet|Chamarajapet|Chamrajpet;Chandapura;Channasandra;Chickpet|Chikpet;Chikkabanavara|Chikkabanavaraa|Chikkabanawar;Chikkalasandra;Chokkanahalli;Cholanagar|Chola Nagar;Cooke Town|Cooke Town;Cox Town;Cubbon Park;Dasanapura;Dasarahalli|T Dasarahalli|T Dasarhalli;Devarabeesanahalli|Devarabisanahalli;Doddaballapur Road|Doddaballapura Main Road;Doddabidarakallu;Doddanekkundi|Doddanekundi;Doddakannelli;Domlur|Domaluru;Ejipura;Electronic City|Electronics City|Electronic City Phase 1|Electronic City Phase 2|Electronic City Phase I|Electronic City Phase II;Frazer Town|Fraser Town|Pulikeshi Nagar|Pulikeshi Nagar;Gandhi Nagar|Gandhinagar;Garvebhavi Palya;Girinagar|Giri Nagar;Gnanabharathi|Jnana Bharathi|Jnanabharathi|Gnana Bharathi|Jnanabharati;Gokula|MSRIT Post|MSR Nagar|M S R Nagar;Gottigere|Gotigere;Gubbalala;Halasuru|Ulsoor;Harlur|Haralur;Hebbal|Hebbala;Hegde Nagar|Hegdenagar;Hennur|Hennuru|Hennur Main Road;Hesaraghatta|Hesarghatta|Hesarghata|Hessarghatta;Hongasandra;Hoodi;Horamavu|Hormavu;Hosa Road|Hosur Main Road;Hosur Road;HSR Layout|H S R Layout|HSR Sector;Hulimavu;Huskuru|Huskur;HBR Layout|H B R Layout;Indiranagar|Indira Nagar;ITPL|International Tech Park;J P Nagar|JP Nagar|J.P.Nagar|Jaya Prakash Nagar;Jakkur|Jakur;Jalahalli|Jalahally;Jayanagar|Jaya Nagar;Jeevan Bima Nagar|Jeevan Beema Nagar;Jigani;Kadugodi;Kadubeesanahalli|Kadubisanahalli;Kaggadasapura;Kalasipalya|Kalasipalyam;Kalyan Nagar|Kalyananagar;Kammanahalli|Kamanahalli;Kanakapura Road|Kanakapura Main Road;Karihobanahalli;Kasturi Nagar|Kasturinagar;Kathriguppe;Kaval Byrasandra|Kavalbyrasandra;Kempapura|Kempapur;Kengeri|Kengeri Satellite Town;Kithaganur;Kodigehalli|Kodige Halli;Kodihalli;Kogilu|Kogilu Cross;Konanakunte|Konanakuntte;Konena Agrahara|Konenaagrahara;Koramangala|Kormangala|Koramangla;Kothanur|Kothnur;Kottigepalya|Kottegepalya;K R Market|KR Market;K R Puram|KR Puram|Krishnarajapuram|Krishnarajapura;Kudlu|Kudlu Gate;Kumaraswamy Layout|Kumaraswamy Layout|Kumaraswami Layout;Kundalahalli|Kundalahalli Gate;Kumbalgodu|Kumbalagodu;Laggere;Lalbagh Road|Lalbagh|Lal Bagh;Langford Town|Langford Road;Lal Bahadur Shastri Nagar|LB Shastri Nagar;Lingarajapuram|Lingarajapura;Lingadeeranahalli|Lingadheeranahalli;M G Road|MG Road|Mahatma Gandhi Road;Machohalli|Machohally;Madiwala|Madivala;Magadi Road|Magadi Main Road;Mahadevapura|Mahadevpura;Mahalakshmi Layout|Mahalakshmipuram|Maha Lakshmi Layout;Malleswaram|Malleshwaram|Malleshwara|Malleswaram West;Mallasandra;Mallathahalli|Mallathalli;Marathahalli|Marathalli;Maruthi Sevanagar|Maruthi Seva Nagar;Mathikere|Mattikere;Mavalli;Medahalli;Mico Layout|MICO Layout;Mission Road|Mission Rd;Munnekollal|Munnekolala;Murugeshpalya;Mysuru Road|Mysore Road;Nagadevanahalli|Naga Devanahalli;Nagarabhavi|Nagarbhavi|Nagharbhavi|Nagarabavi;Nagasandra;Nagavara|Nagawara;Nandini Layout|Nandinilayout;Nayandahalli|Nayandanahalli;Neelasandra;New BEL Road|New B E L Road;New Thippasandra|New Tippasandra;Oxford Campus|Oxford Campus;Padmanabhanagar|Padmanabha Nagar;Palace Guttahalli;Peenya|Peenya Industrial Estate;Puttenahalli;R T Nagar|RT Nagar|R.T.Nagar|Rabindranath Tagore Nagar;R V Road|RV Road;Race Course Road;Rajanakunte|Rajankunte;Rajajinagar|Rajaji Nagar;Rajarajeshwari Nagar|R R Nagar|RR Nagar|Rajarajeswari Nagar;Ramamurthy Nagar|Ramamurthynagar|Ramamurthi Nagar;Ramasandra;Richmond Town|Richmond Road;Sadashivanagar|Sadashiva Nagar;Sahakara Nagar|Sahakaranagar;Sanjay Nagar|Sanjaynagar;Sarakki|Sarakki Gate;Sarjapur Road|Sarjapura Road|Sarjapur Main Road;Sarjapura|Sarjapur;Seshadripuram|Sheshadripuram;Shivajinagar|Shivaji Nagar;Singasandra;Sir M Visvesvaraya Layout|Vishweshwaraiah Layout|Vishveshwaraiah Layout;Soladevanahalli|Soldevanahalli|Soladevanhalli|Soladevanahally;Somasundarapalya|Somasundara Palya|Samasandrapalya;Srirampura;Subramanyanagar|Subramanya Nagar;Suddaguntepalya|S G Palya|SG Palya;Sulikunte;Sunkadakatte|Sunkadkatte;Tavarekere|Taverekere;Thanisandra|Tanisandra;Thirumenahalli|Tirumenahalli;Thurahalli|Turahalli;Varthur|Vartur|Varthuru;Vasanth Nagar|Vasanthanagar|Vasant Nagar;Venkatala;Vidyaranyapura|Vidyaranyapura;Vignana Nagar|Vignan Nagar;Vijayanagar|Vijaya Nagar;Vimanapura|Vimanpura;Virgonagar|Virgo Nagar;Vishwaneedam|Vishwaneedham;Visvesvaraya Industrial Area|Visveshwaraiah Industrial Area;V V Puram|VV Puram|Vishweshwarapura;Weavers Colony;Whitefield|White Field|Whitefield Road;Wilson Garden|Wilsongarden;Yediyur|Yediyuru;Yelahanka New Town|Yalahanka New Town|Yelhanka New Town;Yelahanka|Yalahanka|Yelhanka;Yelachenahalli|Yellachenahalli;Yeshwanthpur|Yeshwantpur|Yeshwanthapura|Yeswanthpur|Yeswantpur'''
SPECIAL={'U-0217':'Hosur Road','U-0220':'Malleswaram','C-1331':'Gokula','U-1014':'Bannerghatta Road'}
MAIL=re.compile(r'[\w.%+\-]+\s*@\s*[\w.\-]+\.[A-Za-z]{2,}',re.I)
MOBILE=re.compile(r'(?<!\d)(?:\+?91[\s./-]*)?[6-9]\d{4}[\s./-]*\d{5}(?!\d)')
LANDLINE=re.compile(r'(?<!\d)(?:(?:\+?91[\s./-]*)?\(?\s*080\s*\)?[\s./-]*\d{4}[\s./-]*\d{4})(?!\d)')
LOCAL_NUMBER=re.compile(r'(?<!\d)[2-4]\d{7}(?:/\d{2})?(?!\d)')
LABEL=re.compile(r'\b(?:E[\s-]?mail(?:\s*id)?|mobile(?:\s*(?:n(?:o|um(?:ber)?)\.?|:))?|(?:ph(?:one)?|tel(?:ephone)?|contact)\s*(?:[.\s]*n(?:o|um(?:ber)?)\.?|:))\s*:?\s*[.,;]*',re.I)
URL=re.compile(r'(?:https?://|www\.)\S+',re.I)
PIN=re.compile(r'(?<!\d)(5[6-8]\d)[ -]?(\d{3})(?!\d)')
PLACEHOLDER={'','-','nil','na','n/a','null','not available','same as above','none','not applicable','urban'}
def words(s):
    return ' '.join(re.sub('[^a-z0-9]+',' ',unicodedata.normalize('NFKC',s).casefold()).split())
def compile_aliases(spec):
    aliases={}
    for group in spec.split(';'):
        tokens=group.split('|')
        for x in tokens:
            n=words(x)
            aliases[n]=tokens[0]
    return [(name,re.compile(r'\b'+re.escape(n)+r'\b')) for n,name in sorted(aliases.items(), key=lambda t:(-len(t[0]),t[0]))]
RULES=compile_aliases(AREAS)
def safe(s):
    if not isinstance(s,str): return ''
    s=s.replace('\x92','’')
    s=''.join(c for c in s if not unicodedata.category(c).startswith('C') or c in '\n\t')
    s=URL.sub('',MAIL.sub('',LANDLINE.sub('',MOBILE.sub('',s))))
    s=LABEL.sub('',LOCAL_NUMBER.sub('',s))
    return ' '.join(s.split()).strip(' .,;:/|-')
ACRONYMS={'BBA','BCA','BSC','B.COM','B.ED','MCA','MBA','BMS','RV','NMKRV','PES','CMR','RJS','KLE','RNS','GFGC','BGS','SCT','SJB','SEA','T.JOHN','VVS','NIMHANS','IISc'}
def nice(s):
    if not s.isupper(): return s
    for a in ACRONYMS:
        if s.casefold()==a.casefold(): return a
    return ' '.join(x if x in ACRONYMS else x.title() for x in s.split())
def parts(s):
    seen=set()
    out=[]
    for x in re.split(r',+|;{1,}',s):
        x=safe(x)
        if x.casefold() in PLACEHOLDER or (n:=words(x)) in seen: continue
        seen.add(n)
        out.append(nice(x))
    return out
def neighborhood(code,raw,name):
    if code in SPECIAL: return SPECIAL[code]
    # Use the address first; several colleges repeat an affiliating university's
    # address or other branches in their names.
    for x in (words(raw),words(name)):
        area=next((label for label,p in RULES if p.search(x)),None)
        if area: return area
    return 'Bengaluru Urban'

def main():
    rows={}
    summary=Counter()
    for f in SOURCE_FILES:
        for row in json.loads((ROOT/f).read_text()):
            if row.get('stateName')!='Karnataka' or row.get('districtName')!='Bengaluru Urban': continue
            code=safe(row.get('aisheCode'))
            name=nice(safe(row.get('name')))
            raw=safe(row.get('address1'))
            assert re.fullmatch(r'[CUS]-\d+',code) and name and code not in rows,(f,row)
            address=' · '.join(parts(raw)) or 'Bengaluru Urban district, Karnataka (campus address not published)'
            area=neighborhood(code,raw,name)
            kind=safe(row.get('institutionType')) or 'Higher education institution'
            rows[code]={'id':code.lower(),'city':'bengaluru','area':area,'name':name,'address':address,'code':code,'kind':kind}
            summary[f]+=1
    result=sorted(rows.values(),key=lambda x:(words(x['name']),x['code']))
    assert len(result)==1678,len(result)
    assert len({x['id'] for x in result})==1678
    assert all(not rx.search(x[s]) for x in result for s in ['name','address'] for rx in [MAIL,MOBILE,LANDLINE,LOCAL_NUMBER,URL])
    index={x['code']:x for x in result}
    for c,n,a in [('U-0217','Christ University','Hosur Road'),('U-0220','Indian Institute of Science','Malleswaram'),('C-20774','Mount Carmel','Vasanth Nagar'),('C-1331','Ramaiah','Gokula'),('U-1014','Institute of Management','Bannerghatta Road')]:
        assert n.casefold() in index[c]['name'].casefold() and index[c]['area']==a,index[c]
    blob=json.dumps(result,ensure_ascii=False,separators=(',',':'))
    (ROOT/'bengaluru-colleges.json').write_text(blob+'\n')
    (ROOT/'bengaluru-colleges.js').write_text('// AISHE institutional directory snapshot; Bengaluru Urban district as recorded. See SOURCES.md.\nexport const bengaluruColleges = '+blob+';\n')
    print(summary,'total:',len(result),'named localities:',len({x['area'] for x in result if x['area']!='Bengaluru Urban'}),'district fallback:',sum(x['area']=='Bengaluru Urban' for x in result))

if __name__=='__main__': main()
