import { readFileSync } from 'node:fs';

/** A location or category, as listed in OLX Pakistan's public sitemaps and page data. */
export interface Place {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  /** The city an area is in, or the parent of a category. */
  readonly in?: string;
}

// tsc does not copy JSON, so read it from src/data, which sits beside both src/olx and dist/olx.
const load = (file: string): Place[] =>
  JSON.parse(readFileSync(new URL(`../../src/data/${file}`, import.meta.url), 'utf8'));

export const LOCATIONS = load('locations.json');
export const CATEGORIES = load('categories.json');

export const slugify = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

export type PlaceKind = 'location' | 'category';
const MARK = { location: 'g', category: 'c' } as const;

export const placePath = (place: Place, kind: PlaceKind): string =>
  `${place.slug}_${MARK[kind]}${place.id}`;

/** Everyday names, tried only when nothing on OLX has exactly that name. */
const ALIASES: Record<PlaceKind, Record<string, string>> = {
  location: {
    lhr: 'lahore', khi: 'karachi', isb: 'islamabad', pindi: 'rawalpindi', rwp: 'rawalpindi', fsd: 'faisalabad',
    kpk: 'khyber-pakhtunkhwa', kp: 'khyber-pakhtunkhwa', ajk: 'azad-kashmir', 'gilgit-baltistan': 'northern-areas',
    dha: 'dha-defence', defence: 'dha-defence', cantonment: 'cantt',
    gulshan: 'gulshan-e-iqbal-town', 'gulshan-e-iqbal': 'gulshan-e-iqbal-town',
  },
  category: {
    phone: 'mobile-phones', phones: 'mobile-phones', mobile: 'mobile-phones', smartphone: 'mobile-phones', smartphones: 'mobile-phones',
    bike: 'motorcycles', motorbike: 'motorcycles', motorbikes: 'motorcycles',
    flat: 'apartments-flats', flats: 'apartments-flats', apartment: 'apartments-flats', apartments: 'apartments-flats',
    ac: 'air-conditioners', acs: 'air-conditioners', tv: 'televisions', tvs: 'televisions', television: 'televisions',
    furniture: 'furniture-home-decor', camera: 'cameras-accessories', cameras: 'cameras-accessories',
    gaming: 'games-entertainment', console: 'gaming-consoles', consoles: 'gaming-consoles',
  },
};

const listOf = (kind: PlaceKind): Place[] => (kind === 'location' ? LOCATIONS : CATEGORIES);

/** Places called exactly this, then by everyday name, then by plural ("car" for Cars). */
function named(kind: PlaceKind, slug: string, within?: string): Place[] {
  const list = listOf(kind).filter(p => within === undefined || p.in === within);
  for (const s of [slug, ALIASES[kind][slug], kind === 'category' ? `${slug}s` : undefined]) {
    const found = s ? list.filter(p => p.slug === s) : [];
    if (found.length) return found;
  }
  return [];
}

/** Splits "DHA Phase 6, Karachi" or "Flats for rent" into the name and the city or parent it is in. */
function qualified(kind: PlaceKind, slug: string): { rest: string; within: string } | undefined {
  if (kind === 'category') {
    const m = slug.match(/^(.+)-for-(rent|sale)$/);
    return m ? { rest: m[1]!, within: `Property for ${m[2] === 'rent' ? 'Rent' : 'Sale'}` } : undefined;
  }
  const words = slug.split('-');
  for (let n = words.length - 1; n > 0; n--) {
    for (const [city, rest] of [[words.slice(-n), words.slice(0, -n)], [words.slice(0, n), words.slice(n)]] as const) {
      const found = named(kind, city.join('-')).filter(p => !p.in);
      if (found.length === 1) return { rest: rest.join('-'), within: found[0]!.name };
    }
  }
  return undefined;
}

const label = (p: Place): string => (p.in ? `${p.name}, ${p.in}` : p.name);

export function findPlaces(kind: PlaceKind, text: string, limit = 20): Place[] {
  const wanted = slugify(text);
  if (!wanted) return [];
  const split = qualified(kind, wanted);
  const best = new Set([...named(kind, wanted), ...(split ? named(kind, split.rest, split.within) : [])]);
  const words = wanted.split('-');
  const score = (p: Place): number => {
    if (best.has(p)) return 0;
    if (p.slug.startsWith(`${wanted}-`)) return 1;
    const parts = [...p.slug.split('-'), ...slugify(p.in ?? '').split('-')];
    if (words.some(w => p.slug.includes(w)) && words.every(w => parts.includes(w))) return 2;
    if (p.slug.startsWith(wanted)) return 3;
    return words.every(w => p.slug.includes(w)) ? 4 : 9;
  };
  return listOf(kind)
    .map(p => ({ p, s: score(p) }))
    .filter(x => x.s < 9)
    .sort((a, b) => a.s - b.s || a.p.slug.length - b.p.slug.length)
    .slice(0, limit)
    .map(x => x.p);
}

/**
 * Turns "Lahore", "DHA Karachi", "lahore_g4060673" or "4060673" into a place. A name that fits
 * several places is an error listing them: guessing would silently search the wrong area.
 */
export function resolvePlace(kind: PlaceKind, input: string): Place {
  const text = input.trim();

  const path = text.match(new RegExp(`^([a-z0-9-]+)_${MARK[kind]}(\\d+)$`, 'i'));
  if (path) return { slug: path[1]!.toLowerCase(), id: path[2]!, name: path[1]! };

  if (/^\d+$/.test(text)) {
    const byId = listOf(kind).find(p => p.id === text);
    if (byId) return byId;
  }

  const slug = slugify(text);
  let found = named(kind, slug);
  if (found.length === 0) {
    const split = qualified(kind, slug);
    if (split) found = named(kind, split.rest, split.within);
  }
  if (found.length === 1) return found[0]!;

  const candidates = findPlaces(kind, text, 12);
  if (candidates.length === 0) {
    throw new Error(`Unknown ${kind} "${input}". Look it up with find_${kind === 'location' ? 'locations' : 'categories'}.`);
  }
  throw new Error(
    `"${input}" does not match exactly one ${kind}. Use one of these codes: ` +
      candidates.map(p => `${placePath(p, kind)} (${label(p)})`).join('; ')
  );
}
