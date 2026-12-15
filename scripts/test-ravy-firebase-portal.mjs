import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const src = await readFile(new URL('web/portal-client.js', root), 'utf8');
const html = (name) => readFile(new URL('web/' + name + '.html', root), 'utf8');
const ownerId = 'owner_abcdefg1234567';
const projectId = 'ravytest';
const config = {
  firebaseConfig: {
    projectId,
    apiKey: 'AIzaSyDMH8VODQJSOg69ngqPaKluoA3UYSNsQ1Y',
    appId: '1:973270127391:web:138b6c09c1e546fc19162a',
    authDomain: projectId + '.firebaseapp.com',
  },
  storageEnabled: false,
};

const apps = [];
const users = new Map();
const db = new Map();
const inbox = [];
const authByApp = new Map();
const sdkImports = [];
let seq = 1;
const ts = Symbol('server-time');
const nowClock = () => ({ toDate: () => new Date(Date.UTC(2026, 11, 15, 12, 0, seq++)) });

const put = (path, data) => {
  const copy = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === ts ? nowClock() : v]));
  db.set(path, copy);
};
const snap = (path) => ({
  id: path.split('/').at(-1),
  exists: () => db.has(path),
  data: () => db.get(path),
});

const sdk = {
  'firebase-app.js': {
    getApps: () => apps,
    initializeApp: (_config, name) => {
      const app = { name };
      apps.push(app);
      return app;
    },
  },
  'firebase-firestore-lite.js': {
    getFirestore: (app) => app,
    collection: (_fs, ...segments) => segments.join('/'),
    doc: (_fs, ...segments) => segments.join('/'),
    limit: (n) => ({ op: 'limit', n }),
    where: (field, op, val) => ({ op: 'where', field, cond: op, val }),
    query: (path, ...opts) => ({ path, opts }),
    serverTimestamp: () => ts,
    getDoc: async (path) => snap(path),
    setDoc: async (path, data) => put(path, data),
    updateDoc: async (path, data) => {
      const existing = db.get(path) || {};
      const copy = { ...existing };
      for (const [k, v] of Object.entries(data)) copy[k] = v === ts ? nowClock() : v;
      db.set(path, copy);
    },
    deleteDoc: async (path) => {
      db.delete(path);
    },
    getDocs: async ({ path, opts }) => {
      let keys = [...db.keys()].filter((k) => k.startsWith(path + '/') && k.slice(path.length + 1).indexOf('/') === -1);
      for (const op of opts) {
        if (op.op === 'where' && op.cond === '==') {
          keys = keys.filter((k) => db.get(k)?.[op.field] === op.val);
        }
        if (op.op === 'limit') keys = keys.slice(0, op.n);
      }
      return { docs: keys.map(snap), size: keys.length };
    },
  },
  'firebase-auth.js': {
    indexedDBLocalPersistence: {},
    browserLocalPersistence: {},
    inMemoryPersistence: {},
    browserPopupRedirectResolver: {},
    GoogleAuthProvider: class {
      setCustomParameters() {}
    },
    initializeAuth: (app) => {
      const auth = { currentUser: null, authStateReady: async () => {}, listeners: [] };
      authByApp.set(app.name, auth);
      return auth;
    },
    createUserWithEmailAndPassword: async (auth, email, password) => {
      if (users.has(email)) throw Object.assign(new Error('exists'), { code: 'auth/email-already-in-use' });
      const user = { uid: ownerId, email, password, emailVerified: false, reload: async () => {} };
      users.set(email, user);
      auth.currentUser = user;
      return { user };
    },
    sendEmailVerification: async (user, o) => inbox.push({ mode: 'verify', email: user.email, continue: o?.url }),
    sendPasswordResetEmail: async (_auth, email, o) => inbox.push({ mode: 'reset', email, continue: o?.url }),
    signInWithEmailAndPassword: async (auth, email, password) => {
      const user = users.get(email);
      if (!user || user.password !== password) {
        throw Object.assign(new Error('invalid'), { code: 'auth/invalid-credential' });
      }
      auth.currentUser = user;
      return { user };
    },
    signInWithPopup: async (auth) => {
      const user = { uid: 'google_uid_123', email: 'google@example.test', emailVerified: true };
      auth.currentUser = user;
      return { user };
    },
    signOut: async (auth) => {
      auth.currentUser = null;
      auth.listeners.forEach((fn) => fn(null));
    },
    onAuthStateChanged: (auth, fn) => {
      auth.listeners.push(fn);
      fn(auth.currentUser);
      return () => {};
    },
    getIdTokenResult: async (user) => ({
      claims: { email_verified: user.emailVerified, ravyAdmin: user.isAdmin === true },
    }),
  },
  'firebase-analytics.js': {
    isSupported: async () => false,
    getAnalytics: () => ({}),
  },
};

let uuidSeq = 1;
const context = vm.createContext({
  fetch: async (path) => {
    assert.equal(path, '/api/ravy-owner/config');
    return { ok: true, json: async () => config };
  },
  AbortSignal,
  URL,
  Map,
  console,
  crypto: { randomUUID: () => `12345678-1234-4abc-abcd-12345678900${uuidSeq++}` },
});

const linked = new Map();
const load = async (spec) => {
  const parsed = new URL(spec);
  assert.equal(parsed.origin, 'https://www.gstatic.com');
  assert.match(parsed.pathname, /^\/firebasejs\/13\.5\.0\//);
  const file = parsed.pathname.split('/').at(-1);
  sdkImports.push(file);
  if (!linked.has(file)) {
    const values = sdk[file];
    assert.ok(values, file);
    const mod = new vm.SyntheticModule(
      Object.keys(values),
      function () {
        Object.entries(values).forEach(([key, value]) => this.setExport(key, value));
      },
      { context }
    );
    await mod.link(() => {
      throw new Error('Unexpected nested module');
    });
    await mod.evaluate();
    linked.set(file, mod);
  }
  return linked.get(file);
};

const module = new vm.SourceTextModule(src, { context, importModuleDynamically: load });
await module.link(() => {
  throw new Error('Expected lazy Firebase import');
});
await module.evaluate();

const { client } = module.namespace;
const owner = await client();
const student = await client({ role: 'student' });
assert.equal(owner.authOnly, false);
assert.equal(student.authOnly, false);
assert.equal(owner.storageEnabled, false);
assert.ok(authByApp.has('ravy-owner') && authByApp.has('ravy-student'));

const email = 'owner@example.test';
const password = 'example-not-real-5';
const signupRes = await owner.signup(email, password);
assert.equal(signupRes.email, email);
assert.equal(await owner.getUser(), null);
assert.equal(inbox[0].mode, 'verify');

await assert.rejects(owner.signup(email, password), { code: 'auth/email-already-in-use' });
await assert.rejects(owner.signin(email, password), { code: 'auth/email-unverified' });
assert.equal(await owner.getUser(), null);

users.get(email).emailVerified = true;
await assert.rejects(owner.signin(email, 'wrong-password'), { code: 'auth/invalid-credential' });
assert.equal((await owner.signin(email, password)).id, ownerId);

const userDoc = await owner.ensureUserDoc();
assert.equal(userDoc.email, email);
assert.equal(userDoc.plan, 'free');

const folder = await owner.createFolder({ name: 'Contracts' });
const file = await owner.createFile({ name: 'Lease.pdf', folderId: folder.id, size: '2.4 MB' });
const note = await owner.createNote({ title: 'Checklist', content: 'Verify IDs' });
const member = await owner.createMember({ name: 'Aarav Patel', role: 'Manager' });
assert.equal(file.folderId, folder.id);

const ws = await owner.listWorkspace();
assert.equal(ws.folders.length, 1);
assert.equal(ws.files.length, 1);
assert.equal(ws.notes.length, 1);
assert.equal(ws.teamMembers.length, 1);
assert.ok(db.has(`users/${ownerId}/folders/${folder.id}`));
assert.ok(db.has(`users/${ownerId}/files/${file.id}`));
assert.ok(db.has(`users/${ownerId}/notes/${note.id}`));
assert.ok(db.has(`users/${ownerId}/teamMembers/${member.id}`));

await owner.signout();
assert.equal(await owner.getUser(), null);

const googleUser = await student.signinWithGoogle();
assert.equal(googleUser.email, 'google@example.test');
assert.equal((await student.getUser()).email, 'google@example.test');
assert.equal(await owner.getUser(), null);

const studentProfile = await student.ensureStudentProfile({
  fullName: 'Ananya Sharma',
  city: 'pune',
  college: 'Symbiosis Centre for Management Studies',
  course: 'BBA',
  academicYear: '2nd Year',
});
assert.equal(studentProfile.role, 'student');
assert.equal(studentProfile.city, 'pune');

const updatedProfile = await student.saveStudentProfile({ academicYear: '3rd Year' });
assert.equal(updatedProfile.academicYear, '3rd Year');

await student.saveStudentItem({
  itemId: 'smart-living-pg-viman-nagar',
  itemType: 'listing',
  title: 'Smart Living PG',
  kind: 'PG',
  group: 'housing',
  city: 'pune',
  area: 'Viman Nagar',
  price: 15000,
});
assert.equal((await student.listSavedItems()).length, 1);
await student.recordRecentlyViewed({
  itemId: 'smart-living-pg-viman-nagar',
  itemType: 'listing',
  title: 'Smart Living PG',
});
assert.equal((await student.listRecentlyViewed()).length, 1);
assert.equal((await student.listNotifications()).length, 1);
await student.removeSavedItem('smart-living-pg-viman-nagar');
assert.equal((await student.listSavedItems()).length, 0);

// Owner application + Admin review workflow
await owner.signin(email, password);
const submittedApp = await owner.saveOwnerApplication({
  ownerName: 'Rajesh Kulkarni',
  phone: '+919820012345',
  businessName: 'Sunshine PG',
  category: 'housing',
  city: 'pune',
  locality: 'Viman Nagar',
  address: 'Plot 14, Viman Nagar, Pune',
  acceptedTerms: true,
}, true);
assert.equal(submittedApp.status, 'submitted');

const adminClient = await client({ role: 'admin' });
assert.ok(authByApp.has('ravy-admin'));
users.set('admin@example.test', {
  uid: 'admin_uid_001',
  email: 'admin@example.test',
  password,
  emailVerified: true,
  isAdmin: true,
  reload: async () => {},
});
await adminClient.signin('admin@example.test', password);
assert.equal(await adminClient.isAdmin(), true);
const appsPage = await adminClient.adminList('applications', { status: 'submitted' });
assert.equal(appsPage.rows.length, 1);
const reviewedApp = await adminClient.adminReviewOwnerApplication(ownerId, {
  status: 'approved',
  reviewNote: 'Verified documents and property details.',
  internalNotes: 'Checked ID',
});
assert.equal(reviewedApp.status, 'approved');
await owner.signout();
await adminClient.signout();

// Gmail-based admin access check via adminEmails/{email}
users.set('lead@gmail.com', {
  uid: 'gmail_admin_uid',
  email: 'lead@gmail.com',
  password,
  emailVerified: true,
  isAdmin: false,
  reload: async () => {},
});
put('adminEmails/lead@gmail.com', { active: true });
await adminClient.signin('lead@gmail.com', password);
assert.equal(await adminClient.isAdmin(), true);
await adminClient.signout();

const indexSrc = await readFile(new URL('web/index.html', root), 'utf8');
assert.doesNotMatch(indexSrc, /\/ravy-admin|\/admin\b/);
assert.doesNotMatch(await html('owners'), /\/ravy-admin|\/admin\b/);

await owner.reset(email);
assert.equal(inbox.at(-1).mode, 'reset');

const catalogue = await client({ publicOnly: true });
assert.equal((await catalogue.getPublicPage(null)).rows.length, 0);
assert.ok(!sdkImports.includes('firebase-storage.js'));

const ownersSrc = await readFile(new URL('web/owners.js', root), 'utf8');
assert.match(ownersSrc, /Email or password is incorrect/);
assert.match(ownersSrc, /User already exists\. Please sign in/);
assert.match(ownersSrc, /We have sent you a verification email to /);
assert.doesNotMatch(ownersSrc, /window\.(prompt|alert|confirm)|\bprompt\(/);

const authSrc = await readFile(new URL('web/auth.js', root), 'utf8');
assert.match(authSrc, /Email or password is incorrect/);
assert.match(authSrc, /User already exists\. Please sign in/);
assert.match(authSrc, /We have sent you a verification email to /);

for (const name of ['owners', 'admin', 'student']) {
  const markup = await html(name);
  const source = await readFile(new URL('web/' + name + '.js', root), 'utf8');
  const ids = new Set([...markup.matchAll(/\bid="([^"]+)"/g)].map((x) => x[1]));
  for (const match of source.matchAll(/\$\('([a-z-]+)'\)/g)) assert.ok(ids.has(match[1]), name + ': missing ' + match[1]);
  assert.doesNotMatch(source, /supabase|\.rpc\(/i);
  assert.doesNotMatch(markup, /style\s*=/i);
  for (const form of markup.matchAll(/<form\b[^>]*>/g)) assert.match(form[0], /method="(?:post|dialog)"/i);
}

console.log('Firebase Auth + Firestore smoke passed: verification gating, student profile/saved/recent/notifications CRUD, owner workspace CRUD, no browser prompts, CSP-safe markup.');
