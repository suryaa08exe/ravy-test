import { client } from './portal-client.js';
import { iconEl, resolveAmenities } from './icons.js';
import { mountMobileMenu } from './mobile-nav.js';

mountMobileMenu();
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
  assigned: 'Assigned',
  owner_contacted: 'Owner contacted',
  interested: 'Interested',
  visit_scheduled: 'Visit scheduled',
  negotiation: 'Negotiation',
  booked: 'Booked',
  not_converted: 'Not converted',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  completed: 'Completed',
  contacted: 'Contacted',
  closed: 'Closed',
  open: 'Open',
  reviewing: 'Reviewing',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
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
  published: 'Published',
  hidden: 'Hidden',
  removed: 'Removed',
  verified_stay: 'Verified Stay',
  unverified: 'Unverified',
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
    states: ['pending', 'approved', 'changes_requested', 'rejected', 'suspended'],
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
  bookings: {
    kicker: 'BOOKING OPERATIONS',
    title: 'Booking requests',
    search: 'Ref code, student or listing',
    states: ['pending', 'contacted', 'visit_scheduled', 'confirmed', 'cancelled', 'completed'],
  },
  enquiries: {
    kicker: 'STUDENT & OWNER ENQUIRIES',
    title: 'Enquiry management',
    search: 'Ref code, student or listing',
    states: ['new', 'assigned', 'owner_contacted', 'interested', 'visit_scheduled', 'negotiation', 'booked', 'not_converted', 'closed'],
  },
  reports: {
    kicker: 'TRUST & SAFETY',
    title: 'Reports & complaints',
    search: 'Listing, reason or reporter email',
    states: ['open', 'reviewing', 'resolved', 'dismissed'],
  },
  reviews: {
    kicker: 'REVIEW MODERATION',
    title: 'Student reviews',
    search: 'Property, review title or text',
    states: ['published', 'hidden', 'removed'],
  },
  reviewReports: {
    kicker: 'REVIEW SAFETY',
    title: 'Reported reviews',
    search: 'Listing, reason or reporter email',
    states: ['open', 'reviewing', 'resolved', 'dismissed'],
  },
  curatedPlaces: {
    kicker: 'RAVY EXPLORE CURATION',
    title: 'Student hotspots',
    search: 'Name, locality, city or category',
    states: ['approved', 'draft'],
  },
  deals: {
    kicker: 'RAVY EXPLORE OFFERS',
    title: 'Student deals',
    search: 'Title, partner, locality or city',
    states: ['approved', 'draft'],
  },
  analytics: {
    kicker: 'LIVE METRICS',
    title: 'Marketplace analytics',
    search: '',
    states: [],
  },
  auditLogs: {
    kicker: 'COMPLIANCE TRAIL',
    title: 'Admin audit logs',
    search: '',
    states: [],
  },
  team: {
    kicker: 'ACCESS CONTROL',
    title: 'Team & admin access',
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
  assignedLabel: $('admin-assigned-label'),
  assignedInput: $('admin-assigned-input'),
  forwardOwnerBtn: $('admin-forward-owner-btn'),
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
  let options = [];
  if (kind === 'application') {
    options = [
      ['', 'Choose a decision'],
      ['under_review', 'Mark Under Review'],
      ['more_info_required', 'Request More Information'],
      ['approved', 'Approve Business Owner'],
      ['rejected', 'Reject Application'],
      ['suspended', 'Suspend Owner'],
    ];
  } else if (kind === 'booking') {
    options = [
      ['pending', 'Pending'],
      ['contacted', 'Contacted'],
      ['visit_scheduled', 'Visit Scheduled'],
      ['confirmed', 'Confirmed'],
      ['cancelled', 'Cancelled'],
      ['completed', 'Completed'],
    ];
  } else if (kind === 'enquiry') {
    options = [
      ['new', 'New'],
      ['assigned', 'Assigned'],
      ['owner_contacted', 'Owner Contacted'],
      ['interested', 'Interested'],
      ['visit_scheduled', 'Visit Scheduled'],
      ['negotiation', 'Negotiation'],
      ['booked', 'Booked'],
      ['not_converted', 'Not Converted'],
      ['closed', 'Closed'],
    ];
  } else if (kind === 'report' || kind === 'reviewReport') {
    options = [
      ['open', 'Open'],
      ['reviewing', 'Reviewing'],
      ['resolved', 'Resolved'],
      ['dismissed', 'Dismissed'],
    ];
  } else if (kind === 'review') {
    options = [
      ['published', 'Published (visible)'],
      ['hidden', 'Hide review'],
      ['removed', 'Remove review'],
    ];
  } else {
    options = [
      ['', 'Choose a decision'],
      ['approved', 'Approve and publish'],
      ['changes_requested', 'Request changes'],
      ['rejected', 'Reject listing'],
      ['suspended', 'Suspend listing'],
    ];
  }
  ui.decision.replaceChildren(...options.map(([val, text]) => new Option(text, val)));
}

function refreshDetailForm() {
  const kind = currentReview?.kind || '';
  const approves = (kind === 'application' || kind === 'listing') && ui.decision.value === 'approved';
  ui.note.required = ['rejected', 'changes_requested', 'more_info_required', 'suspended', 'hidden', 'removed'].includes(ui.decision.value);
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
  ui.assignedLabel.hidden = true;
  ui.forwardOwnerBtn.hidden = true;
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
  const mobSelect = $('admin-mobile-view-select');
  if (mobSelect && mobSelect.value !== activeView) mobSelect.value = activeView;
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

function bookingCard(row) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(
    badge(row.status || 'pending'),
    tag('h3', `${row.refCode || 'BK'} · ${row.listingTitle || 'Booking'}`),
    tag('p', [row.studentName, row.studentEmail, row.roomType, row.moveInDate].filter(Boolean).join(' · '), 'admin-meta'),
    tag('p', 'Submitted: ' + formatDate(row.createdAt), 'admin-meta')
  );
  if (row.message) content.append(tag('p', row.message, 'admin-copy'));
  const actions = tag('div', null, 'admin-actions');
  const btn = control('Manage booking', () => openBookingDetail(row, btn));
  actions.append(btn);
  el.append(content, actions);
  return el;
}

function makeLabeledInput(labelText, type, name, value = '', required = false, placeholder = '') {
  const lbl = tag('label', labelText);
  const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
  if (type !== 'textarea') input.type = type;
  input.name = name;
  input.value = value ?? '';
  if (required) input.required = true;
  if (placeholder) input.placeholder = placeholder;
  lbl.append(input);
  return lbl;
}

function makeLabeledSelect(labelText, name, options, value = '') {
  const lbl = tag('label', labelText);
  const sel = document.createElement('select');
  sel.name = name;
  for (const [val, text] of options) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = text;
    if (String(val) === String(value)) opt.selected = true;
    sel.append(opt);
  }
  lbl.append(sel);
  return lbl;
}

function hotspotCard(row) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(
    badge(row.approved ? 'approved' : 'draft'),
    tag('h3', row.name || 'Hotspot'),
    tag('p', [label(row.city), row.locality, row.category].filter(Boolean).join(' · '), 'admin-meta')
  );
  if (row.summary) content.append(tag('p', row.summary, 'admin-copy'));
  const actions = tag('div', null, 'admin-actions');
  const toggleBtn = control(row.approved ? 'Unpublish' : 'Approve & publish', async () => {
    toggleBtn.disabled = true;
    try {
      await db.adminSaveCuratedPlace({ ...row, approved: !row.approved });
      message(ui.message, row.approved ? 'Hotspot moved to draft.' : 'Hotspot approved and published.', 'success');
      await loadPage(true, true);
    } catch {
      message(ui.message, 'Could not update hotspot.', 'error');
      toggleBtn.disabled = false;
    }
  });
  const delBtn = control('Delete', async () => {
    delBtn.disabled = true;
    try {
      await db.adminDeleteCuratedPlace(row.placeId || row.id);
      message(ui.message, 'Hotspot deleted.', 'success');
      await loadPage(true, true);
    } catch {
      message(ui.message, 'Could not delete hotspot.', 'error');
      delBtn.disabled = false;
    }
  });
  actions.append(toggleBtn, delBtn);
  el.append(content, actions);
  return el;
}

function dealCard(row) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(
    badge(row.approved ? 'approved' : 'draft'),
    tag('h3', `${row.title || 'Offer'}${row.discountLabel ? ` · ${row.discountLabel}` : ''}`),
    tag('p', [row.partnerName, label(row.city), row.locality, row.validUntil ? `Until ${row.validUntil}` : ''].filter(Boolean).join(' · '), 'admin-meta')
  );
  if (row.description) content.append(tag('p', row.description, 'admin-copy'));
  const actions = tag('div', null, 'admin-actions');
  const toggleBtn = control(row.approved ? 'Unpublish' : 'Approve & publish', async () => {
    toggleBtn.disabled = true;
    try {
      await db.adminSaveDeal({ ...row, approved: !row.approved });
      message(ui.message, row.approved ? 'Deal moved to draft.' : 'Deal approved and published.', 'success');
      await loadPage(true, true);
    } catch {
      message(ui.message, 'Could not update deal.', 'error');
      toggleBtn.disabled = false;
    }
  });
  const delBtn = control('Delete', async () => {
    delBtn.disabled = true;
    try {
      await db.adminDeleteDeal(row.dealId || row.id);
      message(ui.message, 'Deal deleted.', 'success');
      await loadPage(true, true);
    } catch {
      message(ui.message, 'Could not delete deal.', 'error');
      delBtn.disabled = false;
    }
  });
  actions.append(toggleBtn, delBtn);
  el.append(content, actions);
  return el;
}

function buildHotspotForm() {
  const form = tag('form', null, 'admin-result');
  form.method = 'post';
  const heading = tag('h3', 'Add curated student hotspot');
  const fields = tag('div', null, 'admin-facts');
  fields.append(
    makeLabeledInput('Name', 'text', 'name', '', true, 'e.g., Central Library Reading Room'),
    makeLabeledSelect('City', 'city', [
      ['navi-mumbai', 'Navi Mumbai'], ['mumbai', 'Mumbai'], ['pune', 'Pune'], ['bengaluru', 'Bengaluru'], ['delhi', 'Delhi'],
    ], 'navi-mumbai'),
    makeLabeledSelect('Category', 'category', [
      ['food', 'Food & Cafes'], ['fitness', 'Gyms & Fitness'], ['study', 'Study Spaces'],
      ['entertainment', 'Entertainment'], ['shopping', 'Shopping & Essentials'], ['sports', 'Sports & Recreation'],
      ['healthcare', 'Healthcare'], ['transport', 'Transport'], ['services', 'Personal Services'], ['other', 'Other'],
    ], 'study'),
    makeLabeledInput('Locality', 'text', 'locality', '', false, 'e.g., Kharghar'),
    makeLabeledInput('Address', 'text', 'address', '', false, 'Street / sector'),
    makeLabeledInput('Google Place ID (optional)', 'text', 'googlePlaceId', '', false, 'ChIJ...'),
    makeLabeledInput('Latitude (optional)', 'number', 'lat', '', false, '19.0473'),
    makeLabeledInput('Longitude (optional)', 'number', 'lng', '', false, '73.0699'),
    makeLabeledInput('Summary', 'textarea', 'summary', '', false, 'Why students recommend this place')
  );
  const approveLbl = tag('label', ' Publish immediately to RAVY Explore');
  const approveChk = document.createElement('input');
  approveChk.type = 'checkbox';
  approveChk.name = 'approved';
  approveLbl.prepend(approveChk);
  const submit = tag('button', 'Save hotspot', 'primary');
  submit.type = 'submit';
  form.append(heading, fields, approveLbl, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    submit.disabled = true;
    try {
      const fd = new FormData(form);
      await db.adminSaveCuratedPlace({
        name: String(fd.get('name') || ''),
        city: String(fd.get('city') || 'navi-mumbai'),
        category: String(fd.get('category') || 'other'),
        locality: String(fd.get('locality') || ''),
        address: String(fd.get('address') || ''),
        googlePlaceId: String(fd.get('googlePlaceId') || ''),
        lat: fd.get('lat') ? Number(fd.get('lat')) : null,
        lng: fd.get('lng') ? Number(fd.get('lng')) : null,
        summary: String(fd.get('summary') || ''),
        approved: Boolean(fd.get('approved')),
      });
      form.reset();
      message(ui.message, 'Student hotspot saved.', 'success');
      await loadPage(true, true);
    } catch (err) {
      message(ui.message, err?.message || 'Could not save hotspot.', 'error');
    } finally {
      submit.disabled = false;
    }
  });
  return form;
}

function buildDealForm() {
  const form = tag('form', null, 'admin-result');
  form.method = 'post';
  const heading = tag('h3', 'Add approved student deal');
  const fields = tag('div', null, 'admin-facts');
  fields.append(
    makeLabeledInput('Deal title', 'text', 'title', '', true, 'e.g., 15% off student membership'),
    makeLabeledInput('Partner name', 'text', 'partnerName', '', true, 'Business name'),
    makeLabeledSelect('City', 'city', [
      ['navi-mumbai', 'Navi Mumbai'], ['mumbai', 'Mumbai'], ['pune', 'Pune'], ['bengaluru', 'Bengaluru'], ['delhi', 'Delhi'],
    ], 'navi-mumbai'),
    makeLabeledInput('Locality', 'text', 'locality', '', false, 'e.g., Vashi'),
    makeLabeledInput('Discount badge', 'text', 'discountLabel', '', false, 'e.g., 15% OFF'),
    makeLabeledInput('Valid until', 'text', 'validUntil', '', false, 'e.g., 2026-06-30'),
    makeLabeledInput('Description', 'textarea', 'description', '', false, 'Offer details'),
    makeLabeledInput('Terms', 'textarea', 'terms', '', false, 'Valid college ID required')
  );
  const approveLbl = tag('label', ' Publish immediately to RAVY Explore');
  const approveChk = document.createElement('input');
  approveChk.type = 'checkbox';
  approveChk.name = 'approved';
  approveLbl.prepend(approveChk);
  const submit = tag('button', 'Save deal', 'primary');
  submit.type = 'submit';
  form.append(heading, fields, approveLbl, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    submit.disabled = true;
    try {
      const fd = new FormData(form);
      await db.adminSaveDeal({
        title: String(fd.get('title') || ''),
        partnerName: String(fd.get('partnerName') || ''),
        city: String(fd.get('city') || 'navi-mumbai'),
        locality: String(fd.get('locality') || ''),
        discountLabel: String(fd.get('discountLabel') || ''),
        validUntil: String(fd.get('validUntil') || ''),
        description: String(fd.get('description') || ''),
        terms: String(fd.get('terms') || ''),
        approved: Boolean(fd.get('approved')),
      });
      form.reset();
      message(ui.message, 'Student deal saved.', 'success');
      await loadPage(true, true);
    } catch (err) {
      message(ui.message, err?.message || 'Could not save deal.', 'error');
    } finally {
      submit.disabled = false;
    }
  });
  return form;
}

function enquiryCard(row, business) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(
    badge(row.status || 'new'),
    tag('h3', `${row.refCode || (row.sourceType === 'owner_routed' ? 'OWNER' : 'ENQ')} · ${business || row.listingTitle || 'Enquiry'}`),
    tag('p', [row.studentName, row.assignedTo ? 'Assigned: ' + row.assignedTo : '', formatDate(row.createdAt || row.created_at)].filter(Boolean).join(' · '), 'admin-meta')
  );
  if (row.message || row.summary) content.append(tag('p', row.message || row.summary, 'admin-copy'));
  if (row.owner_response) content.append(tag('p', 'Owner reply: ' + row.owner_response, 'admin-inline-note'));
  el.append(content);
  const actions = tag('div', null, 'admin-actions');
  if (row.sourceType === 'student_enquiry') {
    const btn = control('Manage enquiry', () => openEnquiryDetail(row, btn));
    actions.append(btn);
  } else if (business && row.listing_id) {
    const review = control('View listing', () => void openListing(row.listing_id, review));
    actions.append(review);
  }
  if (actions.children.length) el.append(actions);
  return el;
}

function reportCard(row) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(
    badge(row.status || 'open'),
    tag('h3', row.listingTitle || 'Reported listing'),
    tag('p', [row.reason, row.reporterEmail, formatDate(row.createdAt)].filter(Boolean).join(' · '), 'admin-meta')
  );
  if (row.details) content.append(tag('p', row.details, 'admin-copy'));
  const actions = tag('div', null, 'admin-actions');
  const btn = control('Review report', () => openReportDetail(row, btn));
  actions.append(btn);
  el.append(content, actions);
  return el;
}

function reviewCard(row) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  const head = tag('div', null, 'admin-actions');
  head.append(badge(row.moderationStatus || 'published'), badge(row.verificationStatus || 'unverified'));
  content.append(
    head,
    tag('h3', `${Number(row.overallRating || 0).toFixed(1)}★ · ${row.reviewTitle || 'Review'}`),
    tag('p', [row.listingTitle || row.propertyId, row.studentDisplayName || 'Student', formatDate(row.createdAt)].filter(Boolean).join(' · '), 'admin-meta')
  );
  if (row.reviewText) content.append(tag('p', row.reviewText, 'admin-copy'));
  if (row.ownerResponse?.text) content.append(tag('p', 'Owner response: ' + row.ownerResponse.text, 'admin-inline-note'));
  const actions = tag('div', null, 'admin-actions');
  const btn = control('Moderate review', () => openReviewDetail(row, btn));
  actions.append(btn);
  el.append(content, actions);
  return el;
}

function reviewReportCard(row) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(
    badge(row.status || 'open'),
    tag('h3', row.listingTitle || 'Reported review'),
    tag('p', [row.reason, row.reporterEmail, formatDate(row.createdAt)].filter(Boolean).join(' · '), 'admin-meta')
  );
  if (row.details) content.append(tag('p', row.details, 'admin-copy'));
  const actions = tag('div', null, 'admin-actions');
  const btn = control('Review report', () => openReviewReportDetail(row, btn));
  actions.append(btn);
  el.append(content, actions);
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

async function renderAnalyticsView() {
  ui.pager.hidden = true;
  const stats = await db.adminOverviewStats();
  const grid = tag('div', null, 'admin-analytics-grid');
  const cards = [
    ['Total students', stats.totalStudents ?? 0],
    ['Approved owners', stats.approvedOwners ?? 0],
    ['Pending owner apps', stats.pendingApplications ?? 0],
    ['Live public listings', stats.approvedListings ?? 0],
    ['Pending listings', stats.pendingListings ?? 0],
    ['Active bookings', stats.activeBookings ?? 0],
    ['Confirmed bookings', stats.confirmedBookings ?? 0],
    ['Open enquiries', stats.newEnquiries ?? 0],
    ['Open reports', stats.openReports ?? 0],
    ['Total reviews', stats.totalReviews ?? 0],
    ['Open review reports', stats.openReviewReports ?? 0],
  ];
  for (const [labelText, val] of cards) {
    const card = tag('article', null, 'admin-analytics-card');
    card.append(tag('p', labelText.toUpperCase(), 'eyebrow'), tag('strong', String(val)));
    grid.append(card);
  }
  ui.results.replaceChildren(
    grid,
    tag('p', 'All metrics reflect live Firestore database counts only. No simulated traffic or revenue numbers are shown.', 'admin-inline-note')
  );
}

function renderTeamView() {
  ui.pager.hidden = true;
  const card = tag('div', null, 'admin-setup-card');
  card.append(
    tag('h3', 'How Admin Access Works'),
    tag('p', 'Admin login is strictly gated by Firebase Authentication + Firestore security rules. Only accounts listed in one of the three sources below can open or modify data:', 'admin-muted')
  );
  const ol = tag('ol', null, 'admin-setup-steps');
  ol.append(
    tag('li', 'Firestore collection adminEmails/{lowercase-gmail} with active: true'),
    tag('li', 'Firestore collection admins/{firebase-uid} with active: true'),
    tag('li', 'Firebase Auth custom claim ravyAdmin: true (via scripts/firebase-admin-role.mjs)')
  );
  card.append(
    ol,
    tag('p', 'Keep the admin URL private (/ravy-admin). Never link to it from public, student, or owner navigation.', 'admin-inline-note')
  );
  ui.results.replaceChildren(card);
}

function openBookingDetail(row, caller) {
  clearDetail();
  ui.detailEyebrow.textContent = 'BOOKING REQUEST';
  ui.detailTitle.textContent = `${row.refCode || 'BK'} · ${row.listingTitle || 'Booking'}`;
  ui.detail.returnTarget = caller;
  ui.detailBody.replaceChildren(badge(row.status || 'pending'));
  facts(ui.detailBody, [
    ['Student name', row.studentName],
    ['Student email', row.studentEmail],
    ['Student phone (private)', row.studentPhone],
    ['Room / Plan', row.roomType],
    ['Move-in date', row.moveInDate],
    ['Assigned to', row.assignedTo],
    ['Submitted', formatDate(row.createdAt)],
  ]);
  detailsText(ui.detailBody, 'Student note', row.message);
  currentReview = { kind: 'booking', row };
  populateDecisionOptions('booking');
  ui.decision.value = row.status || 'pending';
  ui.note.value = row.statusNote || '';
  ui.assignedInput.value = row.assignedTo || '';
  ui.assignedLabel.hidden = false;
  ui.internalNoteLabel.hidden = true;
  ui.forwardOwnerBtn.hidden = !row.ownerId;
  ui.review.hidden = false;
  if (!ui.detail.open) ui.detail.showModal();
}

function openEnquiryDetail(row, caller) {
  clearDetail();
  ui.detailEyebrow.textContent = 'STUDENT ENQUIRY';
  ui.detailTitle.textContent = `${row.refCode || 'ENQ'} · ${row.listingTitle || 'Enquiry'}`;
  ui.detail.returnTarget = caller;
  ui.detailBody.replaceChildren(badge(row.status || 'new'));
  facts(ui.detailBody, [
    ['Student name', row.studentName],
    ['Student email', row.studentEmail],
    ['Student phone (private)', row.studentPhone],
    ['Topic', row.subject],
    ['Assigned to', row.assignedTo],
    ['Forwarded to owner', row.forwardedToOwner ? 'Yes' : 'No'],
    ['Submitted', formatDate(row.createdAt)],
  ]);
  detailsText(ui.detailBody, 'Message', row.message);
  currentReview = { kind: 'enquiry', row };
  populateDecisionOptions('enquiry');
  ui.decision.value = row.status || 'new';
  ui.note.value = row.statusNote || '';
  ui.assignedInput.value = row.assignedTo || '';
  ui.assignedLabel.hidden = false;
  ui.internalNoteLabel.hidden = true;
  ui.forwardOwnerBtn.hidden = !row.ownerId;
  ui.review.hidden = false;
  if (!ui.detail.open) ui.detail.showModal();
}

function openReportDetail(row, caller) {
  clearDetail();
  ui.detailEyebrow.textContent = 'LISTING REPORT';
  ui.detailTitle.textContent = row.listingTitle || 'Report';
  ui.detail.returnTarget = caller;
  ui.detailBody.replaceChildren(badge(row.status || 'open'));
  facts(ui.detailBody, [
    ['Reason', row.reason],
    ['Reporter email', row.reporterEmail],
    ['Listing ID', row.listingId],
    ['Reported at', formatDate(row.createdAt)],
    ['Resolved by', row.resolvedBy],
  ]);
  detailsText(ui.detailBody, 'Report details', row.details);
  currentReview = { kind: 'report', row };
  populateDecisionOptions('report');
  ui.decision.value = row.status || 'open';
  ui.note.value = row.resolutionNote || '';
  ui.assignedLabel.hidden = true;
  ui.internalNoteLabel.hidden = true;
  ui.forwardOwnerBtn.hidden = true;
  ui.review.hidden = false;
  if (!ui.detail.open) ui.detail.showModal();
}

function openReviewDetail(row, caller) {
  clearDetail();
  ui.detailEyebrow.textContent = 'STUDENT REVIEW';
  ui.detailTitle.textContent = row.reviewTitle || 'Review moderation';
  ui.detail.returnTarget = caller;
  const statusRow = tag('div', null, 'admin-actions');
  statusRow.append(badge(row.moderationStatus || 'published'), badge(row.verificationStatus || 'unverified'));
  ui.detailBody.replaceChildren(statusRow);
  const catSummary = row.categoryRatings && typeof row.categoryRatings === 'object'
    ? Object.entries(row.categoryRatings).map(([k, v]) => `${k}: ${v}/5`).join(' · ')
    : 'Not recorded';
  facts(ui.detailBody, [
    ['Property', row.listingTitle || row.propertyId],
    ['Overall rating', `${Number(row.overallRating || 0).toFixed(1)} / 5`],
    ['Category scores', catSummary],
    ['Author (public name)', row.studentDisplayName || 'Student'],
    ['Stay period', row.stayPeriod || 'Not specified'],
    ['Helpful votes', String(row.helpfulCount ?? 0)],
    ['Linked booking ID', row.bookingId || 'None'],
    ['Submitted', formatDate(row.createdAt)],
  ]);
  detailsText(ui.detailBody, 'Review text', row.reviewText);
  if (row.ownerResponse?.text) {
    detailsText(ui.detailBody, `Owner response (${row.ownerResponse.authorLabel || 'Owner'})`, row.ownerResponse.text);
  }
  if (Array.isArray(row.moderationHistory) && row.moderationHistory.length) {
    ui.detailBody.append(tag('h3', 'Moderation history'));
    const histList = tag('div', null, 'admin-doc-list');
    for (const entry of [...row.moderationHistory].reverse().slice(0, 10)) {
      const line = tag('div', null, 'admin-doc-item');
      line.append(badge(entry.status), tag('span', [entry.by, entry.note, formatDate(entry.at)].filter(Boolean).join(' · '), 'admin-muted'));
      histList.append(line);
    }
    ui.detailBody.append(histList);
  }
  currentReview = { kind: 'review', row };
  populateDecisionOptions('review');
  ui.decision.value = row.moderationStatus || 'published';
  ui.note.value = row.moderationReason || '';
  ui.assignedLabel.hidden = true;
  ui.internalNoteLabel.hidden = true;
  ui.forwardOwnerBtn.hidden = true;
  ui.review.hidden = false;
  refreshDetailForm();
  if (!ui.detail.open) ui.detail.showModal();
}

function openReviewReportDetail(row, caller) {
  clearDetail();
  ui.detailEyebrow.textContent = 'REVIEW REPORT';
  ui.detailTitle.textContent = row.listingTitle || 'Reported review';
  ui.detail.returnTarget = caller;
  ui.detailBody.replaceChildren(badge(row.status || 'open'));
  facts(ui.detailBody, [
    ['Reason', row.reason],
    ['Reporter email', row.reporterEmail],
    ['Review ID', row.reviewId],
    ['Property ID', row.propertyId],
    ['Reported at', formatDate(row.createdAt)],
    ['Resolved by', row.resolvedBy],
  ]);
  detailsText(ui.detailBody, 'Report details', row.details);
  if (row.reviewId) {
    const jump = control('Open reported review', async () => {
      jump.disabled = true;
      try {
        const res = await db.adminList('reviews', { term: '', page: 0, size: 200 });
        const found = (res.rows || []).find((r) => r.id === row.reviewId);
        if (found) openReviewDetail(found, caller);
        else message(ui.detailMessage, 'Could not find that review in the latest 200 reviews.', 'error');
      } catch {
        message(ui.detailMessage, 'Could not load the review right now.', 'error');
      } finally {
        jump.disabled = false;
      }
    });
    const act = tag('div', null, 'admin-actions');
    act.append(jump);
    ui.detailBody.append(act);
  }
  currentReview = { kind: 'reviewReport', row };
  populateDecisionOptions('reviewReport');
  ui.decision.value = row.status || 'open';
  ui.note.value = row.resolutionNote || '';
  ui.assignedLabel.hidden = true;
  ui.internalNoteLabel.hidden = true;
  ui.forwardOwnerBtn.hidden = true;
  ui.review.hidden = false;
  refreshDetailForm();
  if (!ui.detail.open) ui.detail.showModal();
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
    if (requestedView === 'analytics') { await renderAnalyticsView(); return; }
    if (requestedView === 'team') { renderTeamView(); return; }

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
      if (requestedView === 'bookings') return bookingCard(row);
      if (requestedView === 'reports') return reportCard(row);
      if (requestedView === 'reviews') return reviewCard(row);
      if (requestedView === 'reviewReports') return reviewReportCard(row);
      if (requestedView === 'curatedPlaces') return hotspotCard(row);
      if (requestedView === 'deals') return dealCard(row);
      if (requestedView === 'auditLogs') return auditCard(row);
      return enquiryCard(row, businesses.get(row.listing_id));
    });

    const prefix = [];
    if (requestedView === 'curatedPlaces') prefix.push(buildHotspotForm());
    if (requestedView === 'deals') prefix.push(buildDealForm());
    ui.results.replaceChildren(...prefix, ...(cards.length ? cards : [tag('p', 'No records match this view yet.', 'admin-empty')]));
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
    ui.detailBody.replaceChildren();
    ui.detailTitle.textContent = row.business_name;

    const preview = tag('section', null, 'admin-preview-card');
    preview.setAttribute('aria-label', 'Student-facing listing preview');
    const previewHead = tag('div', null, 'admin-actions');
    previewHead.append(
      badge(row.status),
      badge(row.availability || 'ask'),
      tag('span', label(row.category), 'admin-muted')
    );
    preview.append(
      tag('p', 'STUDENT-FACING PREVIEW', 'eyebrow'),
      previewHead,
      tag('h3', row.business_name || 'Untitled listing'),
      tag('p', [label(row.city), row.locality].filter(Boolean).join(' · '), 'admin-meta'),
      tag('strong', price(row) + (row.deposit_inr != null ? ` · Deposit ${currency.format(+row.deposit_inr)}` : ''))
    );
    if (row.description) preview.append(tag('p', row.description, 'admin-copy'));

    const resolvedAmenities = resolveAmenities([
      ...(Array.isArray(row.amenityIds) ? row.amenityIds : []),
      ...(Array.isArray(row.amenities) ? row.amenities : []),
    ]);
    if (resolvedAmenities.length) {
      const amWrap = tag('div', null, 'admin-preview-amenities');
      for (const item of resolvedAmenities) {
        const chip = tag('span', null, 'admin-preview-amenity');
        chip.append(iconEl(item.icon, 14), tag('span', item.label));
        amWrap.append(chip);
      }
      preview.append(amWrap);
    } else {
      preview.append(tag('p', 'No structured amenities listed.', 'admin-muted'));
    }
    ui.detailBody.append(preview);

    facts(ui.detailBody, [
      ['Category', label(row.category)],
      ['Availability', label(row.availability)],
      ['City and area', [label(row.city), row.locality].filter(Boolean).join(' · ')],
      ['Business address', row.address],
      ['Price', price(row)],
      ['Updated', formatDate(row.updated_at)],
    ]);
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
$('admin-mobile-view-select')?.addEventListener('change', (e) => {
  changeView(e.target.value);
});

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

ui.forwardOwnerBtn.addEventListener('click', async () => {
  const target = currentReview;
  if (!target || !target.row?.ownerId) return;
  ui.forwardOwnerBtn.disabled = true;
  message(ui.detailMessage, 'Forwarding safe summary to owner inbox…');
  try {
    await db.adminForwardEnquiryToOwner({
      sourceType: target.kind === 'booking' ? 'booking' : 'enquiry',
      sourceId: target.row.id,
      ownerId: target.row.ownerId,
      refCode: target.row.refCode || 'REF',
      listingId: target.row.listingId || '',
      listingTitle: target.row.listingTitle || 'Listing',
      summary: target.row.message || target.row.roomType || 'Student request forwarded by RAVY. Please confirm availability.',
    });
    message(ui.detailMessage, 'Forwarded to owner inbox without exposing private student contact info.', 'success');
  } catch {
    message(ui.detailMessage, 'Could not forward to owner inbox right now.', 'error');
  } finally {
    ui.forwardOwnerBtn.disabled = false;
  }
});

ui.review.addEventListener('submit', async (event) => {
  event.preventDefault();
  const target = currentReview;
  if (!target || access !== 'allowed' || !ui.review.reportValidity()) return;
  const next = ui.decision.value;
  const note = ui.note.value.trim();
  const internalNotes = ui.internalNote.value.trim();
  const assignedTo = ui.assignedInput.value.trim();
  if (!next) return;
  if (['rejected', 'changes_requested', 'more_info_required', 'suspended', 'hidden', 'removed'].includes(next) && !note) {
    message(ui.detailMessage, 'Add a reason note before saving this decision.', 'error');
    ui.note.focus();
    return;
  }
  if ((target.kind === 'application' || target.kind === 'listing') && next === 'approved' && !ui.check.checked) return;

  const revision = detailGeneration;
  ui.save.disabled = true;
  message(ui.detailMessage, 'Saving update…');
  try {
    if (!(await assertAdmin()) || revision !== detailGeneration) return;
    if (target.kind === 'application') {
      await db.adminReviewOwnerApplication(target.row.id, { status: next, reviewNote: note, internalNotes });
    } else if (target.kind === 'booking') {
      await db.adminUpdateBooking(target.row.id, { status: next, statusNote: note, assignedTo });
    } else if (target.kind === 'enquiry') {
      await db.adminUpdateEnquiry(target.row.id, { status: next, statusNote: note, assignedTo });
    } else if (target.kind === 'report') {
      await db.adminResolveReport(target.row.id, { status: next, resolutionNote: note });
    } else if (target.kind === 'review') {
      await db.adminModerateReview(target.row.id, { moderationStatus: next, moderationReason: note });
    } else if (target.kind === 'reviewReport') {
      await db.adminResolveReviewReport(target.row.id, { status: next, resolutionNote: note });
    } else {
      await db.adminReviewListing(target.row.id, { status: next, reviewNote: note });
    }
    if (revision === detailGeneration && ui.detail.open) ui.detail.close();
    if (access === 'allowed') {
      const name = target.row.businessName || target.row.business_name || target.row.listingTitle || target.row.refCode || 'Record';
      message(ui.message, `${label(next)}: ${name}`, 'success');
      ui.message.focus();
      await Promise.all([loadOverviewStats(), loadPage(false, true)]);
    }
  } catch {
    if (revision !== detailGeneration) return;
    message(ui.detailMessage, 'The update could not be saved. Verify Firestore rules are deployed and try again.', 'error');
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
