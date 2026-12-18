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

