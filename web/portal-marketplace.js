const CATEGORIES={'housing':'PG / hostel','food':'Mess / tiffin','student-services':'Student service','other':'Other business'};
const UNITS={per_month:'month',per_meal:'meal',per_day:'day',per_service:'service'};
const AVAILABILITY={available:'Available',limited:'Limited availability',unavailable:'Fully occupied',ask:'Confirm availability'};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const activeCities=new Set(['navi-mumbai','mumbai','pune','bengaluru','delhi']);
const value=(x,max)=>typeof x==='string'?x.slice(0,max):'';
const SDK='https://www.gstatic.com/firebasejs/13.5.0/';
const PUBLIC_CONFIG={
 apiKey:'AIzaSyDMH8VODQJSOg69ngqPaKluoA3UYSNsQ1Y',
 authDomain:'ravytest.firebaseapp.com',
 projectId:'ravytest',
 appId:'1:973270127391:web:138b6c09c1e546fc19162a'
};
export function listingFromPortal(row){
 if(!row||!uuid.test(row.id)||!activeCities.has(row.city)||!Object.hasOwn(CATEGORIES,row.category))return null;
 const title=value(row.business_name,120).trim();if(!title)return null;
 const price=Number(row.price_inr);
 const deposit=Number(row.deposit_inr);
 const description=value(row.description,2400);
 const availKey=Object.hasOwn(AVAILABILITY,row.availability)?row.availability:'ask';
 const terms=[['Availability',AVAILABILITY[availKey]]];
 if(Number.isFinite(deposit)&&deposit>0)terms.push(['Security deposit','₹'+deposit.toLocaleString('en-IN')]);
 const updatedAt=row.updated_at?.toDate?row.updated_at.toDate().toISOString().slice(0,10):(typeof row.updated_at==='string'?row.updated_at.slice(0,10):'');
 const rulesText=value(row.rules,1500);
 const nearbyText=value(row.nearby_colleges,240);
 return {
  id:'owner-'+row.id,
  rawId:row.id,
  approved:true,
  group:row.category==='housing'||row.category==='food'?row.category:'services',
  category:row.category,
  kind:CATEGORIES[row.category],
  city:row.city,
  title,
  area:value(row.locality,120),
  address:value(row.address,400),
  price:Number.isFinite(price)&&price>=0?price:0,
  deposit:Number.isFinite(deposit)&&deposit>0?deposit:null,
  unit:UNITS[row.price_unit]||'',
  availability:availKey,
  summary:description.length>170?description.slice(0,167)+'…':description,
  details:description,
  nearbyText,
  rules:rulesText?rulesText.split(/\r?\n/).map(s=>s.trim()).filter(Boolean):[],
  meta:row.meta&&typeof row.meta==='object'?row.meta:{},
  amenities:(Array.isArray(row.amenities)?row.amenities:[]).slice(0,30).map(x=>value(x,80)).filter(Boolean),
  terms,
  updatedAt,
  photoPaths:[],
  callThroughRavyOnly:true,
  portal:true
 };
}
let publicFetchPromise=null;
export async function publicListings(){
 if(publicFetchPromise)return publicFetchPromise;
 publicFetchPromise=(async()=>{
  try{
   const [appAPI,fsAPI]=await Promise.all([
    import(SDK+'firebase-app.js'),
    import(SDK+'firebase-firestore-lite.js')
   ]);
   const name='ravy-public-read';
   const app=appAPI.getApps().find(x=>x.name===name)??appAPI.initializeApp(PUBLIC_CONFIG,name);
   const db=fsAPI.getFirestore(app);
   const snap=await fsAPI.getDocs(fsAPI.query(fsAPI.collection(db,'ravy_public_listings'),fsAPI.limit(200)));
   return snap.docs.map(d=>listingFromPortal({...d.data(),id:d.id})).filter(Boolean);
  }catch{
   return [];
  }
 })();
 return publicFetchPromise;
}
export async function approvedPhotoURLs(){return [];}

export async function publicPublishedReviews(propertyId){
 const cleanId=value(propertyId,128).trim();
 if(!cleanId)return [];
 try{
  const [appAPI,fsAPI]=await Promise.all([
   import(SDK+'firebase-app.js'),
   import(SDK+'firebase-firestore-lite.js')
  ]);
  const name='ravy-public-read';
  const app=appAPI.getApps().find(x=>x.name===name)??appAPI.initializeApp(PUBLIC_CONFIG,name);
  const db=fsAPI.getFirestore(app);
  const snap=await fsAPI.getDocs(fsAPI.query(
   fsAPI.collection(db,'reviews'),
   fsAPI.where('propertyId','==',cleanId),
   fsAPI.where('moderationStatus','==','published'),
   fsAPI.limit(250)
  ));
  return snap.docs.map(d=>{
   const raw=d.data()||{};
   const createdAt=raw.createdAt?.toDate?raw.createdAt.toDate().toISOString():(typeof raw.createdAt==='string'?raw.createdAt:'');
   const updatedAt=raw.updatedAt?.toDate?raw.updatedAt.toDate().toISOString():(typeof raw.updatedAt==='string'?raw.updatedAt:'');
   const resp=raw.ownerResponse&&typeof raw.ownerResponse==='object'?{
    text:value(raw.ownerResponse.text,1200),
    authorLabel:value(raw.ownerResponse.authorLabel,80)||'Property Owner',
    updatedAt:raw.ownerResponse.updatedAt?.toDate?raw.ownerResponse.updatedAt.toDate().toISOString():(typeof raw.ownerResponse.updatedAt==='string'?raw.ownerResponse.updatedAt:''),
   }:null;
   return {
    reviewId:d.id,
    propertyId:value(raw.propertyId,128),
    listingTitle:value(raw.listingTitle,160),
    studentId:value(raw.studentId,128),
    studentDisplayName:value(raw.studentDisplayName,60)||'Student',
    studentInitials:value(raw.studentInitials,4)||'S',
    stayPeriod:value(raw.stayPeriod,80),
    hasFoodRating:Boolean(raw.hasFoodRating),
    categoryRatings:raw.categoryRatings&&typeof raw.categoryRatings==='object'?raw.categoryRatings:{},
    overallRating:Number(raw.overallRating)||0,
    reviewTitle:value(raw.reviewTitle,120),
    reviewText:value(raw.reviewText,2000),
    photoPaths:Array.isArray(raw.photoPaths)?raw.photoPaths.slice(0,3).filter(p=>typeof p==='string'):[],
    verificationStatus:raw.verificationStatus==='verified_stay'?'verified_stay':'unverified',
    moderationStatus:'published',
    helpfulCount:Math.max(0,Number(raw.helpfulCount)||0),
    ownerResponse:resp,
    createdAt,
    updatedAt,
   };
  }).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
 }catch{
  return [];
 }
}

async function getLiteDb(){
 const [appAPI,fsAPI]=await Promise.all([
  import(SDK+'firebase-app.js'),
  import(SDK+'firebase-firestore-lite.js')
 ]);
 const name='ravy-public-read';
 const app=appAPI.getApps().find(x=>x.name===name)??appAPI.initializeApp(PUBLIC_CONFIG,name);
 return {db:fsAPI.getFirestore(app),fsAPI};
}

export async function publicCuratedPlaces(city=''){
 try{
  const {db,fsAPI}=await getLiteDb();
  const parts=[fsAPI.where('approved','==',true),fsAPI.limit(100)];
  if(city&&activeCities.has(city))parts.unshift(fsAPI.where('city','==',city));
  const snap=await fsAPI.getDocs(fsAPI.query(fsAPI.collection(db,'ravyCuratedPlaces'),...parts));
  return snap.docs.map(d=>{
   const raw=d.data()||{};
   return {
    placeId:d.id,
    googlePlaceId:value(raw.googlePlaceId,200),
    name:value(raw.name,140),
    category:value(raw.category,40)||'other',
    city:value(raw.city,40),
    locality:value(raw.locality,120),
    address:value(raw.address,320),
    lat:typeof raw.lat==='number'&&Number.isFinite(raw.lat)?raw.lat:null,
    lng:typeof raw.lng==='number'&&Number.isFinite(raw.lng)?raw.lng:null,
    summary:value(raw.summary,600),
    tags:Array.isArray(raw.tags)?raw.tags.slice(0,10).map(t=>value(t,40)).filter(Boolean):[],
    approved:true,
   };
  }).filter(p=>p.name);
 }catch{
  return [];
 }
}

export async function publicApprovedDeals(city=''){
 try{
  const {db,fsAPI}=await getLiteDb();
  const parts=[fsAPI.where('approved','==',true),fsAPI.limit(100)];
  if(city&&activeCities.has(city))parts.unshift(fsAPI.where('city','==',city));
  const snap=await fsAPI.getDocs(fsAPI.query(fsAPI.collection(db,'ravyDeals'),...parts));
  return snap.docs.map(d=>{
   const raw=d.data()||{};
   return {
    dealId:d.id,
    title:value(raw.title,140),
    partnerName:value(raw.partnerName,140),
    category:value(raw.category,60),
    city:value(raw.city,40),
    locality:value(raw.locality,120),
    discountLabel:value(raw.discountLabel,80),
    description:value(raw.description,800),
    terms:value(raw.terms,800),
    validUntil:value(raw.validUntil,40),
    googlePlaceId:value(raw.googlePlaceId,200),
    approved:true,
   };
  }).filter(item=>item.title&&item.partnerName);
 }catch{
  return [];
 }
}
