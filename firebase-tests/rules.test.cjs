const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');

const load = process.env.RAVY_FIREBASE_TEST_DEPS
  ? createRequire(path.join(process.env.RAVY_FIREBASE_TEST_DEPS,'package.json'))
  : require;
const { initializeTestEnvironment, assertFails, assertSucceeds } = load('@firebase/rules-unit-testing');
const {
  collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, writeBatch, where
} = load('firebase/firestore');
const { ref, uploadBytes, getMetadata, deleteObject } = load('firebase/storage');

const ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_LISTING='33333333-3333-4333-8333-333333333333';
const ENQUIRY = '44444444-4444-4444-8444-444444444444';
const PHOTO_PATH = 'vendor-a/' + ID + '/latest.jpg';
const OTHER_PHOTO_PATH = 'vendor-b/' + ID + '/different.jpg';
const PHOTO = 'ravy-listing-photos/' + PHOTO_PATH;
const OTHER_PHOTO = 'ravy-listing-photos/' + OTHER_PHOTO_PATH;
const BYTES = Uint8Array.from([255,216,255,217]);
const META = {contentType:'image/jpeg'};
const PROJECT = 'demo-ravy-local';
const lookup = (db, kind, id) => doc(db, kind, id);
function profile(uid, email) {
  return {id:uid,name:'Test vendor',phone:'+919999999999',email,
    created_at:serverTimestamp(),updated_at:serverTimestamp()};
}
function listing(uid, id) {
  return {id,owner_id:uid,business_name:'Example Student PG',category:'housing',
    city:'pune',locality:'Viman Nagar',address:'100 Sample Lane',
    price_inr:8000,price_unit:'per_month',amenities:['Wi-Fi'],description:'Private room test fixture only.',
    availability:'ask',status:'pending',review_note:null,photo_paths:[],
    created_at:serverTimestamp(),updated_at:serverTimestamp()};
}
function projection(data) {
  let result = {};
  for (const key of ['id','business_name','category','city','locality','address','price_inr',
    'price_unit','amenities','description','availability']) result[key] = data[key];
  return {...result,photo_paths:[],updated_at:serverTimestamp()};
}
const ts = () => ({updated_at:serverTimestamp()});
const pause = () => ({status:'pending',review_note:null,...ts()});
const approve = () => ({status:'approved',review_note:null,...ts()});
const decline = () => ({status:'rejected',review_note:'Please update this listing.',...ts()});

async function run() {
  const env = await initializeTestEnvironment({
    projectId:PROJECT,
    firestore:{rules:fs.readFileSync('firestore.rules','utf8')},
    storage:{rules:fs.readFileSync('storage.rules','utf8')}
  });
  try {
    await env.clearFirestore();
    const ctx = (uid, extra={}) => env.authenticatedContext(uid,{
      email:uid+'@example.test',email_verified:true,...extra
    });
    const a = ctx('vendor-a'), b=ctx('vendor-b'), moderator=ctx('mod',{ravyAdmin:true});
    const fakeMod=ctx('fake-mod',{ravyAdmin:'true'});
    const unverified = ctx('unverified',{email_verified:false,ravyAdmin:true});
    const anon=env.unauthenticatedContext();
    const ad=a.firestore(), bd=b.firestore(), md=moderator.firestore(), nd=anon.firestore();
    const pu=(db,id=ID)=>lookup(db,'ravy_public_listings',id);
    const pr=(db,id=ID)=>lookup(db,'ravy_listings',id);
    const ow=(db,id='vendor-a')=>lookup(db,'ravy_owner_profiles',id);
    const en=db=>lookup(db,'ravy_enquiries',ENQUIRY);
    const q=(db,name,...filters)=>getDocs(query(collection(db,name),...filters,limit(100)));

    await assertFails(setDoc(ow(unverified.firestore(),'unverified'),profile('unverified','unverified@example.test')));
    await assertFails(setDoc(ow(ad), {...profile('vendor-a','vendor-a@example.test'),ravyAdmin:true}));
    await assertFails(setDoc(ow(ad),profile('vendor-a','someone-else@example.test')));
    await assertSucceeds(setDoc(ow(ad),profile('vendor-a','vendor-a@example.test')));
    await assertSucceeds(setDoc(ow(bd,'vendor-b'),profile('vendor-b','vendor-b@example.test')));
    await assertSucceeds(setDoc(ow(md,'mod'),profile('mod','mod@example.test')));
    await assertFails(getDoc(ow(bd)));
    await assertFails(getDoc(ow(nd)));
    await assertSucceeds(getDoc(ow(md)));
    await assertSucceeds(updateDoc(ow(ad),{phone:'+919999999998',...ts()}));
    await assertFails(updateDoc(ow(ad),{email:'other@example.test',...ts()}));

    const seed = {...listing('vendor-a',ID),amenities:Array.from({length:30},(_,i)=>'Sample amenity '+(i+1))};
    await assertFails(setDoc(pr(ad),{...seed,status:'approved'}));
    await assertFails(setDoc(pr(ad),{...seed,owner_id:'vendor-b'}));
    await assertFails(setDoc(pr(ad),{...seed,photo_paths:[OTHER_PHOTO_PATH]}));
    await assertFails(setDoc(pr(ad),{...seed,amenities:[{phone:'+919999999997'}]}));
    await assertSucceeds(setDoc(pr(ad),seed));
    await assertFails(getDoc(pr(nd)));
    await assertFails(getDoc(pr(bd)));
    await assertFails(updateDoc(pr(bd),{price_inr:2000,...pause()}));
    await assertFails(updateDoc(pr(ad),{...approve()}));
    await assertFails(updateDoc(pr(fakeMod.firestore()),approve()));
    await assertFails(updateDoc(pr(unverified.firestore()),approve()));
    await assertFails(setDoc(pu(ad),projection(seed)));
    await assertFails(updateDoc(pr(md),approve()));
    assert.equal((await assertSucceeds(getDoc(pu(nd)))).exists(),false);
    assert.equal((await assertSucceeds(q(nd,'ravy_public_listings'))).size,0);
    await assertFails(getDocs(collection(nd,'ravy_public_listings')));
    assert.equal((await assertSucceeds(q(ad,'ravy_listings',where('owner_id','==','vendor-a')))).size,1);
    await assertFails(q(ad,'ravy_listings'));

    // A private bucket only lets verified owners upload immutable image objects
    // in an existing listing they own.
    const ast=a.storage(), bst=b.storage(), mst=moderator.storage(), nst=anon.storage();
    await assertFails(uploadBytes(ref(bst,PHOTO),BYTES,META));
    await assertFails(uploadBytes(ref(ast,OTHER_PHOTO),BYTES,META));
    await assertFails(uploadBytes(ref(ast,PHOTO),BYTES,{contentType:'text/html'}));
    await assertSucceeds(uploadBytes(ref(ast,PHOTO),BYTES,META));
    await assertFails(uploadBytes(ref(ast,PHOTO),BYTES,META));
    await assertSucceeds(getMetadata(ref(ast,PHOTO)));
    await assertSucceeds(getMetadata(ref(mst,PHOTO)));
    await assertFails(getMetadata(ref(bst,PHOTO)));
    await assertFails(getMetadata(ref(nst,PHOTO)));
    await assertSucceeds(updateDoc(pr(ad),{photo_paths:[PHOTO_PATH],...pause()}));
    await assertFails(deleteObject(ref(ast,PHOTO)));
    await assertFails(uploadBytes(ref(ast,PHOTO),BYTES,META));

    // A moderated listing and its exact public projection must publish in one commit.
    let batch=writeBatch(md);
    batch.update(pr(md),approve()).set(pu(md),{...projection(seed),phone:'+919999999997'});
    await assertFails(batch.commit());
    batch=writeBatch(md);
    batch.update(pr(md),approve()).set(pu(md),{...projection(seed),photo_paths:[PHOTO_PATH]});
    await assertFails(batch.commit());
    batch=writeBatch(md);
    batch.update(pr(md),approve()).set(pu(md),{...projection(seed),price_inr:1});
    await assertFails(batch.commit());
    batch=writeBatch(md);
    batch.update(pr(md),approve()).set(pu(md),projection(seed));
    await assertSucceeds(batch.commit());
    const live=(await assertSucceeds(getDoc(pu(nd)))).data();
    for(const hidden of ['owner_id','email','phone','review_note','status','created_at']) assert.equal(live[hidden],undefined);
    assert.deepEqual(live.photo_paths,[]);
    assert.equal(live.price_inr,8000);
    assert.equal(live.amenities.length,30);
    await assertFails(getMetadata(ref(nst,PHOTO)));
    await assertFails(updateDoc(pr(ad),{price_inr:1000,...pause()}));
    batch=writeBatch(ad);
    batch.update(pr(ad),{price_inr:1000,...pause()}).delete(pu(ad));
    await assertSucceeds(batch.commit());
    assert.equal((await assertSucceeds(getDoc(pu(nd)))).exists(),false);
    await assertSucceeds(updateDoc(pr(ad),{photo_paths:[],...pause()}));
    await assertSucceeds(deleteObject(ref(ast,PHOTO)));

    // Even a moderator must not approve their own submission.
    const modSeed=listing('mod',ADMIN_LISTING);
    await assertSucceeds(setDoc(pr(md,ADMIN_LISTING),modSeed));
    batch=writeBatch(md);
    batch.update(pr(md,ADMIN_LISTING),approve()).set(pu(md,ADMIN_LISTING),projection(modSeed));
    await assertFails(batch.commit());
    await assertSucceeds(updateDoc(pr(md),decline()));

    const enquiry={id:ENQUIRY,listing_id:ID,owner_id:'vendor-a',message:'Is there a single room?',status:'new',
      created_at:serverTimestamp(),updated_at:serverTimestamp()};
    await assertFails(setDoc(en(nd),enquiry));
    await assertFails(setDoc(en(ad),enquiry));
    await env.withSecurityRulesDisabled(async (service)=>{
      await setDoc(en(service.firestore()),enquiry);
      await setDoc(lookup(service.firestore(),'ravy_enquiry_contacts',ENQUIRY),{contact:'private@example.test'});
    });
    await assertFails(getDoc(en(nd)));
    await assertFails(getDoc(en(bd)));
    await assertSucceeds(getDoc(en(ad)));
    await assertSucceeds(getDoc(en(md)));
    assert.equal((await assertSucceeds(q(ad,'ravy_enquiries',where('owner_id','==','vendor-a')))).size,1);
    await assertFails(updateDoc(en(ad),{owner_id:'vendor-b',status:'contacted',...ts()}));
    await assertFails(updateDoc(en(bd),{status:'contacted',...ts()}));
    await assertSucceeds(updateDoc(en(ad),{status:'contacted',...ts()}));
    await assertFails(getDoc(lookup(md,'ravy_enquiry_contacts',ENQUIRY)));
    await assertFails(getDoc(lookup(ad,'ravy_enquiry_contacts',ENQUIRY)));
    console.log('Firebase rules checks passed: verified users, owner/admin isolation, moderation, public projection, private photos, enquiry permissions.');
  } finally {
    await env.cleanup();
  }
}
run().catch((error)=>{console.error(error);process.exitCode=1;});
