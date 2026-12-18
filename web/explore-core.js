// Pure shared configuration, categories, distance/price helpers, and in-memory session cache
// for RAVY Explore. Keeps no Google Place content in localStorage or Firestore.

export const CITY_CENTERS = {
  'navi-mumbai': {
    id: 'navi-mumbai',
    label: 'Navi Mumbai',
    area: 'Kharghar',
    lat: 19.0473,
    lng: 73.0699,
  },
  mumbai: {
    id: 'mumbai',
    label: 'Mumbai',
    area: 'Dadar / Matunga',
    lat: 19.0178,
    lng: 72.8478,
  },
  pune: {
    id: 'pune',
    label: 'Pune',
    area: 'Shivajinagar',
    lat: 18.5308,
    lng: 73.8475,
  },
  bengaluru: {
    id: 'bengaluru',
    label: 'Bengaluru',
    area: 'Koramangala',
    lat: 12.9352,
    lng: 77.6245,
  },
  delhi: {
    id: 'delhi',
    label: 'Delhi',
    area: 'North Campus',
    lat: 28.6863,
    lng: 77.2218,
  },
};

export const VALID_CITIES = new Set(Object.keys(CITY_CENTERS));

export const RADIUS_OPTIONS = [
  { value: 1000, label: '1 km' },
  { value: 2000, label: '2 km' },
  { value: 5000, label: '5 km' },
  { value: 10000, label: '10 km' },
  { value: 15000, label: '15 km' },
];

export const EXPLORE_CATEGORIES = [
  {
    id: 'all',
    label: 'All Places',
    shortLabel: 'All',
    icon: 'compass',
    types: ['restaurant', 'cafe', 'gym', 'library', 'movie_theater', 'supermarket', 'pharmacy', 'transit_station'],
    textQuery: 'popular student places cafes gyms libraries near',
  },
  {
    id: 'food',
    label: 'Food & Cafes',
    shortLabel: 'Food',
    icon: 'utensils',
    types: ['restaurant', 'cafe', 'bakery', 'meal_takeaway'],
    textQuery: 'restaurant cafe affordable food near',
  },
  {
    id: 'fitness',
    label: 'Gyms & Fitness',
    shortLabel: 'Gyms',
    icon: 'dumbbell',
    types: ['gym', 'fitness_center'],
    textQuery: 'gym fitness centre near',
  },
  {
    id: 'study',
    label: 'Study Spaces',
    shortLabel: 'Study',
    icon: 'bookOpen',
    types: ['library', 'book_store'],
    textQuery: 'library study room coworking cafe near',
  },
  {
    id: 'entertainment',
    label: 'Entertainment',
    shortLabel: 'Fun',
    icon: 'film',
    types: ['movie_theater', 'shopping_mall', 'park', 'amusement_center'],
    textQuery: 'cinema mall park entertainment near',
  },
  {
    id: 'shopping',
    label: 'Shopping & Essentials',
    shortLabel: 'Shopping',
    icon: 'shoppingBag',
    types: ['supermarket', 'grocery_store', 'convenience_store', 'book_store'],
    textQuery: 'grocery supermarket stationery photocopy shop near',
  },
  {
    id: 'sports',
    label: 'Sports & Recreation',
    shortLabel: 'Sports',
    icon: 'trophy',
    types: ['sports_complex', 'athletic_field', 'stadium', 'park'],
    textQuery: 'sports ground football turf badminton court near',
  },
  {
    id: 'healthcare',
    label: 'Healthcare',
    shortLabel: 'Health',
    icon: 'heartPulse',
    types: ['hospital', 'pharmacy', 'medical_clinic', 'doctor'],
    textQuery: 'hospital clinic pharmacy near',
  },
  {
    id: 'transport',
    label: 'Transport',
    shortLabel: 'Transit',
    icon: 'train',
    types: ['bus_stop', 'train_station', 'subway_station', 'transit_station'],
    textQuery: 'bus stop railway station metro station near',
  },
  {
    id: 'services',
    label: 'Personal Services',
    shortLabel: 'Services',
    icon: 'scissors',
    types: ['hair_salon', 'barber_shop', 'laundry'],
    textQuery: 'salon barber laundry dry cleaning near',
  },
];

export const CATEGORY_BY_ID = new Map(EXPLORE_CATEGORIES.map((c) => [c.id, c]));

export function getCategory(id) {
  return CATEGORY_BY_ID.get(id) || EXPLORE_CATEGORIES[0];
}

export function isValidCity(city) {
  return VALID_CITIES.has(String(city || ''));
}

export function getCityCenter(city) {
  return CITY_CENTERS[isValidCity(city) ? city : 'navi-mumbai'];
}

export function normalizePlaceId(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 200);
}

export function toLatLng(loc) {
  if (!loc) return null;
  const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
  const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

export function haversineKm(a, b) {
  const p1 = toLatLng(a);
  const p2 = toLatLng(b);
  if (!p1 || !p2) return null;
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(p2.lat - p1.lat);
  const dLng = toRad(p2.lng - p1.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h = s1 * s1 + Math.cos(toRad(p1.lat)) * Math.cos(toRad(p2.lat)) * s2 * s2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(km) {
  if (km == null || !Number.isFinite(km)) return '';
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

export function formatMeters(meters) {
  if (meters == null || !Number.isFinite(Number(meters))) return '';
  return formatDistance(Number(meters) / 1000);
}

export function formatDuration(ms) {
  if (ms == null || !Number.isFinite(Number(ms)) || Number(ms) <= 0) return '';
  const mins = Math.max(1, Math.round(Number(ms) / 60000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${h} hr ${rem} min` : `${h} hr`;
}

const PRICE_MAP = {
  0: { rank: 0, symbol: 'Free', label: 'Free' },
  1: { rank: 1, symbol: '₹', label: 'Budget' },
  2: { rank: 2, symbol: '₹₹', label: 'Moderate' },
  3: { rank: 3, symbol: '₹₹₹', label: 'Pricey' },
  4: { rank: 4, symbol: '₹₹₹₹', label: 'Premium' },
  FREE: { rank: 0, symbol: 'Free', label: 'Free' },
  PRICE_LEVEL_FREE: { rank: 0, symbol: 'Free', label: 'Free' },
  INEXPENSIVE: { rank: 1, symbol: '₹', label: 'Budget' },
  PRICE_LEVEL_INEXPENSIVE: { rank: 1, symbol: '₹', label: 'Budget' },
  MODERATE: { rank: 2, symbol: '₹₹', label: 'Moderate' },
  PRICE_LEVEL_MODERATE: { rank: 2, symbol: '₹₹', label: 'Moderate' },
  EXPENSIVE: { rank: 3, symbol: '₹₹₹', label: 'Pricey' },
  PRICE_LEVEL_EXPENSIVE: { rank: 3, symbol: '₹₹₹', label: 'Pricey' },
  VERY_EXPENSIVE: { rank: 4, symbol: '₹₹₹₹', label: 'Premium' },
  PRICE_LEVEL_VERY_EXPENSIVE: { rank: 4, symbol: '₹₹₹₹', label: 'Premium' },
};

export function priceLevelInfo(level) {
  if (level === null || level === undefined || level === '') return null;
  if (typeof level === 'number' && PRICE_MAP[level]) return PRICE_MAP[level];
  const key = String(level).toUpperCase();
  return PRICE_MAP[key] || null;
}

export function isOpenNow(place) {
  const hours = place?.regularOpeningHours;
  if (!hours) return null;
  if (typeof hours.isOpen === 'function') {
    try {
      const val = hours.isOpen();
      return typeof val === 'boolean' ? val : null;
    } catch {
      return null;
    }
  }
  if (typeof hours.openNow === 'boolean') return hours.openNow;
  if (typeof place?.openNow === 'boolean') return place.openNow;
  return null;
}

export function directionsUrl(dest, origin = null, travelMode = 'walking') {
  const params = new URLSearchParams({ api: '1' });
  const coords = toLatLng(dest?.location || dest?.coordinates || dest);
  if (coords) {
    params.set('destination', `${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}`);
  } else if (dest?.name || dest?.address) {
    params.set('destination', [dest.name, dest.address].filter(Boolean).join(', '));
  }
  if (dest?.id && !String(dest.id).startsWith('curated-')) {
    params.set('destination_place_id', String(dest.id));
  }
  const orig = toLatLng(origin);
  if (orig) {
    params.set('origin', `${orig.lat.toFixed(6)},${orig.lng.toFixed(6)}`);
  }
  params.set('travelmode', travelMode === 'driving' ? 'driving' : 'walking');
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function inferCategoryFromTypes(types = [], fallback = 'food') {
  if (!Array.isArray(types) || !types.length) return fallback;
  for (const cat of EXPLORE_CATEGORIES) {
    if (cat.id === 'all') continue;
    if (types.some((t) => cat.types.includes(t))) return cat.id;
  }
  return fallback;
}

export function filterAndSortPlaces(places, { minRating = 0, openOnly = false, maxPrice = null, sortBy = 'relevance' } = {}) {
  const list = Array.isArray(places) ? places.slice() : [];
  const filtered = list.filter((p) => {
    if (minRating > 0 && (typeof p.rating !== 'number' || p.rating < minRating)) return false;
    if (openOnly && p.openNow !== true) return false;
    if (maxPrice !== null && maxPrice !== '' && Number.isFinite(Number(maxPrice))) {
      const info = priceLevelInfo(p.priceLevel);
      if (!info || info.rank > Number(maxPrice)) return false;
    }
    return true;
  });

  if (sortBy === 'distance') {
    filtered.sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
  } else if (sortBy === 'rating') {
    filtered.sort((a, b) => {
      const ra = typeof a.rating === 'number' ? a.rating : -1;
      const rb = typeof b.rating === 'number' ? b.rating : -1;
      if (rb !== ra) return rb - ra;
      return (b.userRatingCount || 0) - (a.userRatingCount || 0);
    });
  }
  return filtered;
}

// In-memory session cache only (Google Maps Platform Terms compliant: never written to disk/DB).
const MEMORY_CACHE = new Map();
const MAX_CACHE_ENTRIES = 60;

export function makeSearchCacheKey({ lat, lng, category, radius, query }) {
  const rLat = Number(lat).toFixed(3);
  const rLng = Number(lng).toFixed(3);
  return `${rLat},${rLng}|${category || 'all'}|${radius || 5000}|${String(query || '').trim().toLowerCase()}`;
}

export function sessionCacheGet(key) {
  const hit = MEMORY_CACHE.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    MEMORY_CACHE.delete(key);
    return null;
  }
  return hit.value;
}

export function sessionCacheSet(key, value, ttlMs = 5 * 60 * 1000) {
  if (MEMORY_CACHE.size >= MAX_CACHE_ENTRIES) {
    const firstKey = MEMORY_CACHE.keys().next().value;
    if (firstKey !== undefined) MEMORY_CACHE.delete(firstKey);
  }
  MEMORY_CACHE.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function escapeHTML(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
