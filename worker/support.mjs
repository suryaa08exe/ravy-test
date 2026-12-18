// Portable RAVY support: bounded guided answers from public catalogue facts.
const TYPES={html:'text/html; charset=utf-8'};
const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'};
const json=(data,status=200)=>Response.json(data,{status,headers:{...headers,'Cache-Control':'no-store'}});
function cityOf(x){return typeof x==='string'&&Object.hasOwn(cities,x)?x:'navi-mumbai';}
function sameSite(r){return r.headers.get('origin')===new URL(r.url).origin && r.headers.get('content-type')?.split(';')[0]==='application/json';}
async function readJSON(r){
 const reader=r.body?.getReader();if(!reader)throw new Error('empty');
 const decoder=new TextDecoder();let data='',size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>3200){await reader.cancel();throw new Error('large');}data+=decoder.decode(value,{stream:true});}
 data+=decoder.decode();const parsed=JSON.parse(data);
 if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw new Error('invalid');
 return parsed;
}
function publicFacts(city){
 const name=cities[city].name;
 const approved=listings.filter(x=>x.approved===true&&x.city===city);
 const open=events.filter(e=>(e.city===city||e.city==='online')&&Date.parse(e.end)>Date.now()).map(e=>e.title+' ('+e.dateLabel+')').slice(0,7);
 return {city:name,housing:approved.filter(x=>x.group==='housing').map(x=>({title:x.title,area:x.area,price:x.price})).slice(0,12),food:approved.filter(x=>x.group==='food').map(x=>({title:x.title,area:x.area,price:x.price})).slice(0,12),events:open};
}
function guide(question,f,portal){
 const q=question.toLowerCase();
 if(/callback|call me|human|person|talk to someone|agent|support team|not helpful|unsatisf/.test(q))return {text:'Choose Request a callback below and tell the team the topic and a good time to call.',section:''};
 if(/refund|scam|deposit|payment|pay owner/.test(q))return {text:'RAVY does not take booking payments. Check the owner, total price and terms before paying. If you’re having a problem with a listing, request a callback.',section:''};
 if(/owner|vendor|list my|list a|partner|my business/.test(q))return {text:portal?'Open List your business to create an owner account and submit your listing for review. Only approved listings go live.':'Open List your business to find the current vendor registration form. RAVY reviews submissions before anything goes live.',section:'owners'};
 if(/mess|tiffin|food|meal|khana/.test(q))return {text:f.food.length?'Open Mess & Tiffin to compare the approved offers available in '+f.city+'. Confirm menu and price with the owner.':portal?'Open Mess & Tiffin to see current listings in '+f.city+'.':'There are no owner-approved mess or tiffin listings in '+f.city+' yet. The Food section will show them as they’re added.',section:'food'};
 if(/\bpgs?\b|hostel|rent|room|housing|stay/.test(q))return {text:f.housing.length?'Open PGs & Hostels to compare prices and areas in '+f.city+'. Confirm availability directly with the owner.':portal?'Open PGs & Hostels to see current listings in '+f.city+'.':'There are no owner-approved PG or hostel listings in '+f.city+' yet. RAVY is onboarding owners; we don’t have live rates or available beds to quote.',section:'housing'};
 if(/college|campus|university|univ|nmims|nmims|aishe/.test(q))return {text:'Choose your city, then type a college name in Explore near you. Open Colleges & Universities to browse by area or AISHE code.',section:'colleges'};
 if(/event|festival|fest|workshop|competition/.test(q))return {text:f.events.length?'Upcoming options for '+f.city+' include '+f.events.slice(0,3).join(', ')+'. Check Campus Events for the organizer’s entry details.':'There aren’t any upcoming events in this view. Check Campus Events or switch cities.',section:'events'};
 if(/sign[ -]?in|log[ -]?in|account|register/.test(q))return {text:'Students can sign in or register on the Student Portal (/student), and business owners can apply via List your business.',section:''};
 return {text:'I can help with PGs, food, colleges, events, or listing a business. Pick a topic above. If you need something else, request a callback below.',section:''};
}
const pages={
 '/':'/index.html',
 '/explore':'/explore.html',
 '/listing':'/listing.html',
 '/colleges':'/colleges.html',
 '/student':'/student.html',
 '/student/profile':'/student.html',
 '/student/saved':'/student.html',
 '/student/saved-places':'/student.html',
 '/student/bookings':'/student.html',
 '/student/enquiries':'/student.html',
 '/student/recently-viewed':'/student.html',
 '/student/events':'/student.html',
 '/student/notifications':'/student.html',
 '/student/settings':'/student.html',
 '/list-your-business':'/owners.html',
 '/owner-dashboard':'/owners.html',
 '/owner':'/owners.html',
 '/ravy-admin':'/admin.html',
 '/admin':'/admin.html'
};
export default {async fetch(r){
 const path=new URL(r.url).pathname;
 if(path==='/api/support/chat'){
  if(r.method!=='POST')return json({error:'Method not allowed.'},405);
  if(!sameSite(r))return json({error:'Please use the support form on RAVY.'},403);
  let p;try{p=await readJSON(r);}catch{return json({error:'That submission was not valid.'},400);}
  let question=typeof p.question==='string'?p.question.trim():'';
  if(!question||question.length>400)return json({error:'Enter a question of up to 400 characters.'},400);
  question=question.replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[removed]').replace(/(?:\+?\d[ .()-]*){7,}/g,'[removed]');
  return json({...guide(question,publicFacts(cityOf(p.city)),false),mode:'guided'});
 }
 if(!['GET','HEAD'].includes(r.method))return new Response('Method not allowed',{status:405,headers});
 const f=pages[path];
 if(!Object.hasOwn(ASSETS,f))return new Response('Not found',{status:404,headers});
 return new Response(r.method==='HEAD'?null:ASSETS[f],{headers:{...headers,'Content-Type':TYPES.html,'Cache-Control':path==='/'?'no-cache':'private, no-store'}});
}};
