import { existsSync } from 'node:fs';
import { chromium, type Browser, type BrowserContext } from 'playwright-core';
import { parseDetails, parseSummary, type AdDetails, type AdSummary, type RawAd } from './parse.js';
import { adUrl } from './urls.js';

export class BlockedError extends Error {
  constructor() {
    super(
      'OLX showed its security check instead of the page. This server does not try to get past it. ' +
        'Wait a while before searching again, or open olx.com.pk in your own browser.'
    );
    this.name = 'BlockedError';
  }
}

export interface SearchPage {
  ads: AdSummary[];
  total: number;
  pages: number;
}

const PAGE_GAP_MS = Math.max(1000, Number(process.env['OLX_PK_DELAY_MS']) || 2000);
const CACHE_MS = 120_000;
const MAX_IMAGE_BYTES = 3_000_000;

export class OlxClient {
  private browser: Browser | undefined;
  private context: Promise<BrowserContext> | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private lastLoad = 0;
  private readonly cache = new Map<string, { at: number; value: unknown }>();

  async search(url: string): Promise<SearchPage> {
    const raw = await this.load<{ hits: RawAd[]; total: number; pages: number } | null>(
      url,
      `(() => {
        const c = window.state && window.state.algolia && window.state.algolia.content;
        return c && Array.isArray(c.hits) ? { hits: c.hits, total: c.nbHits || 0, pages: c.nbPages || 0 } : null;
      })()`
    );
    if (!raw) throw new Error('OLX changed how its search page stores results, so it could not be read.');
    const ads = raw.hits.map(parseSummary).filter((a): a is AdSummary => a !== null);
    if (raw.hits.length > 0 && ads.length === 0) {
      throw new Error('OLX changed its ad format: results were found but none could be read.');
    }
    return { ads, total: raw.total, pages: raw.pages };
  }

  async details(id: string): Promise<AdDetails> {
    const raw = await this.load<{ ad: RawAd | null } | null>(
      adUrl(id),
      `(() => {
        const a = window.state && window.state.ad;
        return a ? { ad: a.data || null } : null;
      })()`
    );
    if (!raw) throw new Error('OLX changed how its ad page stores data, so it could not be read.');
    const ad = raw.ad && parseDetails(raw.ad);
    if (!ad) throw new Error(`Ad ${id} was not found. It may have been sold, removed or expired.`);
    return ad;
  }

  async image(url: string): Promise<{ data: string; mimeType: string }> {
    if (new URL(url).hostname !== 'images.olx.com.pk') throw new Error('Not an OLX image.');
    const context = await this.getContext();
    const res = await context.request.get(url, { timeout: 20_000 });
    const mimeType = res.headers()['content-type']?.split(';')[0] ?? '';
    if (!res.ok() || !mimeType.startsWith('image/')) throw new Error(`Image unavailable (${res.status()}).`);
    const body = await res.body();
    if (body.length > MAX_IMAGE_BYTES) throw new Error('Image too large.');
    return { data: body.toString('base64'), mimeType };
  }

  async close(): Promise<void> {
    await this.context?.catch(() => undefined);
    await this.browser?.close().catch(() => undefined);
    this.browser = undefined;
    this.context = undefined;
  }

  /** One page at a time with a pause between, so a burst of tool calls stays gentle on the site. */
  private load<T>(url: string, script: string): Promise<T> {
    const run = async (): Promise<T> => {
      const cached = this.cache.get(url);
      if (cached && Date.now() - cached.at < CACHE_MS) return cached.value as T;

      const wait = this.lastLoad + PAGE_GAP_MS - Date.now();
      if (wait > 0) await new Promise(r => setTimeout(r, wait));
      try {
        const value = await this.read<T>(url, script);
        if (this.cache.size >= 50) this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(url, { at: Date.now(), value });
        return value;
      } finally {
        this.lastLoad = Date.now();
      }
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async read<T>(url: string, script: string): Promise<T> {
    const page = await (await this.getContext()).newPage();
    try {
      // Ad data is embedded in the page itself, so pictures and fonts are not needed.
      await page.route('**/*', route =>
        ['image', 'media', 'font'].includes(route.request().resourceType())
          ? route.abort()
          : route.continue()
      );
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
      const found = await page
        .waitForFunction('Boolean(window.state)', undefined, { timeout: 10_000 })
        .then(() => true, () => false);
      if (!found && /security check/i.test(await page.title())) throw new BlockedError();
      return (await page.evaluate(script)) as T;
    } finally {
      await page.close().catch(() => undefined);
    }
  }

  private getContext(): Promise<BrowserContext> {
    if (!this.context || (this.browser && !this.browser.isConnected())) {
      this.context = this.launch();
      this.context.catch(() => (this.context = undefined));
    }
    return this.context;
  }

  /** Uses a browser already on the computer; nothing is downloaded. */
  private async launch(): Promise<BrowserContext> {
    const custom = process.env['OLX_PK_BROWSER'];
    if (custom && !existsSync(custom)) throw new Error(`OLX_PK_BROWSER not found: ${custom}`);
    const options = custom ? [{ executablePath: custom }] : [{ channel: 'msedge' }, { channel: 'chrome' }];
    let last: unknown;
    for (const option of options) {
      try {
        this.browser = await chromium.launch({ headless: true, ...option });
        return await this.browser.newContext({ locale: 'en-PK', timezoneId: 'Asia/Karachi' });
      } catch (error) {
        last = error;
      }
    }
    throw new Error(`Could not start Edge or Chrome. Set OLX_PK_BROWSER to a browser path. (${last})`);
  }
}
