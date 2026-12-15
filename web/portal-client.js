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
    savedAt: iso(data.savedAt),
    viewedAt: iso(data.viewedAt),
  };
}

const sortByTimeDesc = (field) => (a, b) =>
  String(b[field] ?? '').localeCompare(String(a[field] ?? '')) || a.id.localeCompare(b.id);

const sortCreatedDesc = sortByTimeDesc('createdAt');

function sanitizeStr(value, max = 160) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function normalizeCity(value) {
  const c = sanitizeStr(value, 40);
  return VALID_CITIES.has(c) ? c : 'navi-mumbai';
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
          storageEnabled: Boolean(payload?.storageEnabled || firebaseConfig.storageBucket),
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

  const useFirestore = true;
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

  // --- Owner / Workspace methods (preserved) ---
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
      await f.setDoc(ref, {
        name: folderName,
        createdAt: f.serverTimestamp(),
      });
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
      const payload = {
        name: fileName,
        size,
        createdAt: f.serverTimestamp(),
      };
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

  const createMember = async ({ name: memberName, role: memberRole }) => {
    const u = requiredUser();
    const id = crypto.randomUUID();
    const path = `users/${u.uid}/teamMembers/${id}`;
    try {
      const ref = userDoc(u.uid, 'teamMembers', id);
      const payload = {
        name: memberName,
        createdAt: f.serverTimestamp(),
      };
      if (memberRole) payload.role = memberRole;
      await f.setDoc(ref, payload);
      const snap = await f.getDoc(ref);
      return docRow(snap) || { id, name: memberName, ...(memberRole ? { role: memberRole } : {}), createdAt: new Date().toISOString() };
    } catch (error) {
      return handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  // --- Student Profile, Saved Listings, Recently Viewed & Notifications ---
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
          await f.updateDoc(ref, {
            ...updatedPayload,
            updatedAt: f.serverTimestamp(),
          });
          const refreshed = await f.getDoc(ref);
          return docRow(refreshed) || { ...current, ...updatedPayload };
        }
        return current;
      }
      const initial = buildStudentPayload(u, mergedInput, null);
      await f.setDoc(ref, {
        ...initial,
        createdAt: f.serverTimestamp(),
        updatedAt: f.serverTimestamp(),
      });
      // Seed one helpful welcome notification in student's inbox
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
      return docRow(created) || {
        id: u.uid,
        ...initial,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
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
        await f.updateDoc(ref, {
          fullName: payload.fullName,
          displayName: payload.displayName,
          phone: payload.phone,
          college: payload.college,
          collegeId: payload.collegeId,
          course: payload.course,
          academicYear: payload.academicYear,
          city: payload.city,
          photoPath: payload.photoPath,
          preferences: payload.preferences,
          updatedAt: f.serverTimestamp(),
        });
      } else {
        await f.setDoc(ref, {
          ...payload,
          createdAt: f.serverTimestamp(),
          updatedAt: f.serverTimestamp(),
        });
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
      await f.setDoc(ref, {
        ...serialized,
        savedAt: f.serverTimestamp(),
      });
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
      await f.setDoc(ref, {
        ...serialized,
        viewedAt: f.serverTimestamp(),
      });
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
      const q = f.query(
        f.collection(firestore, 'bookingRequests'),
        f.where('studentId', '==', u.uid),
        f.limit(50)
      );
      const snap = await f.getDocs(q);
      return snap.docs.map(docRow).sort(sortCreatedDesc);
    } catch (error) {
      if (error?.code === 'permission-denied') return [];
      return [];
    }
  };

  const listStudentEnquiries = async () => {
    const u = requiredUser();
    try {
      const q = f.query(
        f.collection(firestore, 'enquiries'),
        f.where('studentId', '==', u.uid),
        f.limit(50)
      );
      const snap = await f.getDocs(q);
      return snap.docs.map(docRow).sort(sortCreatedDesc);
    } catch (error) {
      if (error?.code === 'permission-denied') return [];
      return [];
    }
  };

  const uploadStudentAvatar = async (file) => {
    const u = requiredUser();
    if (!file) throw new Error('Select an image file first.');
    const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    const ext = extMap[file.type];
    if (!ext) throw new Error('Only JPG, PNG, or WebP images are supported.');
    if (file.size <= 0 || file.size > 2 * 1024 * 1024) {
      throw new Error('Profile photo must be under 2 MB.');
    }
    const storageAPI = await loadStorageSdk();
    const storage = storageAPI.getStorage(app);
    const filename = `avatar-${Date.now()}.${ext}`;
    const photoPath = `${u.uid}/${filename}`;
    const objectRef = storageAPI.ref(storage, `ravy-student-avatars/${photoPath}`);
    await storageAPI.uploadBytes(objectRef, file, { contentType: file.type });
    await saveStudentProfile({ photoPath });
    const objectUrl = URL.createObjectURL(file);
    return { photoPath, objectUrl };
  };

  const getStudentAvatarUrl = async (photoPath) => {
    const u = requiredUser();
    if (!photoPath || !photoPath.startsWith(u.uid + '/')) return '';
    const storageAPI = await loadStorageSdk();
    const storage = storageAPI.getStorage(app);
    const objectRef = storageAPI.ref(storage, `ravy-student-avatars/${photoPath}`);
    const blob = await storageAPI.getBlob(objectRef);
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
      saveStudentProfile,
      listSavedItems,
      saveStudentItem,
      removeSavedItem,
      syncLocalSavedItems,
      listRecentlyViewed,
      recordRecentlyViewed,
      clearRecentlyViewed,
      listNotifications,
      markNotificationRead,
      listStudentBookings,
      listStudentEnquiries,
      uploadStudentAvatar,
      getStudentAvatarUrl,
    };
  }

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
