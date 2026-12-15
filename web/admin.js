import { client } from './portal-client.js';

const $ = (id) => document.getElementById(id);
const labels = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under review',
  more_info_required: 'More info required',
  pending: 'Pending verification',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
  changes_requested: 'Changes requested',
  new: 'New',
  contacted: 'Contacted',
  closed: 'Closed',
  housing: 'PG / Hostel',
  food: 'Mess / Tiffin',
  'student-services': 'Student services',
  other: 'Other',
  'navi-mumbai': 'Navi Mumbai',
  mumbai: 'Mumbai',
  pune: 'Pune',
  bengaluru: 'Bengaluru',
  delhi: 'Delhi',
  available: 'Available',
  limited: 'Limited availability',
  unavailable: 'Unavailable',
  ask: 'Ask for availability',
};

const views = {
  applications: {
    kicker: 'OWNER VERIFICATION',
    title: 'Owner & business applications',
    search: 'Business, owner, email or city',
    states: ['submitted', 'under_review', 'more_info_required', 'approved', 'rejected', 'suspended', 'draft'],
  },
  listings: {
    kicker: 'LISTING MODERATION',
    title: 'Listing review queue',
    search: 'Business name or locality',
    states: ['pending', 'approved', 'changes_requested', 'rejected'],
  },
  owners: {
    kicker: 'OWNER DIRECTORY',
    title: 'Verified owner profiles',
    search: 'Owner name or email',
    states: [],
  },
  students: {
    kicker: 'STUDENT ACCOUNTS',
    title: 'Registered students',
    search: 'Name, college, email or city',
    states: [],
  },
  enquiries: {
    kicker: 'STUDENT BOOKINGS & ENQUIRIES',
    title: 'Enquiry & booking activity',
    search: '',
    states: ['new', 'contacted', 'closed'],
  },
  auditLogs: {
    kicker: 'COMPLIANCE TRAIL',
    title: 'Admin audit logs',
    search: '',
    states: [],
  },
};

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const dates = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const pageSize = 20;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ui = {
  message: $('admin-message'),
  login: $('admin-login'),
  guide: $('admin-access-guide'),
  signOut: $('admin-sign-out'),
  workspace: $('admin-console'),
  filters: $('admin-filters'),
  search: $('admin-search'),
  searchLabel: $('admin-search-label'),
  searchCaption: $('admin-search-caption'),
  status: $('admin-status'),
  statusLabel: $('admin-status-label'),
  searchButton: $('admin-filter-submit'),
  results: $('admin-results'),
  ownerFilter: $('admin-owner-filter'),
  ownerName: $('admin-owner-filter-name'),
  pager: $('admin-pager'),
  previous: $('admin-prev'),
  next: $('admin-next'),
  page: $('admin-page'),
  detail: $('admin-detail'),
  detailEyebrow: $('admin-detail-eyebrow'),
  detailTitle: $('admin-detail-title'),
  detailBody: $('admin-detail-body'),
  detailMessage: $('admin-detail-message'),
  review: $('admin-review-form'),
  decision: $('admin-review-status'),
  note: $('admin-review-note'),
  internalNote: $('admin-internal-note'),
  internalNoteLabel: $('admin-internal-note-label'),
  checkLabel: $('admin-review-check-label'),
  check: $('admin-review-check'),
  save: $('admin-review-submit'),
};

let db;
let access = 'checking';
let activeView = 'applications';
let selection = '';
let term = '';
let owner = null;
let page = 0;
let pageGeneration = 0;
let detailGeneration = 0;
let accessGeneration = 0;
let currentReview = null;
const photoURLs = new Set();

function tag(name, content, className) {
  const node = document.createElement(name);
  if (content != null) node.textContent = String(content);
  if (className) node.className = className;
  return node;
}

function control(caption, callback) {
  const el = tag('button', caption, 'outline');
  el.type = 'button';
  el.addEventListener('click', callback);
  return el;
}

function message(node, caption = '', state = '') {
  node.textContent = caption;
  node.dataset.state = state;
  node.hidden = !caption;
}

function formatDate(raw) {
  if (!raw) return 'Not recorded';
  const value = new Date(raw);
  return Number.isNaN(+value) ? 'Not recorded' : dates.format(value) + ' IST';
}

function label(value) {
  return labels[value] ?? (value || 'Not recorded');
}

function badge(value) {
  const span = tag('span', label(value), 'admin-state');
  span.dataset.status = value;
  return span;
}

function price(row) {
  return row.price_inr == null ? 'Ask for price' : [currency.format(+row.price_inr), row.price_unit].filter(Boolean).join(' / ');
}

function populateDecisionOptions(kind) {
  const options = kind === 'application'
    ? [
        ['', 'Choose a decision'],
        ['under_review', 'Mark Under Review'],
        ['more_info_required', 'Request More Information'],
        ['approved', 'Approve Business Owner'],
        ['rejected', 'Reject Application'],
        ['suspended', 'Suspend Owner'],
      ]
    : [
        ['', 'Choose a decision'],
        ['approved', 'Approve and publish'],
        ['changes_requested', 'Request changes'],
        ['rejected', 'Reject listing'],
      ];
  ui.decision.replaceChildren(...options.map(([val, text]) => new Option(text, val)));
}

function refreshDetailForm() {
  const approves = ui.decision.value === 'approved';
  ui.note.required = ['rejected', 'changes_requested', 'more_info_required', 'suspended'].includes(ui.decision.value);
  ui.checkLabel.hidden = !approves;
  ui.check.required = approves;
  if (!approves) ui.check.checked = false;
}

function clearDetail() {
  detailGeneration += 1;
  for (const url of photoURLs) URL.revokeObjectURL(url);
  photoURLs.clear();
  currentReview = null;
  ui.detailTitle.textContent = '';
  ui.detailBody.replaceChildren();
  ui.review.hidden = true;
  ui.review.reset();
  message(ui.detailMessage);
  refreshDetailForm();
}

function showAccess(next, caption = '', state = '', session = null) {
  access = next;
  ui.signOut.hidden = next !== 'allowed' && next !== 'denied' && next !== 'signed-error';
  ui.login.hidden = next !== 'login';
  ui.guide.hidden = next !== 'denied';
  ui.workspace.hidden = next !== 'allowed';
  message(ui.message, caption, state);

  if (next === 'denied' && session) {
    $('admin-denied-email').textContent = session.email || 'signed-in user';
    $('admin-denied-uid').textContent = session.id || '';
    $('admin-cli-cmd').textContent = `node scripts/firebase-admin-role.mjs ravytest ${session.email || '<email>'} grant`;
  }

  if (next !== 'allowed') {
    pageGeneration += 1;
    ui.results.replaceChildren();
    ui.pager.hidden = true;
    if (ui.detail.open) ui.detail.close();
    clearDetail();
  }
}

async function assertAdmin() {
  if (!await db.isAdmin()) {
    const session = await db.getUser().catch(() => null);
    showAccess('denied', 'This account does not have RAVY admin access.', 'error', session);
    return false;
  }
  return true;
}

async function loadOverviewStats() {
  try {
    const stats = await db.adminOverviewStats();
    $('kpi-pending-apps').textContent = String(stats.pendingApplications ?? 0);
    $('kpi-approved-owners').textContent = String(stats.approvedOwners ?? 0);
    $('kpi-pending-listings').textContent = String(stats.pendingListings ?? 0);
    $('kpi-live-listings').textContent = String(stats.approvedListings ?? 0);
    $('kpi-students').textContent = String(stats.totalStudents ?? 0);
    $('kpi-enquiries').textContent = String(stats.openEnquiries ?? 0);
  } catch {}
}

async function checkAccess(forceRefresh = false) {
  const generation = ++accessGeneration;
  if (access === 'allowed') showAccess('checking', 'Checking access…');
  else message(ui.message, 'Checking access…');
  try {
    const session = await db.getUser();
    if (generation !== accessGeneration) return;
    if (!session) return showAccess('login', '');
    const authorized = await db.isAdmin(forceRefresh);
    if (generation !== accessGeneration) return;
    if (!authorized) {
      return showAccess('denied', 'This account does not have RAVY admin access.', 'error', session);
    }
    showAccess('allowed');
    await Promise.all([loadOverviewStats(), loadPage(true)]);
  } catch {
    if (generation === accessGeneration) {
      showAccess('unavailable', 'Admin access could not be checked. Reload the page to try again.', 'error');
    }
  }
}

function renderFilters() {
  const view = views[activeView];
  for (const tab of document.querySelectorAll('.admin-tabs [data-view]')) {
    tab.setAttribute('aria-pressed', String(tab.dataset.view === activeView));
  }
  $('admin-view-kicker').textContent = view.kicker;
  $('admin-view-title').textContent = view.title;
  ui.searchLabel.hidden = !view.search;
  ui.searchCaption.textContent = view.search;
  ui.searchButton.hidden = !view.search;
  ui.search.value = term;
  ui.statusLabel.hidden = view.states.length === 0;
  ui.status.replaceChildren(new Option('All statuses', ''), ...view.states.map((state) => new Option(label(state), state)));
  ui.status.value = selection;
  ui.ownerFilter.hidden = !owner || activeView !== 'listings';
  ui.ownerName.textContent = owner ? 'Showing listings for ' + owner.name : '';
}

function changeView(viewName, ownerFilter = null) {
  activeView = viewName;
  owner = ownerFilter;
  term = '';
  selection = '';
  page = 0;
  renderFilters();
  void loadPage();
}

function applicationCard(row) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(
    badge(row.status),
    tag('h3', row.businessName || 'Unnamed business'),
    tag('p', [row.ownerName, label(row.category), label(row.city), row.locality].filter(Boolean).join(' · '), 'admin-meta'),
    tag('p', [row.email, row.phone, 'Updated: ' + formatDate(row.updatedAt)].filter(Boolean).join(' · '), 'admin-meta')
  );
  const actions = tag('div', null, 'admin-actions');
  const reviewBtn = control('Review application', () => void openApplication(row.id, reviewBtn));
  actions.append(reviewBtn);
  el.append(content, actions);
  return el;
}

function listingCard(row) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(badge(row.status), tag('h3', row.business_name), tag('p', [label(row.category), label(row.city), row.locality, price(row)].filter(Boolean).join(' · '), 'admin-meta'));
  const actions = tag('div', null, 'admin-actions');
  const review = control('Review listing', () => void openListing(row.id, review));
  review.setAttribute('aria-label', 'Review ' + row.business_name);
  actions.append(review);
  el.append(content, actions);
  return el;
}

function ownerCard(row) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  const name = row.name || 'Owner profile incomplete';
  content.append(tag('h3', name));
  const contact = tag('div', null, 'admin-contact');
  if (row.email) contact.append(tag('p', row.email));
  if (row.phone) contact.append(tag('p', row.phone));
  contact.append(tag('p', 'Account created: ' + formatDate(row.created_at), 'admin-meta'));
  content.append(contact);
  const actions = tag('div', null, 'admin-actions');
  actions.append(control('View listings', () => changeView('listings', { id: row.id, name })));
  el.append(content, actions);
  return el;
}

function studentCard(row) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(
    badge(label(row.city || 'navi-mumbai')),
    tag('h3', row.fullName || row.displayName || 'Student'),
    tag('p', [row.email, row.college, row.course, row.academicYear].filter(Boolean).join(' · '), 'admin-meta'),
    tag('p', 'Joined: ' + formatDate(row.createdAt), 'admin-meta')
  );
  el.append(content);
  return el;
}

function enquiryCard(row, business) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(badge(row.status || 'new'), tag('h3', business || row.listingTitle || 'Enquiry'), tag('p', formatDate(row.createdAt || row.created_at), 'admin-meta'));
  if (row.message) content.append(tag('p', row.message, 'admin-copy'));
  el.append(content);
  if (business && row.listing_id) {
    const actions = tag('div', null, 'admin-actions');
    const review = control('View listing', () => void openListing(row.listing_id, review));
    actions.append(review);
    el.append(actions);
  }
  return el;
}

function auditCard(row) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(
    badge(row.action),
    tag('h3', `${row.targetType}: ${row.targetId}`),
    tag('p', `By ${row.actorEmail || row.actorUid} · ${formatDate(row.createdAt)}`, 'admin-meta')
  );
  if (row.note) content.append(tag('p', row.note, 'admin-copy'));
  el.append(content);
  return el;
}

async function loadPage(verified = false, keepMessage = false) {
  if (access !== 'allowed') return;
  const generation = ++pageGeneration;
  const requestedView = activeView;
  const requestedPage = page;
  const requestedTerm = term;
  const requestedStatus = selection;
  const requestedOwner = owner?.id;
  ui.pager.hidden = true;
  ui.results.replaceChildren(tag('p', 'Loading…', 'admin-empty'));
  if (!keepMessage) message(ui.message);

  try {
    if (!verified && !(await assertAdmin())) return;
    if (generation !== pageGeneration) return;
    const kind = requestedView === 'owners' ? 'profiles' : requestedView;
    const { rows, next, capped } = await db.adminList(kind, {
      status: requestedStatus,
      ownerId: requestedOwner,
      term: requestedTerm,
      page: requestedPage,
      size: pageSize,
    });
    if (generation !== pageGeneration) return;
    if (rows.length === 0 && requestedPage > 0) {
      page = requestedPage - 1;
      return loadPage(false, keepMessage);
    }

    let businesses = new Map();
    if (requestedView === 'enquiries' && rows.length) {
      const ids = [...new Set(rows.map((row) => row.listing_id).filter((id) => uuid.test(id)))];
      const found = await Promise.all(ids.map(id => db.getListing(id).catch(() => null)));
      if (generation !== pageGeneration) return;
      businesses = new Map(found.filter(Boolean).map(x => [x.id, x.business_name]));
    }

    const cards = rows.map((row) => {
      if (requestedView === 'applications') return applicationCard(row);
      if (requestedView === 'listings') return listingCard(row);
      if (requestedView === 'owners') return ownerCard(row);
      if (requestedView === 'students') return studentCard(row);
      if (requestedView === 'auditLogs') return auditCard(row);
      return enquiryCard(row, businesses.get(row.listing_id));
    });

    ui.results.replaceChildren(...(cards.length ? cards : [tag('p', 'No records match this view yet.', 'admin-empty')]));
    ui.previous.disabled = requestedPage === 0;
    ui.next.disabled = !next;
    ui.pager.hidden = ui.previous.disabled && ui.next.disabled;
    ui.page.textContent = 'Page ' + (requestedPage + 1);
    if (capped) ui.results.append(tag('p', 'Showing matches within the first 200 records.', 'admin-meta'));
  } catch {
    if (generation !== pageGeneration) return;
    ui.results.replaceChildren(tag('p', 'Could not load ' + requestedView + '. Use Refresh to try again.', 'admin-empty'));
    message(ui.message, 'The dashboard data could not be loaded.', 'error');
  }
}

function facts(parent, entries) {
  const dl = tag('dl', null, 'admin-facts');
  for (const [key, value] of entries) {
    const box = tag('div');
    box.append(tag('dt', key), tag('dd', value || 'Not recorded'));
    dl.append(box);
  }
  parent.append(dl);
}

function detailsText(parent, heading, value) {
  parent.append(tag('h3', heading), tag('p', value || 'None supplied.', 'admin-copy'));
}

async function openApplication(id, caller) {
  if (access !== 'allowed' || !id) return;
  clearDetail();
  const revision = detailGeneration;
  ui.detailEyebrow.textContent = 'OWNER APPLICATION';
  ui.detailTitle.textContent = 'Review application';
  message(ui.detailMessage, 'Loading application…');
  if (!ui.detail.open) ui.detail.showModal();
  ui.detail.returnTarget = caller;

  try {
    if (!(await assertAdmin()) || revision !== detailGeneration) return;
    const row = await db.getOwnerApplicationById(id);
    if (revision !== detailGeneration) return;
    if (!row) throw new Error('missing');

    ui.detailTitle.textContent = row.businessName || row.ownerName || 'Owner Application';
    ui.detailBody.replaceChildren(badge(row.status));
    facts(ui.detailBody, [
      ['Owner full name', row.ownerName],
      ['Designation', row.designation],
      ['Verified email', row.email],
      ['Primary phone', row.phone],
      ['Alternate phone', row.alternatePhone],
      ['Category', label(row.category)],
      ['City & locality', [label(row.city), row.locality].filter(Boolean).join(' · ')],
      ['Full address', row.address],
      ['Nearby colleges', row.nearbyColleges],
      ['Price range', row.priceRange],
      ['Operating since', row.operatingSince],
      ['Google Maps link', row.mapUrl],
      ['Submitted / updated', formatDate(row.updatedAt)],
    ]);
    detailsText(ui.detailBody, 'Business summary', row.summary);
    if (row.reviewNote) detailsText(ui.detailBody, 'Message shown to applicant', row.reviewNote);
    if (row.internalNotes) detailsText(ui.detailBody, 'Internal admin notes', row.internalNotes);

    const docPaths = Array.isArray(row.docPaths) ? row.docPaths : [];
    ui.detailBody.append(tag('h3', 'Uploaded verification documents'));
    if (!docPaths.length) {
      ui.detailBody.append(tag('p', 'No verification documents uploaded yet.', 'admin-muted'));
    } else {
      const list = tag('div', null, 'admin-doc-list');
      for (const path of docPaths) {
        const item = tag('div', null, 'admin-doc-item');
        item.append(tag('span', path.split('/').at(-1) || path));
        const openBtn = control('Open document', async () => {
          openBtn.disabled = true;
          try {
            const blobRes = await db.getOwnerDocumentBlobUrl(path);
            if (blobRes?.url) {
              photoURLs.add(blobRes.url);
              const link = tag('a', 'Download / View', 'outline');
              link.href = blobRes.url;
              link.download = path.split('/').at(-1) || 'document';
              item.replaceChildren(tag('span', path.split('/').at(-1) || path), link);
            }
          } catch {
            openBtn.textContent = 'Unavailable (check Storage rules)';
          }
        });
        item.append(openBtn);
        list.append(item);
      }
      ui.detailBody.append(list);
    }

    if (Array.isArray(row.statusHistory) && row.statusHistory.length) {
      ui.detailBody.append(tag('h3', 'Status history'));
      const histList = tag('div', null, 'admin-doc-list');
      for (const entry of [...row.statusHistory].reverse().slice(0, 8)) {
        const line = tag('div', null, 'admin-doc-item');
        line.append(badge(entry.status), tag('span', [entry.by, entry.note, formatDate(entry.at)].filter(Boolean).join(' · '), 'admin-muted'));
        histList.append(line);
      }
      ui.detailBody.append(histList);
    }

    currentReview = { kind: 'application', row };
    populateDecisionOptions('application');
    ui.internalNoteLabel.hidden = false;
    ui.internalNote.value = row.internalNotes || '';
    ui.note.value = row.reviewNote || '';
    ui.review.hidden = false;
    message(ui.detailMessage);
  } catch {
    if (revision === detailGeneration) {
      message(ui.detailMessage, 'The application could not be loaded.', 'error');
    }
  }
}

async function openListing(id, caller) {
  if (access !== 'allowed' || !uuid.test(id)) return;
  clearDetail();
  const revision = detailGeneration;
  ui.detailEyebrow.textContent = 'LISTING REVIEW';
  ui.detailTitle.textContent = 'Review listing';
  message(ui.detailMessage, 'Loading listing…');
  if (!ui.detail.open) ui.detail.showModal();
  ui.detail.returnTarget = caller;

  try {
    if (!(await assertAdmin()) || revision !== detailGeneration) return;
    const row = await db.getListing(id);
    if (revision !== detailGeneration) return;
    if (!row) throw new Error('missing');
    ui.detailBody.replaceChildren(badge(row.status));
    ui.detailTitle.textContent = row.business_name;
    facts(ui.detailBody, [
      ['Category', label(row.category)],
      ['Availability', label(row.availability)],
      ['City and area', [label(row.city), row.locality].filter(Boolean).join(' · ')],
      ['Business address', row.address],
      ['Price', price(row)],
      ['Updated', formatDate(row.updated_at)],
    ]);
    detailsText(ui.detailBody, 'Description', row.description);
    detailsText(ui.detailBody, 'Amenities', (row.amenities || []).join(', '));
    if (row.review_note) detailsText(ui.detailBody, 'Previous note for the owner', row.review_note);

    currentReview = { kind: 'listing', row };
    populateDecisionOptions('listing');
    ui.internalNoteLabel.hidden = true;
    ui.review.hidden = false;
    message(ui.detailMessage);
  } catch {
    if (revision === detailGeneration) {
      message(ui.detailMessage, 'The listing could not be loaded. Close this review and try again.', 'error');
    }
  }
}

ui.login.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (access !== 'login' || !ui.login.reportValidity()) return;
  const button = ui.login.querySelector('button[type="submit"]');
  const form = new FormData(ui.login);
  button.disabled = true;
  message(ui.message, 'Signing in…');
  try {
    await db.signin(String(form.get('email') || '').trim(), String(form.get('password') || ''));
    ui.login.elements.password.value = '';
    await checkAccess();
  } catch (error) {
    ui.login.elements.password.value = '';
    const code = error?.code;
    const msg = code === 'auth/email-unverified'
      ? 'Verify your email before signing in.'
      : code === 'auth/too-many-requests'
        ? 'Too many sign-in attempts. Wait a few minutes and try again.'
        : code === 'auth/operation-not-allowed'
          ? 'Email/password sign-in is not enabled in Firebase Authentication.'
          : code === 'auth/network-request-failed'
            ? 'Network error while signing in. Check your connection and try again.'
            : 'Email or password is incorrect. (Note: Gmail accounts created via Google Sign-In do not have a password until you use Forgot password.)';
    message(ui.message, msg, 'error');
  } finally {
    button.disabled = false;
  }
});

$('admin-google-login').addEventListener('click', async () => {
  if (access !== 'login') return;
  $('admin-google-login').disabled = true;
  message(ui.message, 'Opening Google sign-in…');
  try {
    await db.signinWithGoogle();
    await checkAccess();
  } catch (error) {
    const msg = error?.code === 'auth/unauthorized-domain'
      ? 'Add ' + location.hostname + ' to Firebase Authentication Authorized Domains.'
      : error?.code === 'auth/popup-blocked'
        ? 'Pop-up was blocked by the browser. Allow pop-ups for this site and try again.'
        : (error?.code === 'auth/popup-closed-by-user' || error?.code === 'auth/cancelled-popup-request')
          ? (error?.inIframe
            ? 'Google pop-up sign-in is blocked inside this embedded preview. Open /ravy-admin in a new browser tab or sign in with email & password.'
            : 'Google sign-in was cancelled before completing.')
          : 'Could not complete Google sign-in.';
    message(ui.message, msg, 'error');
  } finally {
    $('admin-google-login').disabled = false;
  }
});

$('admin-reset-password').addEventListener('click', async () => {
  const email = $('admin-login-email').value.trim();
  if (!email) {
    message(ui.message, 'Enter your email address first, then click Forgot password.', 'error');
    $('admin-login-email').focus();
    return;
  }
  try {
    await db.reset(email);
    message(ui.message, 'If an account exists for that email, a password reset link has been sent.', 'success');
  } catch {
    message(ui.message, 'Could not send reset email right now.', 'error');
  }
});

$('admin-copy-uid').addEventListener('click', async () => {
  const uid = $('admin-denied-uid').textContent.trim();
  if (!uid) return;
  try {
    await navigator.clipboard.writeText(uid);
    $('admin-copy-uid').textContent = 'Copied';
    setTimeout(() => { $('admin-copy-uid').textContent = 'Copy UID'; }, 1800);
  } catch {}
});

$('admin-recheck-access').addEventListener('click', () => void checkAccess(true));

ui.signOut.addEventListener('click', async () => {
  ++accessGeneration;
  showAccess('checking', 'Signing out…');
  try {
    await db.signout();
    showAccess('login', 'Signed out.', 'success');
  } catch {
    await checkAccess();
    message(ui.message, 'Could not sign out. Please try again.', 'error');
  }
});

for (const button of document.querySelectorAll('.admin-tabs [data-view]')) {
  button.addEventListener('click', () => changeView(button.dataset.view));
}

$('admin-clear-owner').addEventListener('click', () => changeView('listings'));
$('admin-refresh').addEventListener('click', () => void Promise.all([loadOverviewStats(), loadPage()]));

ui.filters.addEventListener('submit', (event) => {
  event.preventDefault();
  term = ui.search.value.trim().replace(/\s+/g, ' ').slice(0, 100);
  page = 0;
  void loadPage();
});

ui.status.addEventListener('change', () => {
  selection = ui.status.value;
  page = 0;
  void loadPage();
});
ui.previous.addEventListener('click', () => { if (page > 0) { page -= 1; void loadPage(); } });
ui.next.addEventListener('click', () => { page += 1; void loadPage(); });

ui.detail.addEventListener('close', () => {
  const caller = ui.detail.returnTarget;
  ui.detail.returnTarget = null;
  clearDetail();
  if (caller?.isConnected) caller.focus();
});

ui.decision.addEventListener('change', refreshDetailForm);

ui.review.addEventListener('submit', async (event) => {
  event.preventDefault();
  const target = currentReview;
  if (!target || access !== 'allowed' || !ui.review.reportValidity()) return;
  const next = ui.decision.value;
  const note = ui.note.value.trim();
  const internalNotes = ui.internalNote.value.trim();
  if (!next) return;
  if (['rejected', 'changes_requested', 'more_info_required', 'suspended'].includes(next) && !note) {
    message(ui.detailMessage, 'Add a message so the owner knows the reason for this decision.', 'error');
    ui.note.focus();
    return;
  }
  if (next === 'approved' && !ui.check.checked) return;

  const revision = detailGeneration;
  ui.save.disabled = true;
  message(ui.detailMessage, 'Saving decision…');
  try {
    if (!(await assertAdmin()) || revision !== detailGeneration) return;
    if (target.kind === 'application') {
      await db.adminReviewOwnerApplication(target.row.id, {
        status: next,
        reviewNote: note,
        internalNotes,
      });
    } else {
      await db.adminReviewListing(target.row.id, {
        status: next,
        reviewNote: note,
      });
    }
    if (revision === detailGeneration && ui.detail.open) ui.detail.close();
    if (access === 'allowed') {
      const name = target.row.businessName || target.row.business_name || target.row.ownerName || 'Record';
      message(ui.message, `${label(next)}: ${name}`, 'success');
      ui.message.focus();
      await Promise.all([loadOverviewStats(), loadPage(false, true)]);
    }
  } catch {
    if (revision !== detailGeneration) return;
    message(ui.detailMessage, 'The decision could not be saved. Verify Firestore rules are deployed and try again.', 'error');
  } finally {
    ui.save.disabled = false;
  }
});

renderFilters();
try {
  db = await client({ role: 'admin' });
  db.onSignedOut(() => {
    accessGeneration += 1;
    showAccess('login', 'Signed out.', 'success');
  });
  await checkAccess();
} catch {
  showAccess('unavailable', 'RAVY admin sign-in is not available yet.', 'error');
}
