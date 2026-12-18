import { cities, colleges } from './data.js';
import { directoryColleges, featuredCodes } from './colleges.js';
import { mountSupport } from './support-ui.js';
import { mountAccount } from './auth.js';
import { hydrateIcons } from './icons.js';
import { mountMobileMenu } from './mobile-nav.js';

hydrateIcons();
mountMobileMenu();

const $ = (s) => document.getElementById(s);
const escapeHTML = (v) => String(v ?? '').replace(/[&<>"']/g, (x) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[x]));
const searchKey = (s) => String(s ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const byName = new Intl.Collator('en-IN', { numeric: true, sensitivity: 'base' });

const params = new URL(location.href).searchParams;
const queryCity = params.get('city') === 'bangalore' ? 'bengaluru' : params.get('city');
let lastCity = '';
try { lastCity = localStorage.getItem('ravy.city') || ''; } catch {}
const city = Object.hasOwn(cities, queryCity)
  ? queryCity
  : Object.hasOwn(cities, lastCity)
    ? lastCity
    : 'navi-mumbai';

try { localStorage.setItem('ravy.city', city); } catch {}

const bengaluruColleges = city === 'bengaluru'
  ? (await import('./bengaluru-colleges.js').catch(() => ({ bengaluruColleges: [] }))).bengaluruColleges
  : [];
const delhiColleges = city === 'delhi'
  ? (await import('./delhi-colleges.js').catch(() => ({ delhiColleges: [] }))).delhiColleges
  : [];

const catalog = [
  ...colleges.map((c) => ({ ...c, code: featuredCodes[c.id], kind: 'Campus' })),
  ...directoryColleges,
  ...bengaluruColleges,
  ...delhiColleges,
];

const place = cities[city];
$('bengaluru-source').hidden = city !== 'bengaluru';
$('delhi-source').hidden = city !== 'delhi';

const localColleges = catalog
  .filter((c) => c.city === city)
  .sort((a, b) => byName.compare(a.name, b.name));
const collegeAreas = [...new Set(localColleges.map((c) => c.area).filter(Boolean))].sort(byName.compare);
const indexedColleges = localColleges.map((c) => [
  c,
  searchKey([c.name, c.area, c.address, c.code, c.kind, c.aliases].join(' ')),
]);

for (const [id, c] of Object.entries(cities)) {
  const a = document.createElement('a');
  a.href = '/colleges?city=' + id;
  if (id === city) a.setAttribute('aria-current', 'true');
  a.innerHTML = '<b>' + escapeHTML(c.name) + '</b><small>' + escapeHTML(c.strap) + '</small>';
  $('cityswitch').append(a);
}

$('college-area').insertAdjacentHTML(
  'beforeend',
  collegeAreas.map((x) => '<option value="' + escapeHTML(x) + '">' + escapeHTML(x) + '</option>').join('')
);
$('directory-city').textContent = 'Campus directory / ' + place.name;

let collegeLimit = 24;
function collegeGoogleURL(college) {
  const query = [college.name, college.area, place.name].filter(Boolean).join(' ');
  return 'https://www.google.com/search?q=' + encodeURIComponent(query);
}

function renderColleges() {
  const terms = searchKey($('college-search').value).split(' ').filter(Boolean);
  const area = $('college-area').value;
  const results = indexedColleges.filter(([c, k]) => (!area || c.area === area) && terms.every((t) => k.includes(t)));
  $('college-count').textContent = (
    results.length === localColleges.length
      ? results.length.toLocaleString('en-IN')
      : results.length.toLocaleString('en-IN') + ' of ' + localColleges.length.toLocaleString('en-IN')
  ) + ' institutions in ' + place.name;
  $('college-results').innerHTML = results.slice(0, collegeLimit).map(([c]) => (
    '<li><div><p class="eyebrow">' + escapeHTML(c.area) + (c.code ? ' · ' + escapeHTML(c.code) : '') +
    '</p><h3>' + escapeHTML(c.name) + '</h3><p>' + escapeHTML(c.address) +
    '</p></div><a class="outline" href="' + escapeHTML(collegeGoogleURL(c)) +
    '" target="_blank" rel="noopener noreferrer" aria-label="Explore ' + escapeHTML(c.name) +
    ' on Google (opens in a new tab)">Explore on Google</a></li>'
  )).join('') || '<li class="empty">No matching colleges. Try the full name, a shorter spelling or a different area.</li>';
  $('college-more').hidden = results.length <= collegeLimit;
}

function filterColleges() {
  collegeLimit = 24;
  renderColleges();
}

$('college-search').addEventListener('input', filterColleges);
$('college-area').addEventListener('change', filterColleges);
$('college-more').addEventListener('click', () => {
  const previous = collegeLimit;
  collegeLimit += 24;
  renderColleges();
  $('college-results').children[previous]?.querySelector('a')?.focus();
});

renderColleges();
mountAccount({ currentCity: city });
mountSupport(city);
