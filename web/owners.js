import { client } from './portal-client.js';

const $ = (id) => document.getElementById(id);
const maxPhotos = 6;
const maxPhotoBytes = 5 * 1024 * 1024;
const photosMime = new Set(['image/jpeg', 'image/png', 'image/webp']);
const categoryLabels = { housing: 'Hostel / PG', food: 'Mess / Tiffin', 'student-services': 'Student services', other: 'Other' };
const cityLabels = { 'navi-mumbai': 'Navi Mumbai', mumbai: 'Mumbai', pune: 'Pune', bengaluru: 'Bengaluru' };
const statusLabels = { pending: 'Pending Verification', approved: 'Approved', rejected: 'Rejected', changes_requested: 'Changes requested' };
const availabilityLabels = { ask: 'Ask to confirm', available: 'Available', limited: 'Limited availability', unavailable: 'Currently unavailable' };
const priceLabels = { per_month: 'per month', per_day: 'per day', per_meal: 'per meal', per_service: 'per service' };
const enquiryLabels = { new: 'New', contacted: 'Contacted', closed: 'Closed' };
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const dateLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

const params = new URLSearchParams(location.search);
const adminNext = params.get('next') === 'admin';
const dashboardMode = location.pathname === '/owner-dashboard' || adminNext;
const sections = ['portal-auth', 'portal-verify', 'portal-profile', 'portal-dashboard', 'portal-editor'];

let db, user, profile, editor;
let authMode = dashboardMode ? 'signin' : 'signup';
let existingPhotos = [];
let listingBusy = false;
let listingRequest = 0;
let enquiriesRequest = 0;
let signOutWasRequested = false;
const listingNames = new Map();
const photoURLs = new Set();
function clearPhotos(){for(const url of photoURLs)URL.revokeObjectURL(url);photoURLs.clear();}

const show = (id) => { for (const section of sections) $(section).hidden = section !== id; };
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

function button(label, handler, classes = 'outline') {
  const node = make('button', label, classes);
  node.type = 'button';
  node.addEventListener('click', handler);
  return node;
}

function pill(value) {
  const node = make('span', statusLabels[value] || 'Pending Verification', 'portal-pill');
  node.dataset.state = value;
  return node;
}

function dashboardUrl() {
  const url = new URL('/owner-dashboard', location.origin);
  if (adminNext) url.searchParams.set('next', 'admin');
  return url.toString();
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
      return 'Google sign-in was cancelled.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by the browser. Allow pop-ups and try again.';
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
  const resend = mode === 'resend';
  const heading = signup ? 'Create your owner account' : recover ? 'Reset your password' : resend ? 'Resend verification' : 'Owner sign in';
  $('auth-heading').textContent = heading;
  $('owner-password-label').hidden = recover;
  $('owner-password').required = !recover;
  $('owner-password').minLength = signup ? 8 : 1;
  $('owner-password').autocomplete = signup ? 'new-password' : 'current-password';
  $('owner-password').value = '';
  $('owner-password-help').hidden = !signup;
  $('owner-password-help').textContent = 'Use at least 8 characters.';
  $('owner-auth-submit').textContent = signup ? 'Create account' : recover ? 'Send reset link' : resend ? 'Send verification link' : 'Sign in';
  $('owner-google-auth').hidden = recover || resend;
  $('owner-switch-mode').textContent = signup ? 'Already have an account? Sign in' : recover || resend ? 'Back to sign in' : 'New to RAVY? Create an account';
  $('owner-switch-mode').hidden = adminNext && !recover && !resend;
  $('owner-forgot').hidden = mode !== 'signin';
  $('owner-resend').hidden = true;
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

function signInView(message = '', kind = 'info') {
  user = undefined;
  profile = undefined;
  editor = undefined;
  existingPhotos = [];
  clearPhotos();
  listingNames.clear();
  ++listingRequest;
  ++enquiriesRequest;
  $('owner-listing-form').reset();
  $('owner-profile-form').reset();
  $('portal-listings').replaceChildren();
  $('portal-enquiry-list').replaceChildren();
  $('owner-photo-list').replaceChildren();
  $('portal-title').textContent = adminNext ? 'RAVY team sign-in' : dashboardMode ? 'Manage your business on RAVY.' : 'List your business on RAVY.';
  $('portal-intro').textContent = adminNext ? 'Sign in with your approved RAVY team account.' : 'Reach students looking for a place to stay, daily meals or local services. Create your account and submit a listing for review.';
  setAuthMode(dashboardMode ? 'signin' : 'signup');
  setStatus(message, kind);
}

async function openAccount(authUser) {
  if (!authUser) return signInView();
  user = authUser;
  $('portal-sign-out').hidden = false;
  if (adminNext) return location.replace('/ravy-admin');
  if (location.pathname !== '/owner-dashboard') {
    history.replaceState(null, '', '/owner-dashboard');
    document.title = 'Owner dashboard | RAVY';
  }
  $('portal-title').textContent = 'Manage your business on RAVY.';
  $('portal-intro').textContent = authUser.email ? 'Signed in as ' + authUser.email + '.' : 'Keep your listing details, photos and availability up to date.';
  if (db.authOnly) {
    await openDashboard();
    return;
  }
  try {
    const data = await db.getProfile(authUser.id);
    if (user?.id !== authUser.id) return;
    profile = data;
  } catch {
    if (user?.id !== authUser.id) return;
    show(null);
    return setStatus('We couldn’t load your owner profile. Refresh to try again.', 'error');
  }
  if (!profile) return openProfile();
  await openDashboard();
}

function openProfile() {
  if (!user) return;
  show('portal-profile');
  $('portal-profile-cancel').hidden = !profile;
  const form = $('owner-profile-form');
  form.elements.name.value = profile?.name || '';
  form.elements.phone.value = profile?.phone || '';
  $('profile-email').value = user.email || '';
  setStatus();
}

async function openDashboard(message = '') {
  if (!user || (!db.authOnly && !profile)) return;
  clearPhotos();
  show('portal-dashboard');
  setStatus(message);
  if (db.authOnly) {
    $('edit-owner-profile').hidden = true;
    $('new-listing').hidden = true;
    $('refresh-enquiries').hidden = true;
    $('portal-listings').replaceChildren(make('p', 'You are signed in. Listing storage is not enabled yet.', 'portal-notice'));
    $('portal-enquiry-list').replaceChildren(make('p', 'No enquiries yet.', 'portal-help'));
    return;
  }
  await loadListings();
  if (!$('portal-dashboard').hidden) await loadEnquiries();
}

async function loadListings() {
  if (!user) return;
  const request = ++listingRequest;
  const container = $('portal-listings');
  container.replaceChildren(make('p', 'Loading listings…', 'portal-help'));
  let data;
  try { data=await db.listOwned(); }
  catch { if(request===listingRequest)container.replaceChildren(make('p', 'Couldn’t load your listings. Refresh the page to try again.', 'portal-help'));return; }
  if (request !== listingRequest) return;
  listingNames.clear();
  if (!data.length) return container.replaceChildren(make('p', 'No listings yet. Add your first business to get started.', 'portal-notice'));
  container.replaceChildren(...data.map((listing) => {
    listingNames.set(listing.id, listing.business_name);
    const card = make('article', undefined, 'portal-list-card');
    const head = make('div', undefined, 'portal-card-header');
    head.append(make('h3', listing.business_name), pill(listing.status));
    card.append(head, make('p', [categoryLabels[listing.category], listing.locality, cityLabels[listing.city]].filter(Boolean).join(' · '), 'portal-help'));
    card.append(make('p', currency.format(Number(listing.price_inr)) + ' ' + (priceLabels[listing.price_unit] || '') + ' · ' + (availabilityLabels[listing.availability] || 'Ask to confirm')));
    if (listing.review_note) card.append(make('p', 'RAVY review note: ' + listing.review_note, 'portal-help'));
    const actions = make('div', undefined, 'portal-actions');
    const edit = button('Edit listing', () => openEditor(listing));
    edit.setAttribute('aria-label', 'Edit ' + listing.business_name);
    actions.append(edit);
    card.append(actions);
    return card;
  }));
}

async function loadEnquiries() {
  if (!user) return;
  const request = ++enquiriesRequest;
  const container = $('portal-enquiry-list');
  container.replaceChildren(make('p', 'Loading enquiries…', 'portal-help'));
  // Keep the owner view scoped even if an account also has admin privileges.
  const listingIds = Array.from(listingNames.keys());
  if (!listingIds.length) return container.replaceChildren(make('p', 'No enquiries for your listings yet.', 'portal-help'));
  let data;
  try { data=await db.listEnquiries(); }
  catch { if(request===enquiriesRequest)container.replaceChildren(make('p', 'Couldn’t load enquiries. Use Refresh to try again.', 'portal-help'));return; }
  if (request !== enquiriesRequest) return;
  if (!data.length) return container.replaceChildren(make('p', 'No enquiries yet.', 'portal-help'));
  container.replaceChildren(...data.map((entry) => {
    const card = make('article', undefined, 'portal-list-card');
    card.append(make('h3', listingNames.get(entry.listing_id) || 'Listing enquiry'));
    if (entry.message) card.append(make('p', entry.message));
    if (entry.created_at && !Number.isNaN(new Date(entry.created_at).getTime())) card.append(make('p', dateLabel.format(new Date(entry.created_at)) + ' IST', 'portal-help'));
    const actions = make('div', undefined, 'portal-actions');
    const label = make('label', 'Enquiry status');
    const select = make('select');
    for (const [value, name] of Object.entries(enquiryLabels)) {
      const option = make('option', name);
      option.value = value;
      option.selected = value === entry.status;
      select.append(option);
    }
    label.append(select);
    const save = button('Save status', async () => {
      if (!user) return;
      save.disabled = true;
      select.disabled = true;
      try {
        await db.updateEnquiry(entry.id,select.value);
        result.textContent = 'Status saved.';
      } catch { result.textContent = 'Couldn’t save that status. Refresh and try again.'; }
      finally { save.disabled = false; select.disabled = false; }
    });
    const result = make('p', '', 'portal-help');
    result.setAttribute('role', 'status');
    actions.append(label, save);
    card.append(actions, result);
    return card;
  }));
}

function openEditor(listing) {
  if (!user || !profile || listingBusy) return;
  editor = listing;
  existingPhotos = (listing?.photo_paths || []).slice();
  const form = $('owner-listing-form');
  form.reset();
  const inputs = form.elements;
  for (const key of ['business_name', 'category', 'city', 'locality', 'address', 'price_inr', 'price_unit', 'description', 'availability']) {
    if (listing?.[key] != null) inputs[key].value = listing[key];
  }
  if (listing?.amenities) inputs.amenities.value = listing.amenities.join(', ');
  $('editor-heading').textContent = listing ? 'Edit listing' : 'Add a listing';
  $('submit-owner-listing').textContent = listing ? 'Save and submit for review' : 'Submit for review';
  $('owner-photo-input-label').hidden = !db.storageEnabled;
  $('photos-help').textContent = db.storageEnabled ? 'Up to 6 JPEG, PNG or WebP photos, 5 MB each. Only the owner and RAVY reviewers can see them.' : 'Photo uploads are not enabled yet. You can submit your listing without photos.';
  $('photo-consent-label').hidden = true;
  form.elements.photo_consent.required = false;
  show('portal-editor');
  setStatus();
  drawPhotos();
  $('editor-heading').focus();
}

function drawPhotos() {
  clearPhotos();
  const list = $('owner-photo-list');
  const ownerId = user?.id;
  list.replaceChildren(...existingPhotos.map((path, index) => {
    const tile = make('div', undefined, 'portal-photo');
    const placeholder = make('span', 'Photo ' + (index + 1), 'portal-photo-fallback');
    tile.append(placeholder);
    if (db.storageEnabled) void db.picture(path).then(url => {
      if (user?.id!==ownerId||!tile.isConnected||$('portal-editor').hidden){URL.revokeObjectURL(url);return;}
      photoURLs.add(url);
      const photo = make('img');
      photo.alt = 'Business photo ' + (index + 1);
      photo.referrerPolicy = 'no-referrer';
      photo.addEventListener('error', () => photo.replaceWith(placeholder), { once: true });
      photo.src = url;
      placeholder.replaceWith(photo);
    }).catch(() => {});
    const remove = button('Remove photo', () => {
      if (listingBusy) return;
      existingPhotos = existingPhotos.filter((item) => item !== path);
      drawPhotos();
    }, 'plain');
    remove.setAttribute('aria-label', 'Remove business photo ' + (index + 1));
    tile.append(remove);
    return tile;
  }));
}

function safeField(form, key) { return String(form.get(key) || '').trim(); }

function imageBlob(file) {
  // Re-encode to strip embedded metadata, and cap dimensions on upload.
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      try {
        if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 65_000_000) throw new Error('Image exceeds dimensions');
        const canvas = document.createElement('canvas');
        const ratio = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) throw new Error('Canvas not available');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (!blob || blob.size > maxPhotoBytes) return reject(new Error('Could not prepare image'));
          resolve(blob);
        }, 'image/jpeg', .86);
      } catch (error) { reject(error); }
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image unreadable')); };
    image.src = url;
  });
}

function setListingBusy(busy) {
  listingBusy = busy;
  for (const control of $('owner-listing-form').querySelectorAll('input,textarea,select,button')) control.disabled = busy;
  $('back-to-dashboard').disabled = busy;
  $('portal-sign-out').disabled = busy;
}

async function saveListing(event) {
  event.preventDefault();
  if (!user || !profile || listingBusy) return;
  const form = event.currentTarget;
  const entries = new FormData(form);
  const list = [...$('owner-photo-input').files];
  const before = editor;
  const retained = [...existingPhotos];
  const core = Object.fromEntries(['business_name', 'category', 'city', 'locality', 'address', 'price_unit', 'description', 'availability'].map((key) => [key, safeField(entries, key)]));
  const amenities = [...new Set(safeField(entries, 'amenities').split(',').map((name) => name.trim()).filter(Boolean))];
  const price = safeField(entries, 'price_inr');
  if (Object.values(core).some((value) => !value) || !price || !Number.isFinite(Number(price))) return setStatus('Please fill in all required business details.', 'error', true);
  if (core.business_name.length < 2 || core.locality.length < 2 || core.address.length < 5 || core.description.length < 10) return setStatus('Enter a complete business name, address and description before submitting.', 'error', true);
  if (amenities.length > 30 || amenities.some((name) => name.length > 80)) return setStatus('Enter up to 30 amenities, each 80 characters or less.', 'error', true);
  if (retained.length + list.length > maxPhotos) return setStatus('You can have up to 6 photos. Remove one or choose fewer files.', 'error', true);
  if (list.some((file) => !photosMime.has(file.type) || !file.size || file.size > maxPhotoBytes)) return setStatus('Use JPEG, PNG or WebP files up to 5 MB each.', 'error', true);
  if (list.length && !db.storageEnabled) return setStatus('Photo uploads are not enabled yet. Submit without photos.', 'error', true);
  if (list.length && !form.elements.photo_consent.checked) return setStatus('Confirm you have permission to publish the selected photos.', 'error', true);

  setListingBusy(true);
  setStatus('Saving your listing…');
  const freshUploads = [];
  const body = { ...core, price_inr: Number(price), amenities };
  let inserted, savedStatus, stage = 'prepare', committed = false, submissionAttempted = false;
  try {
    const blobs = [];
    for (const file of list) blobs.push(await imageBlob(file));
    let row = before;
    if (!row) {
      stage = 'insert';
      row = await db.createListing(body);
      if (!row) throw new Error('Could not create listing');
      inserted = row;
    }
    if (blobs.length) setStatus('Uploading your business photos…');
    stage = 'upload';
    for (const blob of blobs) {
      const path = [user.id, row.id, crypto.randomUUID() + '.jpg'].join('/');
      await db.uploadPicture(path,blob);
      freshUploads.push(path);
    }
    if (before || freshUploads.length) {
      stage = 'save';
      const payload = { ...body, photo_paths: [...retained, ...freshUploads] };
      submissionAttempted = true;
      const saved = await db.editListing(row.id,row.revision,payload);
      if (!saved) throw new Error('Could not save listing');
      savedStatus = saved.status;
    }
    committed = true;
    // Never delete a file before it has been detached from the saved listing.
    const detached = (before?.photo_paths || []).filter((path) => !retained.includes(path));
    if (detached.length) await db.removePictures(detached).catch(() => {});
    const outcome = !savedStatus || savedStatus === 'pending' ? 'Listing submitted. It won’t go live until RAVY approves it.' : 'No review changes were needed. Current status: ' + (statusLabels[savedStatus] || 'Check your listing') + '.';
    await openDashboard(outcome);
    $('dashboard-heading').focus();
  } catch {
    // If the save was attempted, its response might have been lost. Do not
    // delete newly attached files until a fresh row read proves they are unused.
    if (!committed && freshUploads.length) {
      if (!submissionAttempted) await db.removePictures(freshUploads).catch(() => {});
      else {
        const latest = await db.getListing((before || inserted).id).catch(()=>null);
        if (Array.isArray(latest?.photo_paths)) {
          const unattached = freshUploads.filter((path) => !latest.photo_paths.includes(path));
          if (unattached.length) await db.removePictures(unattached).catch(() => {});
        }
      }
    }
    if (inserted) {
      await openDashboard('Your listing was created. We couldn’t confirm the photo upload. Open Edit listing to check the photos or try again.');
    } else if (stage === 'prepare') {
      setStatus('One of the selected photos could not be read. Try a different file.', 'error', true);
    } else if (stage === 'upload') {
      setStatus('We couldn’t upload your photos. Your previous listing is unchanged. Try again.', 'error', true);
    } else {
      setStatus('We couldn’t confirm the listing was saved. Go back to your listings and check its current details before trying again.', 'error', true);
    }
  } finally { setListingBusy(false); }
}

$('owner-switch-mode').addEventListener('click', () => {
  setAuthMode(['signup','recover','resend'].includes(authMode) ? 'signin' : 'signup');
  setStatus();
});
$('owner-forgot').addEventListener('click', () => {
  setAuthMode('recover');
  setStatus();
  $('owner-email').focus();
});
$('owner-resend').addEventListener('click', () => {
  setAuthMode('resend');
  setStatus();
  $('owner-email').focus();
});

$('verify-login-btn').addEventListener('click', () => {
  setAuthMode('signin');
  setStatus();
  $('owner-email').focus();
});

$('owner-google-auth').addEventListener('click', async () => {
  if (!db) return;
  const googleBtn = $('owner-google-auth');
  const submit = $('owner-auth-submit');
  googleBtn.disabled = true;
  submit.disabled = true;
  $('owner-switch-mode').disabled = true;
  $('owner-forgot').disabled = true;
  setStatus();
  try {
    const account = await db.signinWithGoogle();
    $('owner-password').value = '';
    await openAccount(account);
  } catch (error) {
    if (error?.code === 'auth/email-unverified') {
      showVerificationScreen(error.email || '');
    } else {
      setStatus(friendlyAuth(error, 'google'), 'error', true);
    }
  } finally {
    googleBtn.disabled = false;
    submit.disabled = false;
    $('owner-switch-mode').disabled = false;
    $('owner-forgot').disabled = false;
  }
});

$('owner-auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!db) return;
  const email = $('owner-email').value.trim();
  const password = $('owner-password').value;
  const confirmedMode = authMode;
  const submit = $('owner-auth-submit');
  const googleBtn = $('owner-google-auth');
  submit.disabled = true;
  googleBtn.disabled = true;
  $('owner-switch-mode').disabled = true;
  $('owner-forgot').disabled = true;
  $('owner-resend').disabled = true;
  setStatus();
  try {
    if (confirmedMode === 'signup') {
      const result = await db.signup(email, password);
      showVerificationScreen(result.email || email);
    } else if (confirmedMode === 'signin') {
      const account = await db.signin(email, password);
      $('owner-password').value = '';
      await openAccount(account);
    } else if (confirmedMode === 'recover') {
      await db.reset(email);
      setAuthMode('signin');
      setStatus('If the address has a RAVY account, a reset link is on its way.', 'info', true);
    } else if (confirmedMode === 'resend') {
      await db.resend(email, password, dashboardUrl());
      setAuthMode('signin');
      setStatus('If your account still needs verification, a link is on its way.', 'info', true);
    }
  } catch (error) {
    if (error?.code === 'auth/email-unverified') {
      showVerificationScreen(error.email || email);
    } else {
      setStatus(friendlyAuth(error, confirmedMode), 'error', true);
    }
  }
  finally {
    submit.disabled = false;
    googleBtn.disabled = false;
    $('owner-switch-mode').disabled = false;
    $('owner-forgot').disabled = false;
    $('owner-resend').disabled = false;
  }
});

$('portal-sign-out').addEventListener('click', async (event) => {
  if (!db || listingBusy) return;
  const button = event.currentTarget;
  button.disabled = true;
  signOutWasRequested = true;
  try {
    await db.signout();
    history.replaceState(null, '', dashboardUrl());
    signInView('You’re signed out.');
    setAuthMode('signin');
  } catch { setStatus('Couldn’t sign out. Try again.', 'error', true); }
  finally { button.disabled = false; signOutWasRequested = false; }
});

$('owner-profile-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!user) return;
  const form = event.currentTarget;
  const values = new FormData(form);
  const name = safeField(values, 'name');
  const phone = safeField(values, 'phone').replace(/[\s().-]/g, '');
  if (name.length < 2 || !/^\+?\d{7,16}$/.test(phone)) return setStatus('Enter your name and a valid phone number.', 'error', true);
  const submit = form.querySelector('button[type=submit]');
  submit.disabled = true;
  setStatus();
  try {
    const ownerId = user.id;
    const saved=await db.updateProfile(name,phone);
    if (!saved||user?.id!==ownerId||saved.id!==ownerId)throw new Error('Profile unavailable');
    profile=saved;
    await openDashboard('Contact details saved.');
    $('dashboard-heading').focus();
  } catch { setStatus('Couldn’t save your owner details. Try again.', 'error', true); }
  finally { submit.disabled = false; }
});

$('new-listing').addEventListener('click', () => openEditor());
$('edit-owner-profile').addEventListener('click', openProfile);
$('portal-profile-cancel').addEventListener('click', () => openDashboard());
$('back-to-dashboard').addEventListener('click', () => { if (!listingBusy) openDashboard(); });
$('cancel-owner-listing').addEventListener('click', () => { if (!listingBusy) openDashboard(); });
$('refresh-enquiries').addEventListener('click', loadEnquiries);
$('owner-listing-form').addEventListener('submit', saveListing);
$('owner-photo-input').addEventListener('change', (event) => {
  const hasFiles = Boolean(event.currentTarget.files.length);
  const consent = $('owner-listing-form').elements.photo_consent;
  $('photo-consent-label').hidden = !hasFiles;
  consent.required = hasFiles;
  consent.checked = false;
});

async function boot() {
  if (dashboardMode) document.title = adminNext ? 'RAVY team sign-in' : 'Owner dashboard | RAVY';
  try { db = await client(); }
  catch {
    setStatus('Owner registration isn’t open here yet. You can still browse the student marketplace.');
    return;
  }
  try {
    db.onSignedOut(()=>{if(user&&!signOutWasRequested)signInView('Your session ended. Sign in again.');});
    const account=await db.getUser();
    if(account)return await openAccount(account);
    signInView();
  } catch { setStatus('Couldn’t open owner tools. Refresh the page to try again.', 'error'); }
}
void boot();
