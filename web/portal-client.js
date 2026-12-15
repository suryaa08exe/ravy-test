let configRequest, sdkRequest;
const clients = new Map();
const SDK = 'https://www.gstatic.com/firebasejs/13.5.0/';
export const PORTAL_UNAVAILABLE = 'Owner registration is not available yet. Please try again later.';

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDMH8VODQJSOg69ngqPaKluoA3UYSNsQ1Y',
  authDomain: 'ravytest.firebaseapp.com',
  projectId: 'ravytest',
  storageBucket: 'ravytest.firebasestorage.app',
  messagingSenderId: '973270127391',
  appId: '1:973270127391:web:138b6c09c1e546fc19162a',
  measurementId: 'G-8FGVTYNF3C',
};

const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

const format = u => (u ? {
  id: u.uid,
  email: u.email,
  displayName: u.displayName || '',
  emailVerified: u.emailVerified,
} : null);

const iso = ts => (ts?.toDate ? ts.toDate().toISOString() : (typeof ts === 'string' ? ts : null));

function docRow(snapshot) {
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  return {
    ...data,
    id: snapshot.id,
    createdAt: iso(data.createdAt),
  };
}

const sortCreatedDesc = (a, b) =>
  String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')) || a.id.localeCompare(b.id);

function validConfig(c) {
  if (!c || typeof c !== 'object') return false;
  return /^AIza[A-Za-z0-9_-]{20,80}$/.test(c.apiKey || '')
    && /^[a-z][a-z0-9-]{4,62}$/.test(c.projectId || '')
    && typeof c.authDomain === 'string'
    && c.authDomain === c.projectId + '.firebaseapp.com'
    && /^1:[0-9]+:web:[a-f0-9]+$/i.test(c.appId || '');
}

async function portalConfig() {
  if (!configRequest) {
    configRequest = fetch('/api/ravy-owner/config', { cache: 'no-store', signal: AbortSignal.timeout(6000) })
      .then(async response => {
        if (!response.ok) return { firebaseConfig: DEFAULT_FIREBASE_CONFIG, storageEnabled: false };
        const payload = await response.json();
        const c = payload?.firebaseConfig;
        if (!validConfig(c)) return { firebaseConfig: DEFAULT_FIREBASE_CONFIG, storageEnabled: false };
        const firebaseConfig = c.projectId === DEFAULT_FIREBASE_CONFIG.projectId
          ? { ...DEFAULT_FIREBASE_CONFIG, ...c }
          : {
              apiKey: c.apiKey,
              authDomain: c.authDomain,
              projectId: c.projectId,
              appId: c.appId,
            };
        return { firebaseConfig, storageEnabled: false };
      })
      .catch(() => ({ firebaseConfig: DEFAULT_FIREBASE_CONFIG, storageEnabled: false }));
  }
  return configRequest;
}

function loadCore(includeFirestore) {
  const key = includeFirestore ? 'full' : 'auth';
  if (!sdkRequest) sdkRequest = new Map();
  if (!sdkRequest.has(key)) {
    const imports = [
      import(SDK + 'firebase-app.js'),
      import(SDK + 'firebase-auth.js'),
    ];
    if (includeFirestore) imports.push(import(SDK + 'firebase-firestore-lite.js'));
    sdkRequest.set(
      key,
      Promise.all(imports).catch(e => {
        sdkRequest.delete(key);
        throw e;
      })
    );
  }
  return sdkRequest.get(key);
}

function initAnalytics(app) {
  import(SDK + 'firebase-analytics.js')
    .then(async analyticsAPI => {
      if (await analyticsAPI.isSupported()) {
        analyticsAPI.getAnalytics(app);
      }
    })
    .catch(() => {});
}

export function client({ publicOnly = false, role = 'owner' } = {}) {
  const mode = publicOnly ? 'public' : role === 'student' ? 'student' : 'owner';
  if (!clients.has(mode)) {
    clients.set(mode, createClient(mode).catch(e => {
      clients.delete(mode);
      throw e;
    }));
  }
  return clients.get(mode);
}

async function createClient(mode) {
  if (mode === 'public') {
    return {
      authOnly: true,
      getPublicPage: async () => ({ rows: [], cursor: null }),
    };
  }

  const useFirestore = mode === 'owner';
  const [config, modules] = await Promise.all([portalConfig(), loadCore(useFirestore)]);
  const [appAPI, a, f] = modules;
  const name = 'ravy-' + mode;
  const app = appAPI.getApps().find(existing => existing.name === name)
    ?? appAPI.initializeApp(config.firebaseConfig, name);

  initAnalytics(app);

  const auth = a.initializeAuth(app, {
    persistence: [a.indexedDBLocalPersistence, a.browserLocalPersistence, a.inMemoryPersistence],
    popupRedirectResolver: a.browserPopupRedirectResolver,
  });

  const badAuth = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

  const requiredUser = () => {
    if (!auth.currentUser?.emailVerified) throw badAuth('auth/email-unverified');
    return auth.currentUser;
  };

  const getUser = async () => {
    await auth.authStateReady();
    return auth.currentUser?.emailVerified ? format(auth.currentUser) : null;
  };

  const isAdmin = async () => {
    const u = await getUser();
    if (!u) return false;
    const { claims } = await a.getIdTokenResult(auth.currentUser);
    return claims.ravyAdmin === true && claims.email_verified === true;
  };

  const signup = async (email, password) => {
    const { user } = await a.createUserWithEmailAndPassword(auth, email, password);
    try {
      await a.sendEmailVerification(user);
    } finally {
      await a.signOut(auth);
    }
    return { email: user.email || email };
  };

  const signin = async (email, password) => {
    const { user } = await a.signInWithEmailAndPassword(auth, email, password);
    if (typeof user.reload === 'function') {
      await user.reload().catch(() => {});
    }
    if (!user.emailVerified) {
      try {
        await a.sendEmailVerification(user);
      } catch {}
      await a.signOut(auth);
      throw badAuth('auth/email-unverified', { email: user.email || email });
    }
    return format(user);
  };

  const signinWithGoogle = async () => {
    const provider = new a.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const { user } = await a.signInWithPopup(auth, provider);
    if (!user.emailVerified) {
      try {
        await a.sendEmailVerification(user);
      } catch {}
      await a.signOut(auth);
      throw badAuth('auth/email-unverified', { email: user.email || '' });
    }
    return format(user);
  };

  const reset = async (email) => {
    try {
      await a.sendPasswordResetEmail(auth, email);
    } catch (error) {
      if (error?.code !== 'auth/user-not-found') throw error;
    }
  };

  const onSignedOut = handler => {
    let seenUser = Boolean(auth.currentUser?.emailVerified);
    return a.onAuthStateChanged(auth, u => {
      if (u?.emailVerified) {
        seenUser = true;
        return;
      }
      if (seenUser && !u) {
        seenUser = false;
        handler();
      }
    });
  };

  if (!useFirestore) {
    return {
      authOnly: true,
      storageEnabled: false,
      getUser,
      isAdmin,
      signup,
      signin,
      signinWithGoogle,
      reset,
      signout: () => a.signOut(auth),
      onSignedOut,
    };
  }

  const firestore = f.getFirestore(app);

  const handleFirestoreError = (error, operationType, path) => {
    const current = auth.currentUser;
    const errInfo = {
      error: error instanceof Error ? error.message : String(error),
      authInfo: {
        userId: current?.uid ?? null,
        email: current?.email ?? null,
        emailVerified: current?.emailVerified ?? null,
        isAnonymous: current?.isAnonymous ?? null,
        tenantId: current?.tenantId ?? null,
        providerInfo: current?.providerData?.map(provider => ({
          providerId: provider.providerId ?? null,
          email: provider.email ?? null,
        })) || [],
      },
      operationType,
      path,
    };
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    const wrapped = new Error(JSON.stringify(errInfo));
    wrapped.code = error?.code;
    throw wrapped;
  };

  const userRef = uid => f.doc(firestore, 'users', uid);
  const userCollection = (uid, sub) => f.collection(firestore, 'users', uid, sub);
  const userDoc = (uid, sub, id) => f.doc(firestore, 'users', uid, sub, id);

  const ensureUserDoc = async () => {
    const u = requiredUser();
    const path = `users/${u.uid}`;
    try {
      const ref = userRef(u.uid);
      const snap = await f.getDoc(ref);
      if (snap.exists()) return docRow(snap);
      const displayName = (u.displayName || (u.email ? u.email.split('@')[0] : 'Workspace User')).slice(0, 100);
      await f.setDoc(ref, {
        displayName,
        email: u.email || '',
        plan: 'free',
        createdAt: f.serverTimestamp(),
      });
      const created = await f.getDoc(ref);
      return docRow(created) || {
        id: u.uid,
        displayName,
        email: u.email || '',
        plan: 'free',
        createdAt: new Date().toISOString(),
      };
    } catch (error) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        console.error('Please check your Firebase configuration.');
      }
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const listSubcollection = async (uid, sub) => {
    const path = `users/${uid}/${sub}`;
    try {
      const snap = await f.getDocs(f.query(userCollection(uid, sub), f.limit(200)));
      return snap.docs.map(docRow).sort(sortCreatedDesc);
    } catch (error) {
      return handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  const listWorkspace = async () => {
    const u = requiredUser();
    const [folders, files, notes, teamMembers] = await Promise.all([
      listSubcollection(u.uid, 'folders'),
      listSubcollection(u.uid, 'files'),
      listSubcollection(u.uid, 'notes'),
      listSubcollection(u.uid, 'teamMembers'),
    ]);
    return { folders, files, notes, teamMembers };
  };

  const createFolder = async ({ name }) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const path = `users/${u.uid}/folders/${id}`;
    try {
      const ref = userDoc(u.uid, 'folders', id);
      await f.setDoc(ref, {
        name,
        createdAt: f.serverTimestamp(),
      });
      const snap = await f.getDoc(ref);
      return docRow(snap) || { id, name, createdAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const createFile = async ({ name, folderId, size }) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const path = `users/${u.uid}/files/${id}`;
    try {
      const ref = userDoc(u.uid, 'files', id);
      const payload = {
        name,
        size,
        createdAt: f.serverTimestamp(),
      };
      if (folderId) payload.folderId = folderId;
      await f.setDoc(ref, payload);
      const snap = await f.getDoc(ref);
      return docRow(snap) || { id, name, size, ...(folderId ? { folderId } : {}), createdAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const createNote = async ({ title, content }) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const path = `users/${u.uid}/notes/${id}`;
    try {
      const ref = userDoc(u.uid, 'notes', id);
      const payload = {
        title,
        createdAt: f.serverTimestamp(),
      };
      if (content) payload.content = content;
      await f.setDoc(ref, payload);
      const snap = await f.getDoc(ref);
      return docRow(snap) || { id, title, ...(content ? { content } : {}), createdAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const createMember = async ({ name, role }) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const path = `users/${u.uid}/teamMembers/${id}`;
    try {
      const ref = userDoc(u.uid, 'teamMembers', id);
      const payload = {
        name,
        createdAt: f.serverTimestamp(),
      };
      if (role) payload.role = role;
      await f.setDoc(ref, payload);
      const snap = await f.getDoc(ref);
      return docRow(snap) || { id, name, ...(role ? { role } : {}), createdAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  return {
    authOnly: false,
    storageEnabled: false,
    getUser,
    isAdmin,
    signup,
    signin,
    signinWithGoogle,
    reset,
    signout: () => a.signOut(auth),
    onSignedOut,
    ensureUserDoc,
    listWorkspace,
    createFolder,
    createFile,
    createNote,
    createMember,
  };
}
