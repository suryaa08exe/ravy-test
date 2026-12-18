// RAVY Explore — full-page Google Maps Platform student discovery console.
// Strictly uses zero-legacy APIs: AdvancedMarkerElement, Place class (searchNearby,
// searchByText, fetchFields), AutocompleteSuggestion + AutocompleteSessionToken,
// and Route.computeRoutes + createPolylines. Never writes Google Place content to
// localStorage or copies Google reviews into RAVY's reviews.

import {
  MAPS_ATTRIBUTION_IDS,
  DEFAULT_MAP_ID,
  importMapsLibraries,
  isQuotaError,
  triggerQuotaBanner,
  safeExternalUrl,
  mountQuotaBanner,
} from './maps-loader.js';
import {
  EXPLORE_CATEGORIES,
  getCategory,
  getCityCenter,
  isValidCity,
  toLatLng,
  haversineKm,
  formatDistance,
  formatMeters,
  formatDuration,
  priceLevelInfo,
  isOpenNow,
  directionsUrl,
  inferCategoryFromTypes,
  filterAndSortPlaces,
  makeSearchCacheKey,
  sessionCacheGet,
  sessionCacheSet,
  normalizePlaceId,
  escapeHTML,
} from './explore-core.js';
import { colleges, listings as staticListings, cities } from './data.js';
import { publicListings, publicCuratedPlaces, publicApprovedDeals } from './portal-marketplace.js';
import { mountAccount } from './auth.js';
import { iconHTML, hydrateIcons } from './icons.js';
import { mountMobileMenu } from './mobile-nav.js';

const $ = (id) => document.getElementById(id);

mountQuotaBanner();
hydrateIcons();
mountMobileMenu();

const state = {
  city: 'navi-mumbai',
  center: { lat: getCityCenter('navi-mumbai').lat, lng: getCityCenter('navi-mumbai').lng },
  refLabel: 'Navi Mumbai (Kharghar)',
  refSource: 'city', // 'geolocation' | 'manual' | 'college' | 'hostel' | 'city'
  liveCoords: null,
  lastSearchCenter: null,
  category: 'all',
  mode: 'nearby', // 'nearby' | 'saved' | 'hotspots' | 'deals'
  radius: 5000,
  minRating: 0,
  maxPrice: '',
  openOnly: false,
  sortBy: 'relevance',
  customQuery: '',
  rawPlaces: [],
  filteredPlaces: [],
  selectedPlace: null,
  detailCache: new Map(), // in-memory session only
  savedPlaces: [],
  savedPlaceIds: new Set(),
  curatedPlaces: [],
  deals: [],
  allListings: [...staticListings],
  signedInStudent: null,
  studentProfile: null,
  studentApi: null,
  mobileView: 'map',
  sheetState: 'collapsed', // 'collapsed' | 'half' | 'expanded'
  routeMode: 'WALKING',
  routeSummary: null,
};

let map = null;
let mapsLib = null;
let markerLib = null;
let placesLib = null;
let routesLib = null;
let activeMarkers = [];
let originMarker = null;
let routePolylines = [];
let sessionToken = null;
let acDebounce = null;
let suppressMapMove = false;
let searchSeq = 0;

const REF_SOURCE_LABEL = {
  geolocation: 'Live GPS',
  manual: 'Searched location',
  college: 'College reference',
  hostel: 'Hostel / PG reference',
  city: 'City center',
};

function setStatus(msg, kind = 'info') {
  const el = $('exp-status');
  if (el) {
    el.textContent = msg;
    el.dataset.kind = kind;
  }
  const peek = $('exp-sheet-peek');
  if (peek) {
    peek.textContent = msg;
  }
}

function updateRefBadge() {
  const lbl = $('exp-ref-label');
  const src = $('exp-ref-source');
  if (lbl) lbl.textContent = state.refLabel;
  if (src) src.textContent = REF_SOURCE_LABEL[state.refSource] || 'Selected location';
  const citySel = $('exp-city-select');
  if (citySel && isValidCity(state.city)) citySel.value = state.city;
}

function resizeMapSoon(delay = 220) {
  if (!map) return;
  setTimeout(() => {
    try {
      window.google?.maps?.event?.trigger?.(map, 'resize');
    } catch {
      // ignore
    }
  }, delay);
}

function isMobileExplore() {
  return window.innerWidth <= 960;
}

function setSheetState(next) {
  const valid = next === 'expanded' || next === 'half' ? next : 'collapsed';
  state.sheetState = valid;
  const shell = $('exp-shell');
  if (shell) shell.dataset.sheet = valid;

  const btn = $('exp-sheet-toggle');
  const lbl = $('exp-sheet-toggle-label');
  if (btn && lbl) {
    const iconSpan = btn.querySelector('span[data-icon]');
    if (valid === 'expanded') {
      btn.setAttribute('aria-label', 'Collapse results panel to show map');
      btn.setAttribute('aria-expanded', 'true');
      lbl.textContent = 'Show map';
      if (iconSpan) iconSpan.innerHTML = iconHTML('chevronDown', 16);
    } else if (valid === 'half') {
      btn.setAttribute('aria-label', 'Expand results panel');
      btn.setAttribute('aria-expanded', 'true');
      lbl.textContent = 'Full list';
      if (iconSpan) iconSpan.innerHTML = iconHTML('chevronUp', 16);
    } else {
      btn.setAttribute('aria-label', 'Show nearby results');
      btn.setAttribute('aria-expanded', 'false');
      lbl.textContent = 'Show list';
      if (iconSpan) iconSpan.innerHTML = iconHTML('chevronUp', 16);
    }
  }
  resizeMapSoon(240);
}

function setMobileView(view) {
  state.mobileView = view === 'list' ? 'list' : 'map';
  const shell = $('exp-shell');
  if (shell) shell.dataset.view = state.mobileView;
  $('exp-toggle-map')?.setAttribute('aria-pressed', String(state.mobileView === 'map'));
  $('exp-toggle-list')?.setAttribute('aria-pressed', String(state.mobileView === 'list'));
  if (isMobileExplore()) {
    setSheetState(state.mobileView === 'list' ? 'expanded' : 'collapsed');
  } else if (state.mobileView === 'map') {
    resizeMapSoon(80);
  }
}

function renderCategories() {
  const host = $('exp-cats');
  if (!host) return;
  host.innerHTML = EXPLORE_CATEGORIES.map(
    (c) =>
      `<button type="button" role="tab" class="exp-cat-chip" data-cat="${escapeHTML(c.id)}" aria-selected="${String(c.id === state.category)}">` +
      iconHTML(c.icon, 15) +
      `<span>${escapeHTML(c.shortLabel)}</span>` +
      `</button>`
  ).join('');
  host.onclick = (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    const cat = btn.dataset.cat;
    if (!cat || cat === state.category) return;
    state.category = cat;
    state.customQuery = '';
    for (const b of host.querySelectorAll('[data-cat]')) {
      b.setAttribute('aria-selected', String(b.dataset.cat === cat));
    }
    if (state.mode !== 'nearby') setMode('nearby');
    else runSearch({ fitMap: true });
  };
}

function setMode(mode) {
  state.mode = mode;
  for (const btn of document.querySelectorAll('.exp-mode-tab')) {
    btn.setAttribute('aria-selected', String(btn.dataset.mode === mode));
  }
  const filtersRow = $('exp-filters-row');
  if (filtersRow) filtersRow.hidden = mode !== 'nearby';
  closeDetail(false);
  if (mode === 'nearby') {
    applyFiltersAndRender(true);
    if (!state.rawPlaces.length) runSearch({ fitMap: true });
  } else if (mode === 'saved') {
    renderSavedPlaces();
  } else if (mode === 'hotspots') {
    renderCuratedPlaces();
  } else if (mode === 'deals') {
    renderDeals();
  }
}

function clearMarkers() {
  for (const m of activeMarkers) {
    try {
      m.map = null;
    } catch {
      // ignore
    }
  }
  activeMarkers = [];
}

function clearRoute() {
  for (const pl of routePolylines) {
    try {
      pl.setMap(null);
    } catch {
      // ignore
    }
  }
  routePolylines = [];
  state.routeSummary = null;
  const clr = $('exp-clear-route');
  if (clr) clr.hidden = true;
}

function makeMarkerEl(label, kind = 'place') {
  const el = document.createElement('div');
  el.className = `exp-pin exp-pin-${kind}`;
  el.textContent = label;
  return el;
}

function updateOriginMarker() {
  if (!map || !markerLib?.AdvancedMarkerElement) return;
  if (originMarker) {
    try {
      originMarker.map = null;
    } catch {
      // ignore
    }
  }
  const kind = state.refSource === 'geolocation' ? 'gps' : 'origin';
  originMarker = new markerLib.AdvancedMarkerElement({
    map,
    position: state.center,
    title: `${state.refLabel} (${REF_SOURCE_LABEL[state.refSource] || ''})`,
    content: makeMarkerEl(state.refSource === 'geolocation' ? 'You' : 'Ref', kind),
    zIndex: 50,
  });
}

function fitBoundsToPoints(points) {
  if (!map || !window.google?.maps?.LatLngBounds || !points.length) return;
  suppressMapMove = true;
  if (points.length === 1) {
    map.setCenter(points[0]);
    map.setZoom(15);
  } else {
    const bounds = new window.google.maps.LatLngBounds();
    for (const p of points) bounds.extend(p);
    map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
  }
  setTimeout(() => {
    suppressMapMove = false;
  }, 500);
}

function normalizePlace(p, fallbackCategory = 'all') {
  const coords = toLatLng(p.location);
  if (!coords) return null;
  const types = Array.isArray(p.types) ? p.types : [];
  const cat = fallbackCategory !== 'all' ? fallbackCategory : inferCategoryFromTypes(types, 'food');
  return {
    id: p.id || '',
    name: p.displayName || 'Unnamed place',
    address: p.formattedAddress || '',
    location: coords,
    rating: typeof p.rating === 'number' ? p.rating : null,
    userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : 0,
    openNow: isOpenNow(p),
    priceLevel: p.priceLevel ?? null,
    primaryTypeLabel: p.primaryTypeDisplayName || getCategory(cat).label,
    category: cat,
    googleMapsURI: p.googleMapsURI || '',
    distanceKm: haversineKm(state.center, coords),
    _rawPlace: p,
  };
}

function plotPlaceMarkers(items, { fitMap = false } = {}) {
  if (!map || !markerLib?.AdvancedMarkerElement) return;
  clearMarkers();
  updateOriginMarker();
  const points = [state.center];

  items.forEach((item, idx) => {
    if (!item.location) return;
    const isSelected = state.selectedPlace && state.selectedPlace.id === item.id;
    const marker = new markerLib.AdvancedMarkerElement({
      map,
      position: item.location,
      title: item.name,
      content: makeMarkerEl(isSelected ? '★' : String(idx + 1), isSelected ? 'selected' : 'place'),
      zIndex: isSelected ? 80 : 20,
    });
    marker.addEventListener('click', () => {
      openPlaceDetail(item);
    });
    activeMarkers.push(marker);
    points.push(item.location);
  });

  if (fitMap && points.length > 1) {
    fitBoundsToPoints(points.slice(0, 15));
  }
}

function renderResultsList() {
  const box = $('explore-results');
  if (!box) return;
  if (state.mode !== 'nearby') return;
  const items = state.filteredPlaces;

  if (!items.length) {
    box.innerHTML =
      `<div class="exp-empty">` +
      iconHTML('compass', 28) +
      `<h3>No matching places found</h3>` +
      `<p>Try expanding the search radius, clearing filters, or searching another campus or locality.</p>` +
      `</div>`;
    return;
  }

  box.innerHTML = items
    .map((p, idx) => {
      const dist = p.distanceKm != null ? formatDistance(p.distanceKm) : '';
      const price = priceLevelInfo(p.priceLevel);
      const rating = p.rating != null ? `${p.rating.toFixed(1)}` : '';
      const count = p.userRatingCount ? ` (${p.userRatingCount})` : '';
      const openBadge =
        p.openNow === true
          ? '<span class="exp-open-tag is-open">Open now</span>'
          : p.openNow === false
            ? '<span class="exp-open-tag is-closed">Closed</span>'
            : '';
      const isSaved = state.savedPlaceIds.has(normalizePlaceId(p.id));
      const isSelected = state.selectedPlace?.id === p.id;
      const catInfo = getCategory(p.category);
      const dirHref = safeExternalUrl(directionsUrl(p, state.center, 'walking'));
      return (
        `<article class="exp-card${isSelected ? ' is-selected' : ''}" data-place-idx="${idx}">` +
        `<div class="exp-card-head">` +
        `<span class="exp-card-thumb" aria-hidden="true">${iconHTML(catInfo.icon, 18)}<small>${idx + 1}</small></span>` +
        `<div class="exp-card-title-wrap">` +
        `<h3>${escapeHTML(p.name)}</h3>` +
        `<p class="exp-card-sub">${escapeHTML([p.primaryTypeLabel, price?.symbol, dist].filter(Boolean).join(' · '))}</p>` +
        `</div>` +
        `<button type="button" class="exp-save-icon" data-save-idx="${idx}" aria-pressed="${String(isSaved)}" aria-label="${isSaved ? 'Remove from saved places' : 'Save place'}">` +
        iconHTML(isSaved ? 'bookmarkFilled' : 'bookmark', 17) +
        `</button>` +
        `</div>` +
        `<p class="exp-card-addr">${escapeHTML(p.address || 'Address unavailable')}</p>` +
        `<div class="exp-card-foot">` +
        `<div class="exp-card-meta-left">` +
        (rating
          ? `<span class="exp-rating">${iconHTML('starFilled', 12)}${escapeHTML(rating)}<small>${escapeHTML(count)}</small></span>`
          : `<span class="exp-muted">No Google rating</span>`) +
        openBadge +
        `</div>` +
        (dirHref
          ? `<a class="exp-card-dir" href="${escapeHTML(dirHref)}" target="_blank" rel="noopener noreferrer" data-dir-link="1" aria-label="Directions to ${escapeHTML(p.name)}">${iconHTML('navigation', 13)}<span>Directions</span></a>`
          : '') +
        `</div>` +
        `</article>`
      );
    })
    .join('');

  box.onclick = (e) => {
    if (e.target.closest('[data-dir-link]')) {
      e.stopPropagation();
      return;
    }
    const saveBtn = e.target.closest('[data-save-idx]');
    if (saveBtn) {
      e.stopPropagation();
      const item = items[Number(saveBtn.dataset.saveIdx)];
      if (item) toggleSavePlace(item);
      return;
    }
    const card = e.target.closest('[data-place-idx]');
    if (card) {
      const item = items[Number(card.dataset.placeIdx)];
      if (item) openPlaceDetail(item);
    }
  };
}

function applyFiltersAndRender(fitMap = false) {
  state.filteredPlaces = filterAndSortPlaces(state.rawPlaces, {
    minRating: Number(state.minRating) || 0,
    openOnly: state.openOnly,
    maxPrice: state.maxPrice,
    sortBy: state.sortBy,
  });
  if (state.mode === 'nearby') {
    renderResultsList();
    plotPlaceMarkers(state.filteredPlaces, { fitMap });
    const cat = getCategory(state.category);
    setStatus(
      state.filteredPlaces.length
        ? `${state.filteredPlaces.length} ${state.filteredPlaces.length === 1 ? 'place' : 'places'} in ${cat.label} near ${state.refLabel}.`
        : `No ${cat.label.toLowerCase()} matched your filters near ${state.refLabel}.`
    );
  }
}

async function runSearch({ fitMap = true } = {}) {
  if (!placesLib?.Place) {
    setStatus('Google Maps Places is unavailable right now. Please try again later.', 'error');
    return;
  }
  const seq = ++searchSeq;
  const cat = getCategory(state.category);
  const queryText = state.customQuery.trim();
  const radius = Math.min(50000, Math.max(500, Number(state.radius) || 5000));
  const searchBtn = $('exp-search-area');
  if (searchBtn) searchBtn.hidden = true;

  state.lastSearchCenter = { ...state.center };
  const cacheKey = makeSearchCacheKey({
    lat: state.center.lat,
    lng: state.center.lng,
    category: state.category,
    radius,
    query: queryText,
  });

  const cached = sessionCacheGet(cacheKey);
  if (cached) {
    if (seq !== searchSeq) return;
    state.rawPlaces = cached.map((p) => ({
      ...p,
      distanceKm: haversineKm(state.center, p.location),
    }));
    applyFiltersAndRender(fitMap);
    return;
  }

  setStatus(`Searching ${queryText ? `“${queryText}”` : cat.label.toLowerCase()} near ${state.refLabel}…`);

  const fields = [
    'id',
    'displayName',
    'formattedAddress',
    'location',
    'rating',
    'userRatingCount',
    'regularOpeningHours',
    'priceLevel',
    'primaryTypeDisplayName',
    'types',
    'googleMapsURI',
  ];

  try {
    let found = [];
    if (queryText) {
      const { places } = await placesLib.Place.searchByText({
        textQuery: `${queryText} ${state.refLabel}`,
        fields,
        locationBias: {
          center: { lat: state.center.lat, lng: state.center.lng },
          radius,
        },
        maxResultCount: 16,
      });
      found = places || [];
    } else if (state.category === 'sports' || state.category === 'study' || state.category === 'services') {
      // Text search captures Indian student staples like football turfs, study rooms, photocopy shops.
      const { places } = await placesLib.Place.searchByText({
        textQuery: `${cat.textQuery} ${state.refLabel}`,
        fields,
        locationBias: {
          center: { lat: state.center.lat, lng: state.center.lng },
          radius,
        },
        maxResultCount: 16,
      });
      found = places || [];
    } else {
      const { places } = await placesLib.Place.searchNearby({
        fields,
        locationRestriction: {
          center: { lat: state.center.lat, lng: state.center.lng },
          radius,
        },
        includedPrimaryTypes: cat.types,
        maxResultCount: 16,
      });
      found = places || [];
    }

    if (seq !== searchSeq) return;
    const normalized = found.map((p) => normalizePlace(p, state.category)).filter(Boolean);
    sessionCacheSet(cacheKey, normalized);
    state.rawPlaces = normalized;
    applyFiltersAndRender(fitMap);
  } catch (err) {
    if (seq !== searchSeq) return;
    if (isQuotaError(err)) {
      triggerQuotaBanner();
      setStatus('Google Maps quota limit reached. Showing no cached results.', 'error');
      return;
    }
    state.rawPlaces = [];
    applyFiltersAndRender(false);
    setStatus('Could not load places for this area. Try widening your search or picking another location.', 'error');
  }
}

async function fetchPlaceDetails(item) {
  if (!item?.id || !placesLib?.Place) return item;
  if (state.detailCache.has(item.id)) return state.detailCache.get(item.id);
  try {
    const placeObj = item._rawPlace || new placesLib.Place({ id: item.id });
    await placeObj.fetchFields({
      fields: [
        'displayName',
        'formattedAddress',
        'location',
        'rating',
        'userRatingCount',
        'regularOpeningHours',
        'priceLevel',
        'primaryTypeDisplayName',
        'nationalPhoneNumber',
        'websiteURI',
        'googleMapsURI',
        'photos',
        'reviews',
        'editorialSummary',
      ],
    });
    const photoUrls = [];
    if (Array.isArray(placeObj.photos)) {
      for (const ph of placeObj.photos.slice(0, 4)) {
        try {
          if (typeof ph.getURI === 'function') {
            photoUrls.push(ph.getURI({ maxWidth: 640 }));
          }
        } catch {
          // ignore
        }
      }
    }
    const reviews = Array.isArray(placeObj.reviews)
      ? placeObj.reviews.slice(0, 4).map((r) => ({
          author: r.authorAttribution?.displayName || 'Google user',
          authorUri: safeExternalUrl(r.authorAttribution?.uri || ''),
          rating: typeof r.rating === 'number' ? r.rating : null,
          text: String(r.text?.text || r.text || '').slice(0, 500),
          relativeTime: r.relativePublishTimeDescription || '',
        }))
      : [];

    const enriched = {
      ...item,
      name: placeObj.displayName || item.name,
      address: placeObj.formattedAddress || item.address,
      location: toLatLng(placeObj.location) || item.location,
      rating: typeof placeObj.rating === 'number' ? placeObj.rating : item.rating,
      userRatingCount:
        typeof placeObj.userRatingCount === 'number' ? placeObj.userRatingCount : item.userRatingCount,
      openNow: isOpenNow(placeObj),
      weekdayDescriptions: Array.isArray(placeObj.regularOpeningHours?.weekdayDescriptions)
        ? placeObj.regularOpeningHours.weekdayDescriptions
        : [],
      priceLevel: placeObj.priceLevel ?? item.priceLevel,
      primaryTypeLabel: placeObj.primaryTypeDisplayName || item.primaryTypeLabel,
      phone: placeObj.nationalPhoneNumber || '',
      website: safeExternalUrl(placeObj.websiteURI || ''),
      googleMapsURI: safeExternalUrl(placeObj.googleMapsURI || item.googleMapsURI || ''),
      summary: placeObj.editorialSummary || '',
      photoUrls,
      googleReviews: reviews,
    };
    state.detailCache.set(item.id, enriched);
    return enriched;
  } catch (err) {
    if (isQuotaError(err)) triggerQuotaBanner();
    return item;
  }
}

async function computeRouteToPlace(place, travelMode = 'WALKING') {
  if (!routesLib?.Route?.computeRoutes || !map || !place?.location) {
    setStatus('Live routing is unavailable right now. Use Open in Google Maps for directions.', 'error');
    return;
  }
  clearRoute();
  state.routeMode = travelMode;
  const routeBox = $('exp-route-summary');
  if (routeBox) routeBox.textContent = `Calculating ${travelMode === 'DRIVING' ? 'driving' : 'walking'} route…`;

  try {
    const { routes } = await routesLib.Route.computeRoutes({
      origin: state.center,
      destination: place.location,
      travelMode,
      fields: ['path', 'distanceMeters', 'durationMillis'],
    });
    const route = routes?.[0];
    if (!route) {
      if (routeBox) routeBox.textContent = 'No route found between these points.';
      return;
    }
    if (typeof route.createPolylines === 'function') {
      routePolylines = route.createPolylines({
        polylineOptions: {
          strokeColor: travelMode === 'DRIVING' ? '#ff9462' : '#ff7a3d',
          strokeWeight: 5,
          strokeOpacity: 0.9,
        },
      });
      for (const pl of routePolylines) pl.setMap(map);
    }
    const dist = formatMeters(route.distanceMeters);
    const dur = formatDuration(route.durationMillis);
    state.routeSummary = { travelMode, dist, dur };
    if (routeBox) {
      routeBox.textContent = `${travelMode === 'DRIVING' ? 'Drive' : 'Walk'}: ${[dur, dist].filter(Boolean).join(' · ')}`;
    }
    const clr = $('exp-clear-route');
    if (clr) clr.hidden = false;
    fitBoundsToPoints([state.center, place.location]);
  } catch (err) {
    if (isQuotaError(err)) {
      triggerQuotaBanner();
      if (routeBox) routeBox.textContent = 'Route quota limit reached. Use Google Maps link below.';
      return;
    }
    if (routeBox) routeBox.textContent = 'Unable to calculate route right now.';
  }
}

function renderDetailView(item, loading = false) {
  const detail = $('exp-detail');
  const results = $('explore-results');
  if (!detail || !results) return;
  results.hidden = true;
  detail.hidden = false;

  const isSaved = state.savedPlaceIds.has(normalizePlaceId(item.id));
  const price = priceLevelInfo(item.priceLevel);
  const dist = item.distanceKm != null ? formatDistance(item.distanceKm) : '';
  const openBadge =
    item.openNow === true
      ? '<span class="exp-open-tag is-open">Open now</span>'
      : item.openNow === false
        ? '<span class="exp-open-tag is-closed">Closed</span>'
        : '';
  const dirHref = safeExternalUrl(
    directionsUrl(item, state.center, state.routeMode === 'DRIVING' ? 'driving' : 'walking')
  );
  const photos = Array.isArray(item.photoUrls) ? item.photoUrls : [];
  const hours = Array.isArray(item.weekdayDescriptions) ? item.weekdayDescriptions : [];
  const gReviews = Array.isArray(item.googleReviews) ? item.googleReviews : [];

  detail.innerHTML =
    `<button type="button" id="exp-back-list" class="plain btn-with-icon exp-back-btn">${iconHTML('arrowLeft', 16)}<span>Back to results</span></button>` +
    (photos.length
      ? `<div class="exp-photo-strip">${photos
          .map((u) => `<img src="${escapeHTML(u)}" alt="${escapeHTML(item.name)}" loading="lazy">`)
          .join('')}</div>`
      : '') +
    `<div class="exp-detail-head">` +
    `<p class="exp-detail-cat">${escapeHTML([item.primaryTypeLabel, price?.label, dist].filter(Boolean).join(' · '))}</p>` +
    `<h2>${escapeHTML(item.name)}</h2>` +
    `<div class="exp-card-foot">` +
    (item.rating != null
      ? `<span class="exp-rating">${iconHTML('starFilled', 13)}${escapeHTML(item.rating.toFixed(1))}<small> (${escapeHTML(item.userRatingCount || 0)} Google reviews)</small></span>`
      : `<span class="exp-muted">No Google rating</span>`) +
    openBadge +
    `</div>` +
    `</div>` +
    (item.summary ? `<p class="exp-detail-summary">${escapeHTML(item.summary)}</p>` : '') +
    `<div class="exp-detail-actions">` +
    `<button type="button" id="exp-detail-save" class="${isSaved ? 'primary' : 'outline'} btn-with-icon" aria-pressed="${String(isSaved)}">` +
    iconHTML(isSaved ? 'bookmarkFilled' : 'bookmark', 16) +
    `<span>${isSaved ? 'Saved' : 'Save place'}</span></button>` +
    `<a class="primary btn-with-icon" href="${escapeHTML(dirHref)}" target="_blank" rel="noopener noreferrer">` +
    iconHTML('navigation', 16) +
    `<span>Open in Google Maps</span></a>` +
    `</div>` +
    `<div class="exp-route-box">` +
    `<div class="exp-route-btns">` +
    `<button type="button" id="exp-route-walk" class="exp-anchor-btn">${iconHTML('footprints', 14)}<span>Walking route</span></button>` +
    `<button type="button" id="exp-route-drive" class="exp-anchor-btn">${iconHTML('car', 14)}<span>Driving route</span></button>` +
    `</div>` +
    `<p id="exp-route-summary" class="exp-muted">${
      state.routeSummary
        ? escapeHTML(`${state.routeSummary.travelMode === 'DRIVING' ? 'Drive' : 'Walk'}: ${[state.routeSummary.dur, state.routeSummary.dist].filter(Boolean).join(' · ')}`)
        : 'Preview live distance and travel time on the map.'
    }</p>` +
    `</div>` +
    `<dl class="exp-detail-facts">` +
    `<div><dt>${iconHTML('mapPin', 14)} Address</dt><dd>${escapeHTML(item.address || 'Not provided')}</dd></div>` +
    (item.phone
      ? `<div><dt>${iconHTML('phone', 14)} Phone</dt><dd><a href="tel:${escapeHTML(item.phone.replace(/[^\d+]/g, ''))}">${escapeHTML(item.phone)}</a></dd></div>`
      : '') +
    (item.website
      ? `<div><dt>${iconHTML('globe', 14)} Website</dt><dd><a href="${escapeHTML(item.website)}" target="_blank" rel="noopener noreferrer">Visit website ${iconHTML('externalLink', 12)}</a></dd></div>`
      : '') +
    `</dl>` +
    (hours.length
      ? `<div class="exp-detail-block"><h3>${iconHTML('clock', 15)} Opening hours</h3><ul class="exp-hours-list">${hours
          .map((line) => `<li>${escapeHTML(line)}</li>`)
          .join('')}</ul></div>`
      : '') +
    (loading
      ? `<p class="exp-muted">Loading photos, hours, and Google reviews…</p>`
      : gReviews.length
        ? `<div class="exp-detail-block"><h3>Google reviews</h3><p class="exp-attr-note">Reviews attributed to Google Maps users.</p>${gReviews
            .map(
              (r) =>
                `<article class="exp-g-review">` +
                `<div class="exp-g-review-top">` +
                (r.authorUri
                  ? `<a href="${escapeHTML(r.authorUri)}" target="_blank" rel="noopener noreferrer">${escapeHTML(r.author)}</a>`
                  : `<strong>${escapeHTML(r.author)}</strong>`) +
                `<span>${r.rating != null ? `${escapeHTML(r.rating)}/5` : ''} ${escapeHTML(r.relativeTime)}</span>` +
                `</div>` +
                (r.text ? `<p>${escapeHTML(r.text)}</p>` : '') +
                `</article>`
            )
            .join('')}` +
          (item.googleMapsURI
            ? `<a class="exp-more-link" href="${escapeHTML(item.googleMapsURI)}" target="_blank" rel="noopener noreferrer">Read more on Google Maps ${iconHTML('externalLink', 12)}</a>`
            : '') +
          `</div>`
        : '');

  $('exp-back-list')?.addEventListener('click', () => closeDetail(true));
  $('exp-detail-save')?.addEventListener('click', () => toggleSavePlace(item));
  $('exp-route-walk')?.addEventListener('click', () => computeRouteToPlace(item, 'WALKING'));
  $('exp-route-drive')?.addEventListener('click', () => computeRouteToPlace(item, 'DRIVING'));
}

async function openPlaceDetail(item) {
  state.selectedPlace = item;
  clearRoute();
  renderDetailView(item, true);
  if (isMobileExplore() && state.sheetState === 'collapsed') {
    setSheetState('half');
  }
  plotPlaceMarkers(state.filteredPlaces, { fitMap: false });
  if (map && item.location) {
    suppressMapMove = true;
    map.panTo(item.location);
    setTimeout(() => {
      suppressMapMove = false;
    }, 350);
  }
  const enriched = await fetchPlaceDetails(item);
  if (state.selectedPlace?.id === item.id) {
    state.selectedPlace = enriched;
    renderDetailView(enriched, false);
  }
}

function closeDetail(keepModeList = true) {
  state.selectedPlace = null;
  clearRoute();
  const detail = $('exp-detail');
  const results = $('explore-results');
  if (detail) detail.hidden = true;
  if (results && keepModeList) results.hidden = false;
  if (state.mode === 'nearby') plotPlaceMarkers(state.filteredPlaces, { fitMap: false });
}

async function toggleSavePlace(item) {
  if (!state.signedInStudent || !state.studentApi) {
    setStatus('Sign in with your student account to save places across devices.', 'info');
    $('account')?.click();
    return;
  }
  const id = normalizePlaceId(item.id);
  if (!id) return;
  const coords = toLatLng(item.location || item.coordinates);
  if (!coords) {
    setStatus('This place has no coordinates to save.', 'error');
    return;
  }
  const exists = state.savedPlaceIds.has(id);
  try {
    if (exists) {
      await state.studentApi.removeSavedPlace(id);
      state.savedPlaceIds.delete(id);
      state.savedPlaces = state.savedPlaces.filter((p) => normalizePlaceId(p.placeId) !== id);
      setStatus(`Removed “${item.name}” from Saved Places.`);
    } else {
      // Strictly Terms-compliant minimal fields only.
      const payload = {
        placeId: id,
        placeName: String(item.name || item.placeName || 'Place').slice(0, 160),
        category: String(item.category || 'other').slice(0, 60),
        address: String(item.address || '').slice(0, 320),
        coordinates: { lat: coords.lat, lng: coords.lng },
      };
      await state.studentApi.savePlace(payload);
      state.savedPlaceIds.add(id);
      state.savedPlaces = [payload, ...state.savedPlaces.filter((p) => normalizePlaceId(p.placeId) !== id)];
      setStatus(`Saved “${payload.placeName}” to your Student Dashboard.`);
    }
    if (state.selectedPlace && normalizePlaceId(state.selectedPlace.id) === id) {
      renderDetailView(state.selectedPlace, false);
    }
    if (state.mode === 'saved') renderSavedPlaces();
    else renderResultsList();
  } catch {
    setStatus('Could not update Saved Places right now. Check your connection and sign-in.', 'error');
  }
}

function renderSavedPlaces() {
  const box = $('explore-results');
  if (!box) return;
  box.hidden = false;
  if (!state.signedInStudent) {
    box.innerHTML =
      `<div class="exp-empty">` +
      iconHTML('bookmark', 28) +
      `<h3>Sign in to view Saved Places</h3>` +
      `<p>Your saved cafes, gyms, libraries, and essentials sync securely to your Student Dashboard.</p>` +
      `<button type="button" id="exp-signin-saved" class="primary">Sign in</button>` +
      `</div>`;
    $('exp-signin-saved')?.addEventListener('click', () => $('account')?.click());
    setStatus('Sign in to access your saved places.');
    return;
  }
  if (!state.savedPlaces.length) {
    box.innerHTML =
      `<div class="exp-empty">` +
      iconHTML('bookmark', 28) +
      `<h3>No saved places yet</h3>` +
      `<p>Tap the bookmark icon on any nearby place to keep it handy here and in your Student Dashboard.</p>` +
      `</div>`;
    setStatus('No saved places yet.');
    return;
  }

  setStatus(`${state.savedPlaces.length} saved ${state.savedPlaces.length === 1 ? 'place' : 'places'}.`);
  box.innerHTML = state.savedPlaces
    .map(
      (p, idx) =>
        `<article class="exp-card" data-saved-idx="${idx}">` +
        `<div class="exp-card-head">` +
        `<div class="exp-card-title-wrap">` +
        `<h3>${escapeHTML(p.placeName)}</h3>` +
        `<p class="exp-card-sub">${escapeHTML(getCategory(p.category).label)}</p>` +
        `</div>` +
        `<button type="button" class="exp-save-icon" data-unsave-idx="${idx}" aria-pressed="true" aria-label="Remove saved place">${iconHTML('trash', 15)}</button>` +
        `</div>` +
        `<p class="exp-card-addr">${escapeHTML(p.address || 'Saved location')}</p>` +
        `<div class="exp-card-foot"><span class="exp-muted">Tap to view on map</span></div>` +
        `</article>`
    )
    .join('');

  box.onclick = (e) => {
    const rm = e.target.closest('[data-unsave-idx]');
    if (rm) {
      e.stopPropagation();
      const sp = state.savedPlaces[Number(rm.dataset.unsaveIdx)];
      if (sp) toggleSavePlace({ id: sp.placeId, name: sp.placeName, category: sp.category, address: sp.address, location: sp.coordinates });
      return;
    }
    const card = e.target.closest('[data-saved-idx]');
    if (card) {
      const sp = state.savedPlaces[Number(card.dataset.savedIdx)];
      if (sp) {
        const item = {
          id: sp.placeId,
          name: sp.placeName,
          category: sp.category,
          address: sp.address,
          location: sp.coordinates,
          primaryTypeLabel: getCategory(sp.category).label,
          distanceKm: haversineKm(state.center, sp.coordinates),
        };
        openPlaceDetail(item);
      }
    }
  };
}

function renderCuratedPlaces() {
  const box = $('explore-results');
  if (!box) return;
  box.hidden = false;
  if (!state.curatedPlaces.length) {
    box.innerHTML =
      `<div class="exp-empty">` +
      iconHTML('sparkles', 28) +
      `<h3>No RAVY Student Hotspots published yet</h3>` +
      `<p>Admin-curated student favorites for ${escapeHTML(getCityCenter(state.city).label)} will appear here once approved. Use Nearby to discover live places right now.</p>` +
      `</div>`;
    setStatus(`0 curated hotspots in ${getCityCenter(state.city).label}.`);
    return;
  }
  setStatus(`${state.curatedPlaces.length} curated ${state.curatedPlaces.length === 1 ? 'hotspot' : 'hotspots'} in ${getCityCenter(state.city).label}.`);
  box.innerHTML = state.curatedPlaces
    .map(
      (p, idx) =>
        `<article class="exp-card" data-hotspot-idx="${idx}">` +
        `<div class="exp-card-head">` +
        `<div class="exp-card-title-wrap">` +
        `<h3>${escapeHTML(p.name)}</h3>` +
        `<p class="exp-card-sub">${escapeHTML([getCategory(p.category).label, p.locality].filter(Boolean).join(' · '))}</p>` +
        `</div>` +
        `<span class="exp-badge-hotspot">RAVY Pick</span>` +
        `</div>` +
        `<p class="exp-card-addr">${escapeHTML(p.summary || p.address || '')}</p>` +
        `</article>`
    )
    .join('');

  const pinItems = state.curatedPlaces
    .filter((p) => p.lat != null && p.lng != null)
    .map((p) => ({
      id: p.googlePlaceId || `curated-${p.placeId}`,
      name: p.name,
      category: p.category,
      address: p.address || p.locality,
      location: { lat: p.lat, lng: p.lng },
      primaryTypeLabel: getCategory(p.category).label,
    }));
  if (pinItems.length) plotPlaceMarkers(pinItems, { fitMap: true });

  box.onclick = (e) => {
    const card = e.target.closest('[data-hotspot-idx]');
    if (!card) return;
    const hp = state.curatedPlaces[Number(card.dataset.hotspotIdx)];
    if (!hp) return;
    if (hp.lat != null && hp.lng != null) {
      openPlaceDetail({
        id: hp.googlePlaceId || `curated-${hp.placeId}`,
        name: hp.name,
        category: hp.category,
        address: hp.address || hp.locality,
        summary: hp.summary,
        location: { lat: hp.lat, lng: hp.lng },
        primaryTypeLabel: getCategory(hp.category).label,
        distanceKm: haversineKm(state.center, { lat: hp.lat, lng: hp.lng }),
      });
    }
  };
}

function renderDeals() {
  const box = $('explore-results');
  if (!box) return;
  box.hidden = false;
  if (!state.deals.length) {
    box.innerHTML =
      `<div class="exp-empty">` +
      iconHTML('tag', 28) +
      `<h3>No approved student deals yet</h3>` +
      `<p>Verified partner offers for ${escapeHTML(getCityCenter(state.city).label)} will appear here once published by RAVY. We never show fake discounts.</p>` +
      `</div>`;
    setStatus(`0 active student deals in ${getCityCenter(state.city).label}.`);
    return;
  }
  setStatus(`${state.deals.length} approved student ${state.deals.length === 1 ? 'deal' : 'deals'} in ${getCityCenter(state.city).label}.`);
  box.innerHTML = state.deals
    .map(
      (d) =>
        `<article class="exp-card exp-deal-card">` +
        `<div class="exp-card-head">` +
        `<div class="exp-card-title-wrap">` +
        `<h3>${escapeHTML(d.title)}</h3>` +
        `<p class="exp-card-sub">${escapeHTML([d.partnerName, d.locality].filter(Boolean).join(' · '))}</p>` +
        `</div>` +
        (d.discountLabel ? `<span class="exp-badge-deal">${escapeHTML(d.discountLabel)}</span>` : '') +
        `</div>` +
        (d.description ? `<p class="exp-card-addr">${escapeHTML(d.description)}</p>` : '') +
        `<div class="exp-card-foot">` +
        (d.validUntil ? `<span class="exp-muted">Valid until ${escapeHTML(d.validUntil)}</span>` : `<span class="exp-muted">Approved offer</span>`) +
        `</div>` +
        `</article>`
    )
    .join('');
}

async function loadCityExtras(city) {
  const [hotspots, deals] = await Promise.all([
    publicCuratedPlaces(city),
    publicApprovedDeals(city),
  ]);
  state.curatedPlaces = hotspots;
  state.deals = deals;
  if (state.mode === 'hotspots') renderCuratedPlaces();
  if (state.mode === 'deals') renderDeals();
}

function setReference({ lat, lng, label, source, city, run = true }) {
  state.center = { lat, lng };
  state.refLabel = label;
  state.refSource = source;
  if (city && isValidCity(city) && city !== state.city) {
    state.city = city;
    loadCityExtras(city);
  }
  updateRefBadge();
  closeDetail(false);
  if (map) {
    suppressMapMove = true;
    map.setCenter(state.center);
    map.setZoom(14);
    setTimeout(() => {
      suppressMapMove = false;
    }, 400);
  }
  updateOriginMarker();
  if (run) {
    if (state.mode !== 'nearby') setMode('nearby');
    runSearch({ fitMap: true });
  }
  if (state.signedInStudent && state.studentApi && source !== 'geolocation') {
    state.studentApi
      .saveExplorePreferences({
        preferredLocation: {
          label: String(label).slice(0, 160),
          lat,
          lng,
          source,
          city: state.city,
        },
      })
      .catch(() => {});
  }
}

async function geocodeTextToReference(text, source = 'manual', preferredCity = '') {
  const query = String(text || '').trim();
  if (!query || !placesLib?.Place?.searchByText) return false;
  setStatus(`Locating “${query}”…`);
  try {
    const cityCenter = getCityCenter(preferredCity || state.city);
    const { places } = await placesLib.Place.searchByText({
      textQuery: query,
      fields: ['id', 'displayName', 'formattedAddress', 'location'],
      locationBias: {
        center: { lat: cityCenter.lat, lng: cityCenter.lng },
        radius: 30000,
      },
      maxResultCount: 1,
    });
    const first = places?.[0];
    const coords = toLatLng(first?.location);
    if (!coords) {
      setStatus(`Could not locate “${query}”. Try picking a suggestion from the search bar.`, 'error');
      return false;
    }
    setReference({
      lat: coords.lat,
      lng: coords.lng,
      label: first.displayName || query,
      source,
      city: preferredCity || state.city,
    });
    return true;
  } catch (err) {
    if (isQuotaError(err)) triggerQuotaBanner();
    setStatus('Location lookup failed. Try choosing a city or searching again.', 'error');
    return false;
  }
}

function requestLiveLocation(explicit = false) {
  if (!navigator.geolocation) {
    if (explicit) setStatus('Geolocation is not supported in this browser. Search your area manually.', 'error');
    return;
  }
  if (explicit) setStatus('Requesting your current location…');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      state.liveCoords = coords;
      setReference({
        lat: coords.lat,
        lng: coords.lng,
        label: 'My Current Location',
        source: 'geolocation',
      });
    },
    (err) => {
      if (explicit) {
        const msg =
          err?.code === 1
            ? 'Location access was denied. Use the search bar to pick your college, hostel, or area.'
            : 'Unable to determine your location right now. Search manually instead.';
        setStatus(msg, 'info');
      }
    },
    { enableHighAccuracy: false, timeout: 9000, maximumAge: 5 * 60 * 1000 }
  );
}

function setupAutocomplete() {
  const input = $('exp-search-input');
  const list = $('exp-suggestions');
  const clearBtn = $('exp-clear-search');
  if (!input || !list) return;

  const hideList = () => {
    list.hidden = true;
    list.innerHTML = '';
    input.setAttribute('aria-expanded', 'false');
  };

  input.addEventListener('input', () => {
    const val = input.value.trim();
    if (clearBtn) clearBtn.hidden = !val;
    clearTimeout(acDebounce);
    if (val.length < 2 || !placesLib?.AutocompleteSuggestion) {
      hideList();
      return;
    }
    acDebounce = setTimeout(async () => {
      try {
        if (!sessionToken && placesLib.AutocompleteSessionToken) {
          sessionToken = new placesLib.AutocompleteSessionToken();
        }
        const { suggestions } = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: val,
          sessionToken: sessionToken || undefined,
          includedRegionCodes: ['in'],
          locationBias: {
            center: { lat: state.center.lat, lng: state.center.lng },
            radius: 30000,
          },
        });
        const preds = (suggestions || []).filter((s) => s.placePrediction).slice(0, 6);
        if (!preds.length) {
          hideList();
          return;
        }
        list.innerHTML = preds
          .map((s, idx) => {
            const p = s.placePrediction;
            const main = p.mainText?.text || p.text?.text || '';
            const sec = p.secondaryText?.text || '';
            return (
              `<li role="option" class="exp-suggestion" data-sidx="${idx}">` +
              iconHTML('mapPin', 14) +
              `<div><strong>${escapeHTML(main)}</strong>${sec ? `<small>${escapeHTML(sec)}</small>` : ''}</div>` +
              `</li>`
            );
          })
          .join('');
        list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        list.onclick = async (e) => {
          const row = e.target.closest('[data-sidx]');
          if (!row) return;
          const pred = preds[Number(row.dataset.sidx)]?.placePrediction;
          if (!pred) return;
          hideList();
          const label = pred.mainText?.text || pred.text?.text || val;
          input.value = label;
          if (clearBtn) clearBtn.hidden = false;
          try {
            const place = pred.toPlace();
            await place.fetchFields({
              fields: ['id', 'displayName', 'formattedAddress', 'location'],
            });
            sessionToken = null;
            const coords = toLatLng(place.location);
            if (!coords) {
              setStatus('Could not resolve coordinates for that suggestion.', 'error');
              return;
            }
            setReference({
              lat: coords.lat,
              lng: coords.lng,
              label: place.displayName || label,
              source: 'manual',
            });
          } catch (err) {
            sessionToken = null;
            if (isQuotaError(err)) triggerQuotaBanner();
            setStatus('Could not load details for that location.', 'error');
          }
        };
      } catch (err) {
        if (isQuotaError(err)) triggerQuotaBanner();
        hideList();
      }
    }, 280);
  });

  clearBtn?.addEventListener('click', () => {
    input.value = '';
    clearBtn.hidden = true;
    state.customQuery = '';
    hideList();
    runSearch({ fitMap: true });
  });

  $('exp-search-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = input.value.trim();
    hideList();
    if (!val) return;
    await geocodeTextToReference(val, 'manual');
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.exp-search-wrap')) hideList();
  });
}

function openCollegeDialog() {
  const dlg = $('college-dialog');
  const search = $('college-dialog-search');
  const list = $('college-dialog-list');
  if (!dlg || !list) return;

  const render = (q = '') => {
    const low = q.trim().toLowerCase();
    const filtered = colleges
      .filter((c) => !low || `${c.name} ${c.area || ''} ${c.city || ''}`.toLowerCase().includes(low))
      .slice(0, 40);
    if (!filtered.length) {
      list.innerHTML = `<li class="exp-muted">No colleges matched “${escapeHTML(q)}”.</li>`;
      return;
    }
    list.innerHTML = filtered
      .map(
        (c, i) =>
          `<li><button type="button" class="exp-dialog-item" data-cidx="${i}"><strong>${escapeHTML(c.name)}</strong><small>${escapeHTML([c.area, cities[c.city]?.name].filter(Boolean).join(', '))}</small></button></li>`
      )
      .join('');
    list.onclick = (e) => {
      const btn = e.target.closest('[data-cidx]');
      if (!btn) return;
      const picked = filtered[Number(btn.dataset.cidx)];
      if (!picked) return;
      dlg.close();
      if (state.signedInStudent && state.studentApi) {
        state.studentApi.saveExplorePreferences({ selectedCollege: picked.name }).catch(() => {});
      }
      geocodeTextToReference(`${picked.name}, ${picked.area || ''} ${cities[picked.city]?.name || ''}`, 'college', picked.city);
    };
  };

  render('');
  if (search) {
    search.value = '';
    search.oninput = () => render(search.value);
  }
  dlg.showModal();
}

function openHostelDialog() {
  const dlg = $('hostel-dialog');
  const list = $('hostel-dialog-list');
  if (!dlg || !list) return;
  const housing = state.allListings.filter((l) => l.group === 'housing' || l.category === 'housing');
  if (!housing.length) {
    list.innerHTML = `<li class="exp-muted">No hostels or PGs are listed yet.</li>`;
  } else {
    list.innerHTML = housing
      .slice(0, 40)
      .map(
        (l, i) =>
          `<li><button type="button" class="exp-dialog-item" data-hidx="${i}"><strong>${escapeHTML(l.title)}</strong><small>${escapeHTML([l.area, cities[l.city]?.name].filter(Boolean).join(', '))}</small></button></li>`
      )
      .join('');
    list.onclick = (e) => {
      const btn = e.target.closest('[data-hidx]');
      if (!btn) return;
      const picked = housing[Number(btn.dataset.hidx)];
      if (!picked) return;
      dlg.close();
      if (state.signedInStudent && state.studentApi) {
        state.studentApi.saveExplorePreferences({ selectedAccommodationId: String(picked.id) }).catch(() => {});
      }
      geocodeTextToReference(
        `${picked.address || picked.area || picked.title}, ${cities[picked.city]?.name || ''}`,
        'hostel',
        picked.city
      );
    };
  }
  dlg.showModal();
}

function renderMapUnavailable(msg) {
  const host = $('exp-map');
  if (!host) return;
  host.innerHTML =
    `<div class="exp-map-fallback">` +
    iconHTML('map', 34) +
    `<h2>Interactive map unavailable</h2>` +
    `<p>${escapeHTML(msg)}</p>` +
    `</div>`;
}

async function initMapAndData() {
  const params = new URL(window.location.href).searchParams;
  const urlCity = params.get('city');
  const urlCat = params.get('cat');
  const urlQ = params.get('q') || '';
  const urlLat = Number(params.get('lat'));
  const urlLng = Number(params.get('lng'));
  const urlLabel = params.get('label') || '';
  const urlRef = params.get('ref') || '';
  const urlArea = params.get('area') || '';
  const urlTitle = params.get('title') || '';
  const urlPlaceId = params.get('placeId') || '';

  if (urlCity && isValidCity(urlCity)) {
    state.city = urlCity;
    const c = getCityCenter(urlCity);
    state.center = { lat: c.lat, lng: c.lng };
    state.refLabel = `${c.label} (${c.area})`;
    state.refSource = 'city';
  }
  if (urlCat && EXPLORE_CATEGORIES.some((c) => c.id === urlCat)) {
    state.category = urlCat;
  }
  renderCategories();
  updateRefBadge();

  // Load RAVY listings, hotspots, and deals in parallel without blocking map.
  publicListings()
    .then((rows) => {
      if (rows?.length) {
        const seen = new Set(staticListings.map((l) => l.id));
        state.allListings = [...staticListings, ...rows.filter((r) => !seen.has(r.id))];
      }
    })
    .catch(() => {});
  loadCityExtras(state.city);

  try {
    const libs = await importMapsLibraries(['maps', 'marker', 'places', 'routes']);
    mapsLib = libs.maps;
    markerLib = libs.marker;
    placesLib = libs.places;
    routesLib = libs.routes;

    const mapHost = $('exp-map');
    mapHost.innerHTML = '';
    map = new mapsLib.Map(mapHost, {
      center: state.center,
      zoom: 13,
      mapId: libs.mapId || DEFAULT_MAP_ID,
      internalUsageAttributionIds: MAPS_ATTRIBUTION_IDS,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: true,
    });

    map.addListener('idle', () => {
      if (suppressMapMove || !state.lastSearchCenter || state.mode !== 'nearby') return;
      const c = toLatLng(map.getCenter());
      if (!c) return;
      const movedKm = haversineKm(state.lastSearchCenter, c);
      const btn = $('exp-search-area');
      if (btn && movedKm != null && movedKm > 0.8) btn.hidden = false;
    });

    updateOriginMarker();
    setupAutocomplete();

    if (Number.isFinite(urlLat) && Number.isFinite(urlLng) && urlLat !== 0 && urlLng !== 0) {
      setReference({
        lat: urlLat,
        lng: urlLng,
        label: urlLabel || 'Selected place',
        source: 'manual',
        city: state.city,
        run: true,
      });
      if (urlPlaceId) {
        openPlaceDetail({
          id: urlPlaceId,
          name: urlLabel || 'Selected place',
          location: { lat: urlLat, lng: urlLng },
          category: state.category,
          primaryTypeLabel: getCategory(state.category).label,
        });
      }
    } else if (urlRef === 'listing' && (urlArea || urlTitle)) {
      const cityLabel = cities[state.city]?.name || '';
      await geocodeTextToReference(`${urlTitle}, ${urlArea} ${cityLabel}`.trim(), 'hostel', state.city);
    } else if (urlQ) {
      const input = $('exp-search-input');
      if (input) {
        input.value = urlQ;
        const clr = $('exp-clear-search');
        if (clr) clr.hidden = false;
      }
      await geocodeTextToReference(urlQ, 'manual', state.city);
    } else {
      // Respect already-granted location silently; otherwise start at selected city center.
      if (navigator.permissions?.query) {
        try {
          const perm = await navigator.permissions.query({ name: 'geolocation' });
          if (perm.state === 'granted') {
            requestLiveLocation(false);
          } else {
            runSearch({ fitMap: true });
          }
        } catch {
          runSearch({ fitMap: true });
        }
      } else {
        runSearch({ fitMap: true });
      }
    }
  } catch (err) {
    if (isQuotaError(err)) {
      triggerQuotaBanner();
      renderMapUnavailable('Google Maps quota limit reached. Please try again later.');
      setStatus('Google Maps quota limit reached.', 'error');
    } else if (err?.code === 'MAPS_NOT_CONFIGURED') {
      renderMapUnavailable('Google Maps API key is not configured yet for this environment.');
      setStatus('Maps API key is not configured yet.', 'error');
    } else {
      renderMapUnavailable('Unable to load Google Maps. Check your connection and refresh.');
      setStatus('Unable to load Google Maps.', 'error');
    }
  }
}

function setupBottomSheet() {
  const grab = $('exp-sheet-grab');
  const toggleBtn = $('exp-sheet-toggle');
  const filtersBtn = $('exp-filters-btn');
  const filtersRow = $('exp-filters-row');

  if (isMobileExplore()) {
    setSheetState('collapsed');
  }

  toggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.sheetState === 'collapsed') setSheetState('half');
    else if (state.sheetState === 'half') setSheetState('expanded');
    else setSheetState('collapsed');
  });

  if (filtersBtn && filtersRow) {
    filtersBtn.addEventListener('click', () => {
      const open = filtersRow.classList.toggle('is-open');
      filtersBtn.setAttribute('aria-expanded', String(open));
      if (open && isMobileExplore() && state.sheetState === 'collapsed') {
        setSheetState('half');
      }
    });
  }

  if (grab) {
    let startY = 0;
    let moved = false;
    let pointerId = null;

    grab.addEventListener('pointerdown', (e) => {
      if (!isMobileExplore() || e.target.closest('button')) return;
      startY = e.clientY;
      moved = false;
      pointerId = e.pointerId;
      grab.setPointerCapture?.(e.pointerId);
    });

    grab.addEventListener('pointermove', (e) => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      if (Math.abs(e.clientY - startY) > 18) moved = true;
    });

    const endDrag = (e) => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      const dy = e.clientY - startY;
      grab.releasePointerCapture?.(pointerId);
      pointerId = null;
      if (!moved) {
        // Gentle tap toggles between collapsed and half-expanded.
        setSheetState(state.sheetState === 'collapsed' ? 'half' : state.sheetState === 'half' ? 'expanded' : 'half');
        return;
      }
      if (dy < -36) {
        setSheetState(state.sheetState === 'collapsed' ? 'half' : 'expanded');
      } else if (dy > 36) {
        setSheetState(state.sheetState === 'expanded' ? 'half' : 'collapsed');
      }
    };

    grab.addEventListener('pointerup', endDrag);
    grab.addEventListener('pointercancel', () => {
      pointerId = null;
    });
  }

  window.addEventListener('resize', () => resizeMapSoon(160));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) resizeMapSoon(120);
  });
}

function wireControls() {
  setupBottomSheet();
  $('exp-toggle-map')?.addEventListener('click', () => setMobileView('map'));
  $('exp-toggle-list')?.addEventListener('click', () => setMobileView('list'));
  $('exp-use-location')?.addEventListener('click', () => requestLiveLocation(true));
  $('exp-map-locate')?.addEventListener('click', () => requestLiveLocation(true));
  $('exp-clear-route')?.addEventListener('click', clearRoute);

  $('exp-city-select')?.addEventListener('change', (e) => {
    const c = getCityCenter(e.target.value);
    setReference({
      lat: c.lat,
      lng: c.lng,
      label: `${c.label} (${c.area})`,
      source: 'city',
      city: c.id,
    });
  });

  $('exp-search-area')?.addEventListener('click', () => {
    if (!map) return;
    const c = toLatLng(map.getCenter());
    if (!c) return;
    state.center = c;
    state.refLabel = 'Map area';
    state.refSource = 'manual';
    updateRefBadge();
    $('exp-search-area').hidden = true;
    runSearch({ fitMap: false });
  });

  $('exp-near-college')?.addEventListener('click', () => {
    const savedCollege = state.studentProfile?.selectedCollege || state.studentProfile?.college || '';
    if (savedCollege) {
      geocodeTextToReference(`${savedCollege}, ${getCityCenter(state.city).label}`, 'college', state.city);
    } else {
      openCollegeDialog();
    }
  });

  $('exp-near-hostel')?.addEventListener('click', () => {
    const savedAccId = state.studentProfile?.selectedAccommodationId || '';
    const match = savedAccId ? state.allListings.find((l) => String(l.id) === String(savedAccId)) : null;
    if (match) {
      geocodeTextToReference(
        `${match.address || match.area || match.title}, ${cities[match.city]?.name || ''}`,
        'hostel',
        match.city
      );
    } else {
      openHostelDialog();
    }
  });

  for (const btn of document.querySelectorAll('.exp-mode-tab')) {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  }

  $('exp-radius')?.addEventListener('change', (e) => {
    state.radius = Number(e.target.value) || 5000;
    runSearch({ fitMap: true });
  });
  $('exp-rating')?.addEventListener('change', (e) => {
    state.minRating = Number(e.target.value) || 0;
    applyFiltersAndRender(false);
  });
  $('exp-price')?.addEventListener('change', (e) => {
    state.maxPrice = e.target.value;
    applyFiltersAndRender(false);
  });
  $('exp-sort')?.addEventListener('change', (e) => {
    state.sortBy = e.target.value || 'relevance';
    applyFiltersAndRender(false);
  });
  $('exp-open-now')?.addEventListener('change', (e) => {
    state.openOnly = Boolean(e.target.checked);
    applyFiltersAndRender(false);
  });
}

async function initAuth() {
  try {
    mountAccount({
      onUser: async (user) => {
        state.signedInStudent = user || null;
        if (!user) {
          state.studentProfile = null;
          state.savedPlaces = [];
          state.savedPlaceIds = new Set();
          if (state.mode === 'saved') renderSavedPlaces();
          return;
        }
        try {
          if (!state.studentApi) {
            state.studentApi = await import('./portal-client.js');
          }
          const [prof, saved] = await Promise.all([
            state.studentApi.getStudentProfile?.().catch(() => null),
            state.studentApi.listSavedPlaces?.().catch(() => []),
          ]);
          state.studentProfile = prof || null;
          state.savedPlaces = Array.isArray(saved) ? saved : [];
          state.savedPlaceIds = new Set(state.savedPlaces.map((p) => normalizePlaceId(p.placeId)));
          if (state.mode === 'saved') renderSavedPlaces();
          else if (state.mode === 'nearby') renderResultsList();
        } catch {
          // ignore if Firebase not yet configured
        }
      },
    });
  } catch {
    // non-fatal
  }
}

wireControls();
initAuth();
initMapAndData();
