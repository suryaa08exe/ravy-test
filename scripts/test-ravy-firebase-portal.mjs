import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const root=new URL('../',import.meta.url);
const src=await readFile(new URL('web/portal-client.js',root),'utf8');
const html=(name)=>readFile(new URL('web/'+name+'.html',root),'utf8');
const listingId='12345678-1234-4abc-abcd-123456789abc';
const adminId='admin_abcdefg1234567';
const ownerId='owner_abcdefg1234567';
const projectId='ravy-example';
const config={firebaseConfig:{projectId,apiKey:'AIzaAbCdEf0123456789abcdefghijklmno',appId:'1:1234567:web:9df7cddaf',authDomain:projectId+'.firebaseapp.com'},storageEnabled:false};
const apps=[],users=new Map(), db=new Map(), inbox=[];
const authByApp=new Map(), sdkImports=[];
let time=1000;
const clock=()=>({seconds:1700000100,nanoseconds:time++,toDate:()=>new Date('2026-12-14T12:00:01.000Z')});
const ts=Symbol('request-time'), row=(name,id)=>[name,id].join('/');
const put=(ref,payload,merge=false,now=clock())=>{
  const copy=Object.fromEntries(Object.entries(payload).map(([k,v])=>[k,v===ts?now:v]));
  db.set(ref,merge?{...db.get(ref),...copy}:copy);
};
const makeSnap=(ref)=>({id:ref.split('/').at(-1),exists:()=>db.has(ref),data:()=>db.get(ref)});
const sdk={
  'firebase-app.js':{getApps:()=>apps,initializeApp:(_config,name)=>{const app={name};apps.push(app);return app;}},
  'firebase-firestore-lite.js':{
    getFirestore:(app)=>app,collection:(_db,name)=>name,doc:(_db,name,id)=>row(name,id),
    documentId:()=> '__id',orderBy:(key)=>({key,op:'order'}),where:(key,_,value)=>({key,value,op:'where'}),
    limit:value=>({value,op:'limit'}),startAfter:value=>({value,op:'cursor'}),query:(collection,...opts)=>({collection,opts}),
    getDocs:async({collection,opts})=>{
      let refs=[...db.keys()].filter(k=>k.startsWith(collection+'/')).sort();
      for(const op of opts){
        if(op.op==='where')refs=refs.filter(ref=>db.get(ref)[op.key]===op.value);
        if(op.op==='cursor')refs=refs.filter(ref=>ref.split('/').at(-1)>op.value);
        if(op.op==='limit')refs=refs.slice(0,op.value);
      }
      return {docs:refs.map(makeSnap),size:refs.length};
    },
    getDoc:async ref=>makeSnap(ref),updateDoc:async(ref,data)=>put(ref,data,true),setDoc:async(ref,data)=>put(ref,data),
    serverTimestamp:()=>ts,
    runTransaction:async(_db,fn)=>{
      const writes=[],now=clock();
      await fn({
        get:async ref=>makeSnap(ref),update:(ref,data)=>writes.push(()=>put(ref,data,true,now)),
        set:(ref,data)=>writes.push(()=>put(ref,data,false,now)),delete:ref=>writes.push(()=>db.delete(ref)),
      });
      writes.forEach(write=>write());
    }
  },
  'firebase-auth.js':{
    indexedDBLocalPersistence:{},browserLocalPersistence:{},inMemoryPersistence:{},
    initializeAuth:app=>{const auth={currentUser:null,authStateReady:async()=>{},listeners:[]};authByApp.set(app.name,auth);return auth;},
    createUserWithEmailAndPassword:async(auth,email)=>{const user={uid:ownerId,email,emailVerified:false};users.set(email,user);auth.currentUser=user;return {user};},
    sendEmailVerification:async(user,o)=>inbox.push({mode:'verify',email:user.email,continue:o.url}),
    sendPasswordResetEmail:async(_auth,email,o)=>inbox.push({mode:'reset',email,continue:o.url}),
    signInWithEmailAndPassword:async(auth,email)=>{const user=users.get(email);if(!user)throw Object.assign(new Error('not found'),{code:'auth/user-not-found'});auth.currentUser=user;return {user};},
    signOut:async auth=>{auth.currentUser=null;auth.listeners.forEach(fn=>fn(null));},
    onAuthStateChanged:(auth,fn)=>{auth.listeners.push(fn);fn(auth.currentUser);return ()=>{};},
    getIdTokenResult:async user=>({claims:{email_verified:user.emailVerified,ravyAdmin:user.isAdmin===true}}),
  },
};
const context=vm.createContext({fetch:async(path)=>{assert.equal(path,'/api/ravy-owner/config');return{ok:true,json:async()=>config};},AbortSignal,URL,Map,crypto:{randomUUID:()=>listingId}});
const linked=new Map();
const load=async spec=>{
  const parsed=new URL(spec); assert.equal(parsed.origin,'https://www.gstatic.com');
  assert.match(parsed.pathname,/^\/firebasejs\/13\.5\.0\//);
  const file=parsed.pathname.split('/').at(-1);sdkImports.push(file);
  if(!linked.has(file)){
    const values=sdk[file];assert.ok(values,file);
    const mod=new vm.SyntheticModule(Object.keys(values),function(){Object.entries(values).forEach(([key,value])=>this.setExport(key,value));},{context});
    await mod.link(()=>{throw new Error('Unexpected nested module');}); await mod.evaluate();
    linked.set(file,mod);
  }
  return linked.get(file);
};
const module=new vm.SourceTextModule(src,{context,importModuleDynamically:load});
await module.link(()=>{throw new Error('Expected lazy Firebase import');});
await module.evaluate();
const {client}=module.namespace;
const owner=await client();
const email='owner@example.test', password='example-not-real-5';
await owner.signup(email,password,'https://example.test/owner-dashboard');
assert.equal(await owner.getUser(),null);
assert.equal(inbox[0].mode,'verify');
await assert.rejects(owner.signin(email,password),{code:'auth/email-unverified'});
users.get(email).emailVerified=true;
assert.equal((await owner.signin(email,password)).id,ownerId);
assert.equal(await owner.isAdmin(),false);
const profile=await owner.updateProfile('Sample Owner','+919999999999');
assert.equal(profile.email,email);
assert.equal(profile.id,ownerId);
assert.equal(owner.storageEnabled,false);
await owner.reset(email,'https://example.test/owner-dashboard');
assert.equal(inbox[1].mode,'reset');
const core={business_name:'Demo PG',category:'housing',city:'pune',locality:'Viman Nagar',address:'Office Address 1',price_inr:5000,price_unit:'per_month',amenities:[],description:'Sample listing for local QA',availability:'ask'};
const listing=await owner.createListing(core);
assert.equal(listing.owner_id,ownerId);
assert.equal(listing.status,'pending');
assert.ok(listing.revision);
await assert.rejects(owner.review(listing.id,listing.revision,'approved'),{code:'auth/admin-required'});
assert.equal((await owner.listOwned())[0].id,listing.id);
const catalogue=await client({publicOnly:true});
assert.equal((await catalogue.getPublicPage(null)).rows.length,0);
assert.ok(!authByApp.has('ravy-public'));
await owner.signout();
const adminEmail='admin@example.test';
users.set(adminEmail,{uid:adminId,email:adminEmail,emailVerified:true,isAdmin:true});
await owner.signin(adminEmail,password);
assert.equal(await owner.isAdmin(),true);
assert.equal((await owner.adminList('listings',{status:'pending',size:20})).rows.length,1);
await assert.rejects(owner.review(listing.id,'stale','approved'),{code:'stale-listing'});
await owner.review(listing.id,listing.revision,'approved');
const publicPage=(await catalogue.getPublicPage(null)).rows;
assert.equal(publicPage.length,1);
assert.equal(publicPage[0].business_name,listing.business_name);
for(const key of ['owner_id','email','phone','review_note'])assert.ok(!Object.hasOwn(publicPage[0],key));
assert.equal(publicPage[0].photo_paths.length,0);
await owner.signout();await owner.signin(email,password);
const approved=await owner.getListing(listing.id);
await assert.rejects(owner.editListing(approved.id,listing.revision,{price_inr:6000}),{code:'stale-listing'});
const revised=await owner.editListing(approved.id,approved.revision,{price_inr:6000});
assert.equal(revised.status,'pending');
assert.equal(revised.price_inr,6000);
assert.equal((await catalogue.getPublicPage(null)).rows.length,0);
assert.ok(!sdkImports.includes('firebase-storage.js'));
for(const name of ['owners','admin']){
  const markup=await html(name);
  const source=await readFile(new URL('web/'+name+'.js',root),'utf8');
  const ids=new Set([...markup.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]));
  for(const match of source.matchAll(/\$\('([a-z-]+)'\)/g))assert.ok(ids.has(match[1]), name+': missing '+match[1]);
  assert.doesNotMatch(source,/supabase|\.rpc\(/i);
  for(const form of markup.matchAll(/<form\b[^>]*>/g))assert.match(form[0],/method="(?:post|dialog)"/i);
}
console.log('Firebase portal smoke passed: verification gating, reset email, scoped signup, profile, pending listing, admin claim, stale review guard, approved-only public data, owner edit return to review, no public Storage, working form IDs.');
