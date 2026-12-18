import {cities,colleges,listings} from './data.js';
import {publicListings} from './portal-marketplace.js';
import {mountAccount} from './auth.js';
import {iconHTML,hydrateIcons,resolveAmenities} from './icons.js';

const $=id=>document.getElementById(id);
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const AVAIL_LABEL={available:'Available',limited:'Limited availability',unavailable:'Fully occupied',ask:'Confirm availability via RAVY'};

hydrateIcons();

const params=new URL(location.href).searchParams;
const rawId=params.get('id')||params.get('listing')||'';
let currentListing=null,signedInStudent=null,studentApi=null,isSaved=false;

function setPanelNotice(msg,kind='info'){
 const el=$('panel-status');
 if(!msg){el.hidden=true;el.textContent='';return;}
 el.hidden=false;el.dataset.kind=kind;el.textContent=msg;
}

function renderGallery(item){
 const imgs=Array.isArray(item.gallery)&&item.gallery.length
  ?item.gallery
  :(item.image?[item.image]:[]);
 const main=$('gallery-main'),thumbs=$('gallery-thumbs');
 if(!imgs.length){
  main.innerHTML='<div class="mkt-card-media-placeholder">'+iconHTML(item.group==='food'?'utensils':'bed',44)+'</div>';
  thumbs.innerHTML='';
  return;
 }
 let currentIdx=0;
 const setActive=idx=>{
  currentIdx=(idx+imgs.length)%imgs.length;
  const src=imgs[currentIdx];
  const controls=imgs.length>1
   ?'<button type="button" class="gallery-nav-btn gallery-nav-prev" id="gal-prev" aria-label="Previous photo">'+iconHTML('chevronLeft',18)+'</button>'
    +'<button type="button" class="gallery-nav-btn gallery-nav-next" id="gal-next" aria-label="Next photo">'+iconHTML('chevronRight',18)+'</button>'
   :'';
  main.innerHTML='<img src="'+escapeHTML(src)+'" alt="'+escapeHTML(item.title)+' photo '+(currentIdx+1)+'">'+controls;
  const img=main.querySelector('img');
  if(img)img.addEventListener('error',()=>{
   main.innerHTML='<div class="mkt-card-media-placeholder">'+iconHTML(item.group==='food'?'utensils':'bed',44)+'</div>';
  },{once:true});
  $('gal-prev')?.addEventListener('click',()=>setActive(currentIdx-1));
  $('gal-next')?.addEventListener('click',()=>setActive(currentIdx+1));
  for(const btn of thumbs.querySelectorAll('.listing-thumb')){
   btn.setAttribute('aria-current',String(Number(btn.dataset.idx)===currentIdx));
  }
 };
 thumbs.innerHTML=imgs.length>1
  ?imgs.map((src,i)=>'<button type="button" class="listing-thumb" data-idx="'+i+'" aria-current="'+(i===0)+'" aria-label="View photo '+(i+1)+'"><img src="'+escapeHTML(src)+'" alt=""></button>').join('')
  :'';
 thumbs.onclick=e=>{const b=e.target.closest('[data-idx]');if(b)setActive(Number(b.dataset.idx));};
 setActive(0);
}

function renderAmenitiesSection(item){
 const structuredSource=Array.isArray(item.amenityIds)&&item.amenityIds.length
  ?item.amenityIds
  :(Array.isArray(item.amenities)?item.amenities:[]);
 const tiles=resolveAmenities(structuredSource);
 const notes=Array.isArray(item.amenityIds)&&item.amenityIds.length&&Array.isArray(item.amenities)
  ?item.amenities
  :[];
 $('section-amenities').hidden=!tiles.length&&!notes.length;
 $('detail-amenities').innerHTML=tiles.map(a=>
  '<li class="amenity-tile"><span class="amenity-tile-icon">'+iconHTML(a.icon,17)+'</span><span>'+escapeHTML(a.label)+'</span></li>'
 ).join('');
 const notesEl=$('detail-amenity-notes');
 notesEl.hidden=!notes.length;
 notesEl.innerHTML=notes.map(n=>'<li>'+iconHTML('check',16)+'<span>'+escapeHTML(n)+'</span></li>').join('');
}

function renderListing(item){
 currentListing=item;
 $('listing-loading').hidden=true;
 $('listing-not-found').hidden=true;
 $('listing-content').hidden=false;

 document.title=item.title+' | RAVY';
 const cityName=cities[item.city]?.name||'Campus';
 $('crumb-city').textContent=cityName;
 $('crumb-city').href='/?city='+encodeURIComponent(item.city||'navi-mumbai')+'#explore';
 $('crumb-title').textContent=item.title;

 renderGallery(item);

 $('detail-kind').textContent=item.kind||'Listing';
 const avail=item.availability||'ask';
 const availEl=$('detail-availability');
 availEl.dataset.avail=avail;
 availEl.textContent=AVAIL_LABEL[avail]||AVAIL_LABEL.ask;

 $('detail-title').textContent=item.title;
 $('detail-area').textContent=[item.area,cityName].filter(Boolean).join(', ');
 const ref='RAVY-'+String(item.ref||item.id).toUpperCase().replace(/[^A-Z0-9-]/g,'').slice(0,28);
 $('detail-ref').textContent=ref;
 if(item.updatedAt){
  $('detail-updated').textContent='Updated '+item.updatedAt;
  $('detail-updated-wrap').hidden=false;
 }
 $('detail-test-note').hidden=!item.isTest;
 $('detail-summary').textContent=item.details||item.summary||'';

 renderAmenitiesSection(item);

 const unit=item.unit||'month';
 $('panel-price').innerHTML=Number(item.price)>0
  ?'₹'+Number(item.price).toLocaleString('en-IN')+' <small>/ '+escapeHTML(unit)+'</small>'
  :'Confirm via RAVY';

 const termsRows=[];
 if(Array.isArray(item.rates)&&item.rates.length){
  for(const [label,amt] of item.rates)termsRows.push([label,'₹'+Number(amt).toLocaleString('en-IN')+' / '+unit]);
 }else if(Number(item.price)>0){
  termsRows.push(['Base price','₹'+Number(item.price).toLocaleString('en-IN')+' / '+unit]);
 }
 if(item.deposit)termsRows.push(['Security deposit','₹'+Number(item.deposit).toLocaleString('en-IN')]);
 if(item.gender)termsRows.push(['Occupancy / Preference',item.gender]);
 if(Array.isArray(item.terms)){
  for(const [k,v] of item.terms)if(!termsRows.some(([ek])=>ek===k))termsRows.push([k,v]);
 }
 if(item.meta&&typeof item.meta==='object'){
  for(const [k,v] of Object.entries(item.meta))if(v)termsRows.push([k.replace(/_/g,' '),String(v)]);
 }
 $('detail-terms').innerHTML=termsRows.map(([k,v])=>'<div><dt>'+escapeHTML(k)+'</dt><dd class="tabular">'+escapeHTML(v)+'</dd></div>').join('');

 const foodText=item.foodInfo||item.meta?.food||item.meta?.diet||'';
 $('section-food').hidden=!foodText;
 $('detail-food').textContent=foodText;

 const bkRoom=$('bk-room');
 bkRoom.innerHTML='<option value="">Standard / Flexible</option>'+(Array.isArray(item.rates)?item.rates.map(([label,amt])=>'<option value="'+escapeHTML(label)+'">'+escapeHTML(label)+' (₹'+Number(amt).toLocaleString('en-IN')+')</option>').join(''):'');

 const rules=Array.isArray(item.rules)?item.rules:[];
 $('section-rules').hidden=!rules.length;
 $('detail-rules').innerHTML=rules.map(r=>'<li>'+iconHTML('info',16)+'<span>'+escapeHTML(r)+'</span></li>').join('');

 $('detail-address').textContent=item.address||[item.area,cityName].filter(Boolean).join(', ');
 const nearbyList=[];
 if(Array.isArray(item.colleges)){
  for(const cid of item.colleges){
   const c=colleges.find(x=>x.id===cid);
   if(c)nearbyList.push(c.name);
  }
 }
 if(item.nearbyText)nearbyList.push(item.nearbyText);
 $('detail-colleges').textContent=nearbyList.length?'Nearby colleges: '+nearbyList.join(', '):'';
 const mapQuery=encodeURIComponent([item.title,item.address||item.area,cityName].filter(Boolean).join(', '));
 $('detail-map-link').href='https://www.google.com/maps/search/?api=1&query='+mapQuery;

 syncSaveButton();
 syncCompareButton();
}

function syncSaveButton(){
 try{
  const y=JSON.parse(localStorage.getItem('ravy.shortlist.v4')||'[]');
  isSaved=Array.isArray(y)&&currentListing&&y.includes(currentListing.id);
 }catch{isSaved=false;}
 const btn=$('panel-save');
 btn.setAttribute('aria-pressed',String(isSaved));
 btn.innerHTML=iconHTML('bookmark',16)+'<span>'+(isSaved?'Saved':'Save')+'</span>';
}

function syncCompareButton(){
 let list=[];
 try{list=JSON.parse(localStorage.getItem('ravy.compare.v1')||'[]');if(!Array.isArray(list))list=[];}catch{}
 const active=Boolean(currentListing&&list.includes(currentListing.id));
 const btn=$('panel-compare');
 btn.setAttribute('aria-pressed',String(active));
 btn.innerHTML=iconHTML('scale',16)+'<span>'+(active?'Comparing':'Compare')+'</span>';
}

function toggleCompare(){
 if(!currentListing)return;
 let list=[];
 try{list=JSON.parse(localStorage.getItem('ravy.compare.v1')||'[]');if(!Array.isArray(list))list=[];}catch{}
 if(list.includes(currentListing.id)){
  list=list.filter(x=>x!==currentListing.id);
  setPanelNotice('Removed from comparison list.','info');
 }else{
  if(list.length>=4){
   setPanelNotice('You can compare up to 4 listings at once. Remove one in Saved Listings first.','error');
   return;
  }
  list=[...list,currentListing.id];
  setPanelNotice('Added to comparison ('+list.length+'/4). Open Saved Listings in your Student Dashboard to compare side by side.','success');
 }
 try{localStorage.setItem('ravy.compare.v1',JSON.stringify(list));}catch{}
 syncCompareButton();
}

function toggleSave(){
 if(!currentListing)return;
 let list=[];
 try{list=JSON.parse(localStorage.getItem('ravy.shortlist.v4')||'[]');if(!Array.isArray(list))list=[];}catch{}
 const removing=list.includes(currentListing.id);
 list=removing?list.filter(x=>x!==currentListing.id):[...new Set([...list,currentListing.id])];
 try{localStorage.setItem('ravy.shortlist.v4',JSON.stringify(list));}catch{}
 syncSaveButton();
 if(signedInStudent&&studentApi){
  if(removing)studentApi.removeSavedItem(currentListing.id).catch(()=>{});
  else studentApi.saveStudentItem({
   itemId:currentListing.id,itemType:'listing',title:currentListing.title,
   kind:currentListing.kind||'',group:currentListing.group||'housing',
   city:currentListing.city||'navi-mumbai',area:currentListing.area||'',
   price:Number(currentListing.price)||0,unit:currentListing.unit||'month',
   summary:currentListing.summary||''
  }).catch(()=>{});
 }
}

$('panel-save').addEventListener('click',toggleSave);
$('panel-compare').addEventListener('click',toggleCompare);

$('tab-booking').addEventListener('click',()=>{
 $('tab-booking').setAttribute('aria-pressed','true');
 $('tab-enquiry').setAttribute('aria-pressed','false');
 $('booking-form').hidden=false;$('enquiry-form').hidden=true;
 setPanelNotice('');
});
$('tab-enquiry').addEventListener('click',()=>{
 $('tab-booking').setAttribute('aria-pressed','false');
 $('tab-enquiry').setAttribute('aria-pressed','true');
 $('booking-form').hidden=true;$('enquiry-form').hidden=false;
 setPanelNotice('');
});

$('booking-form').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!currentListing)return;
 if(!signedInStudent||!studentApi){
  setPanelNotice('Please sign in with your student account first to submit a booking request.','error');
  $('account')?.click();
  return;
 }
 const btn=$('bk-submit');btn.disabled=true;setPanelNotice('Submitting your booking request…','info');
 try{
  const result=await studentApi.createBookingRequest({
   studentName:signedInStudent.displayName||signedInStudent.email,
   studentPhone:$('bk-phone').value.trim(),
   listingId:currentListing.id,
   listingTitle:currentListing.title,
   listingCity:currentListing.city||'',
   listingCategory:currentListing.group||'',
   ownerId:currentListing.owner_id||'',
   roomType:$('bk-room').value,
   moveInDate:$('bk-date').value,
   message:$('bk-message').value.trim()
  });
  $('booking-form').reset();
  setPanelNotice('Booking request submitted! Reference: '+result.refCode+'. Track updates in your Student Dashboard under My Bookings.','success');
 }catch(err){
  setPanelNotice(err?.message||'Could not submit booking request right now. Please try again.','error');
 }finally{btn.disabled=false;}
});

$('enquiry-form').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!currentListing)return;
 if(!signedInStudent||!studentApi){
  setPanelNotice('Please sign in with your student account first to send an enquiry.','error');
  $('account')?.click();
  return;
 }
 const btn=$('enq-submit');btn.disabled=true;setPanelNotice('Sending your enquiry…','info');
 try{
  const result=await studentApi.createEnquiry({
   studentName:signedInStudent.displayName||signedInStudent.email,
   studentPhone:$('enq-phone').value.trim(),
   listingId:currentListing.id,
   listingTitle:currentListing.title,
   listingCity:currentListing.city||'',
   listingCategory:currentListing.group||'',
   ownerId:currentListing.owner_id||'',
   subject:$('enq-subject').value,
   message:$('enq-message').value.trim()
  });
  $('enquiry-form').reset();
  setPanelNotice('Enquiry sent! Reference: '+result.refCode+'. Track status updates in your Student Dashboard under My Enquiries.','success');
 }catch(err){
  setPanelNotice(err?.message||'Could not send enquiry right now. Please try again.','error');
 }finally{btn.disabled=false;}
});

const reportDialog=$('report-dialog');
$('detail-report-btn').addEventListener('click',()=>{
 $('report-status').hidden=true;
 reportDialog.showModal();
});
$('report-cancel').addEventListener('click',()=>reportDialog.close());
$('report-form').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!currentListing)return;
 const status=$('report-status');
 if(!signedInStudent||!studentApi){
  status.hidden=false;status.dataset.kind='error';
  status.textContent='Sign in with your student account to submit a report.';
  return;
 }
 status.hidden=false;status.dataset.kind='info';status.textContent='Submitting report…';
 try{
  await studentApi.createReport({
   listingId:currentListing.id,
   listingTitle:currentListing.title,
   reason:$('report-reason').value,
   details:$('report-details').value.trim()
  });
  $('report-form').reset();
  status.dataset.kind='success';
  status.textContent='Thank you. Your report has been logged for RAVY admin review.';
 }catch(err){
  status.dataset.kind='error';
  status.textContent=err?.message||'Could not submit report. Please try again.';
 }
});

async function load(){
 let found=listings.find(x=>x.id===rawId);
 if(!found){
  const pub=await publicListings().catch(()=>[]);
  found=pub.find(x=>x.id===rawId||x.rawId===rawId);
 }
 if(!found){
  $('listing-loading').hidden=true;
  $('listing-not-found').hidden=false;
  return;
 }
 renderListing(found);
}

mountAccount({
 onAuthChange:async(user,api)=>{
  signedInStudent=user;studentApi=api;
  $('panel-auth-hint').hidden=Boolean(user);
  if(user&&api&&currentListing){
   api.recordRecentlyViewed({
    itemId:currentListing.id,itemType:'listing',title:currentListing.title,
    kind:currentListing.kind||'',group:currentListing.group||'housing',
    city:currentListing.city||'navi-mumbai',area:currentListing.area||'',
    price:Number(currentListing.price)||0,unit:currentListing.unit||'month',
    summary:currentListing.summary||''
   }).catch(()=>{});
   api.listSavedItems().then(items=>{
    const ids=new Set(items.map(x=>x.itemId||x.id));
    isSaved=ids.has(currentListing.id);
    const btn=$('panel-save');
    btn.setAttribute('aria-pressed',String(isSaved));
    btn.innerHTML=iconHTML('bookmark',16)+'<span>'+(isSaved?'Saved':'Save')+'</span>';
   }).catch(()=>{});
  }
 }
});

load();
