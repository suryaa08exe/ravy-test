import worker from '../dist/server/index.js';

const routes=Object.freeze({
 home:'/',
 explore:'/explore',
 listing:'/listing',
 colleges:'/colleges',
 student:'/student',studentProfile:'/student/profile',studentSaved:'/student/saved',studentSavedPlaces:'/student/saved-places',
 studentBookings:'/student/bookings',studentEnquiries:'/student/enquiries',
 studentRecent:'/student/recently-viewed',studentEvents:'/student/events',
 studentNotifications:'/student/notifications',studentSettings:'/student/settings',
 registration:'/list-your-business',owners:'/owner-dashboard',ownerAlias:'/owner',admin:'/ravy-admin',adminAlias:'/admin',
 config:'/api/ravy-owner/config',mapsConfig:'/api/maps/config',
 supportStatus:'/api/support/status',supportChat:'/api/support/chat',supportCallback:'/api/support/callback',supportInbox:'/support-inbox'
});
const names=new Map(Object.entries(routes).map(([name,path])=>[path,name]));
const currentRavy='https://ravy-kharghar-field-guide.huedaria33.chatgpt.site';
const noStore={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
function getConfig(env){
 if(!['test','true'].includes(env.RAVY_OWNER_PORTAL_ENABLED))return null;
 const apiKey=env.FIREBASE_PUBLIC_API_KEY||'', projectId=env.FIREBASE_PUBLIC_PROJECT_ID||'', authDomain=env.FIREBASE_PUBLIC_AUTH_DOMAIN||'', appId=env.FIREBASE_PUBLIC_APP_ID||'', storageBucket=env.FIREBASE_PUBLIC_STORAGE_BUCKET||'';
 if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)||authDomain!==projectId+'.firebaseapp.com'||!/^AIza[\w-]{30,60}$/.test(apiKey)||!/^1:\d+:web:[a-f\d]+$/i.test(appId))return null;
 const storageEnabled=env.RAVY_FIREBASE_STORAGE_ENABLED==='true'&&[projectId+'.appspot.com',projectId+'.firebasestorage.app'].includes(storageBucket);
 return {firebaseConfig:{apiKey,projectId,authDomain,appId,...(storageEnabled?{storageBucket}:{})},storageEnabled};
}
function enableOwnerLinks(body){
 return body.replace('data-owner-portal="off"','data-owner-portal="on"')
  .replace(/href="#owners">List your business/g,'href="/list-your-business">List your business')
  .replace(/href="https:\/\/docs\.google\.com\/forms\/[^"]+">Open vendor registration form/,'href="/list-your-business">Create an owner account')
  .replace('Opens Google Forms. The form still uses our former name, Campus OS.','Already have an account? <a href="/owner-dashboard">Open the owner dashboard</a>.')
  .replace('A phone or WhatsApp number students may use','A private contact number for verification')
  .replace('RAVY does not publish your contact details without your approval.','RAVY keeps account contact details private and reviews listings before publishing.');
}
function getMapsKey(env){
 const raw=(env.VITE_GOOGLE_MAPS_API_KEY||env.GOOGLE_MAPS_API_KEY||'').trim();
 return /^AIza[\w-]{30,60}$/.test(raw)?raw:'';
}
function mapsHeaders(config,allowPublicIndex=false){
 const customAuthDomain=config?.firebaseConfig?.authDomain;
 const authOrigins=new Set(['https://ravytest.firebaseapp.com','https://accounts.google.com']);
 if(customAuthDomain)authOrigins.add('https://'+customAuthDomain);
 const authList=' '+[...authOrigins].join(' ');
 const base={
  'Content-Security-Policy':"default-src 'self'; script-src 'self' https://www.gstatic.com https://www.googletagmanager.com https://apis.google.com https://maps.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com https://maps.gstatic.com; img-src 'self' data: blob: https://www.google-analytics.com https://*.googleusercontent.com https://maps.googleapis.com https://maps.gstatic.com https://*.ggpht.com; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebaseinstallations.googleapis.com https://www.google-analytics.com https://analytics.google.com https://firestore.googleapis.com https://firebasestorage.googleapis.com https://storage.googleapis.com https://maps.googleapis.com https://places.googleapis.com https://routes.googleapis.com"+authList+"; frame-src 'self' https://apis.google.com"+authList+"; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'",
  'Referrer-Policy':'strict-origin-when-cross-origin',
  'X-Frame-Options':'DENY',
 };
 if(!allowPublicIndex)base['X-Robots-Tag']='noindex, nofollow';
 return base;
}
function accountHeaders(config){
 const customAuthDomain=config?.firebaseConfig?.authDomain;
 const authOrigins=new Set(['https://ravytest.firebaseapp.com','https://accounts.google.com']);
 if(customAuthDomain)authOrigins.add('https://'+customAuthDomain);
 const authList=' '+[...authOrigins].join(' ');
 return {'Content-Security-Policy':"default-src 'self'; script-src 'self' https://www.gstatic.com https://www.googletagmanager.com https://apis.google.com; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' blob: https://www.google-analytics.com https://*.googleusercontent.com; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebaseinstallations.googleapis.com https://www.google-analytics.com https://analytics.google.com https://firestore.googleapis.com https://firebasestorage.googleapis.com https://storage.googleapis.com"+authList+"; frame-src 'self' https://apis.google.com"+authList+"; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'",
  'X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'strict-origin-when-cross-origin','X-Frame-Options':'DENY'};
}
export async function handle(request,env=process.env){
 const url=new URL(request.url);
 const hint=url.searchParams.get('route');
 const name=names.get(url.pathname)||(url.pathname==='/api/ravy'&&Object.hasOwn(routes,hint)?hint:null);
 if(!name)return new Response('Not found',{status:404,headers:noStore});
 const method=request.method;
 const config=getConfig(env), active=Boolean(config&&env.RAVY_OWNER_PORTAL_ENABLED==='true');
 if(name==='config'){
  if(method!=='GET')return Response.json({error:'Method not allowed'},{status:405,headers:noStore});
  return Response.json(config||{error:'Owner registration is not available yet.'},{status:config?200:503,headers:noStore});
 }
 if(name==='mapsConfig'){
  if(method!=='GET')return Response.json({error:'Method not allowed'},{status:405,headers:noStore});
  const mapsApiKey=getMapsKey(env);
  if(!mapsApiKey)return Response.json({configured:false,error:'Google Maps API key is not configured.'},{status:503,headers:noStore});
  return Response.json({configured:true,mapsApiKey,mapId:'DEMO_MAP_ID'},{headers:noStore});
 }
 if(name==='supportInbox'&&method==='GET')return new Response(null,{status:302,headers:{...noStore,Location:currentRavy+'/support-inbox'}});
 if(name==='supportStatus'&&method==='GET')return Response.json({mode:'guided',callbacks:false,callbackHelpURL:currentRavy+'/#explore'},{headers:noStore});
 const path=routes[name];
 if(name==='supportChat'&&method==='POST'){
  // Guided, public facts only; no credentials, old records, or identity headers are forwarded.
  const incoming=new Request(new URL(path,url.origin),request);
  const res=await worker.fetch(incoming,{});
  if(!res.ok||!active)return res;
  const reply=await res.json();
  if(reply.section==='owners')reply.text='Open List your business to create an owner account and submit a listing for review.';
  if(reply.section==='housing'||reply.section==='food')reply.text='Open the relevant section to see current listings in your city.';
  return Response.json(reply,{headers:noStore});
 }
 if(name==='supportCallback')return Response.json({error:'Use the existing RAVY support page to request a callback.'},{status:503,headers:noStore});
 if(!['GET','HEAD'].includes(method))return new Response('Method not allowed',{status:405,headers:noStore});
 const response=await worker.fetch(new Request(new URL(path,url.origin),{method}),{});
 const headers=new Headers(response.headers);
 if(name==='explore'){
  for(const [key,value] of Object.entries(mapsHeaders(config,true)))headers.set(key,value);
 }else if(name==='home'){
  for(const [key,value] of Object.entries(mapsHeaders(config,true)))headers.set(key,value);
 }else if(['listing','registration','owners','ownerAlias','admin','adminAlias','student','studentProfile','studentSaved','studentSavedPlaces','studentBookings','studentEnquiries','studentRecent','studentEvents','studentNotifications','studentSettings'].includes(name)){
  for(const [key,value] of Object.entries(accountHeaders(config)))headers.set(key,value);
 }
 let body=response.body;
 if(active&&name==='home'&&method==='GET')body=enableOwnerLinks(await response.text());
 return new Response(body,{status:response.status,headers});
}
export default {fetch:handle};
