import {cities,colleges,listings} from './data.js';
import {publicListings,publicPublishedReviews} from './portal-marketplace.js';
import {mountAccount} from './auth.js';
import {iconHTML,hydrateIcons,resolveAmenities} from './icons.js';
import {mountMobileMenu} from './mobile-nav.js';
import {
 REVIEW_CATEGORIES,STAY_PERIOD_OPTIONS,REVIEW_REPORT_REASONS,
 hasFoodFeature,applicableCategories,computeOverallRating,computeAggregateStats,
 privacySafeName,nameInitials,starsHTML,canonicalPropertyId,formatReviewDate,
} from './reviews-core.js';

const $=id=>document.getElementById(id);
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const AVAIL_LABEL={available:'Available',limited:'Limited availability',unavailable:'Fully occupied',ask:'Confirm availability via RAVY'};

hydrateIcons();
mountMobileMenu();

const params=new URL(location.href).searchParams;
const rawId=params.get('id')||params.get('listing')||'';
let currentListing=null,signedInStudent=null,studentApi=null,isSaved=false;
let allReviews=[],reviewEligibility={signedIn:false,verifiedBookings:[],existingReview:null,votedReviewIds:new Set()};
let reviewFilters={q:'',sort:'recent',star:0,verifiedOnly:false};
let draftCatRatings={},draftPhotoPaths=[],draftPendingFiles=[],activeReportReviewId='',previewOpen=false;
const reviewBlobUrls=new Set();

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
  const counter=imgs.length>1?'<span class="gallery-counter tabular" aria-live="polite">'+(currentIdx+1)+' / '+imgs.length+'</span>':'';
  const controls=imgs.length>1
   ?'<button type="button" class="gallery-nav-btn gallery-nav-prev" id="gal-prev" aria-label="Previous photo">'+iconHTML('chevronLeft',18)+'</button>'
    +'<button type="button" class="gallery-nav-btn gallery-nav-next" id="gal-next" aria-label="Next photo">'+iconHTML('chevronRight',18)+'</button>'
    +counter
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
 if(imgs.length>1&&!main.dataset.swipeBound){
  main.dataset.swipeBound='1';
  let startX=0,startY=0;
  main.addEventListener('touchstart',e=>{
   const t=e.changedTouches?.[0];if(!t)return;
   startX=t.clientX;startY=t.clientY;
  },{passive:true});
  main.addEventListener('touchend',e=>{
   const t=e.changedTouches?.[0];if(!t)return;
   const dx=t.clientX-startX,dy=t.clientY-startY;
   if(Math.abs(dx)>42&&Math.abs(dx)>Math.abs(dy)*1.2){
    setActive(dx<0?currentIdx+1:currentIdx-1);
   }
  },{passive:true});
 }
 thumbs.innerHTML=imgs.length>1
  ?imgs.map((src,i)=>'<button type="button" class="listing-thumb" data-idx="'+i+'" aria-current="'+(i===0)+'" aria-label="View photo '+(i+1)+'"><img src="'+escapeHTML(src)+'" alt="" loading="lazy"></button>').join('')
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
 const priceMarkup=Number(item.price)>0
  ?'₹'+Number(item.price).toLocaleString('en-IN')+' <small>/ '+escapeHTML(unit)+'</small>'
  :'Confirm via RAVY';
 $('panel-price').innerHTML=priceMarkup;
 const mobPrice=$('mobile-cta-price');
 if(mobPrice)mobPrice.innerHTML=priceMarkup;
 const mobBar=$('listing-mobile-cta');
 if(mobBar)mobBar.hidden=false;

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
 const exploreBtn=$('detail-explore-link');
 if(exploreBtn){
  const ep=new URLSearchParams({
   ref:'listing',
   id:String(item.id||''),
   title:String(item.title||''),
   area:String(item.area||''),
   city:String(item.city||'navi-mumbai'),
  });
  exploreBtn.href='/explore?'+ep.toString();
 }

 syncSaveButton();
 syncCompareButton();
 loadAndRenderReviews();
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
$('mobile-cta-enquire')?.addEventListener('click',()=>{
 const panel=$('listing-action-panel');
 if(panel)panel.scrollIntoView({behavior:'smooth',block:'start'});
});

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

// --- Student Reviews & Ratings ---
function setReviewStatus(msg,kind='info'){
 const el=$('rv-status');
 if(!msg){el.hidden=true;el.textContent='';return;}
 el.hidden=false;el.dataset.kind=kind;el.textContent=msg;
}

function setReviewFormStatus(msg,kind='info'){
 const el=$('rv-form-status');
 if(!msg){el.hidden=true;el.textContent='';return;}
 el.hidden=false;el.dataset.kind=kind;el.textContent=msg;
}

function syncWriteReviewButton(){
 const btn=$('rv-write-btn');
 if(!btn)return;
 const hasMine=Boolean(reviewEligibility.existingReview);
 btn.innerHTML=iconHTML(hasMine?'edit':'star',16)+'<span>'+(hasMine?'Edit your review':'Write a Review')+'</span>';
}

function renderReviewSummary(stats){
 const sumEl=$('rv-summary');
 if(!sumEl)return;
 if(!stats.total){
  sumEl.innerHTML='<div class="rv-score-col"><div class="rv-big-score">— <small>/ 5</small></div>'
   +'<div class="rv-stars-row" aria-label="No ratings yet">'+starsHTML(0,16)+'</div>'
   +'<div class="rv-score-meta">0 published reviews</div></div>'
   +'<div class="rv-dist"><p class="rv-sub">Be the first student to review this property.</p>'
   +'<p class="rv-sub">Ratings use a transparent average of submitted category scores (Cleanliness, Safety, Staff, Facilities, Location, Value'+(hasFoodFeature(currentListing)?', and Food Quality':'')+').</p></div>';
  $('rv-cat-summary').hidden=true;
  $('rv-controls').hidden=true;
  return;
 }
 const distRows=stats.distribution.map(d=>
  '<button type="button" class="rv-dist-row" data-star="'+d.star+'" aria-pressed="'+(reviewFilters.star===d.star)+'" aria-label="Filter '+d.star+' star reviews">'
  +'<span class="tabular">'+d.star+'★</span>'
  +'<span class="rv-dist-track"><span class="rv-dist-fill" data-pct="'+d.pct+'"></span></span>'
  +'<span class="rv-dist-count">'+d.count+' ('+d.pct+'%)</span>'
  +'</button>'
 ).join('');
 sumEl.innerHTML='<div class="rv-score-col">'
  +'<div class="rv-big-score">'+stats.avg.toFixed(1)+' <small>/ 5</small></div>'
  +'<div class="rv-stars-row" aria-label="'+stats.avg.toFixed(1)+' out of 5 stars">'+starsHTML(stats.avg,16)+'</div>'
  +'<div class="rv-score-meta">Based on '+stats.total+' student '+(stats.total===1?'review':'reviews')
  +(stats.verifiedCount?' · '+stats.verifiedCount+' verified':'')+'</div></div>'
  +'<div class="rv-dist">'+distRows+'</div>';
 for(const fill of sumEl.querySelectorAll('.rv-dist-fill')){
  fill.style.width=Math.max(0,Math.min(100,Number(fill.dataset.pct)||0))+'%';
 }
 const catEl=$('rv-cat-summary');
 if(stats.categories.length){
  catEl.hidden=false;
  catEl.innerHTML=stats.categories.map(c=>
   '<div class="rv-cat-pill"><span class="rv-cat-label">'+iconHTML(c.icon,14)+'<span>'+escapeHTML(c.label)+'</span></span>'
   +'<span class="rv-cat-score">'+c.avg.toFixed(1)+'</span></div>'
  ).join('');
 }else{
  catEl.hidden=true;
 }
 $('rv-controls').hidden=false;
}

function getFilteredReviews(){
 const q=reviewFilters.q.trim().toLowerCase();
 let list=allReviews.filter(r=>r&&r.moderationStatus==='published');
 if(reviewFilters.verifiedOnly)list=list.filter(r=>r.verificationStatus==='verified_stay');
 if(reviewFilters.star>0)list=list.filter(r=>Math.round(Number(r.overallRating)||0)===reviewFilters.star);
 if(q){
  list=list.filter(r=>{
   const hay=[r.reviewTitle,r.reviewText,r.stayPeriod,r.ownerResponse?.text].filter(Boolean).join(' ').toLowerCase();
   return hay.includes(q);
  });
 }
 const toMs=v=>{
  if(!v)return 0;
  if(v.toDate)return v.toDate().getTime();
  const t=Date.parse(v);
  return Number.isNaN(t)?0:t;
 };
 if(reviewFilters.sort==='highest')list.sort((a,b)=>(Number(b.overallRating)||0)-(Number(a.overallRating)||0)||toMs(b.createdAt)-toMs(a.createdAt));
 else if(reviewFilters.sort==='lowest')list.sort((a,b)=>(Number(a.overallRating)||0)-(Number(b.overallRating)||0)||toMs(b.createdAt)-toMs(a.createdAt));
 else list.sort((a,b)=>toMs(b.createdAt)-toMs(a.createdAt));
 return list;
}

function hydrateReviewPhotos(container){
 if(!studentApi?.getReviewPhotoBlobUrl)return;
 for(const img of container.querySelectorAll('img[data-photo-path]')){
  const p=img.dataset.photoPath;
  if(!p||img.dataset.loaded)continue;
  img.dataset.loaded='1';
  studentApi.getReviewPhotoBlobUrl(p).then(url=>{
   if(!url)return;
   reviewBlobUrls.add(url);
   img.src=url;
   img.hidden=false;
  }).catch(()=>{img.remove();});
 }
}

function renderReviewList(){
 const listEl=$('rv-list');
 if(!listEl)return;
 const stats=computeAggregateStats(allReviews);
 renderReviewSummary(stats);
 syncWriteReviewButton();
 if(!stats.total){
  listEl.innerHTML='<div class="empty"><p><strong>No reviews yet.</strong></p><p>Be the first student to review this property.</p></div>';
  return;
 }
 const items=getFilteredReviews();
 if(!items.length){
  listEl.innerHTML='<div class="empty"><p>No reviews match your current filters.</p><p><button type="button" class="outline" id="rv-reset-filters">Clear review filters</button></p></div>';
  $('rv-reset-filters')?.addEventListener('click',()=>{
   reviewFilters={q:'',sort:'recent',star:0,verifiedOnly:false};
   $('rv-search').value='';
   $('rv-sort').value='recent';
   $('rv-star-filter').value='0';
   $('rv-verified-toggle').setAttribute('aria-pressed','false');
   renderReviewList();
  });
  return;
 }
 const myUid=signedInStudent?.uid||'';
 const catMap=Object.fromEntries(REVIEW_CATEGORIES.map(c=>[c.key,c.label]));
 listEl.innerHTML=items.map(r=>{
  const safeName=privacySafeName(r.studentDisplayName);
  const initials=escapeHTML(r.studentInitials||nameInitials(safeName));
  const dateStr=formatReviewDate(r.createdAt);
  const subParts=[dateStr,r.stayPeriod].filter(Boolean);
  const isVerified=r.verificationStatus==='verified_stay';
  const isMine=Boolean(myUid&&r.studentId===myUid);
  const voted=reviewEligibility.votedReviewIds?.has(r.id);
  const catChips=r.categoryRatings&&typeof r.categoryRatings==='object'
   ?Object.entries(r.categoryRatings)
     .filter(([k,v])=>catMap[k]&&Number(v)>=1&&Number(v)<=5)
     .map(([k,v])=>'<span class="rv-card-cat">'+escapeHTML(catMap[k])+' '+Number(v)+'/5</span>')
     .join('')
   :'';
  const photos=Array.isArray(r.photoPaths)&&r.photoPaths.length
   ?'<div class="rv-photos">'+r.photoPaths.map(p=>'<img class="rv-photo-thumb" alt="Student review photo" hidden data-photo-path="'+escapeHTML(p)+'">').join('')+'</div>'
   :'';
  const ownerResp=r.ownerResponse?.text
   ?'<div class="rv-owner-resp"><div class="rv-owner-resp-head"><span>Owner Response · '+escapeHTML(r.ownerResponse.authorLabel||'Property Owner')+'</span>'
    +(r.ownerResponse.updatedAt?'<span class="tabular">'+escapeHTML(formatReviewDate(r.ownerResponse.updatedAt))+'</span>':'')
    +'</div><p>'+escapeHTML(r.ownerResponse.text)+'</p></div>'
   :'';
  return '<article class="rv-card" data-review-id="'+escapeHTML(r.id)+'">'
   +'<div class="rv-card-head">'
   +'<div class="rv-author">'
   +'<div class="rv-avatar" aria-hidden="true">'+initials+'</div>'
   +'<div class="rv-author-meta">'
   +'<div class="rv-author-name"><span>'+escapeHTML(safeName)+'</span>'
   +(isVerified?'<span class="rv-badge-verified">'+iconHTML('shieldCheck',12)+'<span>Verified Stay</span></span>':'')
   +(isMine?'<span class="rv-badge-mine">Your review</span>':'')
   +'</div>'
   +(subParts.length?'<div class="rv-author-sub">'+escapeHTML(subParts.join(' · '))+'</div>':'')
   +'</div></div>'
   +'<div class="rv-card-rating" aria-label="'+Number(r.overallRating).toFixed(1)+' out of 5">'+starsHTML(r.overallRating,14)+'<span class="tabular">'+Number(r.overallRating).toFixed(1)+'</span></div>'
   +'</div>'
   +'<h3 class="rv-card-title">'+escapeHTML(r.reviewTitle)+'</h3>'
   +'<p class="rv-card-body">'+escapeHTML(r.reviewText)+'</p>'
   +(catChips?'<div class="rv-card-cats">'+catChips+'</div>':'')
   +photos
   +ownerResp
   +'<div class="rv-card-foot">'
   +'<div class="actions">'
   +'<button type="button" class="rv-foot-btn" data-rv-helpful="'+escapeHTML(r.id)+'" aria-pressed="'+(voted?'true':'false')+'">'+iconHTML('thumbsUp',14)+'<span>Helpful ('+(Math.max(0,Number(r.helpfulCount)||0))+')</span></button>'
   +(isMine?'<button type="button" class="rv-foot-btn" data-rv-edit="1">'+iconHTML('edit',14)+'<span>Edit</span></button>':'')
   +'</div>'
   +'<button type="button" class="rv-foot-btn" data-rv-report="'+escapeHTML(r.id)+'">'+iconHTML('flag',14)+'<span>Report</span></button>'
   +'</div>'
   +'</article>';
 }).join('');
 hydrateReviewPhotos(listEl);
}

async function loadAndRenderReviews(){
 if(!currentListing)return;
 const propId=canonicalPropertyId(currentListing);
 try{
  allReviews=await publicPublishedReviews(propId);
 }catch{
  allReviews=[];
 }
 renderReviewList();
 if(signedInStudent&&studentApi){
  refreshReviewEligibility();
 }
}

async function refreshReviewEligibility(){
 if(!currentListing||!signedInStudent||!studentApi){
  reviewEligibility={signedIn:false,verifiedBookings:[],existingReview:null,votedReviewIds:new Set()};
  syncWriteReviewButton();
  return;
 }
 const propId=canonicalPropertyId(currentListing);
 reviewEligibility=await studentApi.getReviewEligibility(propId).catch(()=>({
  signedIn:true,verifiedBookings:[],existingReview:null,votedReviewIds:new Set(),
 }));
 renderReviewList();
}

function updateOverallCalcUI(){
 const includeFood=hasFoodFeature(currentListing);
 const score=computeOverallRating(draftCatRatings,includeFood);
 const el=$('rv-overall-value');
 if(!el)return;
 const cats=applicableCategories(includeFood);
 const done=cats.filter(c=>draftCatRatings[c.key]>=1).length;
 el.textContent=done===cats.length
  ?score.toFixed(1)+' / 5'
  :(score>0?score.toFixed(1)+' / 5 ('+done+'/'+cats.length+' rated)':'Select categories above');
}

function renderCatPickers(){
 const wrap=$('rv-cat-inputs');
 const includeFood=hasFoodFeature(currentListing);
 const cats=applicableCategories(includeFood);
 wrap.innerHTML=cats.map(c=>{
  const val=Number(draftCatRatings[c.key])||0;
  let btns='';
  for(let i=1;i<=5;i++){
   btns+='<button type="button" class="rv-star-btn'+(i<=val?' is-active':'')+'" data-cat="'+c.key+'" data-val="'+i+'" aria-label="'+escapeHTML(c.label)+' '+i+' star'+(i>1?'s':'')+'">'+iconHTML(i<=val?'starFilled':'star',19)+'</button>';
  }
  return '<div class="rv-cat-input-row"><span class="rv-cat-input-label">'+iconHTML(c.icon,15)+'<span>'+escapeHTML(c.label)+'</span></span>'
   +'<div class="rv-star-picker" role="group" aria-label="'+escapeHTML(c.label)+' rating">'+btns+'</div></div>';
 }).join('');
 updateOverallCalcUI();
}

function renderDraftPhotoChips(){
 const wrap=$('rv-photo-list');
 const existing=draftPhotoPaths.map((p,i)=>
  '<span class="rv-photo-chip"><span>Saved photo '+(i+1)+'</span><button type="button" class="plain" data-rm-saved="'+i+'" aria-label="Remove saved photo">&times;</button></span>'
 );
 const pending=draftPendingFiles.map((f,i)=>
  '<span class="rv-photo-chip"><span>'+escapeHTML(f.name)+'</span><button type="button" class="plain" data-rm-pending="'+i+'" aria-label="Remove photo">&times;</button></span>'
 );
 wrap.innerHTML=[...existing,...pending].join('');
}

function renderReviewPreview(){
 const box=$('rv-preview-box');
 if(!previewOpen){box.hidden=true;box.innerHTML='';return;}
 const includeFood=hasFoodFeature(currentListing);
 const score=computeOverallRating(draftCatRatings,includeFood);
 const title=$('rv-title-input').value.trim()||'(Untitled review)';
 const text=$('rv-text-input').value.trim()||'(No written text yet)';
 const stay=$('rv-stay-period').value;
 const safeName=privacySafeName(signedInStudent?.displayName||signedInStudent?.email||'Student');
 const verified=Boolean($('rv-booking-select').value||reviewEligibility.existingReview?.verificationStatus==='verified_stay');
 box.hidden=false;
 box.innerHTML='<div class="rv-card-head"><div class="rv-author-name"><span>'+escapeHTML(safeName)+'</span>'
  +(verified?'<span class="rv-badge-verified">'+iconHTML('shieldCheck',12)+'<span>Verified Stay</span></span>':'')
  +(stay?'<span class="rv-author-sub">· '+escapeHTML(stay)+'</span>':'')
  +'</div><div class="rv-card-rating">'+starsHTML(score,14)+'<span>'+(score?score.toFixed(1):'—')+'</span></div></div>'
  +'<h3 class="rv-card-title">'+escapeHTML(title)+'</h3>'
  +'<p class="rv-card-body">'+escapeHTML(text)+'</p>';
}

function openReviewDialog(){
 if(!currentListing)return;
 if(!signedInStudent||!studentApi){
  setReviewStatus('Sign in with your student account to write a review.','error');
  $('account')?.click();
  return;
 }
 const existing=reviewEligibility.existingReview;
 const includeFood=hasFoodFeature(currentListing);
 $('rv-dialog-title').textContent=existing?'Edit your review':'Write a Review';
 $('rv-submit-btn').textContent=existing?'Save changes':'Publish review';
 draftCatRatings=existing?.categoryRatings?{...existing.categoryRatings}:{};
 draftPhotoPaths=Array.isArray(existing?.photoPaths)?[...existing.photoPaths]:[];
 draftPendingFiles=[];
 previewOpen=false;
 $('rv-preview-box').hidden=true;
 $('rv-preview-btn').innerHTML=iconHTML('eye',16)+'<span>Preview</span>';
 setReviewFormStatus('');

 const bkWrap=$('rv-booking-wrap');
 const bkSel=$('rv-booking-select');
 if(!existing&&reviewEligibility.verifiedBookings.length){
  bkWrap.hidden=false;
  bkSel.innerHTML='<option value="">Post without linking a stay (Unverified)</option>'
   +reviewEligibility.verifiedBookings.map(b=>'<option value="'+escapeHTML(b.id)+'" selected>Verified stay · '+escapeHTML(b.refCode||b.id.slice(0,8))+(b.moveInDate?' ('+escapeHTML(b.moveInDate)+')':'')+'</option>').join('');
 }else{
  bkWrap.hidden=true;
  bkSel.innerHTML='';
 }

 const staySel=$('rv-stay-period');
 staySel.innerHTML='<option value="">Select stay period (optional)</option>'
  +STAY_PERIOD_OPTIONS.map(opt=>'<option value="'+escapeHTML(opt)+'"'+(existing?.stayPeriod===opt?' selected':'')+'>'+escapeHTML(opt)+'</option>').join('');

 $('rv-title-input').value=existing?.reviewTitle||'';
 $('rv-text-input').value=existing?.reviewText||'';
 $('rv-char-count').textContent=(existing?.reviewText||'').length+' / 2000';
 $('rv-photo-input').value='';
 $('rv-photo-wrap').hidden=!studentApi.storageEnabled;

 renderCatPickers();
 renderDraftPhotoChips();
 if(!includeFood)delete draftCatRatings.food;
 $('review-dialog').showModal();
}

// Review controls & events
$('rv-write-btn').addEventListener('click',openReviewDialog);
$('rv-cancel-btn').addEventListener('click',()=>$('review-dialog').close());
$('rv-summary').addEventListener('click',e=>{
 const btn=e.target.closest('.rv-dist-row[data-star]');
 if(!btn)return;
 const s=Number(btn.dataset.star);
 reviewFilters.star=reviewFilters.star===s?0:s;
 $('rv-star-filter').value=String(reviewFilters.star);
 renderReviewList();
});
$('rv-search').addEventListener('input',e=>{reviewFilters.q=e.target.value||'';renderReviewList();});
$('rv-sort').addEventListener('change',e=>{reviewFilters.sort=e.target.value||'recent';renderReviewList();});
$('rv-star-filter').addEventListener('change',e=>{reviewFilters.star=Number(e.target.value)||0;renderReviewList();});
$('rv-verified-toggle').addEventListener('click',()=>{
 reviewFilters.verifiedOnly=!reviewFilters.verifiedOnly;
 $('rv-verified-toggle').setAttribute('aria-pressed',String(reviewFilters.verifiedOnly));
 renderReviewList();
});

$('rv-list').addEventListener('click',async e=>{
 const editBtn=e.target.closest('[data-rv-edit]');
 if(editBtn){openReviewDialog();return;}
 const helpBtn=e.target.closest('[data-rv-helpful]');
 if(helpBtn){
  if(!signedInStudent||!studentApi){
   setReviewStatus('Sign in with your student account to mark reviews as helpful.','error');
   $('account')?.click();
   return;
  }
  const revId=helpBtn.dataset.rvHelpful;
  helpBtn.disabled=true;
  try{
   const res=await studentApi.toggleReviewHelpful(revId);
   const target=allReviews.find(x=>x.id===revId);
   if(target)target.helpfulCount=res.helpfulCount;
   if(!reviewEligibility.votedReviewIds)reviewEligibility.votedReviewIds=new Set();
   if(res.voted)reviewEligibility.votedReviewIds.add(revId);
   else reviewEligibility.votedReviewIds.delete(revId);
   renderReviewList();
  }catch(err){
   setReviewStatus(err?.message||'Could not update helpful vote.','error');
  }finally{helpBtn.disabled=false;}
  return;
 }
 const repBtn=e.target.closest('[data-rv-report]');
 if(repBtn){
  activeReportReviewId=repBtn.dataset.rvReport;
  $('rv-report-reason').innerHTML='<option value="">Choose a reason</option>'
   +REVIEW_REPORT_REASONS.map(r=>'<option value="'+escapeHTML(r)+'">'+escapeHTML(r)+'</option>').join('');
  $('rv-report-details').value='';
  $('rv-report-status').hidden=true;
  $('review-report-dialog').showModal();
 }
});

$('rv-cat-inputs').addEventListener('click',e=>{
 const btn=e.target.closest('.rv-star-btn[data-cat]');
 if(!btn)return;
 draftCatRatings[btn.dataset.cat]=Number(btn.dataset.val);
 renderCatPickers();
 if(previewOpen)renderReviewPreview();
});
$('rv-text-input').addEventListener('input',e=>{
 $('rv-char-count').textContent=(e.target.value||'').length+' / 2000';
 if(previewOpen)renderReviewPreview();
});
$('rv-title-input').addEventListener('input',()=>{if(previewOpen)renderReviewPreview();});
$('rv-stay-period').addEventListener('change',()=>{if(previewOpen)renderReviewPreview();});
$('rv-photo-upload').addEventListener('click',()=>{
 const files=Array.from($('rv-photo-input').files||[]);
 if(!files.length){setReviewFormStatus('Choose JPG, PNG, or WebP images first.','error');return;}
 const allowed=['image/jpeg','image/png','image/webp'];
 for(const f of files){
  if(draftPhotoPaths.length+draftPendingFiles.length>=3){
   setReviewFormStatus('You can attach up to 3 photos per review.','error');break;
  }
  if(!allowed.includes(f.type)){setReviewFormStatus('Only JPG, PNG, or WebP images are supported.','error');continue;}
  if(f.size>3*1024*1024){setReviewFormStatus(f.name+' exceeds the 3 MB limit.','error');continue;}
  draftPendingFiles.push(f);
 }
 $('rv-photo-input').value='';
 renderDraftPhotoChips();
});
$('rv-photo-list').addEventListener('click',e=>{
 const rmSaved=e.target.closest('[data-rm-saved]');
 if(rmSaved){draftPhotoPaths.splice(Number(rmSaved.dataset.rmSaved),1);renderDraftPhotoChips();return;}
 const rmPend=e.target.closest('[data-rm-pending]');
 if(rmPend){draftPendingFiles.splice(Number(rmPend.dataset.rmPending),1);renderDraftPhotoChips();}
});
$('rv-preview-btn').addEventListener('click',()=>{
 previewOpen=!previewOpen;
 $('rv-preview-btn').innerHTML=iconHTML(previewOpen?'eyeOff':'eye',16)+'<span>'+(previewOpen?'Hide preview':'Preview')+'</span>';
 renderReviewPreview();
});

$('review-form').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!currentListing||!signedInStudent||!studentApi)return;
 const includeFood=hasFoodFeature(currentListing);
 const cats=applicableCategories(includeFood);
 const missing=cats.find(c=>!(draftCatRatings[c.key]>=1&&draftCatRatings[c.key]<=5));
 if(missing){setReviewFormStatus('Please rate '+missing.label+' before submitting.','error');return;}
 const title=$('rv-title-input').value.trim();
 const text=$('rv-text-input').value.trim();
 if(title.length<3){setReviewFormStatus('Review title must be at least 3 characters.','error');return;}
 if(text.length<20){setReviewFormStatus('Please write at least 20 characters about your experience.','error');return;}

 const btn=$('rv-submit-btn');btn.disabled=true;
 setReviewFormStatus('Saving your review…','info');
 try{
  const propId=canonicalPropertyId(currentListing);
  const safeProp=String(propId).slice(0,56).replace(/[^a-zA-Z0-9_-]/g,'-');
  const reviewId=reviewEligibility.existingReview?.id||(signedInStudent.uid.slice(0,28)+'__'+safeProp);
  const uploaded=[...draftPhotoPaths];
  if(studentApi.storageEnabled&&draftPendingFiles.length){
   setReviewFormStatus('Uploading photos…','info');
   for(const file of draftPendingFiles){
    const res=await studentApi.uploadReviewPhoto(reviewId,file);
    uploaded.push(res.photoPath);
   }
  }
  const safeName=privacySafeName(signedInStudent.displayName||signedInStudent.email||'Student');
  const saved=await studentApi.submitStudentReview({
   reviewId,
   propertyId:propId,
   listingDocId:currentListing.rawId||'',
   listingTitle:currentListing.title,
   listingCategory:currentListing.group||'',
   studentDisplayName:safeName,
   studentInitials:nameInitials(safeName),
   bookingId:$('rv-booking-select').value||'',
   stayPeriod:$('rv-stay-period').value||'',
   hasFoodRating:includeFood,
   categoryRatings:draftCatRatings,
   reviewTitle:title,
   reviewText:text,
   photoPaths:uploaded,
  });
  reviewEligibility.existingReview=saved;
  draftPendingFiles=[];
  setReviewFormStatus('Review published! Thank you for helping fellow students.','success');
  await loadAndRenderReviews();
  setReviewStatus('Your review is live on this property page.','success');
  setTimeout(()=>{if($('review-dialog').open)$('review-dialog').close();},700);
 }catch(err){
  setReviewFormStatus(err?.message||'Could not save your review. Please try again.','error');
 }finally{btn.disabled=false;}
});

$('rv-report-cancel').addEventListener('click',()=>$('review-report-dialog').close());
$('review-report-form').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!currentListing||!activeReportReviewId)return;
 const status=$('rv-report-status');
 if(!signedInStudent||!studentApi){
  status.hidden=false;status.dataset.kind='error';
  status.textContent='Sign in with your student account to report a review.';
  return;
 }
 status.hidden=false;status.dataset.kind='info';status.textContent='Submitting report…';
 try{
  await studentApi.createReviewReport({
   reviewId:activeReportReviewId,
   propertyId:canonicalPropertyId(currentListing),
   listingTitle:currentListing.title,
   reason:$('rv-report-reason').value,
   details:$('rv-report-details').value.trim(),
  });
  status.dataset.kind='success';
  status.textContent='Thank you. Our moderation team will review this report.';
 }catch(err){
  status.dataset.kind='error';
  status.textContent=err?.message||'Could not submit report. Please try again.';
 }
});

window.addEventListener('pagehide',()=>{
 for(const u of reviewBlobUrls){try{URL.revokeObjectURL(u);}catch{}}
 reviewBlobUrls.clear();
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
   refreshReviewEligibility();
  }else if(!user){
   reviewEligibility={signedIn:false,verifiedBookings:[],existingReview:null,votedReviewIds:new Set()};
   syncWriteReviewButton();
   if(currentListing)renderReviewList();
  }
 }
});

load();
