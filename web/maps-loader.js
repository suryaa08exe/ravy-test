// Google Maps Platform dynamic loader & two-tier quota error handler.
// Follows zero-legacy JS SDK loading (importLibrary only, no REST fetches, no hardcoded keys).

export const MAPS_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
export const DEFAULT_MAP_ID = 'DEMO_MAP_ID';
export const QUOTA_DOCS_URL =
  'https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors';

let configPromise = null;
let mapsReadyPromise = null;
let listenersInstalled = false;
let bannerMounted = false;
let quotaBannerEl = null;

export function safeExternalUrl(raw) {
  if (!raw) return '';
  try {
    const u = new URL(String(raw), window.location.origin);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
    return '';
  } catch {
    return '';
  }
}

export function isQuotaError(err) {
  if (!err) return false;
  const code = err.code ?? err.status ?? err.httpStatus ?? '';
  if (code === 429 || code === '429') return true;
  const text = `${code} ${err.name || ''} ${err.message || ''} ${typeof err === 'string' ? err : ''}`.toLowerCase();
  return (
    text.includes('resource_exhausted') ||
    text.includes('over_query_limit') ||
    text.includes('overquotamaperror') ||
    text.includes('quotaexceedederror') ||
    text.includes('quota exceeded') ||
    text.includes('daily limit') ||
    text.includes('rate limit')
  );
}

export function triggerQuotaBanner() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
}

export function clearQuotaErrorState() {
  if (quotaBannerEl && quotaBannerEl.parentNode) {
    quotaBannerEl.parentNode.removeChild(quotaBannerEl);
  }
  quotaBannerEl = null;
}

function renderQuotaBanner() {
  if (typeof document === 'undefined' || quotaBannerEl) return;
  const bar = document.createElement('div');
  bar.className = 'exp-quota-banner';
  bar.setAttribute('role', 'status');
  bar.setAttribute('aria-live', 'polite');

  const msg = document.createElement('span');
  msg.textContent = 'Google Maps quota or key limit reached. Some live map features are temporarily paused.';

  const link = document.createElement('a');
  link.href = QUOTA_DOCS_URL;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Quota guide';

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'exp-quota-close';
  close.setAttribute('aria-label', 'Dismiss notice');
  close.textContent = 'Dismiss';
  close.addEventListener('click', clearQuotaErrorState);

  bar.append(msg, link, close);
  document.body.prepend(bar);
  quotaBannerEl = bar;
}

export function mountQuotaBanner() {
  if (typeof window === 'undefined' || bannerMounted) return;
  bannerMounted = true;
  window.addEventListener('gmp-quota-exceeded', renderQuotaBanner);
  installQuotaListeners();
}

export function installQuotaListeners() {
  if (typeof window === 'undefined' || listenersInstalled) return;
  listenersInstalled = true;

  const prevAuthFailure = window.gm_authFailure;
  window.gm_authFailure = () => {
    triggerQuotaBanner();
    if (typeof prevAuthFailure === 'function') prevAuthFailure();
  };

  if (typeof console !== 'undefined' && typeof console.error === 'function') {
    const origError = console.error.bind(console);
    console.error = (...args) => {
      try {
        const joined = args
          .map((a) => (typeof a === 'string' ? a : a && a.message ? String(a.message) : ''))
          .join(' ');
        if (
          /OverQuotaMapError|QuotaExceededError|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT/i.test(joined)
        ) {
          triggerQuotaBanner();
        }
      } catch {
        // never interrupt console logging
      }
      origError(...args);
    };
  }
}

export async function loadMapsConfig() {
  if (configPromise) return configPromise;
  configPromise = (async () => {
    try {
      const res = await fetch('/api/maps/config', {
        headers: { accept: 'application/json' },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.configured || !data.mapsApiKey) {
        return {
          configured: false,
          mapsApiKey: '',
          mapId: DEFAULT_MAP_ID,
          error: data.message || 'Google Maps API key is not configured yet.',
        };
      }
      return {
        configured: true,
        mapsApiKey: String(data.mapsApiKey),
        mapId: String(data.mapId || DEFAULT_MAP_ID),
        error: '',
      };
    } catch {
      return {
        configured: false,
        mapsApiKey: '',
        mapId: DEFAULT_MAP_ID,
        error: 'Unable to load Google Maps configuration.',
      };
    }
  })();
  return configPromise;
}

// Reset cached config (used when retrying after an error).
export function resetMapsConfigCache() {
  configPromise = null;
}

// Official Google Maps JavaScript API Dynamic Library Import bootstrap loader.
// Adapted from https://developers.google.com/maps/documentation/javascript/load-maps-js-api
function bootstrapDynamicLoader(opts) {
  let g = window;
  let c = 'google';
  let l = 'maps';
  let p = 'importLibrary';
  let m = g[c] || (g[c] = {});
  let d = m[l] || (m[l] = {});
  if (d[p]) return;

  let loadPromise = null;
  const loadedLibs = new Set();
  const params = new URLSearchParams();

  const load = () => {
    if (loadPromise) return loadPromise;
    loadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      params.set('libraries', [...loadedLibs].join(','));
      for (const [k, v] of Object.entries(opts)) {
        if (v !== undefined && v !== null && v !== '') {
          params.set(
            k.replace(/[A-Z]/g, (ch) => '_' + ch.toLowerCase()),
            String(v)
          );
        }
      }
      params.set('callback', c + '.' + l + '.__ib__');
      script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
      script.async = true;
      script.defer = true;
      d.__ib__ = resolve;
      script.onerror = () => reject(new Error('Google Maps JavaScript API failed to load.'));
      document.head.appendChild(script);
    });
    return loadPromise;
  };

  d[p] = (lib, ...rest) => {
    loadedLibs.add(lib);
    return load().then(() => d[p](lib, ...rest));
  };
}

export async function loadGoogleMaps() {
  mountQuotaBanner();
  if (mapsReadyPromise) return mapsReadyPromise;

  mapsReadyPromise = (async () => {
    const cfg = await loadMapsConfig();
    if (!cfg.configured) {
      throw Object.assign(new Error(cfg.error), { code: 'MAPS_NOT_CONFIGURED' });
    }
    if (!window.google?.maps?.importLibrary) {
      bootstrapDynamicLoader({
        key: cfg.mapsApiKey,
        v: 'weekly',
        language: 'en',
        region: 'IN',
      });
    }
    return cfg;
  })().catch((err) => {
    mapsReadyPromise = null;
    if (isQuotaError(err)) triggerQuotaBanner();
    throw err;
  });

  return mapsReadyPromise;
}

export async function importMapsLibraries(names = ['maps']) {
  const cfg = await loadGoogleMaps();
  const entries = await Promise.all(
    names.map(async (name) => [name, await window.google.maps.importLibrary(name)])
  );
  const libs = Object.fromEntries(entries);
  return { ...libs, mapId: cfg.mapId };
}
