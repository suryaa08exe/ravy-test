import {cities,colleges,listings,events} from './data.js';
import {directoryColleges,featuredCodes} from './colleges.js';
import {mountSupport} from './support-ui.js';
import {publicListings} from './portal-marketplace.js';
import {mountAccount} from './auth.js';
import {iconHTML,hydrateIcons,AMENITY_CATALOG,resolveAmenities} from './icons.js';
import {mountMobileMenu} from './mobile-nav.js';

const $=s=>document.getElementById(s);
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const https=v=>{try{const u=new URL(v);return u.protocol==='https:'?escapeHTML(u.href):''}catch{return ''}};
const money=(v,unit='month')=>Number(v)>0?'₹'+Number(v).toLocaleString('en-IN')+(unit?' <small>/ '+escapeHTML(unit)+'</small>':''):'Confirm via RAVY';
const selector=(el,values)=>{$(el).insertAdjacentHTML('beforeend',values.map(([value,name])=>'<option value="'+escapeHTML(value)+'">'+escapeHTML(name)+'</option>').join(''))};
const AVAIL_LABEL={available:'Available',limited:'Limited availability',unavailable:'Fully occupied',ask:'Confirm via RAVY'};

hydrateIcons();
mountMobileMenu();
selector('amenity',AMENITY_CATALOG.map(a=>[a.id,a.label]));

const mobileFiltersBtn=$('mobile-filters-toggle'),filtersPanel=$('filters-v2-panel');
if(mobileFiltersBtn&&filtersPanel){
 mobileFiltersBtn.addEventListener('click',()=>{
  const open=filtersPanel.classList.toggle('is-open');
  mobileFiltersBtn.setAttribute('aria-expanded',String(open));
 });
}

const params=new URL(location.href).searchParams, listingId=params.get('listing');
const queryCity=listings.find(p=>p.approved===true&&p.id===listingId)?.city||(params.get('city')==='bangalore'?'bengaluru':params.get('city'));
let lastCity='';try{lastCity=localStorage.getItem('ravy.city')||''}catch{}
const city=Object.hasOwn(cities,queryCity)?queryCity:Object.hasOwn(cities,lastCity)?lastCity:'navi-mumbai';
const bengaluruColleges=city==='bengaluru'?(await import('./bengaluru-colleges.js').catch(()=>({bengaluruColleges:[]}))).bengaluruColleges:[];
const delhiColleges=city==='delhi'?(await import('./delhi-colleges.js').catch(()=>({delhiColleges:[]}))).delhiColleges:[];
const catalog=[...colleges.map(c=>({...c,code:featuredCodes[c.id],kind:'Campus'})),...directoryColleges,...bengaluruColleges,...delhiColleges];
const byName=new Intl.Collator('en-IN',{numeric:true,sensitivity:'base'});
const place=cities[city];
const localColleges=catalog.filter(c=>c.city===city).sort((a,b)=>byName.compare(a.name,b.name));
const collegeAreas=[...new Set(localColleges.map(c=>c.area).filter(Boolean))].sort(byName.compare);
const portalEnabled=document.body.dataset.ownerPortal==='on';
const areas=[...new Set([...place.areas,...collegeAreas,'Online'])];
const searchKey=s=>String(s??'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const indexedColleges=localColleges.map(c=>[c,searchKey([c.name,c.area,c.address,c.code,c.kind,c.aliases].join(' '))]);
const aishe='https://dashboard.aishe.gov.in/hedirectory/';

const defaults={college:'',area:''};
let prefs={...defaults},saved=new Set(),shortlist=false,activeCategory='all',back;
try{
 localStorage.setItem('ravy.city',city);
 const x=JSON.parse(localStorage.getItem('ravy.preferences.'+city)||'{}');
 if(localColleges.some(c=>c.id===x.college))prefs.college=x.college;
 if(areas.includes(x.area)||portalEnabled&&typeof x.area==='string'&&x.area.length<=100)prefs.area=x.area;
 const y=JSON.parse(localStorage.getItem('ravy.shortlist.v4')||'[]');
 if(Array.isArray(y))saved=new Set(y.filter(v=>typeof v==='string'));
}catch{}

for(const [id,c] of Object.entries(cities)){
 const a=document.createElement('a');a.href='?city='+id+'#explore';
 if(id===city)a.setAttribute('aria-current','true');
 a.innerHTML='<b>'+escapeHTML(c.name)+'</b><small>'+escapeHTML(c.strap)+'</small>';
 $('cityswitch').append(a);
}
if($('hero-city'))$('hero-city').value=city;
$('housing-city').textContent='Stay / '+place.name;
$('food-city').textContent='Eat / '+place.name;

function store(){
 try{
  localStorage.setItem('ravy.preferences.'+city,JSON.stringify(prefs));
  localStorage.setItem('ravy.shortlist.v4',JSON.stringify([...saved]));
 }catch{}
}
selector('area',areas.map(x=>[x,x]));

const campusInput=$('college'),campusBox=$('campus-picker'),campusOptions=$('campus-options');
let campusMatches=[],activeCampus=-1;
function campusSelection(){return localColleges.find(c=>c.id===prefs.college);}
function syncCampus(){campusInput.value=campusSelection()?.name||'';$('clear-college').hidden=!prefs.college;}
function closeCampus(){activeCampus=-1;campusOptions.hidden=true;campusInput.setAttribute('aria-expanded','false');campusInput.removeAttribute('aria-activedescendant');$('campus-status').textContent='';}
function searchCampus(){
 const terms=searchKey(campusInput.value).split(' ').filter(Boolean);
 const matches=indexedColleges.filter(([,key])=>terms.every(t=>key.includes(t))).map(([c])=>c);
 campusMatches=[{id:'',name:'All colleges',area:''},...matches.slice(0,20)];
 activeCampus=-1;campusInput.removeAttribute('aria-activedescendant');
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
syncCampus();
$('area').value=prefs.area;

const allVendors=listings.filter(x=>x.approved===true&&['housing','food','services'].includes(x.group));
let vendor=allVendors.filter(p=>p.city===city);
const allLiveEvents=()=>events.filter(e=>Date.parse(e.end)>Date.now());
const liveEvents=()=>allLiveEvents().filter(e=>e.city===city||e.city==='online');
const sameArea=p=>!prefs.area||p.area===prefs.area||(prefs.area==='Kharghar'&&(p.area||'').startsWith('Kharghar'));
const ext=(url,label)=>url?'<a class="outline" rel="noopener noreferrer" target="_blank" href="'+url+'">'+label+'</a>':'';
function preferred(p){return !prefs.college||p.college===prefs.college||p.colleges?.includes(prefs.college)||p.area===localColleges.find(c=>c.id===prefs.college)?.area;}

function hasAmenity(p,token){
 if(!token)return true;
 if(Array.isArray(p.amenityIds)&&p.amenityIds.includes(token))return true;
 const resolved=resolveAmenities(p.amenities||[]);
 if(resolved.some(a=>a.id===token))return true;
 const entry=AMENITY_CATALOG.find(a=>a.id===token);
 const hay=[...(p.amenities||[]),p.summary||'',p.details||''].join(' ').toLowerCase();
 return entry?entry.match.some(m=>(' '+hay+' ').includes(m)):hay.includes(token.toLowerCase());
}

function sortListings(list,sortMode){
 const copy=[...list];
 if(sortMode==='price-asc')return copy.sort((a,b)=>(Number(a.price)||999999)-(Number(b.price)||999999));
 if(sortMode==='price-desc')return copy.sort((a,b)=>(Number(b.price)||0)-(Number(a.price)||0));
 if(sortMode==='newest')return copy.sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
 return copy.sort((a,b)=>Number(preferred(b))-Number(preferred(a)));
}

function listingCard(p){
 const id=escapeHTML(p.id);
 const href='/listing?id='+encodeURIComponent(p.id);
 const avail=p.availability||'ask';
 const media=p.image
  ?'<img src="'+escapeHTML(p.image)+'" alt="'+escapeHTML(p.title)+'" loading="lazy" decoding="async">'
  :'<div class="mkt-card-media-placeholder">'+iconHTML(p.group==='food'?'utensils':p.group==='services'?'wrench':'bed')+'</div>';
 const isSaved=saved.has(p.id);
 const sampleTag=p.isTest?'<span class="mkt-sample-note">Sample test listing</span>':'';
 const amenItems=resolveAmenities(p.amenityIds?.length?p.amenityIds:(p.amenities||[])).slice(0,4);
 const amenHTML=amenItems.length?'<div class="mkt-card-amenities">'+amenItems.map(a=>'<span>'+iconHTML(a.icon,13)+escapeHTML(a.label)+'</span>').join('')+'</div>':'';
 return '<article class="mkt-card">'
  +'<div class="mkt-card-media"><a href="'+href+'" aria-label="View '+escapeHTML(p.title)+'">'+media+'</a>'
  +'<button type="button" class="mkt-save-fab" data-save="'+id+'" aria-pressed="'+isSaved+'" aria-label="'+(isSaved?'Remove ':'Save ')+escapeHTML(p.title)+'">'+iconHTML('bookmark')+'</button>'
  +'</div>'
  +'<div class="mkt-card-body">'
  +'<div class="mkt-meta-line"><span>'+escapeHTML(p.kind)+'</span><span class="mkt-status" data-avail="'+escapeHTML(avail)+'">'+escapeHTML(AVAIL_LABEL[avail]||AVAIL_LABEL.ask)+'</span></div>'
  +'<h3 class="mkt-card-title"><a href="'+href+'">'+escapeHTML(p.title)+'</a></h3>'
  +'<p class="mkt-card-loc">'+iconHTML('mapPin')+'<span>'+escapeHTML(p.area||cities[p.city]?.name||'')+'</span></p>'
  +'<p class="mkt-card-price">'+(p.rates?.length?'From ':'')+money(p.price,p.unit||'month')+(p.rates?.length?' <small>per person</small>':'')+'</p>'
  +'<p class="mkt-card-summary">'+escapeHTML(p.summary)+'</p>'
  +amenHTML
  +sampleTag
  +'<div class="mkt-card-footer">'
  +'<a class="primary" href="'+href+'">View details</a>'
  +'<button type="button" class="plain" data-save="'+id+'" aria-pressed="'+isSaved+'">'+(isSaved?'Saved':'Save')+'</button>'
  +'</div></div></article>';
}

function eventCard(p){
 const id=escapeHTML(p.id);
 const isSaved=saved.has(p.id);
 return '<article class="card">'
  +'<p class="eyebrow">'+escapeHTML(p.kind)+' · '+escapeHTML(p.area||cities[p.city]?.name||'Online')+'</p>'
  +'<h3>'+escapeHTML(p.title)+'</h3>'
  +'<p class="tabular"><strong>'+escapeHTML(p.dateLabel)+'</strong></p>'
  +'<p>'+escapeHTML(p.place)+'</p>'
  +'<div class="actions">'
  +'<button type="button" class="outline" data-view="'+id+'">Event details</button>'
  +'<button type="button" class="plain" data-save="'+id+'" aria-pressed="'+isSaved+'" aria-label="'+(isSaved?'Remove ':'Save ')+escapeHTML(p.title)+'">'+(isSaved?'Saved':'Save')+'</button>'
  +'</div></article>';
}

function render(){
 const q=$('search').value.trim().toLowerCase();
 const b=Number($('budget').value);
 const amen=$('amenity').value;
 const sortMode=$('sort-by').value;
 const c=localColleges.find(x=>x.id===prefs.college);

 const matches=p=>(!shortlist||saved.has(p.id))
  &&sameArea(p)
  &&(!q||[p.title,p.kind,p.area,p.summary,p.details,p.place,...(p.amenities||[])].join(' ').toLowerCase().includes(q));
 const fitsBudget=p=>!b||p.group==='services'||Boolean(p.unit&&p.unit!=='month')||(p.price>0&&p.price<=b);

 const vs=sortListings(
  (shortlist?allVendors:vendor).filter(p=>matches(p)&&(shortlist||preferred(p))&&fitsBudget(p)&&hasAmenity(p,amen)),
  sortMode
 );
 const es=(shortlist?allLiveEvents():liveEvents()).filter(matches).sort((a,b)=>Number(preferred(b))-Number(preferred(a)));

 $('college-note').innerHTML=c?'<div class="collegecard"><b>'+escapeHTML(c.name)+'</b> · '+escapeHTML(c.address)+' · <a target="_blank" rel="noopener noreferrer" href="'+(https(c.url)||aishe)+'">'+(https(c.url)?'College website':'AISHE directory')+'</a></div>':'';

 $('filter-summary').textContent=(shortlist?'Saved across cities · ':place.name+' · ')+(c?c.name+' · ':'')+(prefs.area?prefs.area+' · ':'')+vs.length+' business listing'+(vs.length===1?'':'s')+' · '+es.length+' event'+(es.length===1?'':'s');
 $('saved-count').textContent=[...allVendors,...allLiveEvents()].filter(p=>saved.has(p.id)).length;
 $('saved').setAttribute('aria-pressed',String(shortlist));

 for(const tab of document.querySelectorAll('#cat-tabs [data-cat]')){
  tab.setAttribute('aria-pressed',String(tab.dataset.cat===activeCategory));
 }

 const showSection=sec=>activeCategory==='all'||activeCategory===sec;
 const housingList=vs.filter(x=>x.group==='housing');
 const foodList=vs.filter(x=>x.group==='food');
 const servicesList=vs.filter(x=>x.group==='services');

 $('housing').hidden=!showSection('housing');
 $('food').hidden=!showSection('food');
 $('services').hidden=!(activeCategory==='services'||servicesList.length>0)&&!showSection('services')||(!servicesList.length&&activeCategory==='all');
 $('events').hidden=!showSection('events');

 $('housing-results').innerHTML=housingList.map(listingCard).join('')||'<div class="empty"><b>'+(shortlist?'No saved stays yet.':!vendor.some(x=>x.group==='housing')?'Onboarding PG and hostel owners in '+escapeHTML(place.name)+'.':'No stays match these filters.')+'</b><p>'+(shortlist?'Tap the bookmark icon on any listing to save it here.':'Try clearing the area, amenity, or budget filter.')+'</p></div>';
 $('food-results').innerHTML=foodList.map(listingCard).join('')||'<div class="empty"><b>'+(shortlist?'No saved meal plans yet.':!vendor.some(x=>x.group==='food')?'Onboarding mess and tiffin owners in '+escapeHTML(place.name)+'.':'No meal plans match these filters.')+'</b><p>'+(shortlist?'Tap Save on any mess or tiffin listing to keep track of it.':'Approved mess and tiffin listings will appear here as owners join.')+'</p></div>';
 $('services-results').innerHTML=servicesList.map(listingCard).join('')||'<div class="empty"><b>No student services match yet.</b><p>Approved local student services will appear here as they are reviewed.</p></div>';
 $('events-results').innerHTML=es.map(eventCard).join('')||'<div class="empty"><b>'+(shortlist?'No saved events yet.':'No upcoming events match this view.')+'</b><p>Clear the area or search to view other upcoming campus events.</p></div>';
}

let signedInStudent=null,studentApi=null;
function serializeSavedPayload(id){
 const evt=allLiveEvents().find(x=>x.id===id),item=evt||allVendors.find(x=>x.id===id);
 if(!item)return null;
 return {
  itemId:item.id,itemType:evt?'event':'listing',title:item.title,
  kind:item.kind||'',group:item.group||(evt?'event':'housing'),
  city:item.city||city,area:item.area||'',price:Number(item.price)||0,
  unit:item.unit||'month',dateLabel:item.dateLabel||'',place:item.place||'',
  summary:item.summary||''
 };
}

function dialog(html){back=document.activeElement;$('details-body').innerHTML=html;$('details').showModal();}
function showEvent(id){
 const p=allLiveEvents().find(x=>x.id===id);if(!p)return;
 if(signedInStudent&&studentApi){
  const payload=serializeSavedPayload(id);
  if(payload)studentApi.recordRecentlyViewed(payload).catch(()=>{});
 }
 const open=!p.deadline||Date.parse(p.deadline)>Date.now();
 dialog('<p class="eyebrow">'+escapeHTML(p.kind)+' · '+escapeHTML(p.area||cities[p.city]?.name||'Online')+'</p>'
  +'<h2 id="details-title">'+escapeHTML(p.title)+'</h2>'
  +'<p><b>'+escapeHTML(p.dateLabel)+'</b> · '+escapeHTML(p.place)+'</p>'
  +'<p>'+escapeHTML(p.summary)+'</p>'
  +(p.deadlineLabel?'<p>'+escapeHTML(open?p.deadlineLabel:'Registration closed')+'</p>':'')
  +'<div class="actions">'+(open?ext(https(p.url),'Organizer / registration'):'')+(p.source!==p.url||!open?ext(https(p.source),'Source'):'')+'</div>');
}

$('hero-search-form')?.addEventListener('submit',e=>{
 e.preventDefault();
 const chosenCity=$('hero-city').value;
 const chosenCat=$('hero-category').value;
 const chosenBudget=$('hero-budget')?.value||'';
 const kw=$('hero-keyword').value.trim();
 if(chosenCity!==city){
  const q=new URLSearchParams({city:chosenCity});
  if(chosenCat&&chosenCat!=='all')q.set('cat',chosenCat);
  if(chosenBudget)q.set('budget',chosenBudget);
  if(kw)q.set('q',kw);
  location.href='/?'+q.toString()+'#explore';
  return;
 }
 activeCategory=chosenCat||'all';
 $('search').value=kw;
 $('budget').value=chosenBudget;
 shortlist=false;
 render();
 $('explore').scrollIntoView({behavior:'smooth'});
});

for(const jump of document.querySelectorAll('[data-jump-cat]')){
 jump.addEventListener('click',()=>{
  activeCategory=jump.dataset.jumpCat||'all';
  shortlist=false;
  render();
 });
}

// Apply deep-link query params for category, budget and search
const qCat=params.get('cat');if(qCat&&['all','housing','food','services','events'].includes(qCat))activeCategory=qCat;
const qBudget=params.get('budget');if(qBudget){$('budget').value=qBudget;if($('hero-budget'))$('hero-budget').value=qBudget;}
const qText=params.get('q');if(qText){$('search').value=qText;if($('hero-keyword'))$('hero-keyword').value=qText;}

$('cat-tabs').addEventListener('click',e=>{
 const btn=e.target.closest('[data-cat]');if(!btn)return;
 activeCategory=btn.dataset.cat;render();
});
$('area').addEventListener('change',()=>{prefs.area=$('area').value;store();render();});
$('search').addEventListener('input',render);
$('budget').addEventListener('change',render);
$('amenity').addEventListener('change',render);
$('sort-by').addEventListener('change',render);
$('reset').addEventListener('click',()=>{
 prefs={...defaults};shortlist=false;activeCategory='all';
 for(const id of ['area','search','budget','amenity'])$(id).value='';
 $('sort-by').value='relevance';
 syncCampus();closeCampus();store();render();
});
$('saved').addEventListener('click',()=>{
 shortlist=!shortlist;
 if(shortlist){prefs={...defaults};activeCategory='all';for(const id of ['area','search','budget','amenity'])$(id).value='';syncCampus();closeCampus();store();}
 render();
});
$('details').addEventListener('close',()=>{back?.focus();});
document.querySelector('.sections-full').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 const id=b.dataset.save;
 if(id){
  const removing=saved.has(id);
  if(removing)saved.delete(id);else saved.add(id);
  store();render();
  if(signedInStudent&&studentApi){
   if(removing)studentApi.removeSavedItem(id).catch(()=>{});
   else{const payload=serializeSavedPayload(id);if(payload)studentApi.saveStudentItem(payload).catch(()=>{});}
  }
 }else if(b.dataset.view){showEvent(b.dataset.view);}
});
$('privacy').addEventListener('click',()=>dialog('<h2 id="details-title">Privacy on RAVY</h2><p>Signed-in students sync saved items, booking requests, enquiries, and profile preferences to their RAVY account. Browsing without an account stores filters in this browser only.</p><p>RAVY coordinates booking enquiries centrally and does not expose direct owner phone numbers or personal email addresses to students.</p><p>Do not include passwords, payment card details, or unnecessary personal information in support messages.</p>'));
$('terms').addEventListener('click',()=>dialog('<h2 id="details-title">Terms &amp; Cancellation Policy</h2><p>RAVY is an independent student discovery marketplace connecting students and local businesses. Always verify final rent, deposit, refund, and notice-period terms before making any payment directly to a property or service provider.</p><p>Listings marked as “Sample test listing” are preview placeholders for testing the platform and are not real bookable properties.</p>'));

render();
mountAccount({
 currentCity:city,
 onAuthChange:async(user,api)=>{
  signedInStudent=user;studentApi=api;
  if(!user||!api)return;
  try{
   await api.ensureStudentProfile({city});
   const localPayloads=[...saved].map(serializeSavedPayload).filter(Boolean);
   const synced=localPayloads.length?await api.syncLocalSavedItems(localPayloads):await api.listSavedItems();
   saved=new Set(synced.map(x=>x.itemId||x.id));
   store();render();
  }catch{}
 }
});
mountSupport(city);

if(portalEnabled)publicListings().then(items=>{
 if(!items.length)return;
 allVendors.push(...items);
 vendor=allVendors.filter(p=>p.city===city);
 const extraAreas=[...new Set(vendor.map(p=>p.area).filter(a=>a&&!areas.includes(a)))].sort(byName.compare);
 areas.push(...extraAreas);selector('area',extraAreas.map(a=>[a,a]));
 if(areas.includes(prefs.area))$('area').value=prefs.area;
 else prefs.area='';
 render();
}).catch(()=>{});
