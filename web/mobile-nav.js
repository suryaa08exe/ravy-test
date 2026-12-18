// Accessible mobile header drawer shared across all RAVY pages.
// Keeps desktop navigation completely untouched while replacing crowded
// multi-row mobile headers with a clean slide-over drawer.
import { iconHTML } from './icons.js';

export function mountMobileMenu() {
  const header = document.querySelector('.sitehead');
  const inner = header?.querySelector('.headinner');
  const nav = inner?.querySelector('nav');
  if (!header || !inner || !nav) return;
  if (inner.querySelector('.mobile-menu-btn')) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mobile-menu-btn';
  btn.setAttribute('aria-label', 'Open navigation menu');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'mobile-nav-drawer');
  btn.innerHTML = iconHTML('menu', 22);

  const actions = inner.querySelector('.head-actions');
  if (actions) {
    actions.append(btn);
  } else {
    inner.append(btn);
  }

  const backdrop = document.createElement('div');
  backdrop.className = 'mobile-nav-backdrop';
  backdrop.hidden = true;

  const drawer = document.createElement('div');
  drawer.id = 'mobile-nav-drawer';
  drawer.className = 'mobile-nav-drawer';
  drawer.setAttribute('role', 'dialog');
  drawer.setAttribute('aria-modal', 'true');
  drawer.setAttribute('aria-label', 'Site navigation');
  drawer.hidden = true;

  const drawerHead = document.createElement('div');
  drawerHead.className = 'mobile-nav-head';
  const brand = inner.querySelector('.brand-logo');
  if (brand) {
    const brandClone = brand.cloneNode(true);
    drawerHead.append(brandClone);
  }
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mobile-nav-close';
  closeBtn.setAttribute('aria-label', 'Close navigation menu');
  closeBtn.innerHTML = iconHTML('x', 22);
  drawerHead.append(closeBtn);

  const list = document.createElement('div');
  list.className = 'mobile-nav-links';

  const appendLinkClone = (link) => {
    const clone = link.cloneNode(true);
    clone.removeAttribute('id');
    clone.className = 'mobile-nav-link';
    clone.addEventListener('click', () => closeDrawer());
    list.append(clone);
  };

  for (const el of nav.querySelectorAll('a')) {
    appendLinkClone(el);
  }

  const secondaryLinks = inner.querySelectorAll('.head-actions a');
  if (secondaryLinks.length) {
    const sep = document.createElement('div');
    sep.className = 'mobile-nav-sep';
    list.append(sep);
    for (const el of secondaryLinks) {
      const clone = el.cloneNode(true);
      clone.removeAttribute('id');
      clone.className = 'mobile-nav-link mobile-nav-accent';
      clone.addEventListener('click', () => closeDrawer());
      list.append(clone);
    }
  }

  // Mirror header sign-out button if present and visible (Admin / Student / Owner portals).
  const sourceSignOut = inner.querySelector('button[id$="-sign-out"]');
  let drawerSignOut = null;
  if (sourceSignOut) {
    drawerSignOut = document.createElement('button');
    drawerSignOut.type = 'button';
    drawerSignOut.className = 'outline mobile-nav-signout';
    drawerSignOut.textContent = sourceSignOut.textContent || 'Sign out';
    drawerSignOut.hidden = sourceSignOut.hidden;
    drawerSignOut.addEventListener('click', () => {
      closeDrawer();
      sourceSignOut.click();
    });
    list.append(drawerSignOut);
  }

  drawer.append(drawerHead, list);
  document.body.append(backdrop, drawer);

  let isOpen = false;

  const openDrawer = () => {
    if (isOpen) return;
    isOpen = true;
    if (drawerSignOut && sourceSignOut) {
      drawerSignOut.hidden = sourceSignOut.hidden;
    }
    backdrop.hidden = false;
    drawer.hidden = false;
    requestAnimationFrame(() => {
      backdrop.classList.add('is-open');
      drawer.classList.add('is-open');
    });
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-label', 'Close navigation menu');
    document.body.classList.add('nav-drawer-open');
    closeBtn.focus();
  };

  const closeDrawer = ({ restoreFocus = false } = {}) => {
    if (!isOpen) return;
    isOpen = false;
    backdrop.classList.remove('is-open');
    drawer.classList.remove('is-open');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Open navigation menu');
    document.body.classList.remove('nav-drawer-open');
    setTimeout(() => {
      if (!isOpen) {
        backdrop.hidden = true;
        drawer.hidden = true;
      }
    }, 200);
    if (restoreFocus) btn.focus();
  };

  btn.addEventListener('click', () => {
    if (isOpen) closeDrawer();
    else openDrawer();
  });
  closeBtn.addEventListener('click', () => closeDrawer({ restoreFocus: true }));
  backdrop.addEventListener('click', () => closeDrawer({ restoreFocus: true }));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) {
      closeDrawer({ restoreFocus: true });
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 820 && isOpen) {
      closeDrawer();
    }
  });
}
