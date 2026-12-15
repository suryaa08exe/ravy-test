import { client } from './portal-client.js';

const $ = (id) => document.getElementById(id);
const dateLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

const params = new URLSearchParams(location.search);
const adminNext = params.get('next') === 'admin';
const dashboardMode = location.pathname === '/owner-dashboard' || adminNext;
const sections = ['portal-auth', 'portal-verify', 'portal-dashboard'];

let db, user, userDoc;
let authMode = dashboardMode ? 'signin' : 'signup';
let workspaceRequest = 0;
let signOutWasRequested = false;
let workspace = { folders: [], files: [], notes: [], teamMembers: [] };
let loadingWorkspace = false;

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

function pill(value) {
  return make('span', value, 'portal-pill');
}

function formatDate(raw) {
  if (!raw) return 'Just now';
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? 'Just now' : dateLabel.format(d) + ' IST';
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
  const heading = signup ? 'Create your owner account' : recover ? 'Reset your password' : 'Owner sign in';
  $('auth-heading').textContent = heading;
  $('owner-password-label').hidden = recover;
  $('owner-password').required = !recover;
  $('owner-password').minLength = signup ? 8 : 1;
  $('owner-password').autocomplete = signup ? 'new-password' : 'current-password';
  $('owner-password').value = '';
  $('owner-password-help').hidden = !signup;
  $('owner-password-help').textContent = 'Use at least 8 characters.';
  $('owner-auth-submit').textContent = signup ? 'Create account' : recover ? 'Send reset link' : 'Sign in';
  $('owner-google-auth').hidden = recover;
  $('owner-switch-mode').textContent = signup ? 'Already have an account? Sign in' : recover ? 'Back to sign in' : 'New to RAVY? Create an account';
  $('owner-switch-mode').hidden = adminNext && !recover;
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
  userDoc = undefined;
  workspace = { folders: [], files: [], notes: [], teamMembers: [] };
  ++workspaceRequest;
  for (const dlg of ['modal-new-folder', 'modal-add-file', 'modal-new-note', 'modal-add-member']) {
    const node = $(dlg);
    if (node.open) node.close();
  }
  $('workspace-files').replaceChildren();
  $('workspace-notes').replaceChildren();
  $('workspace-members').replaceChildren();
  $('portal-title').textContent = adminNext ? 'RAVY team sign-in' : dashboardMode ? 'Manage your workspace on RAVY.' : 'List your business on RAVY.';
  $('portal-intro').textContent = adminNext ? 'Sign in with your approved RAVY team account.' : 'Sign in or create an account to manage your files, notes, and team members.';
  setAuthMode(dashboardMode ? 'signin' : 'signup');
  setStatus(message, kind);
}

function updateCounts() {
  const fCount = workspace.folders.length;
  const fileCount = workspace.files.length;
  const nCount = workspace.notes.length;
  const mCount = workspace.teamMembers.length;

  $('stat-folders').textContent = String(fCount);
  $('stat-files').textContent = String(fileCount);
  $('stat-notes').textContent = String(nCount);
  $('stat-members').textContent = String(mCount);

  $('files-count-label').textContent =
    fCount + ' folder' + (fCount === 1 ? '' : 's') + ' · ' + fileCount + ' file' + (fileCount === 1 ? '' : 's');
  $('notes-count-label').textContent = nCount + ' note' + (nCount === 1 ? '' : 's');
  $('members-count-label').textContent = mCount + ' member' + (mCount === 1 ? '' : 's');
}

function renderWorkspace() {
  updateCounts();
  const folderMap = new Map(workspace.folders.map((folder) => [folder.id, folder.name]));
  const fileCountsByFolder = new Map();
  for (const file of workspace.files) {
    if (file.folderId) {
      fileCountsByFolder.set(file.folderId, (fileCountsByFolder.get(file.folderId) || 0) + 1);
    }
  }

  const filesBox = $('workspace-files');
  if (loadingWorkspace) {
    filesBox.replaceChildren(make('p', 'Loading folders and files…', 'portal-help'));
  } else if (!workspace.folders.length && !workspace.files.length) {
    filesBox.replaceChildren(make('p', 'No folders or files yet. Create a folder or add file metadata to get started.', 'portal-notice'));
  } else {
    const nodes = [];
    if (workspace.folders.length) {
      nodes.push(make('h4', 'Folders', 'portal-subhead'));
      for (const folder of workspace.folders) {
        const card = make('article', undefined, 'portal-list-card');
        const head = make('div', undefined, 'portal-card-header');
        const count = fileCountsByFolder.get(folder.id) || 0;
        head.append(make('h4', folder.name), pill(count + ' file' + (count === 1 ? '' : 's')));
        card.append(head, make('p', 'Created ' + formatDate(folder.createdAt), 'portal-help'));
        nodes.push(card);
      }
    }
    if (workspace.files.length) {
      nodes.push(make('h4', 'Files', 'portal-subhead'));
      for (const file of workspace.files) {
        const card = make('article', undefined, 'portal-list-card');
        const head = make('div', undefined, 'portal-card-header');
        const folderName = file.folderId ? (folderMap.get(file.folderId) || 'Folder') : 'Root';
        head.append(make('h4', file.name), pill(folderName));
        card.append(head, make('p', 'Size: ' + file.size + ' · Added ' + formatDate(file.createdAt), 'portal-help'));
        nodes.push(card);
      }
    }
    filesBox.replaceChildren(...nodes);
  }

  const notesBox = $('workspace-notes');
  if (loadingWorkspace) {
    notesBox.replaceChildren(make('p', 'Loading notes…', 'portal-help'));
  } else if (!workspace.notes.length) {
    notesBox.replaceChildren(make('p', 'No notes yet. Click New Note to add your first note.', 'portal-notice'));
  } else {
    notesBox.replaceChildren(...workspace.notes.map((note) => {
      const card = make('article', undefined, 'portal-list-card');
      card.append(make('h4', note.title));
      if (note.content) card.append(make('p', note.content));
      card.append(make('p', 'Created ' + formatDate(note.createdAt), 'portal-help'));
      return card;
    }));
  }

  const membersBox = $('workspace-members');
  if (loadingWorkspace) {
    membersBox.replaceChildren(make('p', 'Loading team members…', 'portal-help'));
  } else if (!workspace.teamMembers.length) {
    membersBox.replaceChildren(make('p', 'No team members yet. Click Add Member to add someone to your workspace.', 'portal-notice'));
  } else {
    membersBox.replaceChildren(...workspace.teamMembers.map((member) => {
      const card = make('article', undefined, 'portal-list-card');
      const head = make('div', undefined, 'portal-card-header');
      head.append(make('h4', member.name));
      if (member.role) head.append(pill(member.role));
      card.append(head, make('p', 'Added ' + formatDate(member.createdAt), 'portal-help'));
      return card;
    }));
  }
}

async function loadWorkspace() {
  if (!user) return;
  const req = ++workspaceRequest;
  loadingWorkspace = true;
  renderWorkspace();
  try {
    const [accountDoc, data] = await Promise.all([db.ensureUserDoc(), db.listWorkspace()]);
    if (req !== workspaceRequest) return;
    userDoc = accountDoc;
    const planLabel = userDoc?.plan ? userDoc.plan[0].toUpperCase() + userDoc.plan.slice(1) + ' plan' : 'Free plan';
    $('workspace-plan-pill').textContent = planLabel;
    workspace = data;
  } catch (error) {
    if (req !== workspaceRequest) return;
    const denied = error?.code === 'permission-denied';
    setStatus(
      denied
        ? 'Firestore permission denied. Deploy the updated firestore.rules to your Firebase project.'
        : 'Could not load workspace data from Firestore. Refresh to try again.',
      'error'
    );
  } finally {
    if (req === workspaceRequest) {
      loadingWorkspace = false;
      renderWorkspace();
    }
  }
}

async function openAccount(authUser) {
  if (!authUser) return signInView();
  user = authUser;
  $('portal-sign-out').hidden = false;
  if (adminNext) return location.replace('/ravy-admin');
  if (location.pathname !== '/owner-dashboard') {
    history.replaceState(null, '', '/owner-dashboard');
    document.title = 'Workspace dashboard | RAVY';
  }
  $('portal-title').textContent = 'Manage your workspace on RAVY.';
  $('portal-intro').textContent = authUser.email ? 'Signed in as ' + authUser.email + '.' : 'Manage your files, notes, and team members.';
  show('portal-dashboard');
  setStatus();
  await loadWorkspace();
}

function setModalError(errorId, message = '') {
  const node = $(errorId);
  node.textContent = message;
  node.hidden = !message;
}

function setModalBusy(form, submitBtn, busy, busyLabel, idleLabel) {
  for (const el of form.querySelectorAll('input, select, textarea, button')) {
    el.disabled = busy;
  }
  submitBtn.textContent = busy ? busyLabel : idleLabel;
}

function openModal(dialogId, formId, errorId, focusId, returnTarget) {
  const dlg = $(dialogId);
  const form = $(formId);
  form.reset();
  setModalError(errorId);
  dlg.returnTarget = returnTarget;
  dlg.showModal();
  $(focusId).focus();
}

function setupDialogFocus(dialogId) {
  $(dialogId).addEventListener('close', (event) => {
    const target = event.currentTarget.returnTarget;
    event.currentTarget.returnTarget = null;
    if (target?.isConnected) target.focus();
  });
}

for (const id of ['modal-new-folder', 'modal-add-file', 'modal-new-note', 'modal-add-member']) {
  setupDialogFocus(id);
}

$('btn-new-folder').addEventListener('click', (e) => {
  openModal('modal-new-folder', 'form-new-folder', 'folder-modal-error', 'folder-name', e.currentTarget);
});
$('folder-modal-cancel').addEventListener('click', () => $('modal-new-folder').close());

$('btn-add-file').addEventListener('click', (e) => {
  const select = $('file-folder');
  select.replaceChildren(new Option('No folder (Root)', ''));
  for (const folder of workspace.folders) {
    select.append(new Option(folder.name, folder.id));
  }
  openModal('modal-add-file', 'form-add-file', 'file-modal-error', 'file-name', e.currentTarget);
});
$('file-modal-cancel').addEventListener('click', () => $('modal-add-file').close());

$('btn-new-note').addEventListener('click', (e) => {
  openModal('modal-new-note', 'form-new-note', 'note-modal-error', 'note-title', e.currentTarget);
});
$('note-modal-cancel').addEventListener('click', () => $('modal-new-note').close());

$('btn-add-member').addEventListener('click', (e) => {
  openModal('modal-add-member', 'form-add-member', 'member-modal-error', 'member-name', e.currentTarget);
});
$('member-modal-cancel').addEventListener('click', () => $('modal-add-member').close());

$('form-new-folder').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!user || !db) return;
  const form = event.currentTarget;
  const name = $('folder-name').value.trim();
  if (!name || name.length > 80) {
    setModalError('folder-modal-error', 'Enter a folder name (1 to 80 characters).');
    $('folder-name').focus();
    return;
  }
  setModalError('folder-modal-error');
  setModalBusy(form, $('folder-modal-submit'), true, 'Creating…', 'Create');
  try {
    const created = await db.createFolder({ name });
    workspace.folders.unshift(created);
    renderWorkspace();
    $('modal-new-folder').close();
  } catch (error) {
    setModalError('folder-modal-error', error?.code === 'permission-denied' ? 'Permission denied. Check Firestore security rules.' : 'Could not create folder. Try again.');
  } finally {
    setModalBusy(form, $('folder-modal-submit'), false, 'Creating…', 'Create');
  }
});

$('form-add-file').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!user || !db) return;
  const form = event.currentTarget;
  const name = $('file-name').value.trim();
  const folderId = $('file-folder').value.trim();
  const size = $('file-size').value.trim();
  if (!name || name.length > 120) {
    setModalError('file-modal-error', 'Enter a file name (1 to 120 characters).');
    $('file-name').focus();
    return;
  }
  if (!size || size.length > 40) {
    setModalError('file-modal-error', 'Enter a file size (for example, 2.4 MB).');
    $('file-size').focus();
    return;
  }
  setModalError('file-modal-error');
  setModalBusy(form, $('file-modal-submit'), true, 'Saving…', 'Create');
  try {
    const created = await db.createFile({ name, folderId: folderId || undefined, size });
    workspace.files.unshift(created);
    renderWorkspace();
    $('modal-add-file').close();
  } catch (error) {
    setModalError('file-modal-error', error?.code === 'permission-denied' ? 'Permission denied. Check Firestore security rules.' : 'Could not save file. Try again.');
  } finally {
    setModalBusy(form, $('file-modal-submit'), false, 'Saving…', 'Create');
  }
});

$('form-new-note').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!user || !db) return;
  const form = event.currentTarget;
  const title = $('note-title').value.trim();
  const content = $('note-content').value.trim();
  if (!title || title.length > 120) {
    setModalError('note-modal-error', 'Enter a note title (1 to 120 characters).');
    $('note-title').focus();
    return;
  }
  if (content.length > 2000) {
    setModalError('note-modal-error', 'Note content must be 2,000 characters or fewer.');
    $('note-content').focus();
    return;
  }
  setModalError('note-modal-error');
  setModalBusy(form, $('note-modal-submit'), true, 'Saving…', 'Create');
  try {
    const created = await db.createNote({ title, content: content || undefined });
    workspace.notes.unshift(created);
    renderWorkspace();
    $('modal-new-note').close();
  } catch (error) {
    setModalError('note-modal-error', error?.code === 'permission-denied' ? 'Permission denied. Check Firestore security rules.' : 'Could not save note. Try again.');
  } finally {
    setModalBusy(form, $('note-modal-submit'), false, 'Saving…', 'Create');
  }
});

$('form-add-member').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!user || !db) return;
  const form = event.currentTarget;
  const name = $('member-name').value.trim();
  const role = $('member-role').value.trim();
  if (!name || name.length > 100) {
    setModalError('member-modal-error', 'Enter a member name (1 to 100 characters).');
    $('member-name').focus();
    return;
  }
  if (role.length > 80) {
    setModalError('member-modal-error', 'Role must be 80 characters or fewer.');
    $('member-role').focus();
    return;
  }
  setModalError('member-modal-error');
  setModalBusy(form, $('member-modal-submit'), true, 'Adding…', 'Create');
  try {
    const created = await db.createMember({ name, role: role || undefined });
    workspace.teamMembers.unshift(created);
    renderWorkspace();
    $('modal-add-member').close();
  } catch (error) {
    setModalError('member-modal-error', error?.code === 'permission-denied' ? 'Permission denied. Check Firestore security rules.' : 'Could not add team member. Try again.');
  } finally {
    setModalBusy(form, $('member-modal-submit'), false, 'Adding…', 'Create');
  }
});

$('owner-switch-mode').addEventListener('click', () => {
  setAuthMode(['signup', 'recover'].includes(authMode) ? 'signin' : 'signup');
  setStatus();
});
$('owner-forgot').addEventListener('click', () => {
  setAuthMode('recover');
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
    }
  } catch (error) {
    if (error?.code === 'auth/email-unverified') {
      showVerificationScreen(error.email || email);
    } else {
      setStatus(friendlyAuth(error, confirmedMode), 'error', true);
    }
  } finally {
    submit.disabled = false;
    googleBtn.disabled = false;
    $('owner-switch-mode').disabled = false;
    $('owner-forgot').disabled = false;
  }
});

$('portal-sign-out').addEventListener('click', async (event) => {
  if (!db) return;
  const button = event.currentTarget;
  button.disabled = true;
  signOutWasRequested = true;
  try {
    await db.signout();
    history.replaceState(null, '', dashboardUrl());
    signInView('You’re signed out.');
    setAuthMode('signin');
  } catch {
    setStatus('Couldn’t sign out. Try again.', 'error', true);
  } finally {
    button.disabled = false;
    signOutWasRequested = false;
  }
});

async function boot() {
  if (dashboardMode) document.title = adminNext ? 'RAVY team sign-in' : 'Workspace dashboard | RAVY';
  try {
    db = await client();
  } catch {
    setStatus('Owner registration isn’t open here yet. You can still browse the student marketplace.');
    return;
  }
  try {
    db.onSignedOut(() => {
      if (user && !signOutWasRequested) signInView('Your session ended. Sign in again.');
    });
    const account = await db.getUser();
    if (account) return await openAccount(account);
    signInView();
  } catch {
    setStatus('Couldn’t open owner tools. Refresh the page to try again.', 'error');
  }
}

void boot();
