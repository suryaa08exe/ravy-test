// Lazy-loaded homepage Explore Around You preview.
// Loads Google Maps only when the section scrolls near the viewport, and never
// triggers a browser geolocation prompt without explicit user action.

import {
  MAPS_ATTRIBUTION_IDS,
  DEFAULT_MAP_ID,
  importMapsLibraries,
  isQuotaError,
  triggerQuotaBanner,
} from './maps-loader.js';
import {
  getCityCenter,
  haversineKm,
  formatDistance,
  isOpenNow,
  escapeHTML,
  sessionCacheGet,
  sessionCacheSet,
  makeSearchCacheKey,
} from './explore-core.js';
import { iconHTML } from './icons.js';

const $ = (id) => document.getElementById(id);

let previewMap = null;
let previewMarkers = [];
let mapInitStarted = false;
let currentCenter = getCityCenter('navi-mumbai');
let centerLabel = `${currentCenter.label} (${currentCenter.area})`;
let placesLib = null;
let markerLib = null;

function setStatus(text) {
  const el = $('home-explore-status');
  if (el) el.textContent = text;
}

function setCaption(text) {
  const el = $('home-map-caption');
  if (el) el.textContent = text;
}

function clearMarkers() {
  for (const m of previewMarkers) {
    try {
      m.map = null;
    } catch {
      // ignore
    }
  }
  previewMarkers = [];
}

function makePin(text, isCenter = false) {
  const el = document.createElement('div');
  el.className = isCenter ? 'exp-pin exp-pin-origin' : 'exp-pin';
  el.textContent = text;
  return el;
}

function renderFallback(message) {
  const host = $('home-map-preview');
  if (!host) return;
  host.innerHTML =
    '<div class="exp-map-fallback">' +
    iconHTML('map', 28) +
    '<p>' +
    escapeHTML(message) +
    '</p>' +
    '<a class="outline" href="/explore">Open Explore page</a>' +
    '</div>';
}

function renderNearbyCards(items) {
  const box = $('home-nearby-previews');
  if (!box) return;
  if (!items.length) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = items
    .map((p) => {
      const dist = p.distanceKm != null ? formatDistance(p.distanceKm) : '';
      const rating = typeof p.rating === 'number' ? p.rating.toFixed(1) : '';
      const status = p.openNow === true ? 'Open now' : p.openNow === false ? 'Closed' : '';
      const params = new URLSearchParams({
        lat: String(p.lat),
        lng: String(p.lng),
        placeId: String(p.id || ''),
        label: p.name,
      });
      return (
        '<a class="exp-home-card" href="/explore?' +
        escapeHTML(params.toString()) +
        '">' +
        '<div class="exp-home-card-top">' +
        '<strong>' +
        escapeHTML(p.name) +
        '</strong>' +
        (rating ? '<span class="exp-rating">' + iconHTML('starFilled', 12) + escapeHTML(rating) + '</span>' : '') +
        '</div>' +
        '<p class="exp-home-card-meta">' +
        escapeHTML([p.typeLabel, dist, status].filter(Boolean).join(' · ')) +
        '</p>' +
        '</a>'
      );
    })
    .join('');
}

async function fetchNearbyPreview(coords) {
  if (!placesLib?.Place?.searchNearby) return;
  const cacheKey = makeSearchCacheKey({
    lat: coords.lat,
    lng: coords.lng,
    category: 'home-preview',
    radius: 3000,
    query: '',
  });
  const cached = sessionCacheGet(cacheKey);
  if (cached) {
    renderNearbyCards(cached);
    plotPreviewMarkers(coords, cached);
    setStatus(`Showing ${cached.length} nearby places around ${centerLabel}.`);
    return;
  }

  try {
    const { places } = await placesLib.Place.searchNearby({
      fields: ['id', 'displayName', 'location', 'rating', 'regularOpeningHours', 'primaryTypeDisplayName'],
      locationRestriction: {
        center: { lat: coords.lat, lng: coords.lng },
        radius: 3000,
      },
      includedPrimaryTypes: ['cafe', 'restaurant', 'gym', 'library'],
      maxResultCount: 4,
    });
    const normalized = (places || [])
      .map((p) => {
        const loc = p.location;
        if (!loc) return null;
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        return {
          id: p.id || '',
          name: p.displayName || 'Unnamed place',
          lat,
          lng,
          rating: typeof p.rating === 'number' ? p.rating : null,
          typeLabel: p.primaryTypeDisplayName || 'Nearby',
          openNow: isOpenNow(p),
          distanceKm: haversineKm(coords, { lat, lng }),
        };
      })
      .filter(Boolean);

    sessionCacheSet(cacheKey, normalized);
    renderNearbyCards(normalized);
    plotPreviewMarkers(coords, normalized);
    setStatus(
      normalized.length
        ? `Showing ${normalized.length} real nearby places around ${centerLabel}.`
        : 'No nearby places found here. Open the full map to search a wider area.'
    );
  } catch (err) {
    if (isQuotaError(err)) {
      triggerQuotaBanner();
      setStatus('Live preview is paused due to map quota limits.');
      return;
    }
    setStatus('Open RAVY Explore to search places around your college or hostel.');
  }
}

function plotPreviewMarkers(origin, items = []) {
  if (!previewMap || !markerLib?.AdvancedMarkerElement) return;
  clearMarkers();
  const originMarker = new markerLib.AdvancedMarkerElement({
    map: previewMap,
    position: origin,
    title: centerLabel,
    content: makePin('•', true),
  });
  previewMarkers.push(originMarker);

  for (const item of items) {
    const marker = new markerLib.AdvancedMarkerElement({
      map: previewMap,
      position: { lat: item.lat, lng: item.lng },
      title: item.name,
      content: makePin('★', false),
    });
    marker.addEventListener('click', () => {
      const params = new URLSearchParams({
        lat: String(item.lat),
        lng: String(item.lng),
        placeId: String(item.id || ''),
        label: item.name,
      });
      window.location.href = `/explore?${params.toString()}`;
    });
    previewMarkers.push(marker);
  }
}

async function ensurePreviewMap(fetchPlaces = false) {
  const host = $('home-map-preview');
  if (!host) return false;
  if (previewMap) {
    previewMap.setCenter(currentCenter);
    if (fetchPlaces) await fetchNearbyPreview(currentCenter);
    return true;
  }
  if (mapInitStarted) return false;
  mapInitStarted = true;

  try {
    const libs = await importMapsLibraries(['maps', 'marker', 'places']);
    placesLib = libs.places;
    markerLib = libs.marker;
    host.innerHTML = '';
    previewMap = new libs.maps.Map(host, {
      center: { lat: currentCenter.lat, lng: currentCenter.lng },
      zoom: 13,
      mapId: libs.mapId || DEFAULT_MAP_ID,
      internalUsageAttributionIds: MAPS_ATTRIBUTION_IDS,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    });
    plotPreviewMarkers(currentCenter, []);
    setCaption(`Centered on ${centerLabel}`);
    if (fetchPlaces) {
      await fetchNearbyPreview(currentCenter);
    }
    return true;
  } catch (err) {
    mapInitStarted = false;
    if (isQuotaError(err)) {
      triggerQuotaBanner();
      renderFallback('Google Maps quota limit reached. Try opening the full Explore page later.');
    } else if (err?.code === 'MAPS_NOT_CONFIGURED') {
      renderFallback('Live map preview will appear once the Google Maps key is active.');
    } else {
      renderFallback('Map preview could not load right now.');
    }
    return false;
  }
}

async function useUserLocation(isUserClick = false) {
  if (!navigator.geolocation) {
    if (isUserClick) setStatus('Location is unavailable in this browser. Search any campus instead.');
    return;
  }
  if (isUserClick) setStatus('Requesting your current location…');
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      currentCenter = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
      };
      centerLabel = 'your current location';
      setCaption('Centered on your current location');
      const ok = await ensurePreviewMap(true);
      if (ok && previewMap) {
        previewMap.setCenter(currentCenter);
        previewMap.setZoom(14);
      }
    },
    () => {
      if (isUserClick) {
        setStatus('Location permission was declined. Use the search box or open RAVY Explore to pick a location.');
      }
    },
    { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 }
  );
}

function initHomeExplore() {
  const section = $('explore-around');
  if (!section) return;

  const form = $('home-explore-form');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('home-explore-query')?.value.trim() || '';
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    const heroCity = $('hero-city')?.value;
    if (heroCity) params.set('city', heroCity);
    window.location.href = `/explore${params.toString() ? `?${params.toString()}` : ''}`;
  });

  $('home-use-location')?.addEventListener('click', () => {
    useUserLocation(true);
  });

  // Lazy-load the map only when the user scrolls close to the section.
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          // Respect already-granted geolocation without ever auto-prompting.
          if (navigator.permissions?.query) {
            navigator.permissions
              .query({ name: 'geolocation' })
              .then((status) => {
                if (status.state === 'granted') useUserLocation(false);
                else ensurePreviewMap(false);
              })
              .catch(() => ensurePreviewMap(false));
          } else {
            ensurePreviewMap(false);
          }
        }
      },
      { rootMargin: '200px 0px' }
    );
    io.observe(section);
  } else {
    ensurePreviewMap(false);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initHomeExplore);
} else {
  initHomeExplore();
}
