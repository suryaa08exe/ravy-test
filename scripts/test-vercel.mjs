import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {handle} from '../api/ravy.mjs';
const u='https://test.vercel.app';
const get=(path, env={}, method='GET')=>handle(new Request(u+path,{method}),env);
const env={RAVY_OWNER_PORTAL_ENABLED:'test',FIREBASE_PUBLIC_API_KEY:'AIza'+ 'x'.repeat(36),
 FIREBASE_PUBLIC_PROJECT_ID:'ravy-check',FIREBASE_PUBLIC_AUTH_DOMAIN:'ravy-check.firebaseapp.com',
 FIREBASE_PUBLIC_APP_ID:'1:123:web:abc',TEST_SECRET:'not-for-browser'};
const active={...env,RAVY_OWNER_PORTAL_ENABLED:'true'};
assert.equal((await get('/api/ravy-owner/config')).status,503);
assert.equal((await get('/api/ravy-owner/config',{...env,FIREBASE_PUBLIC_AUTH_DOMAIN:'untrusted.example.com'})).status,503);
assert.equal((await get('/api/maps/config')).status,503);
const mapsEnv={...active,VITE_GOOGLE_MAPS_API_KEY:'AIza'+'M'.repeat(35)};
const mapsCfgRes=await get('/api/maps/config',mapsEnv);
assert.equal(mapsCfgRes.status,200);
const mapsCfg=await mapsCfgRes.json();
assert.equal(mapsCfg.configured,true);assert.equal(mapsCfg.mapId,'DEMO_MAP_ID');
assert.doesNotMatch(JSON.stringify(mapsCfg),/not-for-browser/);
const config=await (await get('/api/ravy?route=config',env)).json();
assert.equal(config.firebaseConfig.projectId,'ravy-check');assert.equal(config.storageEnabled,false);
assert.doesNotMatch(JSON.stringify(config),/not-for-browser/);
assert.doesNotMatch(await(await get('/',env)).text(),/docs\.google\.com\/forms/);
const home=await(await get('/?city=pune',active)).text();
assert.match(home,/Pune <span>·<\/span> Bengaluru/);
assert.match(home,/href="\/list-your-business"/);assert.match(home,/href="\/colleges"/);assert.match(home,/href="\/explore"/);assert.match(home,/Explore Around You/);assert.doesNotMatch(home,/docs\.google\.com\/forms|id="college-results"/);
const collegesRes=await get('/colleges',active);
assert.equal(collegesRes.status,200);
assert.match(await collegesRes.text(),/id="college-results"/);
assert.match(home,/Everything a student needs,<br><em>around their college\.<\/em>/);
const listingRes=await get('/listing?id=smart-living-pg',active);
assert.equal(listingRes.status,200);
assert.match(listingRes.headers.get('content-security-policy'),/fonts\.googleapis\.com/);
assert.match(await listingRes.text(),/id="booking-form"/);
assert.equal((await get('/listing',active,'POST')).status,405);
const exploreRes=await get('/explore',mapsEnv);
assert.equal(exploreRes.status,200);
const exploreCsp=exploreRes.headers.get('content-security-policy')||'';
assert.match(exploreCsp,/maps\.googleapis\.com/);
assert.match(exploreCsp,/places\.googleapis\.com/);
assert.match(exploreCsp,/routes\.googleapis\.com/);
assert.match(await exploreRes.text(),/id="exp-map"/);
assert.equal((await get('/explore',mapsEnv,'POST')).status,405);
for(const path of [
 '/list-your-business','/owner-dashboard','/owner','/ravy-admin','/admin',
 '/student','/student/profile','/student/saved','/student/saved-places','/student/bookings',
 '/student/enquiries','/student/recently-viewed','/student/events',
 '/student/notifications','/student/settings'
]){
 const p=await get(path,active);
 assert.equal(p.status,200,path);assert.match(p.headers.get('content-security-policy'),/identitytoolkit\.googleapis\.com/);
 assert.equal(p.headers.get('x-robots-tag'),'noindex, nofollow');
 assert.equal((await get(path,active,'POST')).status,405);
}
const support=await(await get('/api/support/status')).json();
assert.equal(support.callbacks,false);assert.match(support.callbackHelpURL,/^https:\/\/ravy-kharghar-field-guide\./);
assert.equal((await get('/support-inbox')).status,302);
const chat=await handle(new Request(u+'/api/ravy?route=supportChat',{method:'POST',headers:{'Origin':u,'Content-Type':'application/json'},body:'{"question":"Where can I list my business?","city":"pune"}'}),active);
assert.equal(chat.status,200);assert.match((await chat.json()).text,/create an owner account/);
const assets=await readdir('public-build');
assert.ok(assets.includes('app.js')&&assets.includes('explore.js')&&assets.includes('explore-core.js')&&assets.includes('maps-loader.js')&&assets.includes('explore-preview.js')&&assets.includes('colleges-page.js')&&assets.includes('student.js')&&assets.includes('listing.js')&&assets.includes('icons.js')&&assets.includes('hero-campus.jpg')&&assets.includes('colleges.js')&&assets.includes('bengaluru-colleges.js'));assert.ok(!assets.some(p=>p.endsWith('.html')||p.includes('supabase-sdk')));
const data=await readFile('public-build/data.js','utf8');
assert.match(data,/Smart Living PG/);assert.match(data,/Horizon Student Hostel/);assert.match(data,/Crestline Campus Hostel/);assert.doesNotMatch(data,/(?<!\d)[6-9]\d{9}(?!\d)/);
const appSrc=await readFile('public-build/app.js','utf8');
assert.doesNotMatch(appSrc,/wa\.me|tel:|Call owner|WhatsApp owner/);
console.log('Vercel adapter passed: site routes, listing detail, student portal routes, rollout gate, public config, privacy headers, legacy support handoff and masked vendor contacts.');
