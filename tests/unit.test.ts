import { describe, expect, it, vi } from 'vitest';
import { matchesLocal, parseDetails, parseSummary, type RawAd } from '../src/olx/parse.js';
import { findPlaces, LOCATIONS, resolvePlace } from '../src/olx/places.js';
import { buildSearchUrl, parseAdId } from '../src/olx/urls.js';
import { createTools } from '../src/tools/tools.js';
import { portableSchema } from '../src/core/server.js';
import { BlockedError } from '../src/olx/client.js';

// Shape copied from olx.com.pk; names, IDs and text are made up.
const raw = (over: Partial<RawAd> = {}): RawAd => ({
  externalID: '1100000001',
  slug: 'test-phone',
  title: 'Test Phone 128GB',
  price: 0,
  timestamp: 1798275662,
  product: 'featured',
  activeProducts: { featured_ad: { expiresAt: 1800867662 } },
  photoCount: 2,
  coverPhoto: { id: 11 },
  photos: [{ id: 12, orderIndex: 1 }, { id: 11, orderIndex: 0 }],
  extraFields: { price: 105000, new_used: 'used', pta_approved: 'yes', video: 'no' },
  formattedExtraFields: [{ name: 'Condition', attribute: 'new_used', formattedValue: 'Used' }],
  contactInfo: { name: 'Seller' },
  category: [{ name: 'Mobiles', level: 0 }, { name: 'Mobile Phones', level: 1 }],
  location: [
    { name: 'Pakistan', level: 0, slug: 'pakistan_g1000001' },
    { name: 'Sindh', level: 1, slug: 'sindh_g2003007' },
    { name: 'Karachi', level: 2, slug: 'karachi_g4060695' },
    { name: 'Saddar', level: 3, slug: 'saddar_g1' },
  ],
  ...over,
});

describe('urls', () => {
  it('builds city, category, price, condition, sort and page', () => {
    const url = new URL(buildSearchUrl({
      query: 'iPhone 13 Pro', location: 'Lahore', category: 'Mobile Phones',
      minPrice: 50000, maxPrice: 100000, condition: 'used', sort: 'price_low',
    }, 2));
    expect(url.pathname).toBe('/lahore_g4060673/mobile-phones_c1453/q-iphone-13-pro');
    expect(url.searchParams.get('filter')).toBe('new_used_eq_used,price_between_50000_to_100000');
    expect(url.searchParams.get('sorting')).toBe('asc-price');
    expect(url.searchParams.get('page')).toBe('2');
  });
  it('handles one-sided prices, accents, Urdu script and empty searches', () => {
    expect(buildSearchUrl({ query: 'car', minPrice: 5 })).toContain('filter=price_min_5');
    expect(buildSearchUrl({ query: 'car', maxPrice: 5 })).toContain('filter=price_max_5');
    expect(buildSearchUrl({ query: 'civic', location: 'Pakistan', category: 'Car' })).toBe('https://www.olx.com.pk/cars_c84/q-civic');
    expect(buildSearchUrl({ query: 'Café Table' })).toContain('/items/q-cafe-table');
    expect(() => buildSearchUrl({ query: 'موبائل' })).toThrow(/Roman Urdu/);
    expect(() => buildSearchUrl({ query: '!!!' })).toThrow(/at least one/);
  });
  it('reads ad IDs and refuses other sites', () => {
    expect(parseAdId('1122911618')).toBe('1122911618');
    expect(parseAdId('https://www.olx.com.pk/item/abc-iid-1122911618')).toBe('1122911618');
    expect(() => parseAdId('https://evil.example/item/abc-iid-1122911618')).toThrow();
    expect(() => parseAdId('https://olx.com.pk.evil.example/item/a-iid-1122911618')).toThrow();
  });
});

describe('places', () => {
  it('resolves names, codes and IDs', () => {
    expect(resolvePlace('location', 'karachi').id).toBe('4060695');
    expect(resolvePlace('location', '4060673').slug).toBe('lahore');
    expect(resolvePlace('location', 'some-area_g999').id).toBe('999');
  });
  it('refuses to guess', () => {
    expect(() => resolvePlace('location', 'Bahria Town')).toThrow(/bahria-town_g\d+ \(Bahria Town, (Lahore|Islamabad)\)/);
    expect(() => resolvePlace('location', 'Atlantis')).toThrow(/Unknown location/);
  });
  it('understands everyday names', () => {
    const code = (kind: 'location' | 'category', text: string) => { const p = resolvePlace(kind, text); return `${p.slug} ${p.in ?? ''}`.trim(); };
    for (const [text, want] of Object.entries({
      Pindi: 'rawalpindi', KPK: 'khyber-pakhtunkhwa', khi: 'karachi', Pakistan: 'pakistan', 'DHA Lahore': 'dha-defence Lahore',
      'DHA Phase 6, Karachi': 'dha-phase-6 Karachi', 'Lahore Cantt': 'cantt Lahore', 'Saddar Pindi': 'saddar Rawalpindi',
      'Bahria Town Karachi': 'bahria-town-karachi Karachi', 'Gulshan-e-Iqbal': 'gulshan-e-iqbal-town Karachi',
    })) expect(code('location', text), text).toBe(want);
    for (const [text, want] of Object.entries({
      Car: 'cars', Laptop: 'laptops', phones: 'mobile-phones', AC: 'air-conditioners', TV: 'televisions',
      'Flats for rent': 'apartments-flats Property for Rent', 'house for sale': 'houses Property for Sale',
    })) expect(code('category', text), text).toMatch(new RegExp(`^${want}`));
  });
  it('says which city each choice is in', () => {
    expect(() => resolvePlace('location', 'DHA Phase 6')).toThrow(/DHA Phase 6, Lahore.*DHA Phase 6, Karachi/);
    expect(() => resolvePlace('category', 'Houses')).toThrow(/Property for Rent/);
    expect(() => resolvePlace('location', 'Atlantis Lahore')).toThrow(/Unknown location/);
  });
  it('has one entry per ID, each area in a known city', () => {
    const cities = new Set(LOCATIONS.filter(l => !l.in).map(l => l.name));
    expect(new Set(LOCATIONS.map(l => l.id)).size).toBe(LOCATIONS.length);
    expect(LOCATIONS.filter(l => l.in && !cities.has(l.in))).toEqual([]);
  });
  it('finds partial names', () => {
    expect(findPlaces('category', 'mobile phones')[0]!.id).toBe('1453');
  });
});

describe('parsing', () => {
  it('uses the real price and splits city and area', () => {
    expect(parseSummary(raw())).toMatchObject({
      price: 105000, priceText: 'Rs 105,000', featured: true, condition: 'used',
      city: 'Karachi', area: 'Saddar', location: 'Saddar, Karachi, Sindh',
      coverImage: 'https://images.olx.com.pk/thumbnails/11-400x300.jpeg',
    });
  });
  it('reports non-featured and unpriced ads', () => {
    const ad = parseSummary(raw({ product: null, activeProducts: null, extraFields: {} }))!;
    expect(ad.featured).toBe(false);
    expect(ad.price).toBeNull();
  });
  it('orders photos and never leaks the unmasked text', () => {
    const ad = parseDetails({ ...raw({ description: 'Call [redacted phone number]' }), rawDescription: 'Call 0300 0000000' } as RawAd)!;
    expect(ad.images.map(i => i.match(/(\d+)-800/)![1])).toEqual(['11', '12']);
    expect(ad.featuredUntil).toBe(new Date(1800867662000).toISOString());
    expect(JSON.stringify(ad)).not.toContain('0300');
  });
  it('masks phone numbers in titles, links, sellers and text', () => {
    for (const phone of ['03000000000', '0300-0000000', '+92 300 0000000', '923000000000', '03 00 000 00 00', 'O3OO OOOOOOO']) {
      const ad = parseDetails(raw({
        title: `AC for sale ${phone}`, slug: `ac-for-sale-${phone.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        description: `Call ${phone}.`, contactInfo: { name: `Ali ${phone}` },
      }))!;
      expect(ad, phone).toMatchObject({
        title: 'AC for sale [redacted phone number]', description: 'Call [redacted phone number].',
        seller: 'Ali [redacted phone number]', url: 'https://www.olx.com.pk/item/ad-iid-1100000001',
      });
    }
    const plain = 'Civic 2003 1300000 km, Rs 30000000, IMEI 352099001761481, model 0312';
    expect(parseSummary(raw({ title: plain }))).toMatchObject({ title: plain, url: expect.stringContaining('test-phone') });
  });
  it('applies local filters', () => {
    const ad = parseSummary(raw())!;
    const now = 1798275662000 + 2 * 86_400_000;
    expect(matchesLocal(ad, { featured: 'only' })).toBe(true);
    expect(matchesLocal(ad, { featured: 'exclude' })).toBe(false);
    expect(matchesLocal(ad, { postedWithinDays: 1 }, now)).toBe(false);
    expect(matchesLocal(ad, { postedWithinDays: 3 }, now)).toBe(true);
    expect(matchesLocal(ad, { excludeWords: ['128gb'] })).toBe(false);
    expect(matchesLocal(ad, { attributes: { pta_approved: 'yes' } })).toBe(true);
    expect(matchesLocal(ad, { attributes: { pta_approved: 'no' } })).toBe(false);
  });
});

describe('tools', () => {
  const ad = (id: string, price: number | null, featured: boolean) =>
    parseSummary(raw({ externalID: id, product: featured ? 'featured' : null, activeProducts: null, extraFields: price ? { price } : {} }))!;
  const setup = () => {
    const client = { search: vi.fn(), details: vi.fn(), image: vi.fn() };
    const tools = Object.fromEntries(createTools(client as any).map(t => [t.name, t]));
    return { client, tools };
  };

  it('sorts across pinned featured ads and removes repeats', async () => {
    const { client, tools } = setup();
    client.search
      .mockResolvedValueOnce({ ads: [ad('1', 900, true), ad('2', 100, false), ad('3', null, false)], total: 5, pages: 2 })
      .mockResolvedValueOnce({ ads: [ad('1', 900, true), ad('4', 50, false)], total: 5, pages: 2 });
    const r: any = await tools['search_ads']!.execute({ query: 'x', sort: 'price_low', pagesToRead: 3 });
    expect(r.data.ads.map((a: any) => a.id)).toEqual(['4', '2', '1', '3']);
    expect(r.data.nextPage).toBeNull();
    expect(client.search).toHaveBeenCalledTimes(2);
  });
  it('keeps earlier pages when a later one is blocked, and says so', async () => {
    const { client, tools } = setup();
    client.search.mockResolvedValueOnce({ ads: [ad('1', 9, false)], total: 99, pages: 3 }).mockRejectedValueOnce(new BlockedError());
    const r: any = await tools['search_ads']!.execute({ query: 'x', pagesToRead: 2 });
    expect(r.data.returned).toBe(1);
    expect(r.data.nextPage).toBe(2);
    expect(r.data.notes.join()).toMatch(/security check/);
  });
  it('drops nearby cities unless asked, and hides internal IDs', async () => {
    const { client, tools } = setup();
    const at = (id: string, city: string) => parseSummary(raw({ externalID: id, location: [{ name: 'c', level: 2, externalID: city }] }))!;
    client.search.mockImplementation(async () => ({ ads: [at('1', '4060673'), at('2', '4060675')], total: 1, pages: 1 }));
    const strict: any = await tools['search_ads']!.execute({ location: 'Lahore' });
    expect(strict.data.ads.map((a: any) => a.id)).toEqual(['1']);
    expect(strict.data.notes.join()).toMatch(/1 ads from outside Lahore/);
    expect(strict.data.ads[0]).not.toHaveProperty('locationIds');
    const wide: any = await tools['search_ads']!.execute({ location: 'Lahore', includeNearby: true });
    expect(wide.data.returned).toBe(2);
  });
  it('enforces condition itself, and explains when no category is given', async () => {
    const { client, tools } = setup();
    const of = (id: string, new_used: string) => parseSummary(raw({ externalID: id, extraFields: { price: 5, new_used } }))!;
    client.search.mockImplementation(async () => ({ ads: [of('1', 'new'), of('2', 'used')], total: 2, pages: 1 }));
    const r: any = await tools['search_ads']!.execute({ query: 'ps5', condition: 'used' });
    expect(r.data.ads.map((a: any) => a.id)).toEqual(['2']);
    expect(r.data.notes.join()).toMatch(/Add a category/);
    const c: any = await tools['search_ads']!.execute({ query: 'ps5', condition: 'used', category: 'Gaming Consoles' });
    expect(c.data.notes?.join() ?? '').not.toMatch(/Add a category/);
  });
  it('rejects empty searches and reversed prices', async () => {
    const { tools } = setup();
    expect((await tools['search_ads']!.execute({})).success).toBe(false);
    expect((await tools['search_ads']!.execute({ query: 'x', minPrice: 9, maxPrice: 1 })).success).toBe(false);
  });
  it('stops asking for details once blocked', async () => {
    const { client, tools } = setup();
    client.details.mockResolvedValueOnce(parseDetails(raw())).mockRejectedValueOnce(new BlockedError());
    const r: any = await tools['get_ad_details']!.execute({ ads: ['1100000001', '1100000002', '1100000003'] });
    expect(client.details).toHaveBeenCalledTimes(2);
    expect(r.data.notRead).toEqual(['1100000003']);
  });
});

describe('tool schemas', () => {
  it('avoid keywords that some model APIs refuse, but still check arguments', async () => {
    const tools = createTools({} as any);
    for (const tool of tools) {
      const schema = portableSchema(tool.inputSchema);
      expect(schema).toMatchObject({ type: 'object', properties: expect.any(Object) });
      expect(JSON.stringify(schema)).not.toMatch(/"(\$schema|propertyNames|exclusiveMinimum|\$ref|anyOf|oneOf)":/);
    }
    const bad = await tools[0]!.execute({ query: 'x', postedWithinDays: 0 });
    expect(bad.success).toBe(false);
  });
});
