let configRequest, sdkRequest;
const clients = new Map();
const SDK = 'https://www.gstatic.com/firebasejs/13.5.0/';
const tables = Object.freeze({ profiles: 'ravy_owner_profiles', listings: 'ravy_listings', publicListings: 'ravy_public_listings', enquiries: 'ravy_enquiries' });
const fields = ['id','business_name','category','city','locality','address','price_inr','price_unit','amenities','description','availability'];
export const PORTAL_UNAVAILABLE = 'Owner registration is not available yet. Please try again later.';
export const LOCAL_IMAGE_PATH = /^[A-Za-z0-9_-]{1,128}\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/[A-Za-z0-9_-]{1,128}\.(?:jpg|jpeg|png|webp)$/i;
const badAuth = code => Object.assign(new Error(code), { code });
const format = u => u ? { id: u.uid, email: u.email, emailVerified: u.emailVerified } : null;
const revision = ts => ts && Number.isInteger(ts.seconds) && Number.isInteger(ts.nanoseconds) ? ts.seconds+':'+ts.nanoseconds : '';
const iso = ts => ts?.toDate ? ts.toDate().toISOString() : null;
function documentData(snapshot) {
 if (!snapshot.exists()) return null;
 const data = snapshot.data();
 return { ...data, id:snapshot.id, created_at:iso(data.created_at),updated_at:iso(data.updated_at),revision:revision(data.updated_at) };
}
const sortRecent = field => (a,b) => String(b[field] ?? '').localeCompare(String(a[field] ?? '')) || a.id.localeCompare(b.id);
function validConfig(c) {
 if (!c || typeof c !== 'object') return false;
 return /^AIza[A-Za-z0-9_-]{20,80}$/.test(c.apiKey||'') && /^[a-z][a-z0-9-]{4,62}$/.test(c.projectId||'')
  && typeof c.authDomain === 'string' && c.authDomain===c.projectId+'.firebaseapp.com'
  && /^1:[0-9]+:web:[a-f0-9]+$/i.test(c.appId||'');
}
async function portalConfig() {
 if (!configRequest) configRequest = fetch('/api/ravy-owner/config', { cache:'no-store',signal:AbortSignal.timeout(6000) })
  .then(async response => {
   if (!response.ok) throw new Error(PORTAL_UNAVAILABLE);
   const payload = await response.json(), c=payload.firebaseConfig;
   if (!validConfig(c)) throw new Error(PORTAL_UNAVAILABLE);
   const validBucket = [c.projectId+'.firebasestorage.app',c.projectId+'.appspot.com'].includes(c.storageBucket);
   return { firebaseConfig:{apiKey:c.apiKey,authDomain:c.authDomain,projectId:c.projectId,appId:c.appId,...(validBucket?{storageBucket:c.storageBucket}:{})},
    storageEnabled:payload.storageEnabled===true&&validBucket };
  }).catch(() => { configRequest=null; throw new Error(PORTAL_UNAVAILABLE); });
 return configRequest;
}
function loadCore() {
 if (!sdkRequest) sdkRequest=Promise.all([import(SDK+'firebase-app.js'),import(SDK+'firebase-firestore-lite.js')])
  .catch(e=>{sdkRequest=null;throw e;});
 return sdkRequest;
}
export function client({publicOnly=false}={}) {
 const mode=publicOnly?'public':'owner';
 if (!clients.has(mode)) clients.set(mode, createClient(mode).catch(e=>{clients.delete(mode);throw e;}));
 return clients.get(mode);
}
async function createClient(mode) {
 const [config,[appAPI,f]] = await Promise.all([portalConfig(),loadCore()]);
 const name='ravy-'+mode;
 const app=appAPI.getApps().find(existing=>existing.name===name)??appAPI.initializeApp(config.firebaseConfig,name);
 const firestore=f.getFirestore(app);
 const publicCollection=f.collection(firestore,tables.publicListings);
 const getPublicPage = async (after, limit=100) => {
  const opts = [f.orderBy(f.documentId())];
  if (after) opts.push(f.startAfter(after));
  opts.push(f.limit(Math.min(250,Math.max(1,limit))));
  const snapshot=await f.getDocs(f.query(publicCollection,...opts));
  return {rows:snapshot.docs.map(documentData),cursor:snapshot.docs.at(-1)?.id??null};
 };
 if (mode==='public') return {getPublicPage};
 const a=await import(SDK+'firebase-auth.js');
 const auth=a.initializeAuth(app,{persistence:[a.indexedDBLocalPersistence,a.browserLocalPersistence,a.inMemoryPersistence]});
 let storageSDK;
 const profileRef=id=>f.doc(firestore,tables.profiles,id), listingRef=id=>f.doc(firestore,tables.listings,id);
 const projectionRef=id=>f.doc(firestore,tables.publicListings,id), enquiryRef=id=>f.doc(firestore,tables.enquiries,id);
 const requiredUser=()=>{if(!auth.currentUser?.emailVerified)throw badAuth('auth/email-unverified');return auth.currentUser;};
 const getUser=async()=>{await auth.authStateReady();return auth.currentUser?.emailVerified?format(auth.currentUser):null;};
 const isAdmin=async()=>{const u=await getUser();if(!u)return false;const {claims}=await a.getIdTokenResult(auth.currentUser);return claims.ravyAdmin===true&&claims.email_verified===true;};
 const requireAdmin=async()=>{if(!await isAdmin())throw badAuth('auth/admin-required');return requiredUser();};
 const signup=async(email,password,redirectUrl)=>{
  const {user}=await a.createUserWithEmailAndPassword(auth,email,password);
  try {
   await a.sendEmailVerification(user,{url:redirectUrl,handleCodeInApp:false});
  } finally { await a.signOut(auth); }
 };
 const signin=async(email,password)=>{
  const {user}=await a.signInWithEmailAndPassword(auth,email,password);
  if(!user.emailVerified){await a.signOut(auth);throw badAuth('auth/email-unverified');}
  return format(user);
 };
 const resend=async(email,password,redirectUrl)=>{
  const {user}=await a.signInWithEmailAndPassword(auth,email,password);
  try {
   if(!user.emailVerified)await a.sendEmailVerification(user,{url:redirectUrl,handleCodeInApp:false});
  } finally {await a.signOut(auth);}
 };
 const reset=async(email,redirectUrl)=>{
  try {await a.sendPasswordResetEmail(auth,email,{url:redirectUrl,handleCodeInApp:false});}
  catch(error){if(error?.code!=='auth/user-not-found')throw error;}
 };
 const onSignedOut=handler=>{let seenUser=Boolean(auth.currentUser);return a.onAuthStateChanged(auth,u=>{if(u){seenUser=true;return;}if(seenUser){seenUser=false;handler();}});};
 const getProfile=async(id)=>documentData(await f.getDoc(profileRef(id)));
 const updateProfile=async(name,phone)=>{
  const {uid,email}=requiredUser(), ref=profileRef(uid);
  await f.runTransaction(firestore,async tx=>{
   const existing=await tx.get(ref), updated_at=f.serverTimestamp();
   if(existing.exists())tx.update(ref,{name,phone,email,updated_at});
   else tx.set(ref,{id:uid,name,phone,email,created_at:updated_at,updated_at});
  });
  return getProfile(uid);
 };
 const getListing=async(id)=>documentData(await f.getDoc(listingRef(id)));
 const listOwned=async()=>{
  const owner=requiredUser();
  const snap=await f.getDocs(f.query(f.collection(firestore,tables.listings),f.where('owner_id','==',owner.uid),f.limit(200)));
  return snap.docs.map(documentData).sort(sortRecent('updated_at'));
 };
 const listEnquiries=async()=>{
  const owner=requiredUser();
  const snap=await f.getDocs(f.query(f.collection(firestore,tables.enquiries),f.where('owner_id','==',owner.uid),f.limit(200)));
  return snap.docs.map(documentData).sort(sortRecent('created_at'));
 };
 const updateEnquiry=async(id,status)=>{
  requiredUser();
  await f.updateDoc(enquiryRef(id),{status,updated_at:f.serverTimestamp()});
 };
 const createListing=async(payload)=>{
  const {uid}=requiredUser(),id=crypto.randomUUID(), time=f.serverTimestamp();
  await f.setDoc(listingRef(id),{...payload,id,owner_id:uid,created_at:time,updated_at:time,status:'pending',review_note:null,photo_paths:[]});
  return getListing(id);
 };
 const editListing=async(id,expected,payload)=>{
  const owner=requiredUser();
  await f.runTransaction(firestore,async tx=>{
   const ref=listingRef(id), snapshot=await tx.get(ref), row=snapshot.data();
   if(!row||row.owner_id!==owner.uid)throw new Error('Listing unavailable');
   if(revision(row.updated_at)!==expected)throw Object.assign(new Error('Stale listing revision'),{code:'stale-listing'});
   tx.update(ref,{...payload,status:'pending',review_note:null,updated_at:f.serverTimestamp()});
   if(row.status==='approved')tx.delete(projectionRef(id));
  });
  return getListing(id);
 };
 const adminList=async(view,{status,ownerId,term,page=0,size=18}={})=>{
  await requireAdmin();
  const table=tables[view];
  if(!['profiles','listings','enquiries'].includes(view))throw new Error('Invalid view');
  // Bound private reads. This early-stage queue scans at most 200 records in a
  // status segment and labels that limit in the UI. No public or owner data use it.
  const constraints=[];
  if(status)constraints.push(f.where('status','==',status));
  else if(ownerId&&view==='listings')constraints.push(f.where('owner_id','==',ownerId));
  const snap=await f.getDocs(f.query(f.collection(firestore,table),...constraints,f.limit(200)));
  const needle=String(term||'').toLocaleLowerCase();
  const matches=snap.docs.map(documentData).filter(row=>(!ownerId||row.owner_id===ownerId)&&(!needle||
    String(view==='profiles'?row.name:row.business_name).toLocaleLowerCase().includes(needle)))
    .sort(sortRecent(view==='listings'?'updated_at':'created_at'));
  return {rows:matches.slice(page*size,(page+1)*size),next:matches.length>(page+1)*size,capped:snap.size>=200};
 };
 const review=async(id,expected,status,note)=>{
  const moderator=await requireAdmin();
  await f.runTransaction(firestore,async tx=>{
   const ref=listingRef(id), snapshot=await tx.get(ref), row=snapshot.data();
   if(!row||row.owner_id===moderator.uid)throw new Error('A different RAVY admin must review this listing');
   if(revision(row.updated_at)!==expected)throw Object.assign(new Error('Stale listing revision'),{code:'stale-listing'});
   const time=f.serverTimestamp();
   tx.update(ref,{status,review_note:note||null,updated_at:time});
   if(status==='approved')tx.set(projectionRef(id),{
    ...Object.fromEntries(fields.map(k=>[k,row[k]])),photo_paths:[],updated_at:time
   });
   else if(row.status==='approved')tx.delete(projectionRef(id));
  });
 };
 const storage=async()=> {
  if(!config.storageEnabled)throw new Error('Photo storage not available');
  if(!storageSDK)storageSDK=import(SDK+'firebase-storage.js').catch(e=>{storageSDK=null;throw e;});
  const api=await storageSDK;return [api,api.getStorage(app)];
 };
 const picture=async(path)=>{
  requiredUser();
  if(!LOCAL_IMAGE_PATH.test(path))throw new Error('Invalid picture path');
  const [s,service]=await storage(), blob=await s.getBlob(s.ref(service,'ravy-listing-photos/'+path),5*1024*1024);
  if(!/^image\/(jpeg|png|webp)$/.test(blob?.type))throw new Error('Invalid image');
  return URL.createObjectURL(blob);
 };
 const uploadPicture=async(path, blob)=>{
  const u=requiredUser();
  if(!LOCAL_IMAGE_PATH.test(path)||!path.startsWith(u.uid+'/')||blob?.type!=='image/jpeg'||!blob.size||blob.size>5*1024*1024)throw new Error('Invalid photo');
  const [s,service]=await storage();
  return s.uploadBytes(s.ref(service,'ravy-listing-photos/'+path),blob,{contentType:'image/jpeg',cacheControl:'private, no-store, max-age=0'});
 };
 const removePictures=async(paths)=>{
  const u=requiredUser();
  const [s,service]=await storage();
  await Promise.allSettled(paths.filter(path=>LOCAL_IMAGE_PATH.test(path)&&path.startsWith(u.uid+'/')).map(path=>s.deleteObject(s.ref(service,'ravy-listing-photos/'+path))));
 };
 return {storageEnabled:config.storageEnabled,getUser,isAdmin,signup,signin,resend,reset,signout:()=>a.signOut(auth),onSignedOut,
  getProfile,updateProfile,getListing,listOwned,listEnquiries,updateEnquiry,createListing,editListing,adminList,review,
  picture,uploadPicture,removePictures};
}
