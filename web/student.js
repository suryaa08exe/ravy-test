import { client } from './portal-client.js';
import { cities, colleges, listings, events } from './data.js';
import { directoryColleges } from './colleges.js';
import { hydrateIcons, resolveAmenities } from './icons.js';
import { publicListings } from './portal-marketplace.js';
import { mountMobileMenu } from './mobile-nav.js';

const $ = (id) => document.getElementById(id);
hydrateIcons();
mountMobileMenu();
const BOOKING_STATUS_LABELS = {
  pending: 'Pending',
  contacted: 'Contacted',
  visit_scheduled: 'Visit Scheduled',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  completed: 'Completed',
};
const ENQUIRY_STATUS_LABELS = {
  new: 'New · Received by RAVY',
  assigned: 'Assigned',
  owner_contacted: 'Owner Contacted',
  interested: 'Interested',
  visit_scheduled: 'Visit Scheduled',
  negotiation: 'Negotiation',
  booked: 'Booking Confirmed',
  not_converted: 'Not Converted',
  closed: 'Closed',
};
const dateLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

const ROUTE_MAP = {
  '/student': 'overview',
  '/student/profile': 'profile',
  '/student/saved': 'saved',
  '/student/saved-places': 'saved-places',
  '/student/bookings': 'bookings',
  '/student/enquiries': 'enquiries',
  '/student/recently-viewed': 'recently-viewed',
  '/student/events': 'events',
  '/student/notifications': 'notifications',
  '/student/settings': 'settings',
};

const ROUTE_PATHS = Object.fromEntries(Object.entries(ROUTE_MAP).map(([path, key]) => [key, path]));
const ROUTE_TITLES = {
  overview: 'Student Dashboard | RAVY',
  profile: 'My Profile | RAVY Student',
  saved: 'Saved Listings | RAVY Student',
  'saved-places': 'Saved Places | RAVY Student',
  bookings: 'My Booking Requests | RAVY Student',
  enquiries: 'My Enquiries | RAVY Student',
  'recently-viewed': 'Recently Viewed | RAVY Student',
  events: 'My Events | RAVY Student',
  notifications: 'Notifications | RAVY Student',
  settings: 'Settings | RAVY Student',
};

const params = new URLSearchParams(location.search);
let authMode = params.get('mode') === 'signup' ? 'signup' : params.get('mode') === 'recover' ? 'recover' : 'signin';
let activeRoute = ROUTE_MAP[location.pathname] || 'overview';
let savedFilter = 'all';
let placeFilter = 'all';

let studentApi = null;
let authUser = null;
let profile = null;
let savedItems = [];
let savedPlaces = [];
let recentItems = [];
let notifications = [];
let bookings = [];
let enquiries = [];
let avatarObjectUrl = '';
let loadedExtraCities = new Set();
let catalogColleges = [...colleges, ...directoryColleges];

function make(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function setStatus(message = '', kind = 'info') {
  const node = $('student-status');
  node.textContent = message;
  node.dataset.kind = kind;
  node.hidden = !message;
}

function showPanel(panelId) {
  for (const id of ['student-auth', 'student-verify', 'student-dashboard']) {
    $(id).hidden = id !== panelId;
  }
  const bottomNav = $('student-bottom-nav');
  if (bottomNav) {
    bottomNav.hidden = panelId !== 'student-dashboard';
  }
  document.body.classList.toggle('has-student-bottom-nav', panelId === 'student-dashboard');
}

function formatDate(raw) {
  if (!raw) return 'Just now';
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? 'Just now' : dateLabel.format(d) + ' IST';
}

function formatMoney(price, unit = 'month') {
  return Number(price) > 0 ? '₹' + Number(price).toLocaleString('en-IN') + (unit ? ' / ' + unit : '') : 'Ask RAVY for rates';
}

function cityLabel(cityId) {
  return cities[cityId]?.name || (cityId === 'online' ? 'Online' : 'India');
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
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a few minutes and try again.';
    default:
      return 'Could not complete your request. Check your details and try again.';
  }
}

async function ensureCollegesForCity(cityId) {
  if (!loadedExtraCities.has(cityId)) {
    loadedExtraCities.add(cityId);
    if (cityId === 'bengaluru') {
      const mod = await import('./bengaluru-colleges.js').catch(() => ({ bengaluruColleges: [] }));
      if (mod.bengaluruColleges?.length) catalogColleges = [...catalogColleges, ...mod.bengaluruColleges];
    } else if (cityId === 'delhi') {
      const mod = await import('./delhi-colleges.js').catch(() => ({ delhiColleges: [] }));
      if (mod.delhiColleges?.length) catalogColleges = [...catalogColleges, ...mod.delhiColleges];
    }
  }
  const datalist = $('student-college-suggestions');
  const seen = new Set();
  const options = [];
  for (const c of catalogColleges) {
    if (c.city === cityId && c.name && !seen.has(c.name)) {
      seen.add(c.name);
      const opt = document.createElement('option');
      opt.value = c.name;
      options.push(opt);
    }
  }
  datalist.replaceChildren(...options.slice(0, 350));
}

function resolveCollegeId(name, cityId) {
  const clean = String(name || '').trim().toLowerCase();
  if (!clean) return '';
  const match = catalogColleges.find(c => c.city === cityId && c.name.toLowerCase() === clean)
    || catalogColleges.find(c => c.name.toLowerCase() === clean);
  return match?.id || '';
}

function setAuthMode(mode) {
  authMode = mode;
  showPanel('student-auth');
  $('student-sign-out').hidden = true;
  const isSignup = mode === 'signup';
  const isRecover = mode === 'recover';
  $('student-auth-heading').textContent = isSignup
    ? 'Create your student account'
    : isRecover
      ? 'Reset your password'
      : 'Student sign in';
  $('student-auth-lead').textContent = isSignup
    ? 'Register with your college details to save listings and coordinate bookings through RAVY.'
    : isRecover
      ? 'Enter your email address to receive a password reset link.'
      : 'Sign in to access your saved listings, student profile and campus dashboard.';

  $('student-signup-fields').hidden = !isSignup;
  $('student-signup-name').required = isSignup;
  $('student-auth-password-label').hidden = isRecover;
  $('student-auth-password').required = !isRecover;
  $('student-auth-password').minLength = isSignup ? 8 : 1;
  $('student-auth-password').autocomplete = isSignup ? 'new-password' : 'current-password';
  $('student-auth-password').value = '';
  $('student-auth-password-help').hidden = !isSignup;
  $('student-auth-submit').textContent = isSignup ? 'Create student account' : isRecover ? 'Send reset link' : 'Sign in';
  $('student-google-btn').hidden = isRecover;
  $('student-switch-mode').textContent = isSignup
    ? 'Already have a student account? Sign in'
    : isRecover
      ? 'Back to sign in'
      : 'New student? Create an account';
  $('student-forgot-btn').hidden = mode !== 'signin';

  if (isSignup) {
    void ensureCollegesForCity($('student-signup-city').value);
  }
}

function showVerificationScreen(email) {
  authUser = null;
  profile = null;
  $('student-sign-out').hidden = true;
  $('student-verify-message').textContent = 'We have sent you a verification email to ' + email + '. Please verify it and log in.';
  showPanel('student-verify');
  setStatus('');
  $('student-verify-login').focus();
}

function updateAvatarNodes() {
  const initial = (profile?.fullName || authUser?.email || 'S').trim().charAt(0).toUpperCase() || 'S';
  for (const id of ['overview-avatar', 'profile-avatar-preview']) {
    const box = $(id);
    if (avatarObjectUrl) {
      const img = document.createElement('img');
      img.src = avatarObjectUrl;
      img.alt = (profile?.fullName || 'Student') + ' profile photo';
      box.replaceChildren(img);
    } else {
      box.textContent = initial;
    }
  }
}

function buildItemCard(item, { removable = false } = {}) {
  const card = make('article', undefined, 'portal-list-card');
  const header = make('div', undefined, 'portal-card-header');
  const left = make('div');
  left.append(
    make('p', (item.kind || (item.itemType === 'event' ? 'Event' : 'Listing')) + ' · ' + (item.area || cityLabel(item.city)), 'eyebrow'),
    make('h3', item.title || 'Untitled')
  );
  header.append(left);
  if (item.itemType === 'event' && item.dateLabel) {
    header.append(make('span', item.dateLabel, 'portal-pill'));
  } else if (item.price != null) {
    header.append(make('span', formatMoney(item.price, item.unit || 'month'), 'portal-pill'));
  }
  card.append(header);
  if (item.summary || item.place) {
    card.append(make('p', item.summary || item.place));
  }
  const actions = make('div', undefined, 'portal-actions');
  const browseLink = make('a', item.itemType === 'event' ? 'View on marketplace' : 'Open listing', 'outline');
  const targetCity = item.city && item.city !== 'online' ? item.city : (profile?.city || 'navi-mumbai');
  browseLink.href = item.itemType === 'event'
    ? '/?city=' + encodeURIComponent(targetCity) + '#events'
    : '/listing?id=' + encodeURIComponent(item.itemId || item.id);
  actions.append(browseLink);

  if (removable) {
    const removeBtn = make('button', 'Remove', 'plain');
    removeBtn.type = 'button';
    removeBtn.addEventListener('click', async () => {
      removeBtn.disabled = true;
      try {
        await studentApi.removeSavedItem(item.itemId || item.id);
        savedItems = savedItems.filter(x => (x.itemId || x.id) !== (item.itemId || item.id));
        renderAllViews();
      } catch {
        removeBtn.disabled = false;
        setStatus('Could not remove saved item right now.', 'error');
      }
    });
    actions.append(removeBtn);
  }
  card.append(actions);
  return card;
}

function emptyState(titleText, bodyText, actionHref, actionLabel) {
  const box = make('div', undefined, 'student-empty');
  box.append(make('strong', titleText), make('p', bodyText));
  if (actionHref && actionLabel) {
    const link = make('a', actionLabel, 'outline');
    link.href = actionHref;
    box.append(link);
  }
  return box;
}

function renderOverview() {
  const name = profile?.fullName || authUser?.displayName || 'Student';
  const details = [profile?.college, profile?.course, profile?.academicYear, cityLabel(profile?.city)].filter(Boolean).join(' · ');
  $('overview-name').textContent = name;
  $('overview-subtitle').textContent = details || 'Complete your college and city details in My Profile.';

  const savedListingsOnly = savedItems.filter(x => x.itemType !== 'event');
  const savedEventsOnly = savedItems.filter(x => x.itemType === 'event');
  $('stat-saved').textContent = String(savedListingsOnly.length);
  $('stat-bookings').textContent = String(bookings.length);
  $('stat-enquiries').textContent = String(enquiries.length);
  $('stat-events').textContent = String(savedEventsOnly.length);
  const collegeExplore = $('overview-explore-college');
  if (collegeExplore) {
    const collegeQuery = profile?.selectedCollege || profile?.college || '';
    const ep = new URLSearchParams();
    if (profile?.city) ep.set('city', profile.city);
    if (collegeQuery) ep.set('q', collegeQuery);
    collegeExplore.href = `/explore${ep.toString() ? `?${ep.toString()}` : ''}`;
  }

  const savedBox = $('overview-saved-list');
  if (savedItems.length) {
    savedBox.replaceChildren(...savedItems.slice(0, 3).map(item => buildItemCard(item)));
  } else {
    savedBox.replaceChildren(emptyState('No saved listings yet', 'Save PGs, hostels, mess plans or events while exploring RAVY.', '/#explore', 'Explore directory'));
  }

  const recentBox = $('overview-recent-list');
  if (recentItems.length) {
    recentBox.replaceChildren(...recentItems.slice(0, 3).map(item => buildItemCard(item)));
  } else {
    recentBox.replaceChildren(emptyState('No recent activity', 'Listings and events you view while signed in will appear here.', '/#explore', 'Browse listings'));
  }
}

function renderProfile() {
  if (!profile) return;
  $('profile-full-name').value = profile.fullName || '';
  $('profile-email').value = profile.email || authUser?.email || '';
  $('profile-phone').value = profile.phone || '';
  $('profile-city').value = profile.city || 'navi-mumbai';
  $('profile-college').value = profile.college || '';
  $('profile-course').value = profile.course || '';
  $('profile-year').value = profile.academicYear || '';
  void ensureCollegesForCity($('profile-city').value);
}

function renderSaved() {
  const filtered = savedItems.filter(item => {
    if (savedFilter === 'all') return true;
    if (savedFilter === 'event') return item.itemType === 'event';
    return item.itemType !== 'event' && (item.group || 'housing') === savedFilter;
  });
  $('saved-summary-label').textContent = `${savedItems.length} saved item${savedItems.length === 1 ? '' : 's'} synced across your devices.`;
  for (const btn of document.querySelectorAll('[data-saved-filter]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.savedFilter === savedFilter));
  }
  const box = $('saved-items-list');
  if (!filtered.length) {
    box.replaceChildren(emptyState(
      savedItems.length ? 'Nothing in this category' : 'Your saved shortlist is empty',
      'Tap Save on any PG, hostel, mess plan or event to keep it synced here.',
      '/#explore',
      'Browse directory'
    ));
    return;
  }
  box.replaceChildren(...filtered.map(item => buildItemCard(item, { removable: true })));
}

function renderTimeline(history = [], labels = {}) {
  if (!Array.isArray(history) || !history.length) return null;
  const list = make('ul', undefined, 'portal-timeline');
  for (const step of history.slice(-6).reverse()) {
    const li = make('li');
    const st = labels[step.status] || String(step.status || '').replace(/_/g, ' ');
    li.append(make('strong', st), make('span', '· ' + formatDate(step.at)));
    if (step.note) li.append(make('span', '— ' + step.note));
    list.append(li);
  }
  return list;
}

function renderBookings() {
  const box = $('bookings-list');
  if (!bookings.length) {
    box.replaceChildren(emptyState(
      'No booking requests yet',
      'When you submit a booking request on any listing page, RAVY coordinates directly with the owner and updates your status here.',
      '/#housing',
      'Explore PGs & Hostels'
    ));
    return;
  }
  box.replaceChildren(...bookings.map(b => {
    const card = make('article', undefined, 'portal-list-card');
    const header = make('div', undefined, 'portal-card-header');
    const left = make('div');
    if (b.refCode) left.append(make('p', 'Ref ' + b.refCode, 'eyebrow tabular'));
    left.append(make('h3', b.listingTitle || 'Booking request'));
    const pill = make('span', BOOKING_STATUS_LABELS[b.status] || b.status || 'Pending', 'portal-pill');
    pill.dataset.state = b.status || 'pending';
    header.append(left, pill);
    card.append(header);
    const meta = [b.roomType, b.moveInDate ? 'Move-in: ' + b.moveInDate : ''].filter(Boolean).join(' · ');
    if (meta) card.append(make('p', meta));
    if (b.statusNote) card.append(make('p', 'Latest update: ' + b.statusNote));
    if (b.message) card.append(make('p', 'Your note: ' + b.message, 'portal-help'));
    card.append(make('p', 'Submitted: ' + formatDate(b.createdAt), 'portal-help'));
    const tl = renderTimeline(b.statusHistory, BOOKING_STATUS_LABELS);
    if (tl) card.append(tl);
    if (b.listingId) {
      const actions = make('div', undefined, 'portal-actions');
      const link = make('a', 'View listing', 'outline');
      link.href = '/listing?id=' + encodeURIComponent(b.listingId);
      actions.append(link);
      card.append(actions);
    }
    return card;
  }));
}

function renderEnquiries() {
  const box = $('enquiries-list');
  if (!enquiries.length) {
    box.replaceChildren(emptyState(
      'No enquiries yet',
      'Questions or availability checks submitted on any listing page appear here with full status tracking.',
      '/#explore',
      'Explore listings'
    ));
    return;
  }
  box.replaceChildren(...enquiries.map(e => {
    const card = make('article', undefined, 'portal-list-card');
    const header = make('div', undefined, 'portal-card-header');
    const left = make('div');
    if (e.refCode) left.append(make('p', 'Ref ' + e.refCode + (e.subject ? ' · ' + e.subject : ''), 'eyebrow tabular'));
    left.append(make('h3', e.listingTitle || 'Enquiry'));
    const pill = make('span', ENQUIRY_STATUS_LABELS[e.status] || e.status || 'New', 'portal-pill');
    pill.dataset.state = e.status || 'new';
    header.append(left, pill);
    card.append(header);
    if (e.message) card.append(make('p', e.message));
    if (e.statusNote) card.append(make('p', 'Latest update: ' + e.statusNote));
    card.append(make('p', 'Updated: ' + formatDate(e.updatedAt || e.createdAt), 'portal-help'));
    const tl = renderTimeline(e.statusHistory, ENQUIRY_STATUS_LABELS);
    if (tl) card.append(tl);
    if (e.listingId) {
      const actions = make('div', undefined, 'portal-actions');
      const link = make('a', 'View listing', 'outline');
      link.href = '/listing?id=' + encodeURIComponent(e.listingId);
      actions.append(link);
      card.append(actions);
    }
    return card;
  }));
}

function renderRecentlyViewed() {
  const box = $('recent-items-list');
  $('clear-recent-btn').hidden = recentItems.length === 0;
  if (!recentItems.length) {
    box.replaceChildren(emptyState('No recently viewed listings', 'Open any listing or event detail card on RAVY to build your recent history.', '/#explore', 'Explore RAVY'));
    return;
  }
  box.replaceChildren(...recentItems.map(item => buildItemCard(item)));
}

function renderEvents() {
  const savedEvents = savedItems.filter(x => x.itemType === 'event');
  const city = profile?.city || 'navi-mumbai';
  const upcomingCityEvents = events
    .filter(e => (e.city === city || e.city === 'online') && Date.parse(e.end) > Date.now())
    .map(e => ({
      itemId: e.id,
      itemType: 'event',
      title: e.title,
      kind: e.kind,
      city: e.city,
      area: e.area,
      dateLabel: e.dateLabel,
      place: e.place,
      summary: e.summary,
    }));

  const box = $('student-events-list');
  const nodes = [];
  if (savedEvents.length) {
    nodes.push(make('p', 'SAVED EVENTS', 'portal-subhead'));
    nodes.push(...savedEvents.map(item => buildItemCard(item, { removable: true })));
  }
  nodes.push(make('p', `UPCOMING IN ${cityLabel(city).toUpperCase()} & ONLINE`, 'portal-subhead'));
  if (upcomingCityEvents.length) {
    nodes.push(...upcomingCityEvents.map(item => buildItemCard(item)));
  } else {
    nodes.push(emptyState('No upcoming city events right now', 'Check back soon or explore events across other RAVY cities.', '/#events', 'Browse all events'));
  }
  box.replaceChildren(...nodes);
}

function renderNotifications() {
  const unread = notifications.filter(n => !n.read).length;
  $('mark-all-read-btn').hidden = unread === 0;
  const box = $('notifications-list');
  if (!notifications.length) {
    box.replaceChildren(emptyState('All caught up', 'Notifications about your profile, saved events and booking updates will appear here.'));
    return;
  }
  box.replaceChildren(...notifications.map(n => {
    const card = make('article', undefined, 'portal-list-card' + (n.read ? '' : ' student-notif-unread'));
    const header = make('div', undefined, 'portal-card-header');
    header.append(make('h3', n.title), make('span', n.read ? 'Read' : 'New', 'portal-pill'));
    card.append(header);
    if (n.body) card.append(make('p', n.body));
    card.append(make('p', formatDate(n.createdAt), 'portal-help'));
    const actions = make('div', undefined, 'portal-actions');
    if (n.link) {
      const go = make('a', 'Open', 'outline');
      go.href = n.link;
      actions.append(go);
    }
    if (!n.read) {
      const btn = make('button', 'Mark read', 'plain');
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        await studentApi.markNotificationRead(n.id, true).catch(() => {});
        n.read = true;
        renderNotifications();
        updateNavBadges();
      });
      actions.append(btn);
    }
    if (actions.children.length) card.append(actions);
    return card;
  }));
}

function renderSettings() {
  const prefs = profile?.preferences || { emailUpdates: true, bookingUpdates: true, eventAlerts: true };
  $('pref-booking-updates').checked = prefs.bookingUpdates !== false;
  $('pref-event-alerts').checked = prefs.eventAlerts !== false;
  $('pref-email-updates').checked = prefs.emailUpdates !== false;
}

function updateNavBadges() {
  const unread = notifications.filter(n => !n.read).length;
  $('nav-saved-count').textContent = String(savedItems.length);
  const spBadge = $('nav-saved-places-count');
  if (spBadge) spBadge.textContent = String(savedPlaces.length);
  $('nav-bookings-count').textContent = String(bookings.length);
  $('nav-enquiries-count').textContent = String(enquiries.length);
  $('nav-notifs-count').textContent = String(unread);

  const sbnSaved = $('sbn-saved-count');
  if (sbnSaved) {
    sbnSaved.textContent = String(savedItems.length);
    sbnSaved.hidden = savedItems.length === 0;
  }
  const sbnEnq = $('sbn-enq-count');
  if (sbnEnq) {
    sbnEnq.textContent = String(enquiries.length);
    sbnEnq.hidden = enquiries.length === 0;
  }
  const moreSp = $('more-saved-places-count');
  if (moreSp) moreSp.textContent = String(savedPlaces.length);
  const moreBk = $('more-bookings-count');
  if (moreBk) moreBk.textContent = String(bookings.length);
  const moreNf = $('more-notifs-count');
  if (moreNf) moreNf.textContent = String(unread);
}

function renderSavedPlacesView() {
  const box = $('saved-places-list');
  const summary = $('saved-places-summary');
  if (!box) return;
  const filtered = savedPlaces.filter(p => placeFilter === 'all' || p.category === placeFilter);
  if (summary) {
    summary.textContent = `${savedPlaces.length} saved place${savedPlaces.length === 1 ? '' : 's'} synced from RAVY Explore.`;
  }
  for (const btn of document.querySelectorAll('[data-place-filter]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.placeFilter === placeFilter));
  }
  if (!filtered.length) {
    box.replaceChildren(emptyState(
      savedPlaces.length ? 'Nothing in this category' : 'No saved places yet',
      'Bookmark cafes, gyms, study spaces, hospitals, and transit stops on RAVY Explore to keep them synced here.',
      '/explore',
      'Open RAVY Explore'
    ));
    return;
  }
  box.replaceChildren(...filtered.map(p => {
    const card = make('article', undefined, 'portal-list-card');
    const header = make('div', undefined, 'portal-card-header');
    const left = make('div');
    left.append(make('p', String(p.category || 'place').toUpperCase(), 'eyebrow'), make('h3', p.placeName || 'Saved place'));
    header.append(left);
    card.append(header);
    if (p.address) card.append(make('p', p.address, 'portal-help'));
    const actions = make('div', undefined, 'portal-actions');
    const mapLink = make('a', 'Open on Map', 'primary');
    const mp = new URLSearchParams({ placeId: String(p.placeId || ''), label: String(p.placeName || '') });
    if (typeof p.coordinates?.lat === 'number' && typeof p.coordinates?.lng === 'number') {
      mp.set('lat', String(p.coordinates.lat));
      mp.set('lng', String(p.coordinates.lng));
    }
    mapLink.href = '/explore?' + mp.toString();
    const rmBtn = make('button', 'Remove', 'outline');
    rmBtn.type = 'button';
    rmBtn.addEventListener('click', async () => {
      rmBtn.disabled = true;
      try {
        await studentApi.removeSavedPlace(p.placeId || p.id);
        savedPlaces = savedPlaces.filter(x => (x.placeId || x.id) !== (p.placeId || p.id));
        updateNavBadges();
        renderSavedPlacesView();
      } catch {
        rmBtn.disabled = false;
      }
    });
    actions.append(mapLink, rmBtn);
    card.append(actions);
    return card;
  }));
}

async function renderCompare() {
  const wrap = $('compare-table-wrap');
  const clearBtn = $('clear-compare-btn');
  if (!wrap) return;
  let ids = [];
  try {
    const raw = JSON.parse(localStorage.getItem('ravy.compare.v1') || '[]');
    if (Array.isArray(raw)) ids = raw.filter(x => typeof x === 'string').slice(0, 4);
  } catch {}
  if (clearBtn) clearBtn.hidden = ids.length === 0;
  if (!ids.length) {
    wrap.replaceChildren(emptyState('Nothing to compare yet', 'Open any hostel, PG, or mess listing and click Compare to see them side by side here.', '/#explore', 'Explore listings'));
    return;
  }
  let pool = [...listings];
  if (ids.some(id => !pool.some(l => l.id === id))) {
    const pub = await publicListings().catch(() => []);
    pool = [...pool, ...pub];
  }
  const items = ids.map(id => pool.find(l => l.id === id || l.rawId === id)).filter(Boolean);
  if (!items.length) {
    wrap.replaceChildren(emptyState('No matching listings found', 'Your compared listings may have been removed.', '/#explore', 'Explore listings'));
    return;
  }
  const table = document.createElement('table');
  table.className = 'compare-table';
  const thead = document.createElement('thead');
  const hrow = document.createElement('tr');
  hrow.append(make('th', 'Feature'));
  for (const item of items) {
    const th = document.createElement('th');
    const a = make('a', item.title);
    a.href = '/listing?id=' + encodeURIComponent(item.id);
    const rm = make('button', 'Remove', 'plain');
    rm.type = 'button';
    rm.addEventListener('click', () => {
      const next = ids.filter(x => x !== item.id);
      try { localStorage.setItem('ravy.compare.v1', JSON.stringify(next)); } catch {}
      renderCompare();
    });
    const wrapHead = make('div');
    wrapHead.append(a, document.createElement('br'), rm);
    th.append(wrapHead);
    hrow.append(th);
  }
  thead.append(hrow);
  const tbody = document.createElement('tbody');
  const rows = [
    ['Price', (it) => formatMoney(it.price, it.unit || 'month')],
    ['Deposit', (it) => Number(it.deposit) > 0 ? '₹' + Number(it.deposit).toLocaleString('en-IN') : 'Confirm via RAVY'],
    ['City & Area', (it) => [it.area, cityLabel(it.city)].filter(Boolean).join(', ')],
    ['Availability', (it) => it.availability || 'Confirm via RAVY'],
    ['Food / Meals', (it) => it.foodInfo || it.meta?.food || 'Confirm via RAVY'],
    ['Amenities', (it) => resolveAmenities(it.amenityIds?.length ? it.amenityIds : (it.amenities || [])).map(a => a.label).join(', ') || 'None listed'],
  ];
  for (const [label, fn] of rows) {
    const tr = document.createElement('tr');
    tr.append(make('th', label));
    for (const item of items) tr.append(make('td', fn(item), label === 'Price' || label === 'Deposit' ? 'tabular' : ''));
    tbody.append(tr);
  }
  table.append(thead, tbody);
  wrap.replaceChildren(table);
}

$('clear-compare-btn')?.addEventListener('click', () => {
  try { localStorage.setItem('ravy.compare.v1', '[]'); } catch {}
  renderCompare();
});

function renderAllViews() {
  updateAvatarNodes();
  updateNavBadges();
  renderOverview();
  renderProfile();
  renderSaved();
  renderSavedPlacesView();
  renderCompare();
  renderBookings();
  renderEnquiries();
  renderRecentlyViewed();
  renderEvents();
  renderNotifications();
  renderSettings();
}

function switchRoute(routeKey, push = true) {
  activeRoute = ROUTE_PATHS[routeKey] ? routeKey : 'overview';
  const targetPath = ROUTE_PATHS[activeRoute];
  if (push && location.pathname !== targetPath) {
    history.pushState({ route: activeRoute }, '', targetPath);
  }
  document.title = ROUTE_TITLES[activeRoute] || 'Student Dashboard | RAVY';
  for (const link of document.querySelectorAll('#student-nav [data-route], #student-bottom-nav [data-route], #student-more-links [data-route]')) {
    if (link.dataset.route === activeRoute) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const moreBtn = $('sbn-more-btn');
  const inMore = ['saved-places', 'bookings', 'recently-viewed', 'events', 'notifications', 'settings'].includes(activeRoute);
  if (moreBtn) {
    if (inMore) moreBtn.setAttribute('aria-current', 'page');
    else moreBtn.removeAttribute('aria-current');
  }
  for (const section of document.querySelectorAll('#student-dashboard [data-view]')) {
    section.hidden = section.dataset.view !== activeRoute;
  }
}

function bindBottomNav() {
  const bottomNav = $('student-bottom-nav');
  const moreBtn = $('sbn-more-btn');
  const moreSheet = $('student-more-sheet');
  const moreLinks = $('student-more-links');
  if (bottomNav) {
    bottomNav.addEventListener('click', (e) => {
      const link = e.target.closest('[data-route]');
      if (!link) return;
      e.preventDefault();
      switchRoute(link.dataset.route);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  if (moreBtn && moreSheet) {
    moreBtn.addEventListener('click', () => {
      moreSheet.showModal();
      moreBtn.setAttribute('aria-expanded', 'true');
    });
    moreSheet.addEventListener('close', () => {
      moreBtn.setAttribute('aria-expanded', 'false');
    });
    moreSheet.addEventListener('click', (e) => {
      if (e.target === moreSheet) moreSheet.close();
    });
  }
  if (moreLinks && moreSheet) {
    moreLinks.addEventListener('click', (e) => {
      const link = e.target.closest('[data-route]');
      if (!link) return;
      e.preventDefault();
      moreSheet.close();
      switchRoute(link.dataset.route);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
}
bindBottomNav();

function readLocalShortlist() {
  try {
    const raw = JSON.parse(localStorage.getItem('ravy.shortlist.v4') || '[]');
    if (!Array.isArray(raw)) return [];
    const catalogMap = new Map([
      ...listings.map(l => [l.id, { ...l, itemType: 'listing' }]),
      ...events.map(e => [e.id, { ...e, itemType: 'event' }]),
    ]);
    return raw
      .filter(id => typeof id === 'string' && catalogMap.has(id))
      .map(id => {
        const entry = catalogMap.get(id);
        return {
          itemId: entry.id,
          itemType: entry.itemType,
          title: entry.title,
          kind: entry.kind,
          group: entry.group || (entry.itemType === 'event' ? 'event' : 'housing'),
          city: entry.city,
          area: entry.area,
          price: entry.price,
          unit: entry.unit || 'month',
          dateLabel: entry.dateLabel || '',
          place: entry.place || '',
          summary: entry.summary || '',
        };
      });
  } catch {
    return [];
  }
}

async function hydrateStudentDashboard(u) {
  authUser = u;
  showPanel('student-dashboard');
  $('student-sign-out').hidden = false;
  setStatus('Loading your student profile and saved items…');
  try {
    profile = await studentApi.ensureStudentProfile();
    const localSaves = readLocalShortlist();
    const [savedRes, savedPlacesRes, recentRes, notifRes, bookingRes, enquiryRes] = await Promise.all([
      localSaves.length ? studentApi.syncLocalSavedItems(localSaves) : studentApi.listSavedItems(),
      studentApi.listSavedPlaces().catch(() => []),
      studentApi.listRecentlyViewed(),
      studentApi.listNotifications(),
      studentApi.listStudentBookings(),
      studentApi.listStudentEnquiries(),
    ]);
    savedItems = savedRes;
    savedPlaces = Array.isArray(savedPlacesRes) ? savedPlacesRes : [];
    recentItems = recentRes;
    notifications = notifRes;
    bookings = bookingRes;
    enquiries = enquiryRes;

    try {
      localStorage.setItem('ravy.shortlist.v4', JSON.stringify(savedItems.map(x => x.itemId || x.id)));
    } catch {}

    if (profile?.photoPath) {
      studentApi.getStudentAvatarUrl(profile.photoPath).then(url => {
        if (url) {
          if (avatarObjectUrl) URL.revokeObjectURL(avatarObjectUrl);
          avatarObjectUrl = url;
          updateAvatarNodes();
        }
      }).catch(() => {});
    }

    renderAllViews();
    switchRoute(activeRoute, false);
    setStatus('');
  } catch (error) {
    console.error(error);
    setStatus('Could not load student data from Firestore. Ensure Firestore rules are deployed to ravytest.', 'error');
  }
}

function signOutToAuth(notice = '') {
  authUser = null;
  profile = null;
  savedItems = [];
  savedPlaces = [];
  recentItems = [];
  notifications = [];
  bookings = [];
  enquiries = [];
  if (avatarObjectUrl) {
    URL.revokeObjectURL(avatarObjectUrl);
    avatarObjectUrl = '';
  }
  setAuthMode('signin');
  setStatus(notice);
}

// Event bindings
$('student-signup-city').addEventListener('change', (e) => {
  void ensureCollegesForCity(e.target.value);
});
$('profile-city').addEventListener('change', (e) => {
  void ensureCollegesForCity(e.target.value);
});

$('student-switch-mode').addEventListener('click', () => {
  setStatus('');
  setAuthMode(authMode === 'signup' ? 'signin' : 'signup');
});

$('student-forgot-btn').addEventListener('click', () => {
  setStatus('');
  setAuthMode('recover');
});

$('student-verify-login').addEventListener('click', () => {
  setStatus('');
  setAuthMode('signin');
});

$('student-auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!studentApi) return;
  const email = $('student-auth-email').value.trim();
  const password = $('student-auth-password').value;
  const submitBtn = $('student-auth-submit');
  submitBtn.disabled = true;
  $('student-google-btn').disabled = true;
  setStatus('');

  try {
    if (authMode === 'recover') {
      await studentApi.reset(email);
      setAuthMode('signin');
      setStatus('If an account exists for that email, a password reset link has been sent.');
      return;
    }
    if (authMode === 'signup') {
      const fullName = $('student-signup-name').value.trim();
      if (!fullName) {
        setStatus('Enter your full name to register.', 'error');
        return;
      }
      const cityId = $('student-signup-city').value;
      const collegeName = $('student-signup-college').value.trim();
      const res = await studentApi.signup(email, password, {
        fullName,
        phone: $('student-signup-phone').value.trim(),
        city: cityId,
        college: collegeName,
        collegeId: resolveCollegeId(collegeName, cityId),
        course: $('student-signup-course').value.trim(),
        academicYear: $('student-signup-year').value,
      });
      showVerificationScreen(res.email || email);
      return;
    }
    const u = await studentApi.signin(email, password);
    await hydrateStudentDashboard(u);
  } catch (error) {
    if (error?.code === 'auth/email-unverified') {
      showVerificationScreen(error.email || email);
    } else {
      setStatus(friendlyAuth(error, authMode), 'error');
    }
  } finally {
    submitBtn.disabled = false;
    $('student-google-btn').disabled = false;
  }
});

$('student-google-btn').addEventListener('click', async () => {
  if (!studentApi) return;
  $('student-google-btn').disabled = true;
  $('student-auth-submit').disabled = true;
  setStatus('');
  try {
    const u = await studentApi.signinWithGoogle();
    await hydrateStudentDashboard(u);
  } catch (error) {
    if (error?.code === 'auth/email-unverified') {
      showVerificationScreen(error.email || '');
    } else {
      setStatus(friendlyAuth(error, 'google'), 'error');
    }
  } finally {
    $('student-google-btn').disabled = false;
    $('student-auth-submit').disabled = false;
  }
});

const handleSignOut = async () => {
  if (!studentApi) return;
  await studentApi.signout().catch(() => {});
  signOutToAuth('You have signed out of your student account.');
};
$('student-sign-out').addEventListener('click', handleSignOut);
$('settings-sign-out').addEventListener('click', handleSignOut);

$('student-dashboard').addEventListener('click', (event) => {
  const link = event.target.closest('a[data-route], a[data-nav]');
  if (!link) return;
  const routeKey = link.dataset.route || link.dataset.nav;
  if (routeKey && ROUTE_PATHS[routeKey]) {
    event.preventDefault();
    switchRoute(routeKey, true);
  }
});

window.addEventListener('popstate', () => {
  const routeKey = ROUTE_MAP[location.pathname] || 'overview';
  if (authUser) switchRoute(routeKey, false);
});

for (const btn of document.querySelectorAll('[data-saved-filter]')) {
  btn.addEventListener('click', () => {
    savedFilter = btn.dataset.savedFilter || 'all';
    renderSaved();
  });
}

for (const btn of document.querySelectorAll('[data-place-filter]')) {
  btn.addEventListener('click', () => {
    placeFilter = btn.dataset.placeFilter || 'all';
    renderSavedPlacesView();
  });
}

$('student-profile-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!studentApi) return;
  const btn = $('profile-save-btn');
  const note = $('profile-save-status');
  const fullName = $('profile-full-name').value.trim();
  if (!fullName) {
    note.textContent = 'Full name is required.';
    return;
  }
  btn.disabled = true;
  note.textContent = 'Saving…';
  try {
    const cityId = $('profile-city').value;
    const collegeName = $('profile-college').value.trim();
    profile = await studentApi.saveStudentProfile({
      fullName,
      phone: $('profile-phone').value.trim(),
      city: cityId,
      college: collegeName,
      collegeId: resolveCollegeId(collegeName, cityId),
      course: $('profile-course').value.trim(),
      academicYear: $('profile-year').value,
    });
    renderAllViews();
    note.textContent = 'Profile saved.';
  } catch {
    note.textContent = 'Could not save profile changes. Try again.';
  } finally {
    btn.disabled = false;
  }
});

$('profile-photo-upload').addEventListener('click', async () => {
  if (!studentApi) return;
  const file = $('profile-photo-input').files?.[0];
  const note = $('profile-photo-status');
  if (!file) {
    note.textContent = 'Choose a JPG, PNG, or WebP image first.';
    return;
  }
  const btn = $('profile-photo-upload');
  btn.disabled = true;
  note.textContent = 'Uploading photo…';
  try {
    const res = await studentApi.uploadStudentAvatar(file);
    if (avatarObjectUrl) URL.revokeObjectURL(avatarObjectUrl);
    avatarObjectUrl = res.objectUrl;
    profile.photoPath = res.photoPath;
    updateAvatarNodes();
    note.textContent = 'Profile photo updated.';
  } catch (error) {
    note.textContent = error?.code === 'storage/unauthorized'
      ? 'Photo upload requires Firebase Storage rules to be deployed to ravytest.'
      : (error?.message || 'Could not upload photo.');
  } finally {
    btn.disabled = false;
  }
});

$('clear-recent-btn').addEventListener('click', async () => {
  if (!studentApi) return;
  $('clear-recent-btn').disabled = true;
  try {
    await studentApi.clearRecentlyViewed();
    recentItems = [];
    renderAllViews();
  } finally {
    $('clear-recent-btn').disabled = false;
  }
});

$('mark-all-read-btn').addEventListener('click', async () => {
  if (!studentApi) return;
  const unread = notifications.filter(n => !n.read);
  await Promise.all(unread.map(n => studentApi.markNotificationRead(n.id, true).catch(() => {})));
  notifications.forEach(n => { n.read = true; });
  renderNotifications();
  updateNavBadges();
});

$('student-settings-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!studentApi) return;
  const btn = $('settings-save-btn');
  const note = $('settings-save-status');
  btn.disabled = true;
  note.textContent = 'Saving…';
  try {
    profile = await studentApi.saveStudentProfile({
      preferences: {
        bookingUpdates: $('pref-booking-updates').checked,
        eventAlerts: $('pref-event-alerts').checked,
        emailUpdates: $('pref-email-updates').checked,
      },
    });
    note.textContent = 'Preferences saved.';
  } catch {
    note.textContent = 'Could not save preferences.';
  } finally {
    btn.disabled = false;
  }
});

$('settings-reset-password').addEventListener('click', async () => {
  if (!studentApi || !authUser?.email) return;
  const btn = $('settings-reset-password');
  btn.disabled = true;
  try {
    await studentApi.reset(authUser.email);
    setStatus('Password reset link sent to ' + authUser.email + '.');
  } catch {
    setStatus('Could not send password reset email right now.', 'error');
  } finally {
    btn.disabled = false;
  }
});

async function init() {
  try {
    studentApi = await client({ role: 'student' });
    const current = await studentApi.getUser();
    if (current) {
      await hydrateStudentDashboard(current);
    } else {
      setAuthMode(authMode);
      setStatus('');
    }
  } catch {
    setAuthMode(authMode);
    setStatus('Could not initialize Firebase student services.', 'error');
  }
}

void init();
