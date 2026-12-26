import { readFileSync } from 'node:fs';

/** A location or category, as listed in OLX Pakistan's public sitemaps. */
export interface Place {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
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

export function findPlaces(kind: PlaceKind, text: string, limit = 20): Place[] {
  const list = kind === 'location' ? LOCATIONS : CATEGORIES;
  const wanted = slugify(text);
  if (!wanted) return [];
  const words = wanted.split('-');
  const score = (p: Place): number => {
    if (p.slug === wanted) return 0;
    if (p.slug.startsWith(wanted)) return 1;
    const parts = p.slug.split('-');
    if (words.every(w => parts.includes(w))) return 2;
    return words.every(w => p.slug.includes(w)) ? 3 : 9;
  };
  return list
    .map(p => ({ p, s: score(p) }))
    .filter(x => x.s < 9)
    .sort((a, b) => a.s - b.s || a.p.slug.length - b.p.slug.length)
    .slice(0, limit)
    .map(x => x.p);
}

/**
 * Turns "Lahore", "lahore_g4060673" or "4060673" into a place. A name that fits
 * several places is an error listing them: guessing would silently search the wrong area.
 */
export function resolvePlace(kind: PlaceKind, input: string): Place {
  const text = input.trim();
  const list = kind === 'location' ? LOCATIONS : CATEGORIES;

  const path = text.match(new RegExp(`^([a-z0-9-]+)_${MARK[kind]}(\\d+)$`, 'i'));
  if (path) return { slug: path[1]!.toLowerCase(), id: path[2]!, name: path[1]! };

  if (/^\d+$/.test(text)) {
    const byId = list.find(p => p.id === text);
    if (byId) return byId;
  }

  const exact = list.filter(p => p.slug === slugify(text));
  if (exact.length === 1) return exact[0]!;

  const candidates = exact.length > 1 ? exact : findPlaces(kind, text, 10);
  if (candidates.length === 0) {
    throw new Error(`Unknown ${kind} "${input}". Look it up with find_${kind === 'location' ? 'locations' : 'categories'}.`);
  }
  throw new Error(
    `"${input}" does not match exactly one ${kind}. Use one of: ` +
      candidates.map(p => placePath(p, kind)).join(', ')
  );
}
