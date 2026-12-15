import {cities,colleges,listings,events} from './data.js';
import {directoryColleges,featuredCodes} from './colleges.js';
import {mountSupport} from './support-ui.js';
import {publicListings,approvedPhotoURLs} from './portal-marketplace.js';
import {mountAccount} from './auth.js';
const $=s=>document.getElementById(s);
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const https=v=>{try{const u=new URL(v);return u.protocol==='https:'?escapeHTML(u.href):''}catch{return ''}};
const money=(v,unit='month')=>Number(v)>0?'₹'+Number(v).toLocaleString('en-IN')+(unit?' / '+unit:''):'Ask owner';
const selector=(el,values)=>{$(el).insertAdjacentHTML('beforeend',values.map(([value,name])=>'<option value="'+escapeHTML(value)+'">'+escapeHTML(name)+'</option>').join(''))};
const params=new URL(location.href).searchParams, listingId=params.get('listing');
const queryCity=listings.find(p=>p.approved===true&&p.id===listingId)?.city||(params.get('city')==='bangalore'?'bengaluru':params.get('city'));
let lastCity='';try{lastCity=localStorage.getItem('ravy.city')||''}catch{}
const city=Object.hasOwn(cities,queryCity)?queryCity:Object.hasOwn(cities,lastCity)?lastCity:'navi-mumbai';
const bengaluruColleges=city==="bengaluru"?(await import("./bengaluru-colleges.js").catch(()=>({bengaluruColleges:[]}))).bengaluruColleges:[];
const delhiColleges=city==='delhi'?(await import('./delhi-colleges.js').catch(()=>({delhiColleges:[]}))).delhiColleges:[];
const catalog=[...colleges.map(c=>({...c,code:featuredCodes[c.id],kind:'Campus'})),...directoryColleges,...bengaluruColleges,...delhiColleges];
const byName=new Intl.Collator('en-IN',{numeric:true,sensitivity:'base'});
const place=cities[city];
$('bengaluru-source').hidden=city!=='bengaluru';
$('delhi-source').hidden=city!=='delhi';
const localColleges=catalog.filter(c=>c.city===city).sort((a,b)=>byName.compare(a.name,b.name));
const collegeAreas=[...new Set(localColleges.map(c=>c.area).filter(Boolean))].sort(byName.compare);
const portalEnabled=document.body.dataset.ownerPortal==='on';
const areas=[...new Set([...place.areas,...collegeAreas,'Online'])];
const searchKey=s=>String(s??'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const indexedColleges=localColleges.map(c=>[c, searchKey([c.name,c.area,c.address,c.code,c.kind,c.aliases].join(' '))]);
const aishe='https://dashboard.aishe.gov.in/hedirectory/';
const defaults={college:'',area:''};let prefs={...defaults},saved=new Set(),shortlist=false,back;
try{localStorage.setItem('ravy.city',city);const x=JSON.parse(localStorage.getItem('ravy.preferences.'+city)||'{}');if(localColleges.some(c=>c.id===x.college))prefs.college=x.college;if(areas.includes(x.area)||portalEnabled&&typeof x.area==='string'&&x.area.length<=100)prefs.area=x.area;const y=JSON.parse(localStorage.getItem('ravy.shortlist.v4')||'[]');if(Array.isArray(y))saved=new Set(y.filter(x=>typeof x==='string'));}catch{}
for(const [id,c] of Object.entries(cities)){
 const a=document.createElement('a');a.href='?city='+id+(location.hash==='#colleges'?'#colleges':'#explore');if(id===city)a.setAttribute('aria-current','true');
 a.innerHTML='<b>'+escapeHTML(c.name)+'</b><small>'+escapeHTML(c.strap)+'</small>';$('cityswitch').append(a);
}
$('housing-city').textContent='Stay / '+place.name;$('food-city').textContent='Eat / '+place.name;
function store(){try{localStorage.setItem('ravy.preferences.'+city,JSON.stringify(prefs));localStorage.setItem('ravy.shortlist.v4',JSON.stringify([...saved]));}catch{}}
selector('area',areas.map(x=>[x,x]));
selector('college-area',collegeAreas.map(x=>[x,x]));
$('directory-city').textContent='Campus directory / '+place.name;
let collegeLimit=24;
function collegeGoogleURL(college){
 const query=[college.name,college.area,place.name].filter(Boolean).join(' ');
 return 'https://www.google.com/search?q='+encodeURIComponent(query);
}
function renderColleges(){
 const terms=searchKey($('college-search').value).split(' ').filter(Boolean);
 const area=$('college-area').value;
 const results=indexedColleges.filter(([c,k])=>(!area||c.area===area)&&terms.every(t=>k.includes(t)));
 $('college-count').textContent=(results.length===localColleges.length?results.length.toLocaleString('en-IN'):results.length.toLocaleString('en-IN')+' of '+localColleges.length.toLocaleString('en-IN'))+' institutions in '+place.name;
 $('college-results').innerHTML=results.slice(0,collegeLimit).map(([c])=>'<li><div><p class="eyebrow">'+escapeHTML(c.area)+(c.code?' · '+escapeHTML(c.code):'')+'</p><h3>'+escapeHTML(c.name)+'</h3><p>'+escapeHTML(c.address)+'</p></div><a class="outline" href="'+escapeHTML(collegeGoogleURL(c))+'" target="_blank" rel="noopener noreferrer" aria-label="Explore '+escapeHTML(c.name)+' on Google (opens in a new tab)">Explore on Google</a></li>').join('')||'<li class="empty">No matching colleges. Try the full name, a shorter spelling or a different area.</li>';
 $('college-more').hidden=results.length<=collegeLimit;
}
function filterColleges(){collegeLimit=24;renderColleges();}
$('college-search').addEventListener('input',filterColleges);
$('college-area').addEventListener('change',filterColleges);
$('college-more').addEventListener('click',()=>{
 const previous=collegeLimit;
 collegeLimit+=24;renderColleges();
 $('college-results').children[previous]?.querySelector('a')?.focus();
});
const campusInput=$('college'), campusBox=$('campus-picker'), campusOptions=$('campus-options');
let campusMatches=[], activeCampus=-1;
function campusSelection(){return localColleges.find(c=>c.id===prefs.college);}
function syncCampus(){campusInput.value=campusSelection()?.name||'';$('clear-college').hidden=!prefs.college;}
function closeCampus(){activeCampus=-1;campusOptions.hidden=true;campusInput.setAttribute('aria-expanded','false');campusInput.removeAttribute('aria-activedescendant');$('campus-status').textContent='';}
function searchCampus(){
 const terms=searchKey(campusInput.value).split(' ').filter(Boolean);
 const matches=indexedColleges.filter(([,key])=>terms.every(t=>key.includes(t))).map(([c])=>c);
 campusMatches=[{id:'',name:'All colleges',area:''},...matches.slice(0,20)];
 activeCampus=-1;
 campusInput.removeAttribute('aria-activedescendant');
 campusOptions.innerHTML=campusMatches.map((c,i)=>'<li role="option" id="campus-option-'+i+'" data-pos="'+i+'" aria-selected="'+(c.id===prefs.college)+'"><span>'+escapeHTML(c.name)+'</span>'+(c.area?'<small>'+escapeHTML(c.area)+'</small>':'')+'</li>').join('')+(!matches.length?'<li role="presentation" class="campus-no-results">No matching colleges. Try a shorter name.</li>':'');
 campusOptions.hidden=false;campusInput.setAttribute('aria-expanded','true');
 $('campus-status').textContent=matches.length+(matches.length===1?' college match':' college matches')+(matches.length>20?'. Showing the first 20.':'');
}
function chooseCampus(pos){
 const c=campusMatches[pos];if(!c)return;
 prefs.college=c.id;shortlist=false;syncCampus();closeCampus();store();render();
}
function moveCampus(dir){
 if(campusOptions.hidden)searchCampus();
 const start=activeCampus<0?(dir>0?-1:campusMatches.length):activeCampus;
 activeCampus=Math.min(campusMatches.length-1,Math.max(0,start+dir));
 const item=$('campus-option-'+activeCampus);
 for(const option of campusOptions.querySelectorAll('[data-pos]'))option.classList.toggle('active',option===item);
 if(item){campusInput.setAttribute('aria-activedescendant',item.id);item.scrollIntoView({block:'nearest'});}
}
campusInput.addEventListener('focus',()=>{campusInput.select();searchCampus();});
campusInput.addEventListener('click',()=>{if(campusOptions.hidden)searchCampus();});
campusInput.addEventListener('input',searchCampus);
campusInput.addEventListener('keydown',e=>{
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();moveCampus(e.key==='ArrowDown'?1:-1);}
 else if(e.key==='Enter'&&!campusOptions.hidden){e.preventDefault();if(activeCampus>=0)chooseCampus(activeCampus);else if(campusMatches.length===2)chooseCampus(1);else if(!campusInput.value.trim())chooseCampus(0);}
 else if(e.key==='Escape'&&!campusOptions.hidden){e.preventDefault();syncCampus();closeCampus();}
});
campusOptions.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.target.closest('[data-pos]'))e.preventDefault();});
campusOptions.addEventListener('click',e=>{const item=e.target.closest('[data-pos]');if(item)chooseCampus(Number(item.dataset.pos));});
campusBox.addEventListener('focusout',e=>{if(e.relatedTarget&&!campusBox.contains(e.relatedTarget)){syncCampus();closeCampus();}});
document.addEventListener('pointerdown',e=>{if(!campusBox.contains(e.target)&&!campusOptions.hidden){syncCampus();closeCampus();}});
$('clear-college').addEventListener('click',()=>{prefs.college='';syncCampus();store();render();campusInput.focus();closeCampus();});
syncCampus();$('area').value=prefs.area;
const allVendors=listings.filter(x=>x.approved===true&&['housing','food'].includes(x.group));
let vendor=allVendors.filter(p=>p.city===city);
const allLiveEvents=()=>events.filter(e=>Date.parse(e.end)>Date.now());
const liveEvents=()=>allLiveEvents().filter(e=>e.city===city||e.city==='online');
const sameArea=p=>!prefs.area||p.area===prefs.area||(prefs.area==='Kharghar'&&(p.area||'').startsWith('Kharghar'));
const ext=(url,label)=>url?'<a class="outline" rel="noopener noreferrer" target="_blank" href="'+url+'">'+label+'</a>':'';
function preferred(p){return !prefs.college||p.college===prefs.college||p.colleges?.includes(prefs.college)||p.area===localColleges.find(c=>c.id===prefs.college)?.area;}
function card(p,evt){const id=escapeHTML(p.id);
return '<article class="card"><p class="eyebrow">'+escapeHTML(p.kind)+' · '+escapeHTML(p.area||cities[p.city]?.name||'Online')+'</p><h3>'+escapeHTML(p.title)+'</h3><p><strong>'+(evt?escapeHTML(p.dateLabel):(p.rates?.length?'From ':'')+money(p.price,p.unit)+(p.rates?.length?' per person':''))+'</strong></p><p>'+escapeHTML(evt?p.place:p.summary)+'</p><div class="actions">'+
'<button type="button" class="outline" data-view="'+id+'">'+(evt?'Event details':'View listing')+'</button><button type="button" class="plain" data-save="'+id+'" aria-pressed="'+saved.has(p.id)+'" aria-label="'+(saved.has(p.id)?'Remove ':'Save ')+escapeHTML(p.title)+'">'+(saved.has(p.id)?'Saved':'Save')+'</button></div></article>'}
function render(){
const q=$('search').value.trim().toLowerCase(),b=Number($('budget').value),c=localColleges.find(x=>x.id===prefs.college);
const matches=p=>(!shortlist||saved.has(p.id))&&sameArea(p)&&(!q||[p.title,p.kind,p.area,p.summary,p.place].join(' ').toLowerCase().includes(q));
const sort=(a,b)=>Number(preferred(b))-Number(preferred(a));
const fitsBudget=p=>!b||p.group==='services'||Boolean(p.unit&&p.unit!=='month')||p.price>0&&p.price<=b;
const vs=(shortlist?allVendors:vendor).filter(p=>matches(p)&&(shortlist||preferred(p))&&fitsBudget(p));
const es=(shortlist?allLiveEvents():liveEvents()).filter(matches).sort(sort);
$('college-note').innerHTML=c?'<div class="collegecard"><b>'+escapeHTML(c.name)+'</b> · '+escapeHTML(c.address)+' · <a target="_blank" rel="noopener noreferrer" href="'+(https(c.url)||aishe)+'">'+(https(c.url)?'College website':'AISHE directory')+'</a></div>':'';
$('filter-summary').textContent=(shortlist?'Saved across cities · ':place.name+' · ')+(c?c.name+' · ':'')+(prefs.area?prefs.area+' · ':'')+vs.length+' business listing'+(vs.length===1?'':'s')+' · '+es.length+' event'+(es.length===1?'':'s')+(b?' · Budget only filters monthly prices.':'');
$('saved-count').textContent=[...allVendors,...allLiveEvents()].filter(p=>saved.has(p.id)).length;$('saved').setAttribute('aria-pressed',String(shortlist));
const services=vs.filter(x=>x.group==='services');
$('services').hidden=!services.length;
$('services-results').innerHTML=services.map(p=>card(p,false)).join('');
for(const section of ['housing','food','events']){
const list=section==='events'?es:vs.filter(x=>x.group===section), isEvent=section==='events';
$(section+'-results').innerHTML=list.map(p=>card(p,isEvent)).join('')||'<div class="empty"><b>'+ (shortlist?'Nothing saved here yet.':isEvent?'No upcoming events match this view.':!vendor.some(x=>x.group===section)?(section==='housing'?'Now onboarding PG and hostel owners in '+escapeHTML(place.name)+'.':'Now onboarding mess and tiffin owners in '+escapeHTML(place.name)+'.'):'No listings match these filters.')+'</b><p>'+(shortlist?'Browse the directory and tap Save on any listing or event.':isEvent?'Clear the area or search to see other events.':!vendor.some(x=>x.group===section)?'Owner-approved listings will appear here as they’re added.':'Try another college, area, or budget.')+'</p></div>';
}}
let imageURLs=[];
let signedInStudent=null, studentApi=null;
function serializeSavedPayload(id){
 const evt=allLiveEvents().find(x=>x.id===id), item=evt||allVendors.find(x=>x.id===id);
 if(!item)return null;
 return {
  itemId:item.id,
  itemType:evt?'event':'listing',
  title:item.title,
  kind:item.kind||'',
  group:item.group||(evt?'event':'housing'),
  city:item.city||city,
  area:item.area||'',
  price:Number(item.price)||0,
  unit:item.unit||'month',
  dateLabel:item.dateLabel||'',
  place:item.place||'',
  summary:item.summary||''
 };
}
function clearListingPhotos(){for(const url of imageURLs)URL.revokeObjectURL(url);imageURLs=[];}
function dialog(html){clearListingPhotos();back=document.activeElement;$('details-body').innerHTML=html;$('details').showModal();}
function show(id){
 const evt=allLiveEvents().find(x=>x.id===id),p=evt||allVendors.find(x=>x.id===id);if(!p)return;
 if(signedInStudent&&studentApi){
  const payload=serializeSavedPayload(id);
  if(payload)studentApi.recordRecentlyViewed(payload).catch(()=>{});
 }
 const title='<p class="eyebrow">'+escapeHTML(p.kind)+' · '+escapeHTML(p.area||cities[p.city]?.name||'Online')+'</p><h2 id="details-title">'+escapeHTML(p.title)+'</h2>';
 if(evt){const open=!p.deadline||Date.parse(p.deadline)>Date.now();dialog(title+'<p><b>'+escapeHTML(p.dateLabel)+'</b> · '+escapeHTML(p.place)+'</p><p>'+escapeHTML(p.summary)+'</p>'+(p.deadlineLabel?'<p>'+escapeHTML(open?p.deadlineLabel:'Registration closed')+'</p>':'')+'<div class="actions">'+(open?ext(https(p.url),'Organizer / registration'):'')+(p.source!==p.url||!open?ext(https(p.source),'Source'):'')+'</div>');return;}
 const ref='RAVY-'+String(p.ref||p.id).toUpperCase().replace(/[^A-Z0-9-]/g,'').slice(0,36);
 const rows=items=>'<dl class="listing-facts">'+items.map(([k,v])=>'<div><dt>'+escapeHTML(k)+'</dt><dd>'+escapeHTML(v)+'</dd></div>').join('')+'</dl>';
 const pricing=p.rates?.length?'<h3>Monthly rent per person</h3>'+rows(p.rates.map(([k,v])=>[k,'₹'+Number(v).toLocaleString('en-IN')])):'<p><b>'+money(p.price,p.unit)+'</b></p>';
 const terms=p.terms?.length?'<h3>Fees and availability</h3>'+rows(p.terms):'';
 const amenities=p.amenities?.length?'<h3>Amenities</h3><ul class="listing-amenities">'+p.amenities.map(a=>'<li>'+escapeHTML(a)+'</li>').join('')+'</ul>':'';
 const bookingAction=signedInStudent?'<a class="primary" href="/student/bookings">View booking portal</a>':'<a class="primary" href="/student">Sign in to request booking</a>';
 dialog(title+(p.photoPaths?.length?'<div class="listing-gallery" aria-label="Listing photos" data-listing-photos></div>':'')+(p.address?'<p>'+escapeHTML(p.address)+'</p>':'')+'<div class="actions">'+bookingAction+ext(https(p.mapUrl),'Google Maps &amp; photos')+'</div><p>RAVY coordinates availability and bookings with the owner on your behalf. Direct owner phone numbers and personal contacts are kept private.</p>'+pricing+terms+amenities+(p.details?'<p>'+escapeHTML(p.details)+'</p>':'')+'<p>Listing reference: <b>'+escapeHTML(ref)+'</b></p>');
 const gallery=$('details-body').querySelector('[data-listing-photos]');
 if(gallery)approvedPhotoURLs(p.photoPaths).then(urls=>{
  if(!gallery.isConnected||!$('details').open){urls.forEach(u=>URL.revokeObjectURL(u));return;}
  imageURLs.push(...urls);
  for(const [i,url] of urls.entries()){const image=document.createElement('img');image.alt=p.title+' photo '+(i+1);image.decoding='async';image.src=url;gallery.append(image);}
 }).catch(()=>{});
}
$('area').addEventListener('change',()=>{prefs.area=$('area').value;store();render()});
$('search').addEventListener('input',render);$('budget').addEventListener('change',render);
$('reset').addEventListener('click',()=>{prefs={...defaults};shortlist=false;for(const id of ['area','search','budget'])$(id).value='';syncCampus();closeCampus();store();render()});
$('saved').addEventListener('click',()=>{shortlist=!shortlist;if(shortlist){prefs={...defaults};for(const id of ['area','search','budget'])$(id).value='';syncCampus();closeCampus();store();}render()});
$('details').addEventListener('close',()=>{clearListingPhotos();back?.focus();});
document.querySelector('.sections').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const id=b.dataset.save;if(id){const removing=saved.has(id);if(removing)saved.delete(id);else saved.add(id);store();render();([...document.querySelectorAll('[data-save]')].find(x=>x.dataset.save===id)||$('saved')).focus();if(signedInStudent&&studentApi){if(removing)studentApi.removeSavedItem(id).catch(()=>{});else{const payload=serializeSavedPayload(id);if(payload)studentApi.saveStudentItem(payload).catch(()=>{});}}}else if(b.dataset.view)show(b.dataset.view);});
$('privacy').addEventListener('click',()=>dialog('<h2 id="details-title">Privacy on RAVY</h2><p>Signed-in students sync saved items and profile preferences to their RAVY account. Browsing without an account stores filters in this browser only.</p><p>RAVY coordinates booking enquiries centrally and does not expose direct owner phone numbers or personal email addresses to students.</p><p>If you request a callback, RAVY saves your number, city, topic and preferred time for follow-up. Don’t put your number in the support chat.</p>'));
renderColleges();render();
mountAccount({
 currentCity:city,
 onAuthChange:async(user,api)=>{
  signedInStudent=user;
  studentApi=api;
  if(!user||!api)return;
  try{
   await api.ensureStudentProfile({city});
   const localPayloads=[...saved].map(serializeSavedPayload).filter(Boolean);
   const synced=localPayloads.length?await api.syncLocalSavedItems(localPayloads):await api.listSavedItems();
   saved=new Set(synced.map(x=>x.itemId||x.id));
   store();
   render();
  }catch{}
 }
});
mountSupport(city);
if(allVendors.some(p=>p.id===listingId))show(listingId);
if(portalEnabled)publicListings().then(items=>{
 if(!items.length)return;
 allVendors.push(...items);vendor=allVendors.filter(p=>p.city===city);
 const extraAreas=[...new Set(vendor.map(p=>p.area).filter(a=>a&&!areas.includes(a)))].sort(byName.compare);
 areas.push(...extraAreas);selector('area',extraAreas.map(a=>[a,a]));
 if(areas.includes(prefs.area))$('area').value=prefs.area;
 else prefs.area='';
 render();
 if(!$('details').open&&items.some(p=>p.id===listingId))show(listingId);
}).catch(()=>{});
