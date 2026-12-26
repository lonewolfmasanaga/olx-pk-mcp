import { adUrl, photoUrl } from './urls.js';

/** The parts of OLX's embedded ad record that we read. Everything is optional: it is their data. */
export interface RawAd {
  externalID?: string;
  slug?: string;
  title?: string;
  description?: string;
  price?: number | null;
  timestamp?: number;
  createdAt?: number;
  expiresAt?: number;
  product?: string | null;
  activeProducts?: Record<string, { expiresAt?: number } | undefined> | null;
  isSellerVerified?: boolean;
  state?: string;
  photoCount?: number;
  coverPhoto?: { id?: number } | null;
  photos?: { id?: number; orderIndex?: number }[] | null;
  extraFields?: Record<string, unknown> | null;
  formattedExtraFields?: { name?: string; attribute?: string; formattedValue?: unknown }[] | null;
  contactInfo?: { name?: string } | null;
  category?: { name?: string; level?: number }[] | null;
  location?: { name?: string; slug?: string; level?: number; externalID?: string }[] | null;
}

export interface AdSummary {
  id: string;
  title: string;
  /** Rupees. null when the seller gave no price. */
  price: number | null;
  priceText: string;
  featured: boolean;
  condition: string | null;
  city: string | null;
  area: string | null;
  location: string;
  /** Pass as `location` to search this exact area. */
  locationCode: string | null;
  category: string;
  /** When the ad was posted or last refreshed. Featuring an ad also moves this. */
  postedOrRefreshedAt: string | null;
  seller: string | null;
  sellerVerified: boolean;
  photoCount: number;
  coverImage: string | null;
  attributes: Record<string, unknown>;
  url: string;
  /** IDs of the province, city and areas the ad is in. Removed before results are returned. */
  locationIds?: string[];
}

export interface AdDetails extends AdSummary {
  description: string;
  images: string[];
  status: string | null;
  createdAt: string | null;
  expiresAt: string | null;
  featuredUntil: string | null;
  specs: Record<string, unknown>;
}

const iso = (seconds?: number): string | null =>
  seconds ? new Date(seconds * 1000).toISOString() : null;

/** Pakistani mobile numbers, however spaced, including the letter O typed for a zero. */
const PHONE = /(?<![a-z0-9])(?:(?:\+|00)?92|[0o])[\s._-]*3(?:[\s._-]*[0-9o]){9}(?![0-9])/gi;
/** OLX masks numbers in ad text but not in titles or links, so do it everywhere, with its own wording. */
const maskPhones = (text: string): string => text.replace(PHONE, '[redacted phone number]');

const HIDDEN = new Set(['price', 'price_type', 'video', 'panorama', 'seller_verified']);

export function parseSummary(ad: RawAd): AdSummary | null {
  if (!ad.externalID || !ad.title) return null;
  const extra = ad.extraFields ?? {};
  // The top-level `price` is 0 on normal ads; the asking price lives in extraFields.
  const price = Number(extra['price'] ?? 0) || Number(ad.price ?? 0) || null;
  const places = ad.location ?? [];
  const at = (level: number) => places.find(p => p.level === level)?.name ?? null;
  const local = places.filter(p => (p.level ?? 0) >= 2);
  const cover = ad.coverPhoto?.id ?? ad.photos?.[0]?.id;

  return {
    id: ad.externalID,
    title: maskPhones(ad.title),
    price,
    priceText: price ? `Rs ${price.toLocaleString('en-US')}` : 'No price given',
    featured: ad.product === 'featured' || Boolean(ad.activeProducts?.['featured_ad']),
    condition: typeof extra['new_used'] === 'string' ? extra['new_used'] : null,
    city: at(2),
    area: local.length > 1 ? (local.at(-1)?.name ?? null) : null,
    location: places.slice(1).map(p => p.name).reverse().join(', '),
    locationCode: places.at(-1)?.slug ?? null,
    category: (ad.category ?? []).map(c => c.name).join(' > '),
    postedOrRefreshedAt: iso(ad.timestamp),
    seller: ad.contactInfo?.name ? maskPhones(ad.contactInfo.name) : null,
    sellerVerified: Boolean(ad.isSellerVerified),
    photoCount: ad.photoCount ?? ad.photos?.length ?? 0,
    coverImage: cover ? photoUrl(cover, '400x300') : null,
    attributes: Object.fromEntries(Object.entries(extra).filter(([k]) => !HIDDEN.has(k))),
    url: adUrl(ad.externalID, ad.slug && maskPhones(ad.slug) === ad.slug ? ad.slug : undefined),
    locationIds: places.flatMap(p => (p.externalID ? [p.externalID] : [])),
  };
}

export function parseDetails(ad: RawAd): AdDetails | null {
  const summary = parseSummary(ad);
  if (!summary) return null;
  delete summary.locationIds;
  return {
    ...summary,
    // `description` is the text the site shows, with phone numbers masked.
    // `rawDescription` holds the unmasked text and is deliberately not used.
    description: maskPhones(ad.description ?? ''),
    images: [...(ad.photos ?? [])]
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
      .flatMap(p => (p.id ? [photoUrl(p.id)] : [])),
    status: ad.state ?? null,
    createdAt: iso(ad.createdAt),
    expiresAt: iso(ad.expiresAt),
    featuredUntil: iso(ad.activeProducts?.['featured_ad']?.expiresAt),
    specs: Object.fromEntries(
      (ad.formattedExtraFields ?? []).filter(f => f.name).map(f => [f.name!, f.formattedValue])
    ),
  };
}

export interface LocalFilters {
  /** Keep only ads inside this location. OLX pads thin results with nearby cities. */
  insideLocationId?: string | undefined;
  /** OLX ignores its own condition filter unless a category is chosen. */
  condition?: string | undefined;
  featured?: 'any' | 'only' | 'exclude' | undefined;
  withPhotosOnly?: boolean | undefined;
  verifiedSellerOnly?: boolean | undefined;
  postedWithinDays?: number | undefined;
  excludeWords?: string[] | undefined;
  attributes?: Record<string, string> | undefined;
}

/** Filters OLX has no usable URL for, applied to the ads on the pages already read. */
export function matchesLocal(ad: AdSummary, f: LocalFilters, now = Date.now()): boolean {
  if (f.insideLocationId && !ad.locationIds?.includes(f.insideLocationId)) return false;
  if (f.condition && ad.condition !== f.condition) return false;
  if (f.featured === 'only' && !ad.featured) return false;
  if (f.featured === 'exclude' && ad.featured) return false;
  if (f.withPhotosOnly && ad.photoCount === 0) return false;
  if (f.verifiedSellerOnly && !ad.sellerVerified) return false;
  if (f.postedWithinDays) {
    const posted = ad.postedOrRefreshedAt ? Date.parse(ad.postedOrRefreshedAt) : 0;
    if (now - posted > f.postedWithinDays * 86_400_000) return false;
  }
  const title = ad.title.toLowerCase();
  if (f.excludeWords?.some(w => w.trim() && title.includes(w.trim().toLowerCase()))) return false;
  for (const [key, want] of Object.entries(f.attributes ?? {})) {
    const have = ad.attributes[key];
    const values = (Array.isArray(have) ? have : [have]).map(v => String(v ?? '').toLowerCase());
    if (!values.includes(want.toLowerCase())) return false;
  }
  return true;
}
