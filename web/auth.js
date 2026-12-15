import { client } from './portal-client.js';

function friendlyStudentAuth(error, mode) {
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
      return 'Could not complete your request. Try again.';
  }
}

export function mountAccount() {
  const by = (id) => document.getElementById(id);
  const button = by('account');
  const dialog = by('account-dialog');
  const title = by('account-title');
  const message = by('account-message');
  const status = by('auth-status');
  const options = by('account-options');

  let studentAuth = null;
  let mode = 'signin';

  const make = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  };

  const renderVerificationScreen = (email) => {
    title.textContent = 'Verify your email';
    message.textContent = 'We have sent you a verification email to ' + email + '. Please verify it and log in.';
    status.textContent = '';
    const nav = make('div', undefined, 'authnav');
    const loginBtn = make('button', 'Login', 'primary');
    loginBtn.type = 'button';
    loginBtn.addEventListener('click', () => {
      mode = 'signin';
      renderAuthForm();
    });
    nav.append(loginBtn);
    options.replaceChildren(nav);
  };

  const renderSignedIn = (user) => {
    title.textContent = 'Student account';
    message.textContent = 'Signed in as ' + (user.email || 'student') + '.';
    button.textContent = 'Account';
    const nav = make('div', undefined, 'authnav');
    const out = make('button', 'Sign out', 'outline');
    out.type = 'button';
    out.addEventListener('click', async () => {
      out.disabled = true;
      status.textContent = '';
      try {
        await studentAuth.signout();
        mode = 'signin';
        renderAuthForm('You’re signed out.');
      } catch {
        status.textContent = 'Couldn’t sign out. Try again.';
        out.disabled = false;
      }
    });
    nav.append(out);
    options.replaceChildren(nav);
  };

  const renderAuthForm = (notice = '') => {
    const isSignup = mode === 'signup';
    title.textContent = isSignup ? 'Create student account' : 'Student sign in';
    message.textContent = isSignup
      ? 'Create a student account with email/password or Google.'
      : 'Sign in with email/password or Google. You can also browse without an account.';
    status.textContent = notice;

    const form = make('form', undefined, 'authform');
    form.method = 'post';

    const emailLabel = make('label', 'Email address');
    const emailInput = make('input', undefined, 'authinput');
    emailInput.type = 'email';
    emailInput.name = 'email';
    emailInput.required = true;
    emailInput.maxLength = 254;
    emailInput.autocomplete = 'email';
    emailLabel.append(emailInput);

    const passLabel = make('label', 'Password');
    const passInput = make('input', undefined, 'authinput');
    passInput.type = 'password';
    passInput.name = 'password';
    passInput.required = true;
    passInput.minLength = isSignup ? 8 : 1;
    passInput.maxLength = 72;
    passInput.autocomplete = isSignup ? 'new-password' : 'current-password';
    passLabel.append(passInput);

    const nav = make('div', undefined, 'authnav');
    const submit = make('button', isSignup ? 'Create student account' : 'Sign in', 'primary');
    submit.type = 'submit';
    const googleBtn = make('button', 'Continue with Google', 'outline');
    googleBtn.type = 'button';
    const toggle = make(
      'button',
      isSignup ? 'Already have a student account? Sign in' : 'New student? Create an account',
      'plain'
    );
    toggle.type = 'button';
    toggle.addEventListener('click', () => {
      mode = isSignup ? 'signin' : 'signup';
      renderAuthForm();
    });

    googleBtn.addEventListener('click', async () => {
      if (!studentAuth) return;
      submit.disabled = true;
      googleBtn.disabled = true;
      toggle.disabled = true;
      status.textContent = '';
      try {
        const user = await studentAuth.signinWithGoogle();
        passInput.value = '';
        renderSignedIn(user);
        status.textContent = '';
        dialog.close();
        location.hash = '#explore';
      } catch (error) {
        if (error?.code === 'auth/email-unverified') {
          passInput.value = '';
          renderVerificationScreen(error.email || '');
        } else {
          status.textContent = friendlyStudentAuth(error, 'google');
        }
      } finally {
        submit.disabled = false;
        googleBtn.disabled = false;
        toggle.disabled = false;
      }
    });

    nav.append(submit, googleBtn, toggle);
    form.append(emailLabel, passLabel, nav);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!studentAuth) return;
      const email = emailInput.value.trim();
      const password = passInput.value;
      submit.disabled = true;
      googleBtn.disabled = true;
      toggle.disabled = true;
      status.textContent = '';
      try {
        if (isSignup) {
          const result = await studentAuth.signup(email, password);
          passInput.value = '';
          renderVerificationScreen(result.email || email);
        } else {
          const user = await studentAuth.signin(email, password);
          passInput.value = '';
          renderSignedIn(user);
          status.textContent = '';
          dialog.close();
          location.hash = '#explore';
        }
      } catch (error) {
        if (error?.code === 'auth/email-unverified') {
          passInput.value = '';
          renderVerificationScreen(error.email || email);
        } else {
          status.textContent = friendlyStudentAuth(error, mode);
        }
      } finally {
        submit.disabled = false;
        googleBtn.disabled = false;
        toggle.disabled = false;
      }
    });

    options.replaceChildren(form);
  };

  const sync = async () => {
    try {
      if (!studentAuth) studentAuth = await client({ role: 'student' });
      const user = await studentAuth.getUser();
      if (user) {
        status.textContent = '';
        renderSignedIn(user);
      } else {
        renderAuthForm();
      }
    } catch {
      title.textContent = 'Your RAVY account';
      message.textContent = 'Student sign-in could not be loaded right now.';
      status.textContent = '';
      options.replaceChildren();
    }
  };

  void sync();
  button.addEventListener('click', () => {
    dialog.showModal();
    void sync();
  });
  dialog.addEventListener('close', () => button.focus());
}
