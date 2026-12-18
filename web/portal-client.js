let configRequest, sdkRequest, storageSdkRequest;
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

const VALID_CITIES = new Set(['navi-mumbai', 'mumbai', 'pune', 'bengaluru', 'delhi']);
const VALID_CATEGORIES = new Set(['housing', 'food', 'student-services', 'other']);
const PENDING_PROFILE_KEY = 'ravy.pendingStudentProfile.v1';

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
    updatedAt: iso(data.updatedAt),
    created_at: iso(data.created_at),
    updated_at: iso(data.updated_at),
    reviewedAt: iso(data.reviewedAt),
    savedAt: iso(data.savedAt),
    viewedAt: iso(data.viewedAt),
  };
}

const sortByTimeDesc = (field, fallback = 'createdAt') => (a, b) =>
  String(b[field] ?? b[fallback] ?? '').localeCompare(String(a[field] ?? a[fallback] ?? '')) || a.id.localeCompare(b.id);

function sanitizeStr(value, max = 160) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function normalizeCity(value) {
  const c = sanitizeStr(value, 40);
  return VALID_CITIES.has(c) ? c : 'navi-mumbai';
}

function normalizeCategory(value) {
  const c = sanitizeStr(value, 40);
  return VALID_CATEGORIES.has(c) ? c : 'housing';
}

function normalizePreferences(pref) {
  return {
    emailUpdates: pref?.emailUpdates !== false,
    bookingUpdates: pref?.bookingUpdates !== false,
    eventAlerts: pref?.eventAlerts !== false,
  };
}

function savePendingStudentProfile(email, data) {
  if (!email || !data || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PENDING_PROFILE_KEY, JSON.stringify({
      email: email.trim().toLowerCase(),
      fullName: sanitizeStr(data.fullName, 100),
      phone: sanitizeStr(data.phone, 20),
      college: sanitizeStr(data.college, 160),
      collegeId: sanitizeStr(data.collegeId, 80),
      course: sanitizeStr(data.course, 100),
      academicYear: sanitizeStr(data.academicYear, 40),
      city: normalizeCity(data.city),
    }));
  } catch {}
}

function takePendingStudentProfile(email) {
  if (!email || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PENDING_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.email !== email.trim().toLowerCase()) return null;
    localStorage.removeItem(PENDING_PROFILE_KEY);
    return parsed;
  } catch {
    return null;
  }
}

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
        if (!response.ok) return { firebaseConfig: DEFAULT_FIREBASE_CONFIG, storageEnabled: true };
        const payload = await response.json();
        const c = payload?.firebaseConfig;
        if (!validConfig(c)) return { firebaseConfig: DEFAULT_FIREBASE_CONFIG, storageEnabled: true };
        const firebaseConfig = c.projectId === DEFAULT_FIREBASE_CONFIG.projectId
          ? { ...DEFAULT_FIREBASE_CONFIG, ...c }
          : {
              apiKey: c.apiKey,
              authDomain: c.authDomain,
              projectId: c.projectId,
              appId: c.appId,
              ...(c.storageBucket ? { storageBucket: c.storageBucket } : {}),
            };
        return {
          firebaseConfig,
          storageEnabled: Boolean(payload?.storageEnabled),
        };
      })
      .catch(() => ({ firebaseConfig: DEFAULT_FIREBASE_CONFIG, storageEnabled: true }));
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

function loadStorageSdk() {
  if (!storageSdkRequest) {
    storageSdkRequest = import(SDK + 'firebase-storage.js').catch(err => {
      storageSdkRequest = null;
      throw err;
    });
  }
  return storageSdkRequest;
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
  const mode = publicOnly
    ? 'public'
    : role === 'student'
      ? 'student'
      : role === 'admin'
        ? 'admin'
        : 'owner';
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

  const useFirestore = true;
  const [config, modules] = await Promise.all([portalConfig(), loadCore(useFirestore)]);
  const [appAPI, a, f] = modules;
  const name = 'ravy-' + mode;
  const app = appAPI.getApps().find(existing => existing.name === name)
    ?? appAPI.initializeApp(config.firebaseConfig, name);

  initAnalytics(app);

  let auth;
  try {
    auth = a.initializeAuth(app, {
      persistence: [a.indexedDBLocalPersistence, a.browserLocalPersistence, a.inMemoryPersistence],
      popupRedirectResolver: a.browserPopupRedirectResolver,
    });
  } catch {
    auth = typeof a.getAuth === 'function' ? a.getAuth(app) : a.initializeAuth(app);
  }

  const firestore = f.getFirestore(app);
  const badAuth = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

  const requiredUser = () => {
    if (!auth.currentUser?.emailVerified) throw badAuth('auth/email-unverified');
    return auth.currentUser;
  };

  const getUser = async () => {
    await auth.authStateReady();
    if (!auth.currentUser && typeof a.getRedirectResult === 'function') {
      await a.getRedirectResult(auth).catch(() => null);
    }
    return auth.currentUser?.emailVerified ? format(auth.currentUser) : null;
  };

  const isAdmin = async (forceRefresh = false) => {
    const u = await getUser();
    if (!u) return false;
    try {
      const { claims } = await a.getIdTokenResult(auth.currentUser, forceRefresh);
      if (claims?.ravyAdmin === true && claims?.email_verified === true) return true;
    } catch {}
    try {
      const snap = await f.getDoc(f.doc(firestore, 'admins', u.id));
      if (snap.exists() && snap.data()?.active === true) return true;
    } catch {}
    if (u.email) {
      try {
        const emailSnap = await f.getDoc(f.doc(firestore, 'adminEmails', u.email.trim().toLowerCase()));
        if (emailSnap.exists() && emailSnap.data()?.active === true) return true;
      } catch {}
    }
    return false;
  };

  const signup = async (email, password, profileData = null) => {
    const { user } = await a.createUserWithEmailAndPassword(auth, email, password);
    if (mode === 'student' && profileData) {
      savePendingStudentProfile(user.email || email, profileData);
    }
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

  let googleSignInPromise = null;
  const signinWithGoogle = async () => {
    if (googleSignInPromise) return googleSignInPromise;
    googleSignInPromise = (async () => {
      const provider = new a.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        const resolver = a.browserPopupRedirectResolver;
        const result = resolver
          ? await a.signInWithPopup(auth, provider, resolver)
          : await a.signInWithPopup(auth, provider);
        const user = result.user;
        if (!user.emailVerified) {
          try {
            await a.sendEmailVerification(user);
          } catch {}
          await a.signOut(auth);
          throw badAuth('auth/email-unverified', { email: user.email || '' });
        }
        return format(user);
      } catch (error) {
        if (error && typeof error === 'object' && typeof window !== 'undefined') {
          try {
            error.inIframe = window.self !== window.top;
          } catch {
            error.inIframe = true;
          }
        }
        throw error;
      } finally {
        googleSignInPromise = null;
      }
    })();
    return googleSignInPromise;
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

  // --- Workspace methods (preserved for backward compatibility / smoke tests) ---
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
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const listSubcollection = async (uid, sub, sortField = 'createdAt', max = 200) => {
    const path = `users/${uid}/${sub}`;
    try {
      const snap = await f.getDocs(f.query(userCollection(uid, sub), f.limit(max)));
      return snap.docs.map(docRow).sort(sortByTimeDesc(sortField));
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

  const createFolder = async ({ name: folderName }) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const path = `users/${u.uid}/folders/${id}`;
    try {
      const ref = userDoc(u.uid, 'folders', id);
      await f.setDoc(ref, { name: folderName, createdAt: f.serverTimestamp() });
      const snap = await f.getDoc(ref);
      return docRow(snap) || { id, name: folderName, createdAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const createFile = async ({ name: fileName, folderId, size }) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const path = `users/${u.uid}/files/${id}`;
    try {
      const ref = userDoc(u.uid, 'files', id);
      const payload = { name: fileName, size, createdAt: f.serverTimestamp() };
      if (folderId) payload.folderId = folderId;
      await f.setDoc(ref, payload);
      const snap = await f.getDoc(ref);
      return docRow(snap) || { id, name: fileName, size, ...(folderId ? { folderId } : {}), createdAt: new Date().toISOString() };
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
      const payload = { title, createdAt: f.serverTimestamp() };
      if (content) payload.content = content;
      await f.setDoc(ref, payload);
      const snap = await f.getDoc(ref);
      return docRow(snap) || { id, title, ...(content ? { content } : {}), createdAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const createMember = async ({ name: memberName, role: memberRole }) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const path = `users/${u.uid}/teamMembers/${id}`;
    try {
      const ref = userDoc(u.uid, 'teamMembers', id);
      const payload = { name: memberName, createdAt: f.serverTimestamp() };
      if (memberRole) payload.role = memberRole;
      await f.setDoc(ref, payload);
      const snap = await f.getDoc(ref);
      return docRow(snap) || { id, name: memberName, ...(memberRole ? { role: memberRole } : {}), createdAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  // --- Student methods ---
  const buildStudentPayload = (u, input = {}, existing = null) => {
    const fullName = sanitizeStr(input.fullName ?? existing?.fullName ?? u.displayName ?? (u.email ? u.email.split('@')[0] : 'Student'), 100) || 'Student';
    return {
      role: 'student',
      fullName,
      displayName: fullName,
      email: u.email || existing?.email || '',
      phone: sanitizeStr(input.phone ?? existing?.phone ?? '', 20),
      college: sanitizeStr(input.college ?? existing?.college ?? '', 160),
      collegeId: sanitizeStr(input.collegeId ?? existing?.collegeId ?? '', 80),
      course: sanitizeStr(input.course ?? existing?.course ?? '', 100),
      academicYear: sanitizeStr(input.academicYear ?? existing?.academicYear ?? '', 40),
      city: normalizeCity(input.city ?? existing?.city ?? 'navi-mumbai'),
      photoPath: sanitizeStr(input.photoPath ?? existing?.photoPath ?? '', 256),
      preferences: normalizePreferences(input.preferences ?? existing?.preferences),
    };
  };

  const ensureStudentProfile = async (overrides = null) => {
    const u = requiredUser();
    const path = `users/${u.uid}`;
    const pending = takePendingStudentProfile(u.email || '');
    const mergedInput = { ...(pending || {}), ...(overrides || {}) };
    try {
      const ref = userRef(u.uid);
      const snap = await f.getDoc(ref);
      if (snap.exists()) {
        const current = docRow(snap);
        if (pending && current.role === 'student') {
          const updatedPayload = buildStudentPayload(u, pending, current);
          await f.updateDoc(ref, { ...updatedPayload, updatedAt: f.serverTimestamp() });
          const refreshed = await f.getDoc(ref);
          return docRow(refreshed) || { ...current, ...updatedPayload };
        }
        return current;
      }
      const initial = buildStudentPayload(u, mergedInput, null);
      await f.setDoc(ref, { ...initial, createdAt: f.serverTimestamp(), updatedAt: f.serverTimestamp() });
      try {
        await f.setDoc(userDoc(u.uid, 'notifications', 'welcome'), {
          title: 'Welcome to RAVY Student Portal',
          body: 'Your student profile is active. Save hostels, PGs, mess plans, and events across devices.',
          type: 'system',
          link: '/student/profile',
          read: false,
          createdAt: f.serverTimestamp(),
        });
      } catch {}
      const created = await f.getDoc(ref);
      return docRow(created) || { id: u.uid, ...initial, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const saveStudentProfile = async (patch) => {
    const u = requiredUser();
    const path = `users/${u.uid}`;
    try {
      const ref = userRef(u.uid);
      const snap = await f.getDoc(ref);
      const existing = snap.exists() ? snap.data() : null;
      const payload = buildStudentPayload(u, patch, existing);
      if (snap.exists() && existing?.role === 'student') {
        await f.updateDoc(ref, { ...payload, updatedAt: f.serverTimestamp() });
      } else {
        await f.setDoc(ref, { ...payload, createdAt: f.serverTimestamp(), updatedAt: f.serverTimestamp() });
      }
      const updated = await f.getDoc(ref);
      return docRow(updated) || { id: u.uid, ...payload, updatedAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const serializeCatalogItem = (item) => {
    const id = sanitizeStr(item.itemId || item.id, 128).replace(/[^a-zA-Z0-9_-]/g, '');
    const payload = {
      itemId: id,
      itemType: item.itemType === 'event' ? 'event' : 'listing',
      title: sanitizeStr(item.title, 160) || 'Untitled',
      kind: sanitizeStr(item.kind, 80),
      group: sanitizeStr(item.group, 40),
      city: sanitizeStr(item.city, 40),
      area: sanitizeStr(item.area, 120),
      unit: sanitizeStr(item.unit, 40),
      dateLabel: sanitizeStr(item.dateLabel, 120),
      place: sanitizeStr(item.place, 160),
      summary: sanitizeStr(item.summary, 400),
    };
    const numericPrice = Number(item.price);
    if (Number.isFinite(numericPrice) && numericPrice >= 0 && numericPrice <= 10000000) {
      payload.price = numericPrice;
    }
    return payload;
  };

  const listSavedItems = async () => {
    const u = requiredUser();
    return listSubcollection(u.uid, 'savedListings', 'savedAt', 200);
  };

  const saveStudentItem = async (item) => {
    const u = requiredUser();
    const serialized = serializeCatalogItem(item);
    if (!serialized.itemId) throw new Error('Invalid item ID');
    const path = `users/${u.uid}/savedListings/${serialized.itemId}`;
    try {
      const ref = userDoc(u.uid, 'savedListings', serialized.itemId);
      await f.setDoc(ref, { ...serialized, savedAt: f.serverTimestamp() });
      const snap = await f.getDoc(ref);
      return docRow(snap) || { id: serialized.itemId, ...serialized, savedAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const removeSavedItem = async (itemId) => {
    const u = requiredUser();
    const id = sanitizeStr(itemId, 128);
    if (!id) return;
    const path = `users/${u.uid}/savedListings/${id}`;
    try {
      await f.deleteDoc(userDoc(u.uid, 'savedListings', id));
    } catch (error) {
      return handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const getStudentProfile = async () => {
    const u = requiredUser();
    try {
      const snap = await f.getDoc(userRef(u.uid));
      return snap.exists() ? docRow(snap) : null;
    } catch {
      return null;
    }
  };

  const saveExplorePreferences = async (patch = {}) => {
    const u = requiredUser();
    const path = `users/${u.uid}`;
    try {
      const ref = userRef(u.uid);
      const snap = await f.getDoc(ref);
      if (!snap.exists() || snap.data()?.role !== 'student') return null;
      const update = { updatedAt: f.serverTimestamp() };
      if ('selectedCollege' in patch) update.selectedCollege = sanitizeStr(patch.selectedCollege, 160);
      if ('selectedAccommodationId' in patch) update.selectedAccommodationId = sanitizeStr(patch.selectedAccommodationId, 128);
      if (patch.preferredLocation && typeof patch.preferredLocation === 'object') {
        const loc = patch.preferredLocation;
        const lat = Number(loc.lat);
        const lng = Number(loc.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          const allowedSources = new Set(['manual', 'college', 'hostel', 'city', 'geolocation']);
          update.preferredLocation = {
            label: sanitizeStr(loc.label || 'Saved location', 160),
            lat,
            lng,
            source: allowedSources.has(loc.source) ? loc.source : 'manual',
            city: normalizeCity(loc.city || 'navi-mumbai'),
          };
        }
      }
      await f.updateDoc(ref, update);
      return docRow(await f.getDoc(ref));
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const listSavedPlaces = async () => {
    const u = requiredUser();
    return listSubcollection(u.uid, 'savedPlaces', 'savedAt', 200);
  };

  const savePlace = async (input = {}) => {
    const u = requiredUser();
    const placeId = sanitizeStr(input.placeId || input.id || '', 200).replace(/[^a-zA-Z0-9_-]/g, '_');
    const lat = Number(input.coordinates?.lat ?? input.lat);
    const lng = Number(input.coordinates?.lng ?? input.lng);
    if (!placeId || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new Error('Invalid place identifier or coordinates.');
    }
    const payload = {
      placeId,
      placeName: sanitizeStr(input.placeName || input.name || 'Saved place', 160),
      category: sanitizeStr(input.category || 'other', 60),
      address: sanitizeStr(input.address || '', 320),
      coordinates: { lat, lng },
      savedAt: f.serverTimestamp(),
    };
    const path = `users/${u.uid}/savedPlaces/${placeId}`;
    try {
      const ref = userDoc(u.uid, 'savedPlaces', placeId);
      await f.setDoc(ref, payload);
      return docRow(await f.getDoc(ref)) || { ...payload, id: placeId, savedAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const removeSavedPlace = async (placeId) => {
    const u = requiredUser();
    const clean = sanitizeStr(placeId, 200).replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!clean) return;
    const path = `users/${u.uid}/savedPlaces/${clean}`;
    try {
      await f.deleteDoc(userDoc(u.uid, 'savedPlaces', clean));
    } catch (error) {
      return handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const syncLocalSavedItems = async (items = []) => {
    const u = requiredUser();
    if (!Array.isArray(items) || !items.length) return listSavedItems();
    const existing = await listSavedItems();
    const existingIds = new Set(existing.map(x => x.itemId || x.id));
    const missing = items.filter(x => {
      const id = sanitizeStr(x.itemId || x.id, 128);
      return id && !existingIds.has(id);
    });
    if (missing.length) {
      await Promise.all(missing.slice(0, 40).map(item => saveStudentItem(item).catch(() => null)));
    }
    return listSubcollection(u.uid, 'savedListings', 'savedAt', 200);
  };

  const listRecentlyViewed = async () => {
    const u = requiredUser();
    return listSubcollection(u.uid, 'recentlyViewed', 'viewedAt', 50);
  };

  const recordRecentlyViewed = async (item) => {
    const u = requiredUser();
    const serialized = serializeCatalogItem(item);
    if (!serialized.itemId) return null;
    const path = `users/${u.uid}/recentlyViewed/${serialized.itemId}`;
    try {
      const ref = userDoc(u.uid, 'recentlyViewed', serialized.itemId);
      await f.setDoc(ref, { ...serialized, viewedAt: f.serverTimestamp() });
      const snap = await f.getDoc(ref);
      return docRow(snap) || { id: serialized.itemId, ...serialized, viewedAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const clearRecentlyViewed = async () => {
    const u = requiredUser();
    const rows = await listRecentlyViewed();
    await Promise.all(rows.map(row => f.deleteDoc(userDoc(u.uid, 'recentlyViewed', row.id)).catch(() => null)));
  };

  const listNotifications = async () => {
    const u = requiredUser();
    return listSubcollection(u.uid, 'notifications', 'createdAt', 50);
  };

  const markNotificationRead = async (notifId, read = true) => {
    const u = requiredUser();
    const path = `users/${u.uid}/notifications/${notifId}`;
    try {
      await f.updateDoc(userDoc(u.uid, 'notifications', notifId), { read: Boolean(read) });
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const listStudentBookings = async () => {
    const u = requiredUser();
    try {
      const q = f.query(f.collection(firestore, 'bookingRequests'), f.where('studentId', '==', u.uid), f.limit(50));
      const snap = await f.getDocs(q);
      return snap.docs.map(docRow).sort(sortByTimeDesc('createdAt'));
    } catch {
      return [];
    }
  };

  const listStudentEnquiries = async () => {
    const u = requiredUser();
    try {
      const q = f.query(f.collection(firestore, 'enquiries'), f.where('studentId', '==', u.uid), f.limit(50));
      const snap = await f.getDocs(q);
      return snap.docs.map(docRow).sort(sortByTimeDesc('createdAt'));
    } catch {
      return [];
    }
  };

  const makeRefCode = prefix => `${prefix}-${Date.now().toString(36).toUpperCase().slice(-5)}${Math.random().toString(36).toUpperCase().slice(2, 5)}`;

  const createBookingRequest = async (input = {}) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const refCode = makeRefCode('BK');
    const path = `bookingRequests/${id}`;
    const payload = {
      studentId: u.uid,
      studentName: sanitizeStr(input.studentName || u.displayName || (u.email ? u.email.split('@')[0] : 'Student'), 100) || 'Student',
      studentEmail: sanitizeStr(u.email || '', 254),
      studentPhone: sanitizeStr(input.studentPhone || '', 20),
      listingId: sanitizeStr(input.listingId || '', 128),
      listingTitle: sanitizeStr(input.listingTitle || 'Listing', 160),
      listingCity: sanitizeStr(input.listingCity || '', 40),
      listingCategory: sanitizeStr(input.listingCategory || '', 40),
      ownerId: sanitizeStr(input.ownerId || '', 128),
      roomType: sanitizeStr(input.roomType || '', 120),
      moveInDate: sanitizeStr(input.moveInDate || '', 40),
      message: sanitizeStr(input.message || '', 1500),
      refCode,
      status: 'pending',
      statusNote: 'Request received by RAVY. We will confirm availability and follow up.',
      assignedTo: '',
      statusHistory: [{ status: 'pending', at: new Date().toISOString(), by: 'system', note: 'Booking request submitted' }],
    };
    if (!payload.listingId) throw new Error('Missing listing reference.');
    try {
      await f.setDoc(f.doc(firestore, 'bookingRequests', id), {
        ...payload,
        createdAt: f.serverTimestamp(),
        updatedAt: f.serverTimestamp(),
      });
      await f.setDoc(userDoc(u.uid, 'notifications', `bk-${id.slice(0, 12)}`), {
        title: `Booking request sent (${refCode})`,
        body: `Your request for ${payload.listingTitle} is pending review by RAVY.`,
        type: 'booking',
        link: '/student/bookings',
        read: false,
        createdAt: f.serverTimestamp(),
      }).catch(() => {});
      return { id, ...payload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const createEnquiry = async (input = {}) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const refCode = makeRefCode('ENQ');
    const path = `enquiries/${id}`;
    const msg = sanitizeStr(input.message || '', 1500);
    if (msg.length < 3) throw new Error('Please write a short message describing your enquiry.');
    const payload = {
      studentId: u.uid,
      studentName: sanitizeStr(input.studentName || u.displayName || (u.email ? u.email.split('@')[0] : 'Student'), 100) || 'Student',
      studentEmail: sanitizeStr(u.email || '', 254),
      studentPhone: sanitizeStr(input.studentPhone || '', 20),
      listingId: sanitizeStr(input.listingId || '', 128),
      listingTitle: sanitizeStr(input.listingTitle || 'Listing', 160),
      listingCity: sanitizeStr(input.listingCity || '', 40),
      listingCategory: sanitizeStr(input.listingCategory || '', 40),
      ownerId: sanitizeStr(input.ownerId || '', 128),
      subject: sanitizeStr(input.subject || 'General enquiry', 160),
      message: msg,
      refCode,
      status: 'new',
      statusNote: 'Enquiry received by RAVY. Our team will contact the owner and update you.',
      assignedTo: '',
      forwardedToOwner: false,
      statusHistory: [{ status: 'new', at: new Date().toISOString(), by: 'system', note: 'Enquiry submitted' }],
    };
    if (!payload.listingId) throw new Error('Missing listing reference.');
    try {
      await f.setDoc(f.doc(firestore, 'enquiries', id), {
        ...payload,
        createdAt: f.serverTimestamp(),
        updatedAt: f.serverTimestamp(),
      });
      await f.setDoc(userDoc(u.uid, 'notifications', `enq-${id.slice(0, 12)}`), {
        title: `Enquiry submitted (${refCode})`,
        body: `Your enquiry for ${payload.listingTitle} is now tracked in your dashboard.`,
        type: 'enquiry',
        link: '/student/enquiries',
        read: false,
        createdAt: f.serverTimestamp(),
      }).catch(() => {});
      return { id, ...payload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const createReport = async (input = {}) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const path = `reports/${id}`;
    const reason = sanitizeStr(input.reason || '', 120);
    if (reason.length < 2) throw new Error('Please choose a reason for reporting this listing.');
    const payload = {
      reporterId: u.uid,
      reporterEmail: sanitizeStr(u.email || '', 254),
      listingId: sanitizeStr(input.listingId || '', 128),
      listingTitle: sanitizeStr(input.listingTitle || 'Listing', 160),
      reason,
      details: sanitizeStr(input.details || '', 1500),
      status: 'open',
      resolutionNote: '',
      resolvedBy: '',
    };
    if (!payload.listingId) throw new Error('Missing listing reference.');
    try {
      await f.setDoc(f.doc(firestore, 'reports', id), {
        ...payload,
        createdAt: f.serverTimestamp(),
        updatedAt: f.serverTimestamp(),
      });
      return { id, ...payload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  // --- Student Review System ---
  const safeIdPart = (s) => sanitizeStr(String(s || ''), 60).replace(/[^a-zA-Z0-9_-]/g, '-');
  const sanitizeReviewCategories = (cats, hasFood) => {
    const keys = hasFood
      ? ['cleanliness', 'safety', 'staff', 'facilities', 'location', 'value', 'food']
      : ['cleanliness', 'safety', 'staff', 'facilities', 'location', 'value'];
    const out = {};
    let sum = 0;
    let count = 0;
    for (const k of keys) {
      const n = Math.round(Number(cats?.[k]));
      if (!Number.isFinite(n) || n < 1 || n > 5) {
        throw new Error(`Please give a 1–5 star rating for ${k}.`);
      }
      out[k] = n;
      sum += n;
      count += 1;
    }
    return { categoryRatings: out, overallRating: Math.round((sum / count) * 10) / 10 };
  };

  const getReviewEligibility = async (propertyId) => {
    const u = requiredUser();
    const cleanProp = sanitizeStr(propertyId, 128);
    if (!cleanProp) return { signedIn: true, verifiedBookings: [], existingReview: null };
    try {
      const [bkSnap, rvSnap, voteSnap] = await Promise.all([
        f.getDocs(f.query(
          f.collection(firestore, 'bookingRequests'),
          f.where('studentId', '==', u.uid),
          f.limit(50)
        )).catch(() => ({ docs: [] })),
        f.getDocs(f.query(
          f.collection(firestore, 'reviews'),
          f.where('studentId', '==', u.uid),
          f.limit(100)
        )).catch(() => ({ docs: [] })),
        f.getDocs(f.query(
          f.collection(firestore, 'reviewVotes'),
          f.where('voterId', '==', u.uid),
          f.limit(200)
        )).catch(() => ({ docs: [] })),
      ]);
      const verifiedBookings = bkSnap.docs
        .map(docRow)
        .filter((b) => (b.listingId === cleanProp || b.listingId === `owner-${cleanProp}`) && ['confirmed', 'completed'].includes(b.status));
      const existingReview = rvSnap.docs
        .map(docRow)
        .find((r) => r.propertyId === cleanProp) || null;
      const votedReviewIds = new Set(voteSnap.docs.map((d) => d.data()?.reviewId).filter(Boolean));
      return { signedIn: true, verifiedBookings, existingReview, votedReviewIds };
    } catch {
      return { signedIn: true, verifiedBookings: [], existingReview: null, votedReviewIds: new Set() };
    }
  };

  const uploadReviewPhoto = async (reviewId, file) => {
    const u = requiredUser();
    if (!file) throw new Error('Select an image file first.');
    const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    const ext = extMap[file.type];
    if (!ext) throw new Error('Only JPG, PNG, or WebP images are supported.');
    if (file.size <= 0 || file.size > 3 * 1024 * 1024) throw new Error('Review photo must be under 3 MB.');
    const storageAPI = await loadStorageSdk();
    const storage = storageAPI.getStorage(app);
    const filename = `rv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const photoPath = `${u.uid}/${reviewId}/${filename}`;
    await storageAPI.uploadBytes(storageAPI.ref(storage, `ravy-review-photos/${photoPath}`), file, { contentType: file.type });
    return { photoPath, name: file.name };
  };

  const getReviewPhotoBlobUrl = async (photoPath) => {
    if (!photoPath || typeof photoPath !== 'string' || photoPath.includes('..')) return '';
    const storageAPI = await loadStorageSdk();
    const storage = storageAPI.getStorage(app);
    const blob = await storageAPI.getBlob(storageAPI.ref(storage, `ravy-review-photos/${photoPath}`));
    return URL.createObjectURL(blob);
  };

  const submitStudentReview = async (input = {}) => {
    const u = requiredUser();
    const propertyId = sanitizeStr(input.propertyId || '', 128);
    if (!propertyId) throw new Error('Missing property reference.');
    const listingDocId = sanitizeStr(input.listingDocId || '', 128);
    const listingTitle = sanitizeStr(input.listingTitle || 'Property', 160);
    const reviewTitle = sanitizeStr(input.reviewTitle || '', 120);
    const reviewText = sanitizeStr(input.reviewText || '', 2000);
    if (reviewTitle.length < 3) throw new Error('Please add a review title (at least 3 characters).');
    if (reviewText.length < 20) throw new Error('Please write at least 20 characters about your experience.');
    const hasFoodRating = Boolean(input.hasFoodRating);
    const { categoryRatings, overallRating } = sanitizeReviewCategories(input.categoryRatings, hasFoodRating);
    const stayPeriod = sanitizeStr(input.stayPeriod || '', 80);
    const safePropPart = safeIdPart(propertyId).slice(0, 56);
    const reviewId = sanitizeStr(input.reviewId || `${u.uid.slice(0, 28)}__${safePropPart}`, 128);
    const photoPaths = Array.isArray(input.photoPaths)
      ? input.photoPaths.filter((p) => typeof p === 'string' && p.startsWith(`${u.uid}/${reviewId}/`)).slice(0, 3)
      : [];

    const path = `reviews/${reviewId}`;
    try {
      const ref = f.doc(firestore, 'reviews', reviewId);
      const existing = await f.getDoc(ref);
      if (existing.exists()) {
        const cur = existing.data();
        if (cur.studentId !== u.uid) throw new Error('You cannot modify another student\'s review.');
        if (cur.moderationStatus !== 'published') throw new Error('This review is currently moderated and cannot be edited.');
        await f.updateDoc(ref, {
          stayPeriod,
          hasFoodRating,
          categoryRatings,
          overallRating,
          reviewTitle,
          reviewText,
          photoPaths,
          updatedAt: f.serverTimestamp(),
        });
        return docRow(await f.getDoc(ref));
      }

      // Check real booking eligibility (rules also verify server-side!)
      let verificationStatus = 'unverified';
      let bookingId = '';
      if (input.bookingId) {
        const bkSnap = await f.getDoc(f.doc(firestore, 'bookingRequests', input.bookingId)).catch(() => null);
        if (bkSnap?.exists()) {
          const bk = bkSnap.data();
          if (bk.studentId === u.uid && (bk.listingId === propertyId || bk.listingId === `owner-${propertyId}`) && ['confirmed', 'completed'].includes(bk.status)) {
            verificationStatus = 'verified_stay';
            bookingId = bkSnap.id;
          }
        }
      }

      const rawDisplay = sanitizeStr(input.studentDisplayName || u.displayName || (u.email ? u.email.split('@')[0] : 'Student'), 60) || 'Student';
      const payload = {
        reviewId,
        propertyId,
        listingDocId,
        listingTitle,
        listingCategory: sanitizeStr(input.listingCategory || '', 60),
        ownerId: '',
        studentId: u.uid,
        studentDisplayName: rawDisplay,
        studentInitials: sanitizeStr(input.studentInitials || rawDisplay[0] || 'S', 4).toUpperCase(),
        bookingId,
        stayPeriod,
        hasFoodRating,
        categoryRatings,
        overallRating,
        reviewTitle,
        reviewText,
        photoPaths,
        photoURLs: [],
        verificationStatus,
        moderationStatus: 'published',
        moderationReason: '',
        moderationHistory: [],
        helpfulCount: 0,
        ownerResponse: null,
        reportCount: 0,
        createdAt: f.serverTimestamp(),
        updatedAt: f.serverTimestamp(),
      };
      await f.setDoc(ref, payload);
      return docRow(await f.getDoc(ref)) || { id: reviewId, ...payload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const toggleReviewHelpful = async (reviewId) => {
    const u = requiredUser();
    const cleanId = sanitizeStr(reviewId, 128);
    if (!cleanId) throw new Error('Invalid review ID.');
    const voteId = `${cleanId}__${u.uid}`;
    const revRef = f.doc(firestore, 'reviews', cleanId);
    const voteRef = f.doc(firestore, 'reviewVotes', voteId);
    try {
      const [revSnap, voteSnap] = await Promise.all([f.getDoc(revRef), f.getDoc(voteRef)]);
      if (!revSnap.exists()) throw new Error('Review not found.');
      const curCount = Math.max(0, Number(revSnap.data()?.helpfulCount) || 0);
      const removing = voteSnap.exists();
      const nextCount = removing ? Math.max(0, curCount - 1) : curCount + 1;
      if (typeof f.writeBatch === 'function') {
        const batch = f.writeBatch(firestore);
        if (removing) batch.delete(voteRef);
        else batch.set(voteRef, { reviewId: cleanId, voterId: u.uid, createdAt: f.serverTimestamp() });
        batch.update(revRef, { helpfulCount: nextCount });
        await batch.commit();
      } else {
        if (removing) await f.deleteDoc(voteRef);
        else await f.setDoc(voteRef, { reviewId: cleanId, voterId: u.uid, createdAt: f.serverTimestamp() });
        await f.updateDoc(revRef, { helpfulCount: nextCount });
      }
      return { voted: !removing, helpfulCount: nextCount };
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, `reviews/${cleanId}`);
    }
  };

  const createReviewReport = async (input = {}) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const reason = sanitizeStr(input.reason || '', 120);
    const reviewId = sanitizeStr(input.reviewId || '', 128);
    const propertyId = sanitizeStr(input.propertyId || '', 128);
    if (!reviewId || !propertyId) throw new Error('Missing review reference.');
    if (reason.length < 2) throw new Error('Please choose a reason for reporting this review.');
    const payload = {
      reviewId,
      propertyId,
      listingTitle: sanitizeStr(input.listingTitle || 'Listing', 160),
      reporterId: u.uid,
      reporterEmail: sanitizeStr(u.email || '', 254),
      reason,
      details: sanitizeStr(input.details || '', 1500),
      status: 'open',
      resolutionNote: '',
      resolvedBy: '',
    };
    try {
      await f.setDoc(f.doc(firestore, 'reviewReports', id), {
        ...payload,
        createdAt: f.serverTimestamp(),
        updatedAt: f.serverTimestamp(),
      });
      return { id, ...payload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, `reviewReports/${id}`);
    }
  };

  const listOwnerPropertyReviews = async (listingIds = []) => {
    requiredUser();
    const ids = [...new Set((Array.isArray(listingIds) ? listingIds : []).map((x) => sanitizeStr(x, 128)).filter(Boolean))].slice(0, 20);
    if (!ids.length) return [];
    try {
      const snaps = await Promise.all(ids.map((pid) =>
        f.getDocs(f.query(
          f.collection(firestore, 'reviews'),
          f.where('propertyId', '==', pid),
          f.where('moderationStatus', '==', 'published'),
          f.limit(100)
        )).catch(() => ({ docs: [] }))
      ));
      const seen = new Set();
      const rows = [];
      for (const s of snaps) {
        for (const d of s.docs) {
          if (!seen.has(d.id)) {
            seen.add(d.id);
            rows.push(docRow(d));
          }
        }
      }
      return rows.sort(sortByTimeDesc('createdAt'));
    } catch {
      return [];
    }
  };

  const postOwnerReviewResponse = async (reviewId, { text, authorLabel = 'Property Owner' }) => {
    const u = requiredUser();
    const cleanId = sanitizeStr(reviewId, 128);
    const body = sanitizeStr(text || '', 1200);
    if (!cleanId) throw new Error('Invalid review ID.');
    if (body.length < 2) throw new Error('Write a short response before publishing.');
    const path = `reviews/${cleanId}`;
    try {
      const ref = f.doc(firestore, 'reviews', cleanId);
      const snap = await f.getDoc(ref);
      if (!snap.exists()) throw new Error('Review not found.');
      const cur = snap.data()?.ownerResponse;
      const resp = {
        text: body,
        ownerId: u.uid,
        authorLabel: sanitizeStr(authorLabel || 'Property Owner', 80),
        createdAt: cur?.createdAt || new Date().toISOString(),
        updatedAt: f.serverTimestamp(),
      };
      await f.updateDoc(ref, { ownerResponse: resp, updatedAt: f.serverTimestamp() });
      return docRow(await f.getDoc(ref));
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };


  const uploadStudentAvatar = async (file) => {
    const u = requiredUser();
    if (!file) throw new Error('Select an image file first.');
    const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    const ext = extMap[file.type];
    if (!ext) throw new Error('Only JPG, PNG, or WebP images are supported.');
    if (file.size <= 0 || file.size > 2 * 1024 * 1024) throw new Error('Profile photo must be under 2 MB.');
    const storageAPI = await loadStorageSdk();
    const storage = storageAPI.getStorage(app);
    const filename = `avatar-${Date.now()}.${ext}`;
    const photoPath = `${u.uid}/${filename}`;
    const objectRef = storageAPI.ref(storage, `ravy-student-avatars/${photoPath}`);
    await storageAPI.uploadBytes(objectRef, file, { contentType: file.type });
    await saveStudentProfile({ photoPath });
    return { photoPath, objectUrl: URL.createObjectURL(file) };
  };

  const getStudentAvatarUrl = async (photoPath) => {
    const u = requiredUser();
    if (!photoPath || !photoPath.startsWith(u.uid + '/')) return '';
    const storageAPI = await loadStorageSdk();
    const storage = storageAPI.getStorage(app);
    const blob = await storageAPI.getBlob(storageAPI.ref(storage, `ravy-student-avatars/${photoPath}`));
    return URL.createObjectURL(blob);
  };

  // --- Phase 2: Business Owner Registration & Application ---
  const cleanPhoneDigits = (raw) => {
    const trimmed = sanitizeStr(raw, 20);
    const digits = trimmed.replace(/[^+0-9]/g, '');
    return /^[+]?[0-9]{7,16}$/.test(digits) ? digits : '';
  };

  const getOwnerApplication = async () => {
    const u = requiredUser();
    const path = `ownerApplications/${u.uid}`;
    try {
      const snap = await f.getDoc(f.doc(firestore, 'ownerApplications', u.uid));
      return docRow(snap);
    } catch (error) {
      return handleFirestoreError(error, OperationType.GET, path);
    }
  };

  const saveOwnerApplication = async (input, submit = false) => {
    const u = requiredUser();
    const path = `ownerApplications/${u.uid}`;
    try {
      const ref = f.doc(firestore, 'ownerApplications', u.uid);
      const snap = await f.getDoc(ref);
      const existing = snap.exists() ? snap.data() : null;
      const nextStatus = submit ? 'submitted' : 'draft';
      const history = Array.isArray(existing?.statusHistory) ? [...existing.statusHistory] : [];
      if (!existing || existing.status !== nextStatus) {
        history.push({
          status: nextStatus,
          at: new Date().toISOString(),
          by: u.email || u.uid,
          note: submit ? 'Application submitted for admin review' : 'Saved draft',
        });
      }
      const docPaths = Array.isArray(input.docPaths)
        ? [...new Set(input.docPaths.filter(p => typeof p === 'string' && p.startsWith(u.uid + '/')))].slice(0, 5)
        : (existing?.docPaths || []);

      const payload = {
        ownerId: u.uid,
        ownerName: sanitizeStr(input.ownerName, 100) || (u.displayName || 'Owner'),
        designation: sanitizeStr(input.designation, 80),
        email: u.email || '',
        phone: sanitizeStr(input.phone, 20),
        alternatePhone: sanitizeStr(input.alternatePhone, 20),
        businessName: sanitizeStr(input.businessName, 140),
        category: normalizeCategory(input.category),
        city: normalizeCity(input.city),
        locality: sanitizeStr(input.locality, 120),
        address: sanitizeStr(input.address, 320),
        nearbyColleges: sanitizeStr(input.nearbyColleges, 240),
        mapUrl: sanitizeStr(input.mapUrl, 400),
        priceRange: sanitizeStr(input.priceRange, 80),
        operatingSince: sanitizeStr(input.operatingSince, 40),
        summary: sanitizeStr(input.summary, 2000),
        docPaths,
        acceptedTerms: Boolean(input.acceptedTerms),
        status: nextStatus,
        reviewNote: existing?.reviewNote || '',
        internalNotes: existing?.internalNotes || '',
        reviewedBy: existing?.reviewedBy || '',
        statusHistory: history.slice(-40),
        updatedAt: f.serverTimestamp(),
      };

      if (snap.exists()) {
        await f.updateDoc(ref, payload);
      } else {
        await f.setDoc(ref, { ...payload, createdAt: f.serverTimestamp() });
      }

      // Sync legacy owner profile doc for listing ownership checks
      const profilePhone = cleanPhoneDigits(input.phone);
      if (profilePhone && payload.ownerName.length >= 2) {
        try {
          const pRef = f.doc(firestore, 'ravy_owner_profiles', u.uid);
          const pSnap = await f.getDoc(pRef);
          if (pSnap.exists()) {
            await f.updateDoc(pRef, {
              name: payload.ownerName,
              phone: profilePhone,
              email: u.email || '',
              updated_at: f.serverTimestamp(),
            });
          } else {
            await f.setDoc(pRef, {
              id: u.uid,
              name: payload.ownerName,
              phone: profilePhone,
              email: u.email || '',
              created_at: f.serverTimestamp(),
              updated_at: f.serverTimestamp(),
            });
          }
        } catch {}
      }

      const saved = await f.getDoc(ref);
      return docRow(saved) || { id: u.uid, ...payload, updatedAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const uploadOwnerDocument = async (file) => {
    const u = requiredUser();
    if (!file) throw new Error('Select a document file first.');
    const extMap = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'application/pdf': 'pdf',
    };
    const ext = extMap[file.type];
    if (!ext) throw new Error('Only JPG, PNG, WebP, or PDF files are supported.');
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) throw new Error('Document must be under 5 MB.');
    const storageAPI = await loadStorageSdk();
    const storage = storageAPI.getStorage(app);
    const filename = `doc-${Date.now()}.${ext}`;
    const docPath = `${u.uid}/${filename}`;
    const objectRef = storageAPI.ref(storage, `ravy-owner-docs/${docPath}`);
    await storageAPI.uploadBytes(objectRef, file, { contentType: file.type });
    return { docPath, name: file.name, type: file.type };
  };

  const getOwnerDocumentBlobUrl = async (docPath) => {
    requiredUser();
    if (!docPath || typeof docPath !== 'string' || docPath.includes('..')) return null;
    const storageAPI = await loadStorageSdk();
    const storage = storageAPI.getStorage(app);
    const blob = await storageAPI.getBlob(storageAPI.ref(storage, `ravy-owner-docs/${docPath}`));
    return { url: URL.createObjectURL(blob), contentType: blob.type || '' };
  };

  // --- Owner Listing Management & Routed Enquiries ---
  const listOwnerListings = async () => {
    const u = requiredUser();
    try {
      const q = f.query(f.collection(firestore, 'ravy_listings'), f.where('owner_id', '==', u.uid), f.limit(100));
      const snap = await f.getDocs(q);
      return snap.docs.map(docRow).sort(sortByTimeDesc('updated_at', 'created_at'));
    } catch (error) {
      return handleFirestoreError(error, OperationType.LIST, 'ravy_listings');
    }
  };

  const sanitizeAmenities = (raw) => {
    const items = Array.isArray(raw)
      ? raw
      : String(raw || '').split(/[,\n]+/);
    return [...new Set(items.map(s => String(s).replace(/,/g, ' ').trim().slice(0, 80)).filter(Boolean))].slice(0, 30);
  };

  const saveOwnerListing = async (input = {}) => {
    const u = requiredUser();
    const id = (input.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.id))
      ? input.id
      : crypto.randomUUID();
    const path = `ravy_listings/${id}`;
    const validUnits = new Set(['per_month', 'per_meal', 'per_day', 'per_service']);
    const validAvail = new Set(['ask', 'available', 'limited', 'unavailable']);
    const price = Number(input.price_inr);
    if (!Number.isFinite(price) || price < 0 || price > 10000000) throw new Error('Enter a valid price in INR.');
    const depositRaw = input.deposit_inr === '' || input.deposit_inr == null ? null : Number(input.deposit_inr);
    const deposit = depositRaw !== null && Number.isFinite(depositRaw) && depositRaw >= 0 && depositRaw <= 10000000 ? depositRaw : null;
    const businessName = sanitizeStr(input.business_name, 120);
    const locality = sanitizeStr(input.locality, 120);
    const address = sanitizeStr(input.address, 300);
    const description = sanitizeStr(input.description, 2000);
    if (businessName.length < 2) throw new Error('Business name must be at least 2 characters.');
    if (locality.length < 2) throw new Error('Enter the locality or area.');
    if (address.length < 5) throw new Error('Enter the full street address.');
    if (description.length < 10) throw new Error('Write at least 10 characters describing your listing.');

    const meta = {};
    if (input.meta && typeof input.meta === 'object') {
      for (const [k, v] of Object.entries(input.meta)) {
        const key = sanitizeStr(k, 40);
        const val = typeof v === 'boolean' ? v : sanitizeStr(String(v ?? ''), 160);
        if (key && val !== '') meta[key] = val;
      }
    }

    const photoPaths = Array.isArray(input.photo_paths)
      ? [...new Set(input.photo_paths.filter(p => typeof p === 'string' && p.startsWith(`${u.uid}/${id}/`)))].slice(0, 6)
      : [];

    const payload = {
      id,
      owner_id: u.uid,
      business_name: businessName,
      category: normalizeCategory(input.category),
      city: normalizeCity(input.city),
      locality,
      address,
      price_inr: Math.round(price),
      price_unit: validUnits.has(input.price_unit) ? input.price_unit : 'per_month',
      deposit_inr: deposit,
      nearby_colleges: sanitizeStr(input.nearby_colleges || '', 240),
      rules: sanitizeStr(input.rules || '', 1500),
      meta,
      amenities: sanitizeAmenities(input.amenities),
      description,
      availability: validAvail.has(input.availability) ? input.availability : 'ask',
      active: input.active !== false,
      status: 'pending',
      review_note: null,
      photo_paths: photoPaths,
      updated_at: f.serverTimestamp(),
    };

    try {
      const ref = f.doc(firestore, 'ravy_listings', id);
      const snap = await f.getDoc(ref);
      if (snap.exists()) {
        await f.updateDoc(ref, payload);
        await f.deleteDoc(f.doc(firestore, 'ravy_public_listings', id)).catch(() => {});
      } else {
        await f.setDoc(ref, { ...payload, created_at: f.serverTimestamp() });
      }
      const saved = await f.getDoc(ref);
      return docRow(saved) || { ...payload, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const updateOwnerListingAvailability = async (id, { availability, active } = {}) => {
    const u = requiredUser();
    const validAvail = new Set(['ask', 'available', 'limited', 'unavailable']);
    const path = `ravy_listings/${id}`;
    try {
      const ref = f.doc(firestore, 'ravy_listings', id);
      const snap = await f.getDoc(ref);
      if (!snap.exists()) throw new Error('Listing not found.');
      const cur = snap.data();
      if (cur.owner_id !== u.uid) throw new Error('Not authorized.');
      const nextAvail = validAvail.has(availability) ? availability : cur.availability;
      const nextActive = typeof active === 'boolean' ? active : (cur.active !== false);
      const patch = { availability: nextAvail, active: nextActive, updated_at: f.serverTimestamp() };
      await f.updateDoc(ref, patch);
      const pubRef = f.doc(firestore, 'ravy_public_listings', id);
      if (cur.status === 'approved' && nextActive) {
        await f.updateDoc(pubRef, { availability: nextAvail, updated_at: f.serverTimestamp() }).catch(() => {});
      } else if (cur.status === 'approved' && !nextActive) {
        await f.deleteDoc(pubRef).catch(() => {});
      }
      const refreshed = await f.getDoc(ref);
      return docRow(refreshed);
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const uploadListingPhoto = async (listingId, file) => {
    const u = requiredUser();
    if (!file) throw new Error('Select an image file first.');
    const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    const ext = extMap[file.type];
    if (!ext) throw new Error('Only JPG, PNG, or WebP images are supported.');
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) throw new Error('Photo must be under 5 MB.');
    const storageAPI = await loadStorageSdk();
    const storage = storageAPI.getStorage(app);
    const filename = `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const photoPath = `${u.uid}/${listingId}/${filename}`;
    await storageAPI.uploadBytes(storageAPI.ref(storage, `ravy-listing-photos/${photoPath}`), file, { contentType: file.type });
    return { photoPath, name: file.name };
  };

  const listOwnerEnquiries = async () => {
    const u = requiredUser();
    try {
      const q = f.query(f.collection(firestore, 'ravy_enquiries'), f.where('owner_id', '==', u.uid), f.limit(100));
      const snap = await f.getDocs(q);
      return snap.docs.map(docRow).sort(sortByTimeDesc('updated_at', 'created_at'));
    } catch {
      return [];
    }
  };

  const respondOwnerEnquiry = async (id, { status, owner_response = '' }) => {
    requiredUser();
    const allowed = ['new', 'contacted', 'available', 'unavailable', 'closed'];
    if (!allowed.includes(status)) throw new Error('Invalid status');
    const path = `ravy_enquiries/${id}`;
    try {
      await f.updateDoc(f.doc(firestore, 'ravy_enquiries', id), {
        status,
        owner_response: sanitizeStr(owner_response, 1000),
        updated_at: f.serverTimestamp(),
      });
      const snap = await f.getDoc(f.doc(firestore, 'ravy_enquiries', id));
      return docRow(snap);
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  // --- Admin Operations ---
  const safeGetDocs = async (collectionName, max = 200) => {
    try {
      const snap = await f.getDocs(f.query(f.collection(firestore, collectionName), f.limit(max)));
      return snap.docs.map(docRow);
    } catch {
      return [];
    }
  };

  const recordAuditLog = async ({ targetType, targetId, action, note = '' }) => {
    const u = requiredUser();
    const logId = crypto.randomUUID();
    try {
      await f.setDoc(f.doc(firestore, 'adminAuditLogs', logId), {
        actorUid: u.uid,
        actorEmail: u.email || '',
        targetType: sanitizeStr(targetType, 60),
        targetId: sanitizeStr(targetId, 128),
        action: sanitizeStr(action, 80),
        note: sanitizeStr(note, 1500),
        createdAt: f.serverTimestamp(),
      });
    } catch {}
  };

  const adminOverviewStats = async () => {
    requiredUser();
    const [applications, listings, publicListings, users, ownerEnquiries, studentEnquiries, bookings, reports, reviewRows, reviewReportRows] = await Promise.all([
      safeGetDocs('ownerApplications', 250),
      safeGetDocs('ravy_listings', 250),
      safeGetDocs('ravy_public_listings', 250),
      safeGetDocs('users', 250),
      safeGetDocs('ravy_enquiries', 250),
      safeGetDocs('enquiries', 250),
      safeGetDocs('bookingRequests', 250),
      safeGetDocs('reports', 250),
      safeGetDocs('reviews', 250),
      safeGetDocs('reviewReports', 250),
    ]);
    const students = users.filter(u => u.role === 'student');
    return {
      pendingApplications: applications.filter(a => ['submitted', 'under_review'].includes(a.status)).length,
      approvedOwners: applications.filter(a => a.status === 'approved').length,
      totalApplications: applications.length,
      pendingListings: listings.filter(l => l.status === 'pending').length,
      approvedListings: publicListings.length,
      totalListings: listings.length,
      totalStudents: students.length,
      newEnquiries: studentEnquiries.filter(e => !['closed', 'booked', 'not_converted'].includes(e.status)).length + ownerEnquiries.filter(e => e.status === 'new').length,
      openEnquiries: studentEnquiries.filter(e => !['closed', 'booked', 'not_converted'].includes(e.status)).length + bookings.filter(b => !['completed', 'cancelled'].includes(b.status)).length,
      activeBookings: bookings.filter(b => ['pending', 'contacted', 'visit_scheduled'].includes(b.status)).length,
      confirmedBookings: bookings.filter(b => ['confirmed', 'completed'].includes(b.status)).length,
      openReports: reports.filter(r => ['open', 'reviewing'].includes(r.status)).length,
      totalReviews: reviewRows.length,
      openReviewReports: reviewReportRows.filter(r => ['open', 'reviewing'].includes(r.status)).length,
    };
  };

  const adminList = async (kind, { status = '', ownerId = '', term = '', page = 0, size = 20 } = {}) => {
    requiredUser();
    const qTerm = sanitizeStr(term, 100).toLowerCase();
    let rows = [];
    if (kind === 'applications') {
      rows = await safeGetDocs('ownerApplications', 200);
      rows.sort(sortByTimeDesc('updatedAt'));
      if (status) rows = rows.filter(r => r.status === status);
      if (qTerm) {
        rows = rows.filter(r => [r.businessName, r.ownerName, r.email, r.locality, r.city, r.phone].join(' ').toLowerCase().includes(qTerm));
      }
    } else if (kind === 'listings') {
      rows = await safeGetDocs('ravy_listings', 200);
      rows.sort(sortByTimeDesc('updated_at', 'created_at'));
      if (status) rows = rows.filter(r => r.status === status);
      if (ownerId) rows = rows.filter(r => r.owner_id === ownerId);
      if (qTerm) {
        rows = rows.filter(r => [r.business_name, r.locality, r.city, r.category].join(' ').toLowerCase().includes(qTerm));
      }
    } else if (kind === 'profiles') {
      rows = await safeGetDocs('ravy_owner_profiles', 200);
      rows.sort(sortByTimeDesc('created_at'));
      if (qTerm) {
        rows = rows.filter(r => [r.name, r.email, r.phone].join(' ').toLowerCase().includes(qTerm));
      }
    } else if (kind === 'students') {
      rows = (await safeGetDocs('users', 250)).filter(r => r.role === 'student');
      rows.sort(sortByTimeDesc('createdAt'));
      if (qTerm) {
        rows = rows.filter(r => [r.fullName, r.displayName, r.email, r.college, r.city, r.course].join(' ').toLowerCase().includes(qTerm));
      }
    } else if (kind === 'bookings') {
      rows = await safeGetDocs('bookingRequests', 200);
      rows.sort(sortByTimeDesc('createdAt'));
      if (status) rows = rows.filter(r => r.status === status);
      if (qTerm) {
        rows = rows.filter(r => [r.refCode, r.studentName, r.studentEmail, r.listingTitle, r.status].join(' ').toLowerCase().includes(qTerm));
      }
    } else if (kind === 'enquiries') {
      const [studentEnq, legacyEnq] = await Promise.all([
        safeGetDocs('enquiries', 200),
        safeGetDocs('ravy_enquiries', 200),
      ]);
      rows = [
        ...studentEnq.map(e => ({ ...e, sourceType: 'student_enquiry' })),
        ...legacyEnq.map(e => ({ ...e, sourceType: 'owner_routed' })),
      ].sort(sortByTimeDesc('createdAt', 'created_at'));
      if (status) rows = rows.filter(r => r.status === status);
      if (qTerm) {
        rows = rows.filter(r => [r.refCode, r.studentName, r.listingTitle, r.message, r.summary].join(' ').toLowerCase().includes(qTerm));
      }
    } else if (kind === 'reports') {
      rows = await safeGetDocs('reports', 200);
      rows.sort(sortByTimeDesc('createdAt'));
      if (status) rows = rows.filter(r => r.status === status);
      if (qTerm) {
        rows = rows.filter(r => [r.listingTitle, r.reason, r.details, r.reporterEmail].join(' ').toLowerCase().includes(qTerm));
      }
    } else if (kind === 'reviews') {
      rows = await safeGetDocs('reviews', 250);
      rows.sort(sortByTimeDesc('createdAt'));
      if (status) rows = rows.filter(r => r.moderationStatus === status);
      if (qTerm) {
        rows = rows.filter(r => [r.listingTitle, r.propertyId, r.reviewTitle, r.reviewText, r.studentDisplayName, r.verificationStatus].join(' ').toLowerCase().includes(qTerm));
      }
    } else if (kind === 'reviewReports') {
      rows = await safeGetDocs('reviewReports', 200);
      rows.sort(sortByTimeDesc('createdAt'));
      if (status) rows = rows.filter(r => r.status === status);
      if (qTerm) {
        rows = rows.filter(r => [r.listingTitle, r.reviewId, r.reason, r.details, r.reporterEmail].join(' ').toLowerCase().includes(qTerm));
      }
    } else if (kind === 'auditLogs') {
      rows = await safeGetDocs('adminAuditLogs', 200);
      rows.sort(sortByTimeDesc('createdAt'));
    } else if (kind === 'curatedPlaces') {
      rows = await safeGetDocs('ravyCuratedPlaces', 200);
      rows.sort(sortByTimeDesc('updatedAt', 'createdAt'));
      if (status === 'approved') rows = rows.filter(r => r.approved === true);
      else if (status === 'draft') rows = rows.filter(r => r.approved !== true);
      if (qTerm) {
        rows = rows.filter(r => [r.name, r.category, r.city, r.locality, r.summary].join(' ').toLowerCase().includes(qTerm));
      }
    } else if (kind === 'deals') {
      rows = await safeGetDocs('ravyDeals', 200);
      rows.sort(sortByTimeDesc('updatedAt', 'createdAt'));
      if (status === 'approved') rows = rows.filter(r => r.approved === true);
      else if (status === 'draft') rows = rows.filter(r => r.approved !== true);
      if (qTerm) {
        rows = rows.filter(r => [r.title, r.partnerName, r.category, r.city, r.locality, r.discountLabel].join(' ').toLowerCase().includes(qTerm));
      }
    }

    const start = page * size;
    const paged = rows.slice(start, start + size);
    return {
      rows: paged,
      total: rows.length,
      next: start + size < rows.length,
      capped: rows.length >= 200,
    };
  };

  const getOwnerApplicationById = async (ownerId) => {
    requiredUser();
    const snap = await f.getDoc(f.doc(firestore, 'ownerApplications', ownerId));
    return docRow(snap);
  };

  const adminReviewOwnerApplication = async (ownerId, { status, reviewNote = '', internalNotes = '' }) => {
    const u = requiredUser();
    const allowed = ['under_review', 'more_info_required', 'approved', 'rejected', 'suspended'];
    if (!allowed.includes(status)) throw new Error('Invalid status');
    const path = `ownerApplications/${ownerId}`;
    try {
      const ref = f.doc(firestore, 'ownerApplications', ownerId);
      const snap = await f.getDoc(ref);
      if (!snap.exists()) throw new Error('Application not found');
      const existing = snap.data();
      const history = Array.isArray(existing.statusHistory) ? [...existing.statusHistory] : [];
      history.push({
        status,
        at: new Date().toISOString(),
        by: u.email || u.uid,
        note: sanitizeStr(reviewNote || internalNotes, 300),
      });
      await f.updateDoc(ref, {
        status,
        reviewNote: sanitizeStr(reviewNote, 1500),
        internalNotes: sanitizeStr(internalNotes, 2000),
        reviewedBy: u.email || u.uid,
        reviewedAt: f.serverTimestamp(),
        statusHistory: history.slice(-40),
        updatedAt: f.serverTimestamp(),
      });
      await recordAuditLog({
        targetType: 'ownerApplication',
        targetId: ownerId,
        action: status,
        note: reviewNote || internalNotes,
      });
      const updated = await f.getDoc(ref);
      return docRow(updated);
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const getListing = async (id) => {
    requiredUser();
    const snap = await f.getDoc(f.doc(firestore, 'ravy_listings', id));
    return docRow(snap);
  };

  const adminReviewListing = async (id, { status, reviewNote = '' }) => {
    requiredUser();
    const path = `ravy_listings/${id}`;
    try {
      const ref = f.doc(firestore, 'ravy_listings', id);
      const snap = await f.getDoc(ref);
      if (!snap.exists()) throw new Error('Listing not found');
      const data = snap.data();
      const pubRef = f.doc(firestore, 'ravy_public_listings', id);
      const noteValue = status === 'approved' ? (sanitizeStr(reviewNote, 1500) || null) : sanitizeStr(reviewNote, 1500);
      await f.updateDoc(ref, {
        status,
        review_note: noteValue,
        updated_at: f.serverTimestamp(),
      });
      if (status === 'approved') {
        const pubPayload = {
          id: data.id,
          business_name: data.business_name,
          category: data.category,
          city: data.city,
          locality: data.locality,
          address: data.address,
          price_inr: data.price_inr,
          price_unit: data.price_unit,
          amenities: data.amenities || [],
          description: data.description,
          availability: data.availability,
          photo_paths: [],
          updated_at: f.serverTimestamp(),
        };
        if (data.deposit_inr != null) pubPayload.deposit_inr = data.deposit_inr;
        if (data.nearby_colleges) pubPayload.nearby_colleges = data.nearby_colleges;
        if (data.rules) pubPayload.rules = data.rules;
        if (data.meta && typeof data.meta === 'object') pubPayload.meta = data.meta;
        await f.setDoc(pubRef, pubPayload);
      } else {
        await f.deleteDoc(pubRef).catch(() => {});
      }
      await recordAuditLog({
        targetType: 'listing',
        targetId: id,
        action: status,
        note: reviewNote,
      });
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const adminUpdateBooking = async (id, { status, statusNote = '', assignedTo = '' }) => {
    const u = requiredUser();
    const allowed = ['pending', 'contacted', 'visit_scheduled', 'confirmed', 'cancelled', 'completed'];
    if (!allowed.includes(status)) throw new Error('Invalid booking status.');
    const path = `bookingRequests/${id}`;
    try {
      const ref = f.doc(firestore, 'bookingRequests', id);
      const snap = await f.getDoc(ref);
      if (!snap.exists()) throw new Error('Booking request not found.');
      const cur = snap.data();
      const history = Array.isArray(cur.statusHistory) ? [...cur.statusHistory] : [];
      history.push({ status, at: new Date().toISOString(), by: u.email || u.uid, note: sanitizeStr(statusNote, 300) });
      await f.updateDoc(ref, {
        status,
        statusNote: sanitizeStr(statusNote, 1000),
        assignedTo: sanitizeStr(assignedTo || cur.assignedTo || '', 254),
        statusHistory: history.slice(-40),
        updatedAt: f.serverTimestamp(),
      });
      if (cur.studentId) {
        await f.setDoc(userDoc(cur.studentId, 'notifications', `bkupd-${Date.now()}`), {
          title: `Booking ${cur.refCode || ''} updated: ${status.replace(/_/g, ' ')}`,
          body: sanitizeStr(statusNote || `Status updated for ${cur.listingTitle || 'your request'}.`, 500),
          type: 'booking',
          link: '/student/bookings',
          read: false,
          createdAt: f.serverTimestamp(),
        }).catch(() => {});
      }
      await recordAuditLog({ targetType: 'bookingRequest', targetId: id, action: status, note: statusNote });
      return docRow(await f.getDoc(ref));
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const adminUpdateEnquiry = async (id, { status, statusNote = '', assignedTo = '' }) => {
    const u = requiredUser();
    const allowed = ['new', 'assigned', 'owner_contacted', 'interested', 'visit_scheduled', 'negotiation', 'booked', 'not_converted', 'closed'];
    if (!allowed.includes(status)) throw new Error('Invalid enquiry status.');
    const path = `enquiries/${id}`;
    try {
      const ref = f.doc(firestore, 'enquiries', id);
      const snap = await f.getDoc(ref);
      if (!snap.exists()) throw new Error('Enquiry not found.');
      const cur = snap.data();
      const history = Array.isArray(cur.statusHistory) ? [...cur.statusHistory] : [];
      history.push({ status, at: new Date().toISOString(), by: u.email || u.uid, note: sanitizeStr(statusNote, 300) });
      await f.updateDoc(ref, {
        status,
        statusNote: sanitizeStr(statusNote, 1000),
        assignedTo: sanitizeStr(assignedTo || cur.assignedTo || '', 254),
        statusHistory: history.slice(-40),
        updatedAt: f.serverTimestamp(),
      });
      if (cur.studentId) {
        await f.setDoc(userDoc(cur.studentId, 'notifications', `enqupd-${Date.now()}`), {
          title: `Enquiry ${cur.refCode || ''} updated: ${status.replace(/_/g, ' ')}`,
          body: sanitizeStr(statusNote || `Status updated for ${cur.listingTitle || 'your enquiry'}.`, 500),
          type: 'enquiry',
          link: '/student/enquiries',
          read: false,
          createdAt: f.serverTimestamp(),
        }).catch(() => {});
      }
      await recordAuditLog({ targetType: 'enquiry', targetId: id, action: status, note: statusNote });
      return docRow(await f.getDoc(ref));
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const adminForwardEnquiryToOwner = async ({ sourceType, sourceId, ownerId, refCode, listingId, listingTitle, summary }) => {
    requiredUser();
    if (!ownerId) throw new Error('This listing has no linked owner account yet.');
    const id = crypto.randomUUID();
    const path = `ravy_enquiries/${id}`;
    try {
      await f.setDoc(f.doc(firestore, 'ravy_enquiries', id), {
        owner_id: sanitizeStr(ownerId, 128),
        refCode: sanitizeStr(refCode || 'REF', 40),
        sourceType: sourceType === 'booking' ? 'booking' : 'enquiry',
        sourceId: sanitizeStr(sourceId || '', 128),
        listingId: sanitizeStr(listingId || '', 128),
        listingTitle: sanitizeStr(listingTitle || 'Listing', 160),
        summary: sanitizeStr(summary || 'Student enquiry forwarded by RAVY. Please confirm availability.', 1000),
        status: 'new',
        owner_response: '',
        created_at: f.serverTimestamp(),
        updated_at: f.serverTimestamp(),
      });
      if (sourceType === 'enquiry' && sourceId) {
        await f.updateDoc(f.doc(firestore, 'enquiries', sourceId), {
          forwardedToOwner: true,
          updatedAt: f.serverTimestamp(),
        }).catch(() => {});
      }
      await recordAuditLog({ targetType: 'ownerEnquiry', targetId: id, action: 'forwarded', note: `Forwarded ${refCode}` });
      return { id };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const adminResolveReport = async (id, { status, resolutionNote = '' }) => {
    const u = requiredUser();
    const allowed = ['open', 'reviewing', 'resolved', 'dismissed'];
    if (!allowed.includes(status)) throw new Error('Invalid report status.');
    const path = `reports/${id}`;
    try {
      await f.updateDoc(f.doc(firestore, 'reports', id), {
        status,
        resolutionNote: sanitizeStr(resolutionNote, 1000),
        resolvedBy: u.email || u.uid,
        updatedAt: f.serverTimestamp(),
      });
      await recordAuditLog({ targetType: 'report', targetId: id, action: status, note: resolutionNote });
      return docRow(await f.getDoc(f.doc(firestore, 'reports', id)));
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const adminModerateReview = async (reviewId, { moderationStatus, moderationReason = '' }) => {
    const u = requiredUser();
    const allowed = ['published', 'hidden', 'removed'];
    if (!allowed.includes(moderationStatus)) throw new Error('Invalid moderation status.');
    const path = `reviews/${reviewId}`;
    try {
      const ref = f.doc(firestore, 'reviews', reviewId);
      const snap = await f.getDoc(ref);
      if (!snap.exists()) throw new Error('Review not found.');
      const cur = snap.data();
      const history = Array.isArray(cur.moderationHistory) ? [...cur.moderationHistory] : [];
      history.push({
        status: moderationStatus,
        by: u.email || u.uid,
        note: sanitizeStr(moderationReason, 500),
        at: new Date().toISOString(),
      });
      await f.updateDoc(ref, {
        moderationStatus,
        moderationReason: sanitizeStr(moderationReason, 1000),
        moderationHistory: history.slice(-40),
        updatedAt: f.serverTimestamp(),
      });
      await recordAuditLog({
        targetType: 'review',
        targetId: reviewId,
        action: `review_${moderationStatus}`,
        note: moderationReason,
      });
      return docRow(await f.getDoc(ref));
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const adminResolveReviewReport = async (id, { status, resolutionNote = '' }) => {
    const u = requiredUser();
    const allowed = ['open', 'reviewing', 'resolved', 'dismissed'];
    if (!allowed.includes(status)) throw new Error('Invalid report status.');
    const path = `reviewReports/${id}`;
    try {
      await f.updateDoc(f.doc(firestore, 'reviewReports', id), {
        status,
        resolutionNote: sanitizeStr(resolutionNote, 1000),
        resolvedBy: u.email || u.uid,
        updatedAt: f.serverTimestamp(),
      });
      await recordAuditLog({ targetType: 'reviewReport', targetId: id, action: status, note: resolutionNote });
      return docRow(await f.getDoc(f.doc(firestore, 'reviewReports', id)));
    } catch (error) {
      return handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const adminSaveCuratedPlace = async (input = {}) => {
    const u = requiredUser();
    const id = sanitizeStr(input.placeId || '', 128).replace(/[^a-zA-Z0-9_-]/g, '') || `hp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const allowedCats = new Set(['food', 'fitness', 'study', 'entertainment', 'shopping', 'sports', 'healthcare', 'transport', 'services', 'other']);
    const name = sanitizeStr(input.name, 140);
    if (!name) throw new Error('Hotspot name is required.');
    const lat = input.lat === '' || input.lat == null ? null : Number(input.lat);
    const lng = input.lng === '' || input.lng == null ? null : Number(input.lng);
    const payload = {
      placeId: id,
      googlePlaceId: sanitizeStr(input.googlePlaceId || '', 200),
      name,
      category: allowedCats.has(input.category) ? input.category : 'other',
      city: normalizeCity(input.city),
      locality: sanitizeStr(input.locality || '', 120),
      address: sanitizeStr(input.address || '', 320),
      lat: lat != null && Number.isFinite(lat) ? lat : null,
      lng: lng != null && Number.isFinite(lng) ? lng : null,
      summary: sanitizeStr(input.summary || '', 600),
      tags: Array.isArray(input.tags) ? input.tags.slice(0, 10).map(t => sanitizeStr(t, 40)).filter(Boolean) : [],
      approved: Boolean(input.approved),
      createdBy: sanitizeStr(u.email || u.uid, 254),
      updatedAt: f.serverTimestamp(),
    };
    const path = `ravyCuratedPlaces/${id}`;
    try {
      const ref = f.doc(firestore, 'ravyCuratedPlaces', id);
      const snap = await f.getDoc(ref);
      if (snap.exists()) {
        await f.updateDoc(ref, payload);
      } else {
        await f.setDoc(ref, { ...payload, createdAt: f.serverTimestamp() });
      }
      await recordAuditLog({ targetType: 'curatedPlace', targetId: id, action: payload.approved ? 'approved' : 'saved', note: name });
      return docRow(await f.getDoc(ref));
    } catch (error) {
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const adminDeleteCuratedPlace = async (placeId) => {
    requiredUser();
    const id = sanitizeStr(placeId, 128);
    if (!id) return;
    const path = `ravyCuratedPlaces/${id}`;
    try {
      await f.deleteDoc(f.doc(firestore, 'ravyCuratedPlaces', id));
      await recordAuditLog({ targetType: 'curatedPlace', targetId: id, action: 'deleted', note: id });
    } catch (error) {
      return handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const adminSaveDeal = async (input = {}) => {
    const u = requiredUser();
    const id = sanitizeStr(input.dealId || '', 128).replace(/[^a-zA-Z0-9_-]/g, '') || `dl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const title = sanitizeStr(input.title, 140);
    const partnerName = sanitizeStr(input.partnerName, 140);
    if (!title || !partnerName) throw new Error('Deal title and partner name are required.');
    const payload = {
      dealId: id,
      title,
      partnerName,
      category: sanitizeStr(input.category || 'other', 60),
      city: normalizeCity(input.city),
      locality: sanitizeStr(input.locality || '', 120),
      discountLabel: sanitizeStr(input.discountLabel || '', 80),
      description: sanitizeStr(input.description || '', 800),
      terms: sanitizeStr(input.terms || '', 800),
      validUntil: sanitizeStr(input.validUntil || '', 40),
      googlePlaceId: sanitizeStr(input.googlePlaceId || '', 200),
      approved: Boolean(input.approved),
      createdBy: sanitizeStr(u.email || u.uid, 254),
      updatedAt: f.serverTimestamp(),
    };
    const path = `ravyDeals/${id}`;
    try {
      const ref = f.doc(firestore, 'ravyDeals', id);
      const snap = await f.getDoc(ref);
      if (snap.exists()) {
        await f.updateDoc(ref, payload);
      } else {
        await f.setDoc(ref, { ...payload, createdAt: f.serverTimestamp() });
      }
      await recordAuditLog({ targetType: 'deal', targetId: id, action: payload.approved ? 'approved' : 'saved', note: title });
      return docRow(await f.getDoc(ref));
    } catch (error) {
      return handleFirestoreError(error, OperationType.WRITE, path);
    }
  };

  const adminDeleteDeal = async (dealId) => {
    requiredUser();
    const id = sanitizeStr(dealId, 128);
    if (!id) return;
    const path = `ravyDeals/${id}`;
    try {
      await f.deleteDoc(f.doc(firestore, 'ravyDeals', id));
      await recordAuditLog({ targetType: 'deal', targetId: id, action: 'deleted', note: id });
    } catch (error) {
      return handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const listingPhotoURL = async (photoPath) => {
    requiredUser();
    if (!photoPath || typeof photoPath !== 'string' || photoPath.includes('..')) return '';
    const storageAPI = await loadStorageSdk();
    const storage = storageAPI.getStorage(app);
    const blob = await storageAPI.getBlob(storageAPI.ref(storage, `ravy-listing-photos/${photoPath}`));
    return URL.createObjectURL(blob);
  };

  if (mode === 'student') {
    return {
      authOnly: false,
      storageEnabled: Boolean(config.storageEnabled),
      getUser,
      isAdmin,
      signup,
      signin,
      signinWithGoogle,
      reset,
      signout: () => a.signOut(auth),
      onSignedOut,
      ensureStudentProfile,
      getStudentProfile,
      saveExplorePreferences,
      saveStudentProfile,
      listSavedItems,
      saveStudentItem,
      removeSavedItem,
      listSavedPlaces,
      savePlace,
      removeSavedPlace,
      syncLocalSavedItems,
      listRecentlyViewed,
      recordRecentlyViewed,
      clearRecentlyViewed,
      listNotifications,
      markNotificationRead,
      listStudentBookings,
      listStudentEnquiries,
      createBookingRequest,
      createEnquiry,
      createReport,
      getReviewEligibility,
      uploadReviewPhoto,
      getReviewPhotoBlobUrl,
      submitStudentReview,
      toggleReviewHelpful,
      createReviewReport,
      uploadStudentAvatar,
      getStudentAvatarUrl,
    };
  }

  return {
    authOnly: false,
    storageEnabled: Boolean(config.storageEnabled),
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
    getOwnerApplication,
    saveOwnerApplication,
    uploadOwnerDocument,
    getOwnerDocumentBlobUrl,
    listOwnerListings,
    saveOwnerListing,
    updateOwnerListingAvailability,
    uploadListingPhoto,
    listOwnerEnquiries,
    respondOwnerEnquiry,
    listOwnerPropertyReviews,
    postOwnerReviewResponse,
    adminOverviewStats,
    adminList,
    getOwnerApplicationById,
    adminReviewOwnerApplication,
    getListing,
    adminReviewListing,
    adminUpdateBooking,
    adminUpdateEnquiry,
    adminForwardEnquiryToOwner,
    adminResolveReport,
    adminModerateReview,
    adminResolveReviewReport,
    adminSaveCuratedPlace,
    adminDeleteCuratedPlace,
    adminSaveDeal,
    adminDeleteDeal,
    listingPhotoURL,
  };
}
