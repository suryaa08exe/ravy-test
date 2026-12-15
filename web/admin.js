import { client } from './portal-client.js';

const $ = (id) => document.getElementById(id);
const labels = {
  pending: 'Pending verification', approved: 'Approved', rejected: 'Rejected',
  changes_requested: 'Changes requested', new: 'New', contacted: 'Contacted', closed: 'Closed',
  housing: 'Hostel / PG', food: 'Mess / Tiffin', 'student-services': 'Student services', other: 'Other',
  'navi-mumbai': 'Navi Mumbai', mumbai: 'Mumbai', pune: 'Pune',
  available: 'Available', limited: 'Limited availability', unavailable: 'Unavailable', ask: 'Ask for availability',
};
const views = {
  listings: { kicker: 'VERIFICATION', title: 'Listing review queue', search: 'Business name', states: ['pending', 'approved', 'changes_requested', 'rejected'] },
  owners: { kicker: 'OWNER ACCOUNTS', title: 'Registered owners', search: 'Owner name', states: [] },
  enquiries: { kicker: 'STUDENT ENQUIRIES', title: 'Enquiry activity', search: '', states: ['new', 'contacted', 'closed'] },
};
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const dates = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const pageSize = 20;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reviewStates = ['approved', 'changes_requested', 'rejected'];

const ui = {
  message: $('admin-message'), login: $('admin-login'), signOut: $('admin-sign-out'), workspace: $('admin-console'),
  filters: $('admin-filters'), search: $('admin-search'), searchLabel: $('admin-search-label'),
  searchCaption: $('admin-search-caption'), status: $('admin-status'), statusLabel: $('admin-status-label'),
  searchButton: $('admin-filter-submit'), results: $('admin-results'),
  ownerFilter: $('admin-owner-filter'), ownerName: $('admin-owner-filter-name'),
  pager: $('admin-pager'), previous: $('admin-prev'), next: $('admin-next'), page: $('admin-page'),
  detail: $('admin-detail'), detailTitle: $('admin-detail-title'), detailBody: $('admin-detail-body'), detailMessage: $('admin-detail-message'),
  review: $('admin-review-form'), decision: $('admin-review-status'), note: $('admin-review-note'),
  checkLabel: $('admin-review-check-label'), check: $('admin-review-check'), save: $('admin-review-submit'),
};

let db;
let access = 'checking';
let activeView = 'listings';
let selection = 'pending';
let term = '';
let owner = null;
let page = 0;
let pageGeneration = 0;
let detailGeneration = 0;
let accessGeneration = 0;
let current = null;
const photoURLs=new Set();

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
}
function formatDate(raw) {
  if (!raw) return 'Not recorded';
  const value = new Date(raw);
  return Number.isNaN(+value) ? 'Not recorded' : dates.format(value) + ' IST';
}
function label(value) { return labels[value] ?? (value || 'Not recorded'); }
function badge(value) {
  const span = tag('span', label(value), 'admin-state');
  span.dataset.status = value;
  return span;
}
function price(row) {
  return row.price_inr == null ? 'Ask for price' : [currency.format(+row.price_inr),row.price_unit].filter(Boolean).join(' / ');
}
function refreshDetailForm() {
  const approves = ui.decision.value === 'approved';
  ui.note.required = ['rejected','changes_requested'].includes(ui.decision.value);
  ui.checkLabel.hidden = !approves;
  ui.check.required = approves;
  if (!approves) ui.check.checked = false;
}
function clearDetail() {
  detailGeneration += 1;
  for(const url of photoURLs)URL.revokeObjectURL(url);
  photoURLs.clear();
  current = null;
  ui.detailTitle.textContent = '';
  ui.detailBody.replaceChildren();
  ui.review.hidden = true;
  ui.review.reset();
  message(ui.detailMessage);
  refreshDetailForm();
}
function showAccess(next, caption = '', state = '') {
  access = next;
  ui.signOut.hidden = next !== 'allowed' && next !== 'denied' && next !== 'signed-error';
  ui.login.hidden = next !== 'login';
  ui.workspace.hidden = next !== 'allowed';
  message(ui.message, caption, state);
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
    showAccess('denied', 'This account does not have RAVY admin access.', 'error');
    return false;
  }
  return true;
}
async function checkAccess() {
  const generation = ++accessGeneration;
  if (access === 'allowed') showAccess('checking', 'Checking access…');
  else message(ui.message, 'Checking access…');
  try {
    const session = await db.getUser();
    if (generation !== accessGeneration) return;
    if (!session) return showAccess('login', '');
    const authorized = await db.isAdmin();
    if (generation !== accessGeneration) return;
    if (!authorized) return showAccess('denied', 'This account does not have RAVY admin access.', 'error');
    showAccess('allowed');
    await loadPage(true);
  } catch {
    if (generation === accessGeneration) showAccess('unavailable', 'Admin access could not be checked. Reload the page to try again.', 'error');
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
  selection = viewName === 'listings' && !owner ? 'pending' : '';
  page = 0;
  renderFilters();
  void loadPage();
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
function enquiryCard(row, business) {
  const el = tag('article', null, 'admin-result');
  const content = tag('div');
  content.append(badge(row.status), tag('h3', business || 'Listing no longer available'), tag('p', formatDate(row.created_at), 'admin-meta'));
  if (row.message) content.append(tag('p', row.message, 'admin-copy'));
  el.append(content);
  if (business) {
    const actions = tag('div', null, 'admin-actions');
    const review = control('View listing', () => void openListing(row.listing_id, review));
    actions.append(review);
    el.append(actions);
  }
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
    const {rows,next,capped}=await db.adminList(requestedView==='owners'?'profiles':requestedView,{
      status:requestedStatus,ownerId:requestedOwner,term:requestedTerm,page:requestedPage,size:pageSize
    });
    if (generation !== pageGeneration) return;
    if (rows.length === 0 && requestedPage > 0) {
      page = requestedPage - 1;
      return loadPage(false, keepMessage);
    }
    let businesses = new Map();
    if (requestedView === 'enquiries' && rows.length) {
      const ids = [...new Set(rows.map((row) => row.listing_id).filter((id) => uuid.test(id)))];
      const found = await Promise.all(ids.map(id=>db.getListing(id)));
      if (generation !== pageGeneration) return;
      businesses = new Map(found.filter(Boolean).map(x=>[x.id,x.business_name]));
    }
    const cards = rows.map((row) => requestedView === 'listings' ? listingCard(row) : requestedView === 'owners' ? ownerCard(row) : enquiryCard(row, businesses.get(row.listing_id)));
    ui.results.replaceChildren(...(cards.length ? cards : [tag('p', 'No ' + requestedView + ' match this view.', 'admin-empty')]));
    ui.previous.disabled = requestedPage === 0;
    ui.next.disabled = !next;
    ui.pager.hidden = ui.previous.disabled && ui.next.disabled;
    ui.page.textContent = 'Page ' + (requestedPage + 1);
    if(capped)ui.results.append(tag('p','Showing matches within the first 200 records. Narrow by status or owner.','admin-meta'));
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
function showListing(row, owner) {
  ui.detailBody.replaceChildren(badge(row.status));
  ui.detailTitle.textContent = row.business_name;
  facts(ui.detailBody, [
    ['Category', label(row.category)], ['Availability', label(row.availability)],
    ['City and area', [label(row.city), row.locality].filter(Boolean).join(' · ')], ['Business address', row.address],
    ['Price', price(row)], ['Updated', formatDate(row.updated_at)],
    ['Owner', owner?.name], ['Owner phone', owner?.phone], ['Verified email', owner?.email],
  ]);
  detailsText(ui.detailBody, 'Description', row.description);
  detailsText(ui.detailBody, 'Amenities', (row.amenities || []).join(', '));
  if (row.review_note) detailsText(ui.detailBody, 'Previous note for the owner', row.review_note);
}
function safePhotoPath(path, row) {
  return typeof path === 'string' && path.startsWith(row.owner_id + '/' + row.id + '/') &&
    /^[A-Za-z0-9_-]{1,128}\.(?:jpg|jpeg|png|webp)$/.test(path.split('/')[2] || '') && path.split('/').length === 3;
}
async function showPhotos(row, revision) {
  const supplied = Array.isArray(row.photo_paths) ? row.photo_paths : [];
  const paths = supplied.filter((path) => safePhotoPath(path, row)).slice(0, 8);
  const title = tag('h3', 'Business photos');
  const status = tag('p', paths.length ? 'Loading photos…' : 'No photos supplied.', 'admin-muted');
  ui.detailBody.append(title, status);
  if (paths.length !== supplied.length) {
    status.textContent = 'Some photo references could not be verified. Ask the owner to upload the photos again.';
    return false;
  }
  if (!paths.length) return true;
  try {
    if(!db.storageEnabled)throw new Error('Photo storage is disabled');
    const results=await Promise.all(paths.map(path=>db.picture(path).catch(()=>null)));
    if(revision!==detailGeneration){
      for(const url of results.filter(Boolean))URL.revokeObjectURL(url);
      return false;
    }
    const gallery = tag('div', null, 'admin-photo-grid');
    for (const [index, result] of results.entries()) {
      if (!result) continue;
      const url = new URL(result);
      if (url.protocol !== 'blob:' || url.origin !== location.origin) {URL.revokeObjectURL(result);continue;}
      photoURLs.add(result);
      const image = tag('img');
      image.alt = 'Business photo ' + (index + 1);
      image.decoding = 'async';
      image.referrerPolicy = 'no-referrer';
      image.addEventListener('error', () => {
        if (revision !== detailGeneration) return;
        ui.decision.options[1].disabled = true;
        if (ui.decision.value === 'approved') ui.decision.value = '';
        refreshDetailForm();
        message(ui.detailMessage, 'A photo could not be opened. Reopen this review before approving.', 'error');
      });
      image.src = url.href;
      gallery.append(image);
    }
    if (gallery.children.length) {
      if (gallery.children.length === paths.length) status.remove();
      else status.textContent = 'Some photos could not be loaded. Reopen this review to try again.';
      ui.detailBody.append(gallery);
    } else status.textContent = 'Photos could not be loaded. Reopen this review to try again.';
    return gallery.children.length === paths.length;
  } catch {
    if (revision === detailGeneration) status.textContent = 'Photos could not be loaded. Reopen this review to try again.';
    return false;
  }
}
async function openListing(id, caller) {
  if (access !== 'allowed' || !uuid.test(id)) return;
  clearDetail();
  const revision = detailGeneration;
  ui.detailTitle.textContent = 'Review listing';
  message(ui.detailMessage, 'Loading listing…');
  if (!ui.detail.open) ui.detail.showModal();
  ui.detail.returnTarget = caller;
  try {
    if (!(await assertAdmin()) || revision !== detailGeneration) return;
    const row = await db.getListing(id);
    if (revision !== detailGeneration) return;
    if (!row) throw new Error('missing');
    const profile = await db.getProfile(row.owner_id);
    if (revision !== detailGeneration) return;
    showListing(row,profile);
    message(ui.detailMessage);
    const photosReady = await showPhotos(row, revision);
    if (revision !== detailGeneration) return;
    current = row;
    const session = await db.getUser();
    if (revision !== detailGeneration) return;
    if (!session) return showAccess('login','Please sign in again.','error');
    if (row.owner_id === session.id) {
      message(ui.detailMessage, 'A different RAVY admin must review listings you own.');
      return;
    }
    ui.decision.options[1].disabled = !photosReady;
    if (!photosReady) message(ui.detailMessage, 'Approval is unavailable until the photos can be reviewed.', 'error');
    ui.review.hidden = false;
  } catch {
    if (revision === detailGeneration) message(ui.detailMessage, 'The listing could not be loaded. Close this review and try again.', 'error');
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
    await db.signin(String(form.get('email') || '').trim(),String(form.get('password') || ''));
    ui.login.elements.password.value = '';
    await checkAccess();
  } catch (error) {
    ui.login.elements.password.value='';
    message(ui.message,error?.code==='auth/email-unverified'?'Verify your email before signing in.':'Could not sign in. Check your email and password or reset it through the owner dashboard.','error');
  } finally { button.disabled = false; }
});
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
$('admin-refresh').addEventListener('click', () => void loadPage());
ui.filters.addEventListener('submit', (event) => {
  event.preventDefault();
  term = ui.search.value.trim().replace(/\s+/g, ' ').slice(0,100);
  page = 0;
  void loadPage();
});
ui.status.addEventListener('change', () => { selection = ui.status.value; page = 0; void loadPage(); });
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
  const row = current;
  if (!row || access !== 'allowed' || !ui.review.reportValidity()) return;
  const next = ui.decision.value;
  const note = ui.note.value.trim();
  if (!reviewStates.includes(next)) return;
  if (next !== 'approved' && !note) {
    message(ui.detailMessage, 'Add a note so the owner knows why you made this decision.', 'error');
    ui.note.focus();
    return;
  }
  if (next === 'approved' && (!ui.check.checked || ui.decision.options[1].disabled)) return;
  const revision = detailGeneration;
  ui.save.disabled = true;
  message(ui.detailMessage, 'Saving decision…');
  try {
    if (!(await assertAdmin()) || revision !== detailGeneration) return;
    await db.review(row.id,row.revision,next,note||null);
    if (revision === detailGeneration && ui.detail.open) ui.detail.close();
    if (access === 'allowed') {
      message(ui.message, label(next) + ': ' + row.business_name, 'success');
      ui.message.focus();
      await loadPage(false, true);
    }
  } catch (error) {
    if (revision !== detailGeneration) return;
    const stale = error?.code === 'stale-listing' || /stale|updated|changed|version/i.test(error?.message || '');
    message(ui.detailMessage, stale ? 'This listing changed while you were reviewing it. Close and reopen it before saving a decision.' : 'The decision could not be saved. Refresh the listing and try again.', 'error');
    if (stale) ui.review.hidden = true;
  } finally { ui.save.disabled = false; }
});

renderFilters();
try {
  db = await client();
  db.onSignedOut(()=>{
    accessGeneration+=1;
    showAccess('login','Signed out.','success');
  });
  await checkAccess();
} catch {
  showAccess('unavailable', 'RAVY admin sign-in is not available yet.', 'error');
}
