import { placePath, resolvePlace, slugify } from './places.js';

export const BASE_URL = 'https://www.olx.com.pk';

const PAKISTAN_ID = '1000001';

export const CONDITIONS = ['new', 'used', 'open-box', 'refurbished', 'for-parts-or-not-working'] as const;
export const SORTS = { relevance: '', newest: 'desc-creation', price_low: 'asc-price', price_high: 'desc-price' } as const;

export interface UrlFilters {
  query?: string | undefined;
  location?: string | undefined;
  category?: string | undefined;
  minPrice?: number | undefined;
  maxPrice?: number | undefined;
  condition?: (typeof CONDITIONS)[number] | undefined;
  sort?: keyof typeof SORTS | undefined;
}

export function buildSearchUrl(f: UrlFilters, page = 1): string {
  const parts: string[] = [];
  const place = f.location ? resolvePlace('location', f.location) : undefined;
  // OLX has no page for the whole country: it is what you get with no location.
  if (place && place.id !== PAKISTAN_ID) parts.push(placePath(place, 'location'));
  if (f.category) parts.push(placePath(resolvePlace('category', f.category), 'category'));
  const query = f.query ? slugify(f.query) : '';
  // Verified on the site: Urdu script gives "not found" even from OLX's own search box.
  if (/[^a-z0-9-]/.test(query)) {
    throw new Error('OLX Pakistan only finds ads by Latin letters. Use English or Roman Urdu, e.g. "mobile".');
  }
  if (parts.length === 0) {
    if (!query) throw new Error('Give at least one of: query, location, category.');
    parts.push('items');
  }
  if (query) parts.push(`q-${query}`);

  const url = new URL(`/${parts.join('/')}`, BASE_URL);
  const filters: string[] = [];
  if (f.condition) filters.push(`new_used_eq_${f.condition}`);
  if (f.minPrice !== undefined && f.maxPrice !== undefined) {
    filters.push(`price_between_${f.minPrice}_to_${f.maxPrice}`);
  } else if (f.minPrice !== undefined) filters.push(`price_min_${f.minPrice}`);
  else if (f.maxPrice !== undefined) filters.push(`price_max_${f.maxPrice}`);
  if (filters.length) url.searchParams.set('filter', filters.join(','));
  if (f.sort && SORTS[f.sort]) url.searchParams.set('sorting', SORTS[f.sort]);
  if (page > 1) url.searchParams.set('page', String(page));
  return url.toString();
}

/** Accepts an ad ID or an olx.com.pk ad link. Any other host is refused. */
export function parseAdId(input: string): string {
  const text = input.trim();
  if (/^\d{6,15}$/.test(text)) return text;
  if (/^https?:\/\//i.test(text)) {
    const url = new URL(text);
    const id = url.pathname.match(/-iid-(\d+)\/?$/)?.[1];
    if (/^(www\.)?olx\.com\.pk$/i.test(url.hostname) && id) return id;
  }
  throw new Error(`"${input}" is not an OLX Pakistan ad ID or ad link.`);
}

/** The site redirects any slug to the right one, so the ID alone is enough. */
export const adUrl = (id: string, slug = 'ad'): string => `${BASE_URL}/item/${slug}-iid-${id}`;

export const photoUrl = (id: number | string, size: '400x300' | '800x600' = '800x600'): string =>
  `https://images.olx.com.pk/thumbnails/${id}-${size}.jpeg`;
