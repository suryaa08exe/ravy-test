import { client } from './portal-client.js';
import { hydrateIcons, iconHTML, AMENITY_CATALOG } from './icons.js';
import { REVIEW_CATEGORIES, privacySafeName, starsHTML, formatReviewDate } from './reviews-core.js';
import { mountMobileMenu } from './mobile-nav.js';

const $ = (id) => document.getElementById(id);
hydrateIcons();
mountMobileMenu();

const amenityPicker = $('lst-amenity-picker');
if (amenityPicker) {
  amenityPicker.innerHTML = AMENITY_CATALOG.map((a) =>
    `<label class="amenity-check"><input type="checkbox" name="amenityId" value="${a.id}">${iconHTML(a.icon, 15)}<span>${a.label}</span></label>`
  ).join('');
}

const dateLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

const STATUS_LABELS = {
  draft: 'Draft',
  submitted: 'Submitted for Review',
  under_review: 'Under Review',
  more_info_required: 'More Information Required',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
  pending: 'Pending Review',
  changes_requested: 'Changes Requested',
};

const CITY_LABELS = {
  'navi-mumbai': 'Navi Mumbai',
  mumbai: 'Mumbai',
  pune: 'Pune',
  bengaluru: 'Bengaluru',
  delhi: 'Delhi',
};

const CATEGORY_LABELS = {
  housing: 'PG / Hostel',
  food: 'Mess / Tiffin',
  'student-services': 'Student Service',
  other: 'Other / Event',
};

const AVAIL_LABELS = {
  available: 'Available',
  limited: 'Limited Availability',
  unavailable: 'Fully Occupied',
  ask: 'Temporarily Unavailable',
};

const dashboardMode = location.pathname === '/owner-dashboard' || location.pathname === '/owner';
const sections = ['portal-auth', 'portal-verify', 'portal-dashboard'];

let db, user, currentApp;
let authMode = dashboardMode ? 'signin' : 'signup';
let currentStep = 1;
let uploadedDocPaths = [];
let ownerListings = [];
let ownerEnquiries = [];
let ownerReviews = [];
let editingPhotoPaths = [];
let activeOwnerTab = 'overview';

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

const setLstStatus = (message = '', kind = 'info') => {
  const node = $('lst-status');
  node.textContent = message;
  node.dataset.kind = kind;
  node.hidden = !message;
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

function switchOwnerTab(tab) {
  activeOwnerTab = tab;
  for (const btn of document.querySelectorAll('[data-owner-tab]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.ownerTab === tab));
  }
  for (const panel of document.querySelectorAll('[data-owner-panel]')) {
    panel.hidden = panel.dataset.ownerPanel !== tab;
  }
}

function updateStats() {
  const live = ownerListings.filter(l => l.status === 'approved' && l.active !== false).length;
  const pending = ownerListings.filter(l => l.status === 'pending').length;
  $('own-stat-total').textContent = String(ownerListings.length);
  $('own-stat-live').textContent = String(live);
  $('own-stat-pending').textContent = String(pending);
  $('own-stat-enquiries').textContent = String(ownerEnquiries.length);

  $('an-live').textContent = String(live);
  $('an-enq-total').textContent = String(ownerEnquiries.length);
  $('an-enq-avail').textContent = String(ownerEnquiries.filter(e => e.status === 'available').length);
  $('an-enq-closed').textContent = String(ownerEnquiries.filter(e => e.status === 'closed').length);
  $('an-reviews').textContent = String(ownerReviews.length);
}

// --- 5-step Application ---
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
    draft: 'Save your progress at any time and submit Step 5 when ready for RAVY verification.',
    submitted: 'Application submitted! The RAVY verification team will review your submission shortly.',
    under_review: 'A RAVY reviewer is currently inspecting your application.',
    more_info_required: 'RAVY requested updates. Read the feedback below, update your form, and resubmit.',
    approved: 'Your business owner account is approved. Manage your listings and availability in My Listings.',
    rejected: 'Your application was not approved. Review the note below, update details, and resubmit.',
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
    ? 'Your business is verified. Create listings, upload photos, update availability, and reply to routed enquiries.'
    : 'Complete and submit your 5-step application first. You can prepare drafts in My Listings; RAVY approves them after verifying your business.';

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

// --- Category-Specific Listing CRUD ---
function syncCategoryFields() {
  const cat = $('lst-category').value;
  $('lst-cat-housing').hidden = cat !== 'housing';
  $('lst-cat-food').hidden = cat !== 'food';
  $('lst-cat-services').hidden = !['student-services', 'other'].includes(cat);
}

function renderListingPhotos() {
  const list = $('lst-photo-list');
  if (!editingPhotoPaths.length) {
    list.replaceChildren(make('p', 'No photos attached yet.', 'portal-help'));
    return;
  }
  list.replaceChildren(...editingPhotoPaths.map(path => {
    const card = make('div', undefined, 'portal-list-card');
    const row = make('div', undefined, 'portal-card-header');
    row.append(make('span', path.split('/').at(-1) || path));
    const rm = make('button', 'Remove', 'plain');
    rm.type = 'button';
    rm.addEventListener('click', () => {
      editingPhotoPaths = editingPhotoPaths.filter(p => p !== path);
      renderListingPhotos();
    });
    row.append(rm);
    card.append(row);
    return card;
  }));
}

function setSelectedAmenityIds(list) {
  const byId = new Set(AMENITY_CATALOG.map((a) => a.id));
  const byLabel = new Map(AMENITY_CATALOG.map((a) => [a.label.toLowerCase(), a.id]));
  const selected = new Set();
  const extras = [];
  for (const raw of (Array.isArray(list) ? list : [])) {
    const val = String(raw || '').trim();
    if (!val) continue;
    const low = val.toLowerCase();
    if (byId.has(low)) selected.add(low);
    else if (byLabel.has(low)) selected.add(byLabel.get(low));
    else extras.push(val);
  }
  for (const box of document.querySelectorAll('#lst-amenity-picker input[type="checkbox"]')) {
    box.checked = selected.has(box.value);
  }
  $('lst-amenities').value = extras.join(', ');
}

function getSelectedAmenitiesPayload() {
  const chosen = [...document.querySelectorAll('#lst-amenity-picker input[type="checkbox"]:checked')].map((b) => b.value);
  const extras = $('lst-amenities').value.split(',').map((s) => s.trim()).filter(Boolean);
  return [...new Set([...chosen, ...extras])].slice(0, 30);
}

function clearListingForm() {
  $('lst-id').value = '';
  $('owner-listing-form').reset();
  $('owner-listing-form-title').textContent = 'Create a new listing';
  $('lst-category').value = currentApp?.category || 'housing';
  $('lst-city').value = currentApp?.city || 'navi-mumbai';
  setSelectedAmenityIds([]);
  editingPhotoPaths = [];
  syncCategoryFields();
  renderListingPhotos();
  setLstStatus('');
}

function editListing(item) {
  $('lst-id').value = item.id;
  $('owner-listing-form-title').textContent = 'Edit listing: ' + (item.business_name || '');
  $('lst-name').value = item.business_name || '';
  $('lst-category').value = item.category || 'housing';
  $('lst-city').value = item.city || 'navi-mumbai';
  $('lst-locality').value = item.locality || '';
  $('lst-colleges').value = item.nearby_colleges || '';
  $('lst-address').value = item.address || '';
  $('lst-price').value = item.price_inr ?? '';
  $('lst-unit').value = item.price_unit || 'per_month';
  $('lst-deposit').value = item.deposit_inr ?? '';
  $('lst-availability').value = item.availability || 'ask';
  setSelectedAmenityIds(item.amenities);
  $('lst-description').value = item.description || '';
  $('lst-rules').value = item.rules || '';
  const m = item.meta || {};
  $('meta-room-types').value = m.room_types || '';
  $('meta-ac').value = m.ac || '';
  $('meta-food').value = m.food || '';
  $('meta-facilities').value = m.facilities || '';
  $('meta-diet').value = m.diet || '';
  $('meta-timings').value = m.timings || '';
  $('meta-delivery').value = m.delivery || '';
  $('meta-trial').value = m.trial || '';
  $('meta-service-type').value = m.service_type || '';
  $('meta-hours').value = m.hours || '';
  editingPhotoPaths = Array.isArray(item.photo_paths) ? [...item.photo_paths] : [];
  syncCategoryFields();
  renderListingPhotos();
  switchOwnerTab('listings');
  $('owner-listing-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderOwnerListings() {
  const box = $('owner-listings-list');
  if (!ownerListings.length) {
    box.replaceChildren(make('p', 'No listings created yet. Use the form above to add your first listing.', 'portal-help'));
    return;
  }
  box.replaceChildren(...ownerListings.map(item => {
    const card = make('article', undefined, 'portal-list-card');
    const head = make('div', undefined, 'portal-card-header');
    const left = make('div');
    left.append(
      make('p', `${CATEGORY_LABELS[item.category] || item.category} · ${CITY_LABELS[item.city] || item.city}`, 'eyebrow'),
      make('h3', item.business_name || 'Untitled')
    );
    const pill = make('span', item.active === false ? 'Deactivated' : (STATUS_LABELS[item.status] || item.status), 'portal-pill');
    pill.dataset.state = item.active === false ? 'unavailable' : item.status;
    head.append(left, pill);
    card.append(head);

    card.append(make('p', `${item.locality || ''} · ₹${Number(item.price_inr || 0).toLocaleString('en-IN')} (${String(item.price_unit || '').replace(/_/g, ' ')})`, 'tabular'));
    if (item.review_note) card.append(make('p', 'Review note: ' + item.review_note, 'portal-help'));

    const actions = make('div', undefined, 'portal-actions');
    const availSelect = make('select', undefined, 'owner-inline-select');
    availSelect.setAttribute('aria-label', 'Availability for ' + item.business_name);
    for (const [val, label] of Object.entries(AVAIL_LABELS)) {
      const opt = document.createElement('option');
      opt.value = val; opt.textContent = label;
      if ((item.availability || 'ask') === val) opt.selected = true;
      availSelect.append(opt);
    }
    availSelect.addEventListener('change', async () => {
      availSelect.disabled = true;
      try {
        await db.updateOwnerListingAvailability(item.id, { availability: availSelect.value });
        item.availability = availSelect.value;
        setLstStatus('Availability updated for ' + item.business_name + '.', 'success');
      } catch {
        setLstStatus('Could not update availability right now.', 'error');
      } finally {
        availSelect.disabled = false;
      }
    });
    const editBtn = make('button', 'Edit', 'outline');
    editBtn.type = 'button';
    editBtn.addEventListener('click', () => editListing(item));

    const toggleActiveBtn = make('button', item.active === false ? 'Reactivate' : 'Deactivate', 'plain');
    toggleActiveBtn.type = 'button';
    toggleActiveBtn.addEventListener('click', async () => {
      toggleActiveBtn.disabled = true;
      try {
        const nextActive = item.active === false;
        await db.updateOwnerListingAvailability(item.id, { active: nextActive });
        item.active = nextActive;
        updateStats();
        renderOwnerListings();
      } catch {
        setLstStatus('Could not change active status.', 'error');
        toggleActiveBtn.disabled = false;
      }
    });

    actions.append(availSelect, editBtn, toggleActiveBtn);
    card.append(actions);
    return card;
  }));
  renderAvailabilityPanel();
}

function renderAvailabilityPanel() {
  const box = $('owner-availability-list');
  if (!box) return;
  if (!ownerListings.length) {
    box.replaceChildren(make('p', 'No listings yet. Add a listing in My Listings to control availability here.', 'portal-help'));
    return;
  }
  box.replaceChildren(...ownerListings.map(item => {
    const card = make('article', undefined, 'portal-list-card');
    const head = make('div', undefined, 'portal-card-header');
    const left = make('div');
    left.append(
      make('h3', item.business_name || 'Untitled'),
      make('p', `${item.locality || ''} · ₹${Number(item.price_inr || 0).toLocaleString('en-IN')} / ${String(item.price_unit || '').replace(/^per_/, '')}`, 'portal-help tabular')
    );
    const pill = make('span', item.active === false ? 'Deactivated' : (STATUS_LABELS[item.status] || item.status), 'portal-pill');
    pill.dataset.state = item.active === false ? 'unavailable' : item.status;
    head.append(left, pill);
    card.append(head);
    const row = make('div', undefined, 'portal-actions');
    const sel = make('select', undefined, 'owner-inline-select');
    sel.setAttribute('aria-label', 'Quick availability for ' + item.business_name);
    for (const [val, label] of Object.entries(AVAIL_LABELS)) {
      const opt = document.createElement('option'); opt.value = val; opt.textContent = label;
      if ((item.availability || 'ask') === val) opt.selected = true;
      sel.append(opt);
    }
    sel.addEventListener('change', async () => {
      sel.disabled = true;
      try {
        await db.updateOwnerListingAvailability(item.id, { availability: sel.value });
        item.availability = sel.value;
        renderOwnerListings();
        setStatus('Availability updated for ' + item.business_name + '.', 'success');
      } catch {
        setStatus('Could not update availability.', 'error');
      } finally { sel.disabled = false; }
    });
    const toggle = make('button', item.active === false ? 'Reactivate listing' : 'Deactivate listing', 'outline');
    toggle.type = 'button';
    toggle.addEventListener('click', async () => {
      toggle.disabled = true;
      try {
        const nextActive = item.active === false;
        await db.updateOwnerListingAvailability(item.id, { active: nextActive });
        item.active = nextActive;
        updateStats();
        renderOwnerListings();
      } catch {
        setStatus('Could not change active status.', 'error');
        toggle.disabled = false;
      }
    });
    row.append(sel, toggle);
    card.append(row);
    return card;
  }));
}

function renderOwnerEnquiries() {
  const box = $('owner-enquiries-list');
  if (!ownerEnquiries.length) {
    box.replaceChildren(make('p', 'No routed enquiries yet. Enquiries forwarded by RAVY appear here without exposing private student contact details unnecessarily.', 'portal-help'));
    return;
  }
  box.replaceChildren(...ownerEnquiries.map(enq => {
    const card = make('article', undefined, 'portal-list-card');
    const head = make('div', undefined, 'portal-card-header');
    const left = make('div');
    left.append(
      make('p', `Ref ${enq.refCode || 'REF'} · ${formatDate(enq.created_at)}`, 'eyebrow tabular'),
      make('h3', enq.listingTitle || 'Listing enquiry')
    );
    const pill = make('span', enq.status || 'new', 'portal-pill');
    pill.dataset.state = enq.status || 'new';
    head.append(left, pill);
    card.append(head);
    if (enq.summary) card.append(make('p', enq.summary));

    const form = make('form', undefined, 'portal-form');
    form.method = 'post';
    const sel = make('select', undefined, 'owner-inline-select');
    for (const [val, label] of [['new', 'New'], ['contacted', 'Contacted'], ['available', 'Available'], ['unavailable', 'Not Available'], ['closed', 'Closed']]) {
      const opt = document.createElement('option'); opt.value = val; opt.textContent = label;
      if ((enq.status || 'new') === val) opt.selected = true;
      sel.append(opt);
    }
    const resp = document.createElement('textarea');
    resp.rows = 2; resp.maxLength = 1000;
    resp.placeholder = 'Optional follow-up note for RAVY (e.g., 2 twin rooms available from next month)…';
    resp.value = enq.owner_response || '';
    const saveBtn = make('button', 'Save update', 'outline');
    saveBtn.type = 'submit';
    const actions = make('div', undefined, 'portal-actions');
    actions.append(sel, saveBtn);
    form.append(resp, actions);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      saveBtn.disabled = true;
      try {
        await db.respondOwnerEnquiry(enq.id, { status: sel.value, owner_response: resp.value.trim() });
        enq.status = sel.value;
        enq.owner_response = resp.value.trim();
        updateStats();
        renderOwnerEnquiries();
      } catch {
        setStatus('Could not update enquiry right now.', 'error');
        saveBtn.disabled = false;
      }
    });
    card.append(form);
    return card;
  }));
}

function setOwnRvStatus(message = '', kind = 'info') {
  const node = $('own-rv-status');
  if (!node) return;
  node.textContent = message;
  node.dataset.kind = kind;
  node.hidden = !message;
}

function renderOwnerReviews() {
  const box = $('owner-reviews-list');
  if (!box) return;
  if (!ownerListings.length) {
    box.replaceChildren(make('p', 'Create and publish a listing first to receive student reviews.', 'portal-help'));
    return;
  }
  if (!ownerReviews.length) {
    box.replaceChildren(make('p', 'No published student reviews for your properties yet.', 'portal-help'));
    return;
  }
  const catMap = Object.fromEntries(REVIEW_CATEGORIES.map((c) => [c.key, c.label]));
  box.replaceChildren(...ownerReviews.map((rev) => {
    const card = make('article', undefined, 'portal-list-card');
    const head = make('div', undefined, 'portal-card-header');
    const left = make('div');
    const meta = [rev.listingTitle || 'Property', privacySafeName(rev.studentDisplayName), formatReviewDate(rev.createdAt)].filter(Boolean).join(' · ');
    left.append(
      make('p', meta, 'eyebrow'),
      make('h3', rev.reviewTitle || 'Student review')
    );
    const pill = make('span', rev.verificationStatus === 'verified_stay' ? 'Verified Stay' : 'Student review', 'portal-pill');
    if (rev.verificationStatus === 'verified_stay') pill.dataset.state = 'approved';
    head.append(left, pill);
    card.append(head);

    const scoreRow = make('div', undefined, 'rv-card-rating');
    const stars = make('span', undefined, 'rv-stars-row');
    stars.innerHTML = starsHTML(rev.overallRating, 14);
    const scoreTxt = make('span', `${Number(rev.overallRating || 0).toFixed(1)} / 5`, 'tabular');
    scoreRow.append(stars, scoreTxt);
    card.append(scoreRow);

    if (rev.stayPeriod) card.append(make('p', 'Stay period: ' + rev.stayPeriod, 'portal-help'));
    card.append(make('p', rev.reviewText || '', 'rv-card-body'));

    if (rev.categoryRatings && typeof rev.categoryRatings === 'object') {
      const chips = make('div', undefined, 'rv-card-cats');
      for (const [k, v] of Object.entries(rev.categoryRatings)) {
        if (!catMap[k] || !Number.isFinite(Number(v))) continue;
        chips.append(make('span', `${catMap[k]} ${Number(v)}/5`, 'rv-card-cat'));
      }
      if (chips.childNodes.length) card.append(chips);
    }

    const form = make('form', undefined, 'portal-form');
    form.method = 'post';
    const label = make('label', rev.ownerResponse?.text ? 'Edit your public Owner Response' : 'Post a public Owner Response');
    const ta = document.createElement('textarea');
    ta.rows = 2;
    ta.maxLength = 1200;
    ta.required = true;
    ta.placeholder = 'Thank the student or share helpful context about improvements…';
    ta.value = rev.ownerResponse?.text || '';
    label.append(ta);

    const actions = make('div', undefined, 'portal-actions');
    const btn = make('button', rev.ownerResponse?.text ? 'Update response' : 'Publish response', 'primary');
    btn.type = 'submit';
    actions.append(btn);
    form.append(label, actions);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = ta.value.trim();
      if (body.length < 2) {
        setOwnRvStatus('Please write a short response before publishing.', 'error');
        return;
      }
      btn.disabled = true;
      setOwnRvStatus('Publishing owner response…', 'info');
      try {
        const authorLabel = currentApp?.businessName || 'Property Owner';
        const updated = await db.postOwnerReviewResponse(rev.id, { text: body, authorLabel });
        if (updated) {
          ownerReviews = ownerReviews.map((x) => (x.id === rev.id ? updated : x));
        }
        renderOwnerReviews();
        setOwnRvStatus('Your public Owner Response has been published.', 'success');
      } catch (err) {
        setOwnRvStatus(err?.message || 'Could not publish response right now.', 'error');
        btn.disabled = false;
      }
    });

    card.append(form);
    return card;
  }));
}

async function openDashboard(signedInUser) {
  user = signedInUser;
  show('portal-dashboard');
  $('portal-sign-out').hidden = false;
  setStatus('Loading your owner workspace…');
  try {
    const [app, listRows, enqRows] = await Promise.all([
      db.getOwnerApplication().catch(() => null),
      db.listOwnerListings().catch(() => []),
      db.listOwnerEnquiries().catch(() => []),
    ]);
    ownerListings = listRows || [];
    ownerEnquiries = enqRows || [];
    ownerReviews = await db.listOwnerPropertyReviews(ownerListings.map((l) => l.id)).catch(() => []);
    applyApplicationToForm(app);
    clearListingForm();
    renderOwnerListings();
    renderOwnerEnquiries();
    renderOwnerReviews();
    updateStats();
    switchOwnerTab(app?.status === 'approved' ? 'overview' : 'application');
    setStatus('');
  } catch (error) {
    console.error(error);
    applyApplicationToForm(null);
    setStatus('Could not load owner workspace. Ensure Firestore rules are deployed to ravytest.', 'error');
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
  setStatus(submit ? 'Submitting application for review…' : 'Saving draft…');
  try {
    const saved = await db.saveOwnerApplication(vals, submit);
    applyApplicationToForm(saved);
    setStatus(submit ? 'Application submitted! RAVY will review your details shortly.' : 'Draft saved.', 'success', true);
  } catch (error) {
    console.error(error);
    setStatus('Could not save application. Check required fields and Firestore rules.', 'error', true);
  } finally {
    $('app-save-draft').disabled = false;
    $('app-submit-btn').disabled = false;
  }
}

// Listeners
for (const btn of document.querySelectorAll('[data-owner-tab]')) {
  btn.addEventListener('click', () => switchOwnerTab(btn.dataset.ownerTab));
}
$('go-application-btn').addEventListener('click', () => switchOwnerTab('application'));
$('go-listings-btn').addEventListener('click', () => switchOwnerTab('listings'));
for (const tab of document.querySelectorAll('[data-step]')) {
  tab.addEventListener('click', () => setStep(Number(tab.dataset.step)));
}
$('step-prev').addEventListener('click', () => setStep(currentStep - 1));
$('step-next').addEventListener('click', () => setStep(currentStep + 1));
$('app-save-draft').addEventListener('click', () => void persistApplication(false));
$('owner-application-form').addEventListener('submit', (e) => { e.preventDefault(); void persistApplication(true); });
$('lst-category').addEventListener('change', syncCategoryFields);
$('lst-new-btn').addEventListener('click', clearListingForm);
$('lst-cancel-btn').addEventListener('click', clearListingForm);

$('lst-photo-upload').addEventListener('click', async () => {
  const file = $('lst-photo-input').files?.[0];
  const note = $('lst-photo-status');
  if (!file) { note.textContent = 'Select a JPG, PNG, or WebP image first.'; return; }
  if (editingPhotoPaths.length >= 6) { note.textContent = 'Maximum 6 photos allowed per listing.'; return; }
  if (!$('lst-id').value) $('lst-id').value = crypto.randomUUID();
  $('lst-photo-upload').disabled = true;
  note.textContent = 'Uploading photo…';
  try {
    const res = await db.uploadListingPhoto($('lst-id').value, file);
    editingPhotoPaths.push(res.photoPath);
    $('lst-photo-input').value = '';
    renderListingPhotos();
    note.textContent = `Uploaded ${res.name}. Save the listing to attach it.`;
  } catch (err) {
    note.textContent = err?.code === 'storage/unauthorized'
      ? 'Photo upload requires Firebase Storage rules deployed to ravytest.'
      : (err?.message || 'Could not upload photo.');
  } finally {
    $('lst-photo-upload').disabled = false;
  }
});

$('owner-listing-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('lst-submit-btn');
  btn.disabled = true;
  setLstStatus('Saving listing for review…', 'info');
  try {
    const meta = {};
    const cat = $('lst-category').value;
    if (cat === 'housing') {
      meta.room_types = $('meta-room-types').value.trim();
      meta.ac = $('meta-ac').value.trim();
      meta.food = $('meta-food').value.trim();
      meta.facilities = $('meta-facilities').value.trim();
    } else if (cat === 'food') {
      meta.diet = $('meta-diet').value.trim();
      meta.timings = $('meta-timings').value.trim();
      meta.delivery = $('meta-delivery').value.trim();
      meta.trial = $('meta-trial').value.trim();
    } else {
      meta.service_type = $('meta-service-type').value.trim();
      meta.hours = $('meta-hours').value.trim();
    }
    const saved = await db.saveOwnerListing({
      id: $('lst-id').value || undefined,
      business_name: $('lst-name').value.trim(),
      category: cat,
      city: $('lst-city').value,
      locality: $('lst-locality').value.trim(),
      address: $('lst-address').value.trim(),
      nearby_colleges: $('lst-colleges').value.trim(),
      price_inr: Number($('lst-price').value),
      price_unit: $('lst-unit').value,
      deposit_inr: $('lst-deposit').value === '' ? null : Number($('lst-deposit').value),
      availability: $('lst-availability').value,
      amenities: getSelectedAmenitiesPayload(),
      description: $('lst-description').value.trim(),
      rules: $('lst-rules').value.trim(),
      meta,
      photo_paths: editingPhotoPaths,
      active: true,
    });
    ownerListings = [saved, ...ownerListings.filter(x => x.id !== saved.id)];
    updateStats();
    renderOwnerListings();
    clearListingForm();
    setLstStatus('Listing saved and submitted for review!', 'success');
  } catch (err) {
    setLstStatus(err?.message || 'Could not save listing. Make sure your owner profile is saved first.', 'error');
  } finally {
    btn.disabled = false;
  }
});

$('own-enq-refresh').addEventListener('click', async () => {
  ownerEnquiries = await db.listOwnerEnquiries().catch(() => []);
  updateStats();
  renderOwnerEnquiries();
});

$('own-rv-refresh').addEventListener('click', async () => {
  setOwnRvStatus('Refreshing reviews…', 'info');
  ownerReviews = await db.listOwnerPropertyReviews(ownerListings.map((l) => l.id)).catch(() => []);
  updateStats();
  renderOwnerReviews();
  setOwnRvStatus('');
});

$('app-doc-upload').addEventListener('click', async () => {
  const file = $('app-doc-input').files?.[0];
  const note = $('app-doc-status');
  if (!file) { note.textContent = 'Select a JPG, PNG, WebP, or PDF file first.'; return; }
  if (uploadedDocPaths.length >= 5) { note.textContent = 'Maximum 5 verification documents allowed.'; return; }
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

$('owner-switch-mode').addEventListener('click', () => { setStatus(); setAuthMode(authMode === 'signup' ? 'signin' : 'signup'); });
$('owner-forgot').addEventListener('click', () => { setStatus(); setAuthMode('recover'); });
$('verify-login-btn').addEventListener('click', () => { setStatus(); setAuthMode('signin'); });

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
    if (error?.code === 'auth/email-unverified') showVerificationScreen(error.email || email);
    else setStatus(friendlyAuth(error, authMode), 'error');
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
    if (error?.code === 'auth/email-unverified') showVerificationScreen(error.email || '');
    else setStatus(friendlyAuth(error, 'google'), 'error');
  } finally {
    $('owner-google-auth').disabled = false;
    $('owner-auth-submit').disabled = false;
  }
});

$('portal-sign-out').addEventListener('click', async () => {
  if (!db) return;
  await db.signout().catch(() => {});
  user = undefined; currentApp = null; ownerListings = []; ownerEnquiries = []; ownerReviews = [];
  setAuthMode('signin');
  setStatus('You have signed out.');
});

async function init() {
  try {
    db = await client({ role: 'owner' });
    const current = await db.getUser();
    if (current) await openDashboard(current);
    else { setAuthMode(authMode); setStatus(''); }
  } catch {
    setAuthMode(authMode);
    setStatus('Owner portal could not be initialized.', 'error');
  }
}

void init();
