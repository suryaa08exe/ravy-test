import { client } from './portal-client.js';

const $ = (id) => document.getElementById(id);
const dateLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

const STATUS_LABELS = {
  draft: 'Draft',
  submitted: 'Submitted for Review',
  under_review: 'Under Review',
  more_info_required: 'More Information Required',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

const CITY_LABELS = {
  'navi-mumbai': 'Navi Mumbai',
  mumbai: 'Mumbai',
  pune: 'Pune',
  bengaluru: 'Bengaluru',
  delhi: 'Delhi',
};

const CATEGORY_LABELS = {
  housing: 'PG / Hostel / Student Housing',
  food: 'Mess / Tiffin Service',
  'student-services': 'Local Student Service',
  other: 'Other Student Business',
};

const params = new URLSearchParams(location.search);
const dashboardMode = location.pathname === '/owner-dashboard' || location.pathname === '/owner';
const sections = ['portal-auth', 'portal-verify', 'portal-dashboard'];

let db, user, currentApp;
let authMode = dashboardMode ? 'signin' : 'signup';
let currentStep = 1;
let uploadedDocPaths = [];

const show = (id) => {
  for (const section of sections) $(section).hidden = section !== id;
};

const setStatus = (message = '', kind = 'info', reveal = false) => {
  const node = $('portal-status');
  node.textContent = message;
  node.dataset.kind = kind;
  node.hidden = !message;
  if (message && reveal) node.scrollIntoView({ block: 'nearest' });
};

function make(tag, label, classes) {
  const node = document.createElement(tag);
  if (label !== undefined) node.textContent = label;
  if (classes) node.className = classes;
  return node;
}

function formatDate(raw) {
  if (!raw) return 'Just now';
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? 'Just now' : dateLabel.format(d) + ' IST';
}

function friendlyAuth(error, mode) {
  switch (error?.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email or password is incorrect';
    case 'auth/invalid-email':
      return mode === 'signin' ? 'Email or password is incorrect' : 'Enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'User already exists. Please sign in';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'Choose a stronger password with at least 8 characters.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Authentication yet.';
    case 'auth/unauthorized-domain':
      return 'Add ' + location.hostname + ' to Firebase Authentication Authorized Domains.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return error?.inIframe
        ? 'Google pop-up sign-in is blocked inside this embedded preview. Open the page in a new browser tab or sign in with email & password.'
        : 'Google sign-in was cancelled before completing.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by the browser. Allow pop-ups for this site and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using password sign-in. Sign in with your email and password.';
    case 'auth/network-request-failed':
      return 'Network error during sign-in. Check your connection and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a few minutes and try again.';
    default:
      return 'This account request did not go through. Check your details and try again.';
  }
}

function setAuthMode(mode) {
  authMode = mode;
  show('portal-auth');
  const signup = mode === 'signup';
  const recover = mode === 'recover';
  $('auth-heading').textContent = signup
    ? 'Create your owner account'
    : recover
      ? 'Reset your password'
      : 'Owner sign in';
  $('owner-password-label').hidden = recover;
  $('owner-password').required = !recover;
  $('owner-password').minLength = signup ? 8 : 1;
  $('owner-password').autocomplete = signup ? 'new-password' : 'current-password';
  $('owner-password').value = '';
  $('owner-password-help').hidden = !signup;
  $('owner-auth-submit').textContent = signup ? 'Create owner account' : recover ? 'Send reset link' : 'Sign in';
  $('owner-google-auth').hidden = recover;
  $('owner-switch-mode').textContent = signup
    ? 'Already have an owner account? Sign in'
    : recover
      ? 'Back to sign in'
      : 'New to RAVY? Create an owner account';
  $('owner-forgot').hidden = mode !== 'signin';
  $('portal-sign-out').hidden = true;
}

function showVerificationScreen(email) {
  user = undefined;
  $('owner-password').value = '';
  $('portal-sign-out').hidden = true;
  $('verify-message').textContent = 'We have sent you a verification email to ' + email + '. Please verify it and log in.';
  show('portal-verify');
  setStatus();
  $('verify-login-btn').focus();
}

function collectFormValues() {
  return {
    ownerName: $('app-owner-name').value.trim(),
    designation: $('app-designation').value.trim(),
    phone: $('app-phone').value.trim(),
    alternatePhone: $('app-alt-phone').value.trim(),
    city: $('app-city').value,
    businessName: $('app-business-name').value.trim(),
    category: $('app-category').value,
    operatingSince: $('app-since').value.trim(),
    summary: $('app-summary').value.trim(),
    locality: $('app-locality').value.trim(),
    priceRange: $('app-price-range').value.trim(),
    address: $('app-address').value.trim(),
    nearbyColleges: $('app-colleges').value.trim(),
    mapUrl: $('app-map-url').value.trim(),
    docPaths: [...uploadedDocPaths],
    acceptedTerms: $('app-accept-terms').checked,
  };
}

function renderDocumentList(editable) {
  const list = $('app-doc-list');
  if (!uploadedDocPaths.length) {
    list.replaceChildren(make('p', 'No verification documents uploaded yet.', 'portal-help'));
    return;
  }
  list.replaceChildren(...uploadedDocPaths.map((path) => {
    const card = make('div', undefined, 'portal-list-card');
    const row = make('div', undefined, 'portal-card-header');
    row.append(make('span', path.split('/').at(-1) || path));
    if (editable) {
      const rm = make('button', 'Remove', 'plain');
      rm.type = 'button';
      rm.addEventListener('click', () => {
        uploadedDocPaths = uploadedDocPaths.filter(p => p !== path);
        renderDocumentList(editable);
      });
      row.append(rm);
    }
    card.append(row);
    return card;
  }));
}

function renderPreviewSummary() {
  const vals = collectFormValues();
  const box = $('app-review-preview');
  box.replaceChildren(
    make('h3', vals.businessName || 'Business Name (required)'),
    make('p', `${CATEGORY_LABELS[vals.category] || vals.category} · ${CITY_LABELS[vals.city] || vals.city}${vals.locality ? ' · ' + vals.locality : ''}`),
    make('p', `Owner: ${vals.ownerName || 'Not entered'}${vals.designation ? ' (' + vals.designation + ')' : ''}`),
    make('p', `Private contact: ${vals.phone || 'Not entered'} · ${user?.email || ''}`),
    make('p', `Address: ${vals.address || 'Not entered'}`),
    make('p', `Price range: ${vals.priceRange || 'Not specified'} · Documents attached: ${uploadedDocPaths.length}`),
    make('p', vals.summary || 'No summary added yet.', 'portal-help')
  );
}

function isEditableStatus(status) {
  return !status || ['draft', 'more_info_required', 'rejected'].includes(status);
}

function setStep(stepNum) {
  currentStep = Math.min(5, Math.max(1, stepNum));
  $('wizard-step-label').textContent = `Step ${currentStep} of 5`;
  for (const tab of document.querySelectorAll('[data-step]')) {
    tab.setAttribute('aria-pressed', String(Number(tab.dataset.step) === currentStep));
  }
  for (const panel of document.querySelectorAll('[data-step-panel]')) {
    panel.hidden = Number(panel.dataset.stepPanel) !== currentStep;
  }
  const editable = isEditableStatus(currentApp?.status);
  $('step-prev').hidden = currentStep === 1;
  $('step-next').hidden = currentStep === 5;
  $('app-save-draft').hidden = !editable;
  $('app-submit-btn').hidden = currentStep !== 5 || !editable;
  if (currentStep === 5) renderPreviewSummary();
}

function applyApplicationToForm(app) {
  currentApp = app;
  const status = app?.status || 'draft';
  const pill = $('owner-app-status-pill');
  pill.textContent = STATUS_LABELS[status] || status;
  pill.dataset.state = status === 'approved' ? 'approved' : ['rejected', 'suspended'].includes(status) ? 'rejected' : '';

  const summaries = {
    draft: 'Save your progress at any time and submit Step 5 when ready for RAVY team review.',
    submitted: 'Application submitted! The RAVY verification team will review your submission shortly.',
    under_review: 'A RAVY team member is currently reviewing your application.',
    more_info_required: 'RAVY requested updates. Read the feedback below, update your form, and resubmit.',
    approved: 'Your business owner account is approved! You can now proceed to listing management.',
    rejected: 'Your application was not approved. Review the team note below, update details, and resubmit.',
    suspended: 'Your owner account is currently suspended. Contact RAVY support for details.',
  };
  $('owner-status-summary').textContent = (summaries[status] || '') + (app?.updatedAt ? ` (Last updated: ${formatDate(app.updatedAt)})` : '');

  const feedback = $('owner-review-feedback');
  if (app?.reviewNote) {
    feedback.textContent = 'RAVY Review Note: ' + app.reviewNote;
    feedback.dataset.kind = status === 'rejected' || status === 'more_info_required' ? 'error' : 'info';
    feedback.hidden = false;
  } else {
    feedback.hidden = true;
  }

  $('owner-listings-gate').textContent = status === 'approved'
    ? 'Your owner account is verified and approved. Property listing creation & availability controls unlock in Phase 3.'
    : 'Once your business owner application is approved by the RAVY verification team, your account can publish and manage property listings.';

  $('app-owner-name').value = app?.ownerName || user?.displayName || '';
  $('app-designation').value = app?.designation || '';
  $('app-phone').value = app?.phone || '';
  $('app-alt-phone').value = app?.alternatePhone || '';
  $('app-city').value = app?.city || 'navi-mumbai';
  $('app-email').value = user?.email || '';
  $('app-business-name').value = app?.businessName || '';
  $('app-category').value = app?.category || 'housing';
  $('app-since').value = app?.operatingSince || '';
  $('app-summary').value = app?.summary || '';
  $('app-locality').value = app?.locality || '';
  $('app-price-range').value = app?.priceRange || '';
  $('app-address').value = app?.address || '';
  $('app-colleges').value = app?.nearbyColleges || '';
  $('app-map-url').value = app?.mapUrl || '';
  $('app-accept-terms').checked = Boolean(app?.acceptedTerms);
  uploadedDocPaths = Array.isArray(app?.docPaths) ? [...app.docPaths] : [];

  const editable = isEditableStatus(status);
  for (const el of $('owner-application-form').querySelectorAll('input, select, textarea')) {
    if (el.id === 'app-email') continue;
    el.disabled = !editable;
  }
  $('app-doc-upload').disabled = !editable;
  renderDocumentList(editable);
  setStep(status === 'submitted' || status === 'under_review' || status === 'approved' ? 5 : currentStep);
}

async function openDashboard(signedInUser) {
  user = signedInUser;
  show('portal-dashboard');
  $('portal-sign-out').hidden = false;
  setStatus('Loading your business application…');
  try {
    const app = await db.getOwnerApplication();
    applyApplicationToForm(app);
    setStatus('');
  } catch (error) {
    console.error(error);
    applyApplicationToForm(null);
    setStatus('Could not load existing owner application. Make sure updated Firestore rules are deployed to ravytest.', 'error');
  }
}

async function persistApplication(submit) {
  const vals = collectFormValues();
  if (submit) {
    if (!vals.ownerName || !vals.phone || !vals.businessName || !vals.locality || !vals.address) {
      setStatus('Complete Owner Name, Phone, Business Name, Locality, and Address before submitting.', 'error', true);
      return;
    }
    if (!vals.acceptedTerms) {
      setStatus('Confirm the RAVY intermediary policy checkbox before submitting.', 'error', true);
      return;
    }
  } else {
    if (!vals.ownerName) vals.ownerName = user?.displayName || 'Owner';
    if (!vals.phone) vals.phone = '+910000000000';
    if (!vals.businessName) vals.businessName = 'Draft Business';
  }

  $('app-save-draft').disabled = true;
  $('app-submit-btn').disabled = true;
  setStatus(submit ? 'Submitting application for admin review…' : 'Saving draft…');
  try {
    const saved = await db.saveOwnerApplication(vals, submit);
    applyApplicationToForm(saved);
    setStatus(
      submit
        ? 'Application submitted! The RAVY verification team will review your business details soon.'
        : 'Draft saved to Firestore.',
      'info',
      true
    );
  } catch (error) {
    console.error(error);
    setStatus('Could not save application. Check all required fields and ensure updated Firestore rules are deployed.', 'error', true);
  } finally {
    $('app-save-draft').disabled = false;
    $('app-submit-btn').disabled = false;
  }
}

// Event Listeners
for (const tab of document.querySelectorAll('[data-step]')) {
  tab.addEventListener('click', () => setStep(Number(tab.dataset.step)));
}

$('step-prev').addEventListener('click', () => setStep(currentStep - 1));
$('step-next').addEventListener('click', () => setStep(currentStep + 1));
$('app-save-draft').addEventListener('click', () => void persistApplication(false));

$('owner-application-form').addEventListener('submit', (event) => {
  event.preventDefault();
  void persistApplication(true);
});

$('app-doc-upload').addEventListener('click', async () => {
  const file = $('app-doc-input').files?.[0];
  const note = $('app-doc-status');
  if (!file) {
    note.textContent = 'Select a JPG, PNG, WebP, or PDF file first.';
    return;
  }
  if (uploadedDocPaths.length >= 5) {
    note.textContent = 'Maximum 5 verification documents allowed.';
    return;
  }
  $('app-doc-upload').disabled = true;
  note.textContent = 'Uploading document…';
  try {
    const res = await db.uploadOwnerDocument(file);
    uploadedDocPaths.push(res.docPath);
    $('app-doc-input').value = '';
    renderDocumentList(isEditableStatus(currentApp?.status));
    note.textContent = `Uploaded ${res.name}. Click Save draft or Submit to attach it.`;
  } catch (error) {
    note.textContent = error?.code === 'storage/unauthorized'
      ? 'Document upload requires Firebase Storage rules to be deployed to ravytest.'
      : (error?.message || 'Could not upload document.');
  } finally {
    $('app-doc-upload').disabled = false;
  }
});

$('owner-switch-mode').addEventListener('click', () => {
  setStatus();
  setAuthMode(authMode === 'signup' ? 'signin' : 'signup');
});

$('owner-forgot').addEventListener('click', () => {
  setStatus();
  setAuthMode('recover');
});

$('verify-login-btn').addEventListener('click', () => {
  setStatus();
  setAuthMode('signin');
});

$('owner-auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!db) return;
  const email = $('owner-email').value.trim();
  const password = $('owner-password').value;
  $('owner-auth-submit').disabled = true;
  $('owner-google-auth').disabled = true;
  setStatus('');

  try {
    if (authMode === 'recover') {
      await db.reset(email);
      setAuthMode('signin');
      setStatus('If an account exists for that email, a password reset link has been sent.');
      return;
    }
    if (authMode === 'signup') {
      const res = await db.signup(email, password);
      showVerificationScreen(res.email || email);
      return;
    }
    const signedIn = await db.signin(email, password);
    await openDashboard(signedIn);
  } catch (error) {
    if (error?.code === 'auth/email-unverified') {
      showVerificationScreen(error.email || email);
    } else {
      setStatus(friendlyAuth(error, authMode), 'error');
    }
  } finally {
    $('owner-auth-submit').disabled = false;
    $('owner-google-auth').disabled = false;
  }
});

$('owner-google-auth').addEventListener('click', async () => {
  if (!db) return;
  $('owner-google-auth').disabled = true;
  $('owner-auth-submit').disabled = true;
  setStatus('');
  try {
    const signedIn = await db.signinWithGoogle();
    await openDashboard(signedIn);
  } catch (error) {
    if (error?.code === 'auth/email-unverified') {
      showVerificationScreen(error.email || '');
    } else {
      setStatus(friendlyAuth(error, 'google'), 'error');
    }
  } finally {
    $('owner-google-auth').disabled = false;
    $('owner-auth-submit').disabled = false;
  }
});

$('portal-sign-out').addEventListener('click', async () => {
  if (!db) return;
  await db.signout().catch(() => {});
  user = undefined;
  currentApp = null;
  setAuthMode('signin');
  setStatus('You have signed out.');
});

async function init() {
  try {
    db = await client({ role: 'owner' });
    const current = await db.getUser();
    if (current) {
      await openDashboard(current);
    } else {
      setAuthMode(authMode);
      setStatus('');
    }
  } catch {
    setAuthMode(authMode);
    setStatus('Owner portal could not be initialized.', 'error');
  }
}

void init();
