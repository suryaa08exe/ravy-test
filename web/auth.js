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

export function mountAccount({ currentCity = 'navi-mumbai', onAuthChange } = {}) {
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
    message.textContent = 'Signed in as ' + (user.email || 'student') + '. Your saved listings sync with your Student Dashboard.';
    button.textContent = 'Dashboard';
    const nav = make('div', undefined, 'authnav');
    const dash = make('a', 'Student Dashboard', 'primary');
    dash.href = '/student';
    const savedLink = make('a', 'Saved Listings', 'outline');
    savedLink.href = '/student/saved';
    const out = make('button', 'Sign out', 'outline');
    out.type = 'button';
    out.addEventListener('click', async () => {
      out.disabled = true;
      status.textContent = '';
      try {
        await studentAuth.signout();
        mode = 'signin';
        button.textContent = 'Account';
        renderAuthForm('You’re signed out.');
        if (onAuthChange) await onAuthChange(null, studentAuth);
      } catch {
        status.textContent = 'Couldn’t sign out. Try again.';
        out.disabled = false;
      }
    });
    nav.append(dash, savedLink, out);
    options.replaceChildren(nav);
  };

  const renderAuthForm = (notice = '') => {
    const isSignup = mode === 'signup';
    const isRecover = mode === 'recover';
    title.textContent = isSignup ? 'Create student account' : isRecover ? 'Reset password' : 'Student sign in';
    message.textContent = isSignup
      ? 'Register to sync saved listings across devices and access your Student Dashboard.'
      : isRecover
        ? 'Enter your email address to receive a password reset link.'
        : 'Sign in with email/password or Google. You can also browse without an account.';
    status.textContent = notice;

    const form = make('form', undefined, 'authform');
    form.method = 'post';

    let nameInput, citySelect, collegeInput, courseInput, yearSelect, phoneInput;
    if (isSignup) {
      const nameLabel = make('label', 'Full name');
      nameInput = make('input', undefined, 'authinput');
      nameInput.type = 'text';
      nameInput.name = 'fullName';
      nameInput.required = true;
      nameInput.maxLength = 100;
      nameInput.autocomplete = 'name';
      nameInput.placeholder = 'e.g., Ananya Sharma';
      nameLabel.append(nameInput);

      const cityLabel = make('label', 'City');
      citySelect = make('select', undefined, 'authinput');
      citySelect.name = 'city';
      for (const [val, label] of [
        ['navi-mumbai', 'Navi Mumbai'],
        ['mumbai', 'Mumbai'],
        ['pune', 'Pune'],
        ['bengaluru', 'Bengaluru'],
        ['delhi', 'Delhi'],
      ]) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = label;
        if (val === currentCity) opt.selected = true;
        citySelect.append(opt);
      }
      cityLabel.append(citySelect);

      const collegeLabel = make('label', 'College / University');
      collegeInput = make('input', undefined, 'authinput');
      collegeInput.type = 'text';
      collegeInput.name = 'college';
      collegeInput.maxLength = 160;
      collegeInput.placeholder = 'e.g., NMIMS Navi Mumbai';
      collegeLabel.append(collegeInput);

      const courseLabel = make('label', 'Course');
      courseInput = make('input', undefined, 'authinput');
      courseInput.type = 'text';
      courseInput.name = 'course';
      courseInput.maxLength = 100;
      courseInput.placeholder = 'e.g., B.Tech, BBA, MBA';
      courseLabel.append(courseInput);

      const yearLabel = make('label', 'Academic year');
      yearSelect = make('select', undefined, 'authinput');
      yearSelect.name = 'academicYear';
      for (const val of ['', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year', 'Postgraduate', 'Other']) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = val || 'Select year';
        yearSelect.append(opt);
      }
      yearLabel.append(yearSelect);

      const phoneLabel = make('label', 'Phone number (optional)');
      phoneInput = make('input', undefined, 'authinput');
      phoneInput.type = 'tel';
      phoneInput.name = 'phone';
      phoneInput.maxLength = 20;
      phoneInput.autocomplete = 'tel';
      phoneInput.placeholder = '+91 98XXXXXX10';
      phoneLabel.append(phoneInput);

      form.append(nameLabel, cityLabel, collegeLabel, courseLabel, yearLabel, phoneLabel);
    }

    const emailLabel = make('label', 'Email address');
    const emailInput = make('input', undefined, 'authinput');
    emailInput.type = 'email';
    emailInput.name = 'email';
    emailInput.required = true;
    emailInput.maxLength = 254;
    emailInput.autocomplete = 'email';
    emailLabel.append(emailInput);
    form.append(emailLabel);

    let passInput = null;
    if (!isRecover) {
      const passLabel = make('label', 'Password');
      passInput = make('input', undefined, 'authinput');
      passInput.type = 'password';
      passInput.name = 'password';
      passInput.required = true;
      passInput.minLength = isSignup ? 8 : 1;
      passInput.maxLength = 72;
      passInput.autocomplete = isSignup ? 'new-password' : 'current-password';
      passLabel.append(passInput);
      form.append(passLabel);
    }

    const nav = make('div', undefined, 'authnav');
    const submit = make('button', isSignup ? 'Create student account' : isRecover ? 'Send reset link' : 'Sign in', 'primary');
    submit.type = 'submit';
    nav.append(submit);

    let googleBtn = null;
    if (!isRecover) {
      googleBtn = make('button', 'Continue with Google', 'outline');
      googleBtn.type = 'button';
      nav.append(googleBtn);
    }

    const toggle = make(
      'button',
      isSignup ? 'Already have a student account? Sign in' : isRecover ? 'Back to sign in' : 'New student? Create an account',
      'plain'
    );
    toggle.type = 'button';
    toggle.addEventListener('click', () => {
      mode = isSignup || isRecover ? 'signin' : 'signup';
      renderAuthForm();
    });
    nav.append(toggle);

    if (mode === 'signin') {
      const forgot = make('button', 'Forgot password?', 'plain');
      forgot.type = 'button';
      forgot.addEventListener('click', () => {
        mode = 'recover';
        renderAuthForm();
      });
      nav.append(forgot);
    }

    const portalLink = make('a', 'Open student portal', 'plain');
    portalLink.href = isSignup ? '/student?mode=signup' : '/student';
    nav.append(portalLink);

    if (googleBtn) {
      googleBtn.addEventListener('click', async () => {
        if (!studentAuth) return;
        submit.disabled = true;
        googleBtn.disabled = true;
        toggle.disabled = true;
        status.textContent = '';
        try {
          const user = await studentAuth.signinWithGoogle();
          if (passInput) passInput.value = '';
          renderSignedIn(user);
          status.textContent = '';
          dialog.close();
          if (onAuthChange) await onAuthChange(user, studentAuth);
        } catch (error) {
          if (error?.code === 'auth/email-unverified') {
            if (passInput) passInput.value = '';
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
    }

    form.append(nav);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!studentAuth) return;
      const email = emailInput.value.trim();
      const password = passInput ? passInput.value : '';
      submit.disabled = true;
      if (googleBtn) googleBtn.disabled = true;
      toggle.disabled = true;
      status.textContent = '';
      try {
        if (isRecover) {
          await studentAuth.reset(email);
          mode = 'signin';
          renderAuthForm('If an account exists for that email, a password reset link has been sent.');
          return;
        }
        if (isSignup) {
          const result = await studentAuth.signup(email, password, {
            fullName: nameInput?.value.trim() || '',
            city: citySelect?.value || currentCity,
            college: collegeInput?.value.trim() || '',
            course: courseInput?.value.trim() || '',
            academicYear: yearSelect?.value || '',
            phone: phoneInput?.value.trim() || '',
          });
          if (passInput) passInput.value = '';
          renderVerificationScreen(result.email || email);
        } else {
          const user = await studentAuth.signin(email, password);
          if (passInput) passInput.value = '';
          renderSignedIn(user);
          status.textContent = '';
          dialog.close();
          if (onAuthChange) await onAuthChange(user, studentAuth);
        }
      } catch (error) {
        if (error?.code === 'auth/email-unverified') {
          if (passInput) passInput.value = '';
          renderVerificationScreen(error.email || email);
        } else {
          status.textContent = friendlyStudentAuth(error, mode);
        }
      } finally {
        submit.disabled = false;
        if (googleBtn) googleBtn.disabled = false;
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
        if (onAuthChange) await onAuthChange(user, studentAuth);
      } else {
        button.textContent = 'Account';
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
