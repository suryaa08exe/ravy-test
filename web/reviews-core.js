// Shared review domain logic: categories, consistent rating formula, privacy-safe names, stats.
import { iconHTML } from './icons.js';

export const REVIEW_CATEGORIES = [
  { key: 'cleanliness', label: 'Cleanliness', icon: 'sparkles', required: true },
  { key: 'safety', label: 'Safety & Security', icon: 'shieldCheck', required: true },
  { key: 'staff', label: 'Staff & Management', icon: 'users', required: true },
  { key: 'facilities', label: 'Facilities & Amenities', icon: 'bed', required: true },
  { key: 'location', label: 'Location', icon: 'mapPin', required: true },
  { key: 'value', label: 'Value for Money', icon: 'creditCard', required: true },
  { key: 'food', label: 'Food Quality', icon: 'utensils', required: false },
];

export const STAY_PERIOD_OPTIONS = [
  'Current resident',
  'Less than 1 month',
  '1 – 3 months',
  '3 – 6 months',
  '6 – 12 months',
  'Over 1 year',
  'Short stay / Visit',
];

export const REVIEW_REPORT_REASONS = [
  'Fake or spam review',
  'Abusive, harassing, or hateful language',
  'Contains private phone number or personal info',
  'Conflict of interest or competitor attack',
  'Not about this property',
  'Other policy violation',
];

export function hasFoodFeature(listing) {
  if (!listing) return false;
  if (listing.group === 'food' || listing.category === 'food') return true;
  if (listing.foodInfo && String(listing.foodInfo).trim()) return true;
  if (listing.meta?.food && String(listing.meta.food).trim()) return true;
  if (listing.meta?.diet && String(listing.meta.diet).trim()) return true;
  if (Array.isArray(listing.amenityIds) && listing.amenityIds.includes('food_mess')) return true;
  if (Array.isArray(listing.amenities)) {
    const joined = listing.amenities.join(' ').toLowerCase();
    if (/(food|meal|mess|breakfast|dinner|tiffin|lunch)/.test(joined)) return true;
  }
  return false;
}

export function applicableCategories(listingOrHasFood) {
  const includeFood = typeof listingOrHasFood === 'boolean'
    ? listingOrHasFood
    : hasFoodFeature(listingOrHasFood);
  return REVIEW_CATEGORIES.filter((c) => c.required || includeFood);
}

// Consistent rating formula across all properties:
// Arithmetic mean of all submitted applicable category ratings, rounded to 1 decimal place.
export function computeOverallRating(categoryRatings, includeFood = false) {
  const cats = applicableCategories(includeFood);
  const vals = [];
  for (const c of cats) {
    const v = Number(categoryRatings?.[c.key]);
    if (Number.isFinite(v) && v >= 1 && v <= 5) vals.push(Math.round(v));
  }
  if (!vals.length) return 0;
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  return Math.round(mean * 10) / 10;
}

export function computeAggregateStats(reviews) {
  const published = (Array.isArray(reviews) ? reviews : []).filter((r) => r && r.moderationStatus === 'published');
  const dist = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  const catTotals = {};
  const catCounts = {};
  let sum = 0;

  for (const r of published) {
    const score = Number(r.overallRating);
    if (!Number.isFinite(score) || score < 1 || score > 5) continue;
    sum += score;
    const bucket = Math.min(5, Math.max(1, Math.round(score)));
    dist[bucket] += 1;
    if (r.categoryRatings && typeof r.categoryRatings === 'object') {
      for (const c of REVIEW_CATEGORIES) {
        const cv = Number(r.categoryRatings[c.key]);
        if (Number.isFinite(cv) && cv >= 1 && cv <= 5) {
          catTotals[c.key] = (catTotals[c.key] || 0) + cv;
          catCounts[c.key] = (catCounts[c.key] || 0) + 1;
        }
      }
    }
  }

  const total = published.length;
  const avg = total ? Math.round((sum / total) * 10) / 10 : 0;
  const distribution = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: dist[star],
    pct: total ? Math.round((dist[star] / total) * 100) : 0,
  }));
  const categories = REVIEW_CATEGORIES
    .filter((c) => (catCounts[c.key] || 0) > 0)
    .map((c) => ({
      ...c,
      count: catCounts[c.key],
      avg: Math.round((catTotals[c.key] / catCounts[c.key]) * 10) / 10,
    }));
  const verifiedCount = published.filter((r) => r.verificationStatus === 'verified_stay').length;
  return { total, avg, distribution, categories, verifiedCount };
}

export function privacySafeName(rawName, fallbackEmail = '') {
  const clean = String(rawName || '').trim().replace(/\s+/g, ' ');
  const base = clean || (fallbackEmail ? String(fallbackEmail).split('@')[0] : 'Student');
  const parts = base.replace(/[^a-zA-Z0-9\s.'-]/g, '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Student';
  if (parts.length === 1) return parts[0].slice(0, 24);
  return `${parts[0].slice(0, 20)} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export function nameInitials(displayName) {
  const parts = String(displayName || 'S').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'S';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function starsHTML(rating, size = 15) {
  const rounded = Math.round(Number(rating) || 0);
  let out = '';
  for (let i = 1; i <= 5; i++) {
    const filled = i <= rounded;
    out += `<span class="rv-star ${filled ? 'is-filled' : 'is-empty'}">${iconHTML(filled ? 'starFilled' : 'star', size)}</span>`;
  }
  return out;
}

export function canonicalPropertyId(listing) {
  if (!listing) return '';
  return String(listing.rawId || listing.id || '').trim();
}

export function formatReviewDate(raw) {
  if (!raw) return '';
  const d = raw?.toDate ? raw.toDate() : new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}
