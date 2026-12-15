const CATEGORIES={'housing':'PG / hostel','food':'Mess / tiffin','student-services':'Student service','other':'Other business'};
const UNITS={per_month:'month',per_meal:'meal',per_day:'day',per_service:'service'};
const AVAILABILITY={available:'Available',limited:'Limited availability',unavailable:'Currently unavailable',ask:'Confirm availability'};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const activeCities=new Set(['navi-mumbai','mumbai','pune','bengaluru']);
const value=(x,max)=>typeof x==='string'?x.slice(0,max):'';
export function listingFromPortal(row){
 if(!row||!uuid.test(row.id)||!activeCities.has(row.city)||!Object.hasOwn(CATEGORIES,row.category))return null;
 const title=value(row.business_name,120).trim();if(!title)return null;
 const price=Number(row.price_inr);
 const description=value(row.description,2400);
 return {id:'owner-'+row.id,group:row.category==='housing'||row.category==='food'?row.category:'services',kind:CATEGORIES[row.category],city:row.city,title,
  area:value(row.locality,100),address:value(row.address,400),price:Number.isFinite(price)&&price>=0?price:0,unit:UNITS[row.price_unit]||'',
  summary:description.length>170?description.slice(0,167)+'…':description,details:description,
  amenities:(Array.isArray(row.amenities)?row.amenities:[]).slice(0,30).map(x=>value(x,80)).filter(Boolean),
  terms:[['Availability',AVAILABILITY[row.availability]||'Confirm availability']],photoPaths:[],callThroughRavyOnly:true,portal:true};
}
// Firestore and Storage are intentionally disabled while using Firebase Authentication only.
export async function publicListings(){return [];}
export async function approvedPhotoURLs(){return [];}
