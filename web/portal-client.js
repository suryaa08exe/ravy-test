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

const format = u => (u ? { id: u.uid, email: u.email, emailVerified: u.emailVerified } : null);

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

function loadCore() {
  if (!sdkRequest) {
    sdkRequest = Promise.all([
      import(SDK + 'firebase-app.js'),
      import(SDK + 'firebase-auth.js'),
    ]).catch(e => {
      sdkRequest = null;
      throw e;
    });
  }
  return sdkRequest;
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

  const [config, [appAPI, a]] = await Promise.all([portalConfig(), loadCore()]);
  const name = 'ravy-' + mode;
  const app = appAPI.getApps().find(existing => existing.name === name)
    ?? appAPI.initializeApp(config.firebaseConfig, name);

  initAnalytics(app);

  const auth = a.initializeAuth(app, {
    persistence: [a.indexedDBLocalPersistence, a.browserLocalPersistence, a.inMemoryPersistence],
    popupRedirectResolver: a.browserPopupRedirectResolver,
  });

  const badAuth = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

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
