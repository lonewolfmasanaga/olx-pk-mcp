// Talks to the built server over MCP and checks real olx.com.pk results. Run: npm run test:live
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';

const client = new Client({ name: 'live-test', version: '1' });
await client.connect(new StdioClientTransport({
  command: process.execPath, args: [fileURLToPath(new URL('../dist/index.js', import.meta.url))],
}));
let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, info); };
const call = async (name, args) => {
  const t = Date.now();
  const r = await client.callTool({ name, arguments: args });
  console.log(`-- ${name} ${JSON.stringify(args)} ${Date.now() - t}ms`);
  if (r.isError) return { error: r.content[0].text };
  return name === 'get_ad_images' ? r.content : JSON.parse(r.content[0].text);
};
try {
  console.log((await client.listTools()).tools.map(t => t.name).join(', '));
  const a = await call('search_ads', { query: 'iphone', location: 'Lahore', category: 'Mobile Phones', minPrice: 50000, maxPrice: 100000, condition: 'used', sort: 'price_low', limit: 100 });
  check('search returns ads', a.ads?.length > 10, a.error ?? `${a.ads.length} of ${a.totalOnOlx}`);
  check('all in Lahore', a.ads?.every(x => x.city === 'Lahore'));
  check('all in price range', a.ads?.every(x => x.price >= 50000 && x.price <= 100000));
  check('all used', a.ads?.every(x => x.condition === 'used'));
  check('sorted by price', a.ads?.every((x, i) => !i || a.ads[i - 1].price <= x.price));
  check('featured and normal ads told apart', new Set(a.ads?.map(x => x.featured)).size === 2, `featured: ${a.ads?.filter(x => x.featured).length}`);

  const f = await call('search_ads', { query: 'iphone', location: 'Karachi', featured: 'only', limit: 5 });
  check('featured only', f.ads?.length > 0 && f.ads.every(x => x.featured), f.error);
  const m = await call('search_ads', { query: 'honda civic', category: 'Cars', maxPrice: 2000000, featured: 'exclude', sort: 'newest' });
  check('max price, not featured', m.ads?.length > 0 && m.ads.every(x => !x.featured && x.price <= 2000000), m.error);
  const s = await call('search_ads', { query: 'honda civic', location: 'Layyah', limit: 100 });
  check('small city stays in that city', s.ads?.every(x => x.city === 'Layyah'), s.error ?? `${s.returned} ads; cities: ${[...new Set(s.ads.map(x => x.city))]}`);
  console.log('  Layyah total/notes:', s.totalOnOlx, s.nextPage, s.notes);
  const hi = await call('search_ads', { query: 'iphone', location: 'Islamabad', category: 'mobile phones', sort: 'price_high', postedWithinDays: 7, attributes: { pta_approved: 'yes' }, pagesToRead: 2, limit: 100 });
  check('two pages, recent, PTA approved', hi.ads?.length > 0 && hi.ads.every(x => x.attributes.pta_approved === 'yes' && Date.now() - Date.parse(x.postedOrRefreshedAt) < 7 * 864e5), hi.error ?? `${hi.returned} ads, pages ${hi.pagesRead}`);
  const c = await call('search_ads', { query: 'ps5', location: 'Pindi', condition: 'used', limit: 100 });
  check('used only, without a category', c.ads?.length > 0 && c.ads.every(x => x.condition === 'used' && x.city === 'Rawalpindi'), c.error ?? `${c.returned} ads`);
  const k = await call('search_ads', { location: 'DHA Karachi', category: 'Flats for rent', limit: 100 });
  check('area in a named city', k.ads?.length > 0 && k.ads.every(x => x.city === 'Karachi' && x.location.includes('DHA')), k.error ?? `${k.returned} ads`);
  const u = await call('search_ads', { query: 'موبائل' });
  check('Urdu script explained', /Roman Urdu/.test(u.error ?? ''));
  const z = await call('search_ads', { query: 'zzqxjkwvbn' });
  check('no results is empty, not an error', z.returned === 0, z.error);

  const pick = a.ads?.find(x => x.photoCount >= 2) ?? a.ads?.[0];
  const d = await call('get_ad_details', { ads: [pick.id, '1000000001'] });
  const ad = d.ads?.[0];
  check('full text', ad?.description?.length > 0, `${ad?.description?.length} chars`);
  check('all photos listed', ad?.images?.length === pick.photoCount, `${ad?.images?.length} of ${pick.photoCount}`);
  check('details agree with search', ad?.price === pick.price && ad?.featured === pick.featured);
  check('missing ad reported', /not found/.test(d.ads?.[1]?.error ?? ''));
  const i = await call('get_ad_images', { ad: pick.url, count: 2 });
  check('photos load', Array.isArray(i) && i.filter(b => b.type === 'image' && b.data.length > 1000).length === Math.min(2, pick.photoCount), i.error ?? i.filter(b => b.type === 'text').map(b => b.text).join(' | ').slice(0, 200));
  console.log(JSON.stringify({ ...ad, description: ad?.description?.slice(0, 80), seller: '(hidden)', images: ad?.images?.length }, null, 1));
} finally {
  await client.close();
}
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
