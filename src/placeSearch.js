const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');

puppeteer.use(StealthPlugin());

const MAPS_SEARCH_URL = 'https://www.google.com/maps/search/';
const DEFAULT_TIMEOUT = 45000;
const PANEL_SELECTOR = 'h1';
const RESULT_LINK_SELECTOR = 'a[href*="/maps/place/"]';

/**
 * Busca negocios en Google Maps y extrae la ficha (nombre, dirección,
 * teléfono, web, categoría, rating) leyendo los atributos data-item-id
 * del panel del lugar.
 */
class PlaceSearch {
  constructor(options = {}) {
    this.headless = options.headless !== undefined ? options.headless : 'new';
    this.timeout = options.timeout || DEFAULT_TIMEOUT;
    this.executablePath = options.executablePath || process.env.CHROME_PATH || undefined;
    this.lang = options.lang || 'es';
    this.browser = null;
    this.page = null;
  }

  async initialize() {
    this.browser = await puppeteer.launch({
      headless: this.headless,
      executablePath: this.executablePath,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1366,900', `--lang=${this.lang}`],
      defaultViewport: { width: 1366, height: 900 },
    });
    this.page = await this.browser.newPage();
    this.page.setDefaultTimeout(this.timeout);
  }

  async acceptConsentIfPresent() {
    const btn = await this.page.$('form[action*="consent"] button, button[aria-label*="Aceptar"]');
    if (btn) {
      await btn.click();
      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  /** Devuelve las URLs de lugares de una búsqueda (con scroll opcional del feed). */
  async searchPlaceUrls(query, { maxResults = 20, maxScrolls = 5 } = {}) {
    const url = `${MAPS_SEARCH_URL}${encodeURIComponent(query)}?hl=${this.lang}`;
    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    await this.acceptConsentIfPresent();
    await this.page.waitForSelector(`${RESULT_LINK_SELECTOR}, ${PANEL_SELECTOR}`).catch(() => null);
    await new Promise((r) => setTimeout(r, 2500));

    // Búsqueda que aterriza directo en un lugar
    if (this.page.url().includes('/maps/place/') && !(await this.page.$('div[role="feed"]'))) {
      return [this.page.url()];
    }
    for (let i = 0; i < maxScrolls; i++) {
      const count = await this.page.$$eval(RESULT_LINK_SELECTOR, (a) => a.length);
      if (count >= maxResults) break;
      await this.page.evaluate(() => {
        const feed = document.querySelector('div[role="feed"]');
        if (feed) feed.scrollBy(0, feed.scrollHeight);
      });
      await new Promise((r) => setTimeout(r, 1800));
    }
    // Excluye resultados patrocinados (anuncios) del feed
    const urls = await this.page.$$eval(RESULT_LINK_SELECTOR, (links) => {
      const isSponsored = (a) => {
        const card = a.closest('div[role="article"]') || a.parentElement;
        return /Patrocinado|Sponsored/i.test(card?.textContent || '');
      };
      return [...new Set(links.filter((a) => !isSponsored(a)).map((a) => a.href))];
    });
    return urls.slice(0, maxResults);
  }

  /** Abre una ficha y extrae sus datos. */
  async getPlaceDetails(placeUrl) {
    await this.page.goto(placeUrl, { waitUntil: 'domcontentloaded' });
    await this.page.waitForSelector(PANEL_SELECTOR).catch(() => null);
    await new Promise((r) => setTimeout(r, 1500));
    return this.page.evaluate(() => {
      const text = (sel) => document.querySelector(sel)?.textContent?.trim() || null;
      const attr = (sel, a) => document.querySelector(sel)?.getAttribute(a) || null;
      const phoneId = attr('[data-item-id^="phone:tel:"]', 'data-item-id');
      const ratingLabel = attr('div.F7nice span[aria-hidden="true"]', 'aria-label') || text('div.F7nice span[aria-hidden="true"]');
      return {
        nombre: text('h1'),
        categoria: text('button[jsaction*="category"]'),
        direccion: attr('button[data-item-id="address"]', 'aria-label')?.replace(/^Dirección:\s*/i, '') || null,
        telefono: phoneId ? phoneId.replace('phone:tel:', '') : null,
        web: attr('a[data-item-id="authority"]', 'href'),
        rating: ratingLabel,
        url: location.href,
      };
    });
  }

  async close() {
    if (this.browser) await this.browser.close();
    this.browser = null;
  }
}

module.exports = PlaceSearch;
