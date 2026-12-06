'use strict';

const { chromium } = require('playwright');
const { validateUrl } = require('./util');

const VIEWPORT = { width: 1440, height: 900 };
const POLL_INTERVAL_MS = 1500;

/**
 * Owns the single Chromium instance, exposes full page control, and pushes
 * live screenshots to the UI.
 *
 * Frames come from the Chrome DevTools Protocol `Page.screencast` "camera":
 * Chromium captures a JPEG whenever the page paints and we ack each frame.
 * If screencast is unavailable we fall back to polling screenshots.
 */
class BrowserController {
  constructor({ onFrame = () => {}, onState = () => {}, headless = true, executablePath } = {}) {
    this.onFrame = onFrame;
    this.onState = onState;
    this.headless = headless;
    this.executablePath = executablePath;
    this.browser = null;
    this.context = null;
    this.page = null;
    this.cdp = null;
    this._pollTimer = null;
  }

  async launch() {
    const options = { headless: this.headless };
    if (this.executablePath) options.executablePath = this.executablePath;
    this.browser = await chromium.launch(options);
    this.context = await this.browser.newContext({ viewport: VIEWPORT, locale: 'en-US' });
    this.context.on('page', (page) => {
      this._setActivePage(page).catch(() => {});
    });
    await this._setActivePage(await this.context.newPage());
  }

  async close() {
    this._stopPolling();
    if (this.browser) await this.browser.close().catch(() => {});
    this.browser = null;
    this.context = null;
    this.page = null;
  }

  // ---------------------------------------------------------------- screencast

  async _setActivePage(page) {
    if (!page || page.isClosed() || this.page === page) return;
    this.page = page;
    this._stopPolling();
    page.once('close', () => {
      if (this.page !== page) return;
      this.page = null;
      const next = this.context?.pages().find((candidate) => !candidate.isClosed());
      if (next) this._setActivePage(next).catch(() => {});
    });
    await this._attachScreencast(page);
    await this._emitState();
  }

  async _attachScreencast(page) {
    if (this.cdp) {
      try {
        await this.cdp.send('Page.stopScreencast');
      } catch {}
      this.cdp = null;
    }
    try {
      const cdp = await this.context.newCDPSession(page);
      cdp.on('Page.screencastFrame', (event) => {
        cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
        this.onFrame({
          data: event.data,
          width: event.metadata?.deviceWidth || VIEWPORT.width,
          height: event.metadata?.deviceHeight || VIEWPORT.height,
        });
      });
      await cdp.send('Page.enable');
      await cdp.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 62,
        maxWidth: 1400,
        maxHeight: 900,
        everyNthFrame: 1,
      });
      this.cdp = cdp;
    } catch {
      this._startPolling(page);
    }
  }

  _startPolling(page) {
    this._stopPolling();
    this._pollTimer = setInterval(async () => {
      if (this.page !== page || page.isClosed()) {
        this._stopPolling();
        return;
      }
      try {
        const buffer = await page.screenshot({ type: 'jpeg', quality: 60, timeout: 5000 });
        this.onFrame({
          data: buffer.toString('base64'),
          width: VIEWPORT.width,
          height: VIEWPORT.height,
        });
      } catch {}
    }, POLL_INTERVAL_MS);
    this._pollTimer.unref?.();
  }

  _stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  }

  // -------------------------------------------------------------------- state

  async _emitState() {
    let url = 'about:blank';
    let title = 'New tab';
    if (this.page && !this.page.isClosed()) {
      url = this.page.url();
      try {
        title = await this.page.title();
      } catch {}
    }
    this.onState({ url, title });
  }

  _activePage() {
    if (!this.page || this.page.isClosed()) throw new Error('The browser page is not available.');
    return this.page;
  }

  async _settle(page, ms = 300) {
    await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
    if (ms) await page.waitForTimeout(ms).catch(() => {});
  }

  // ------------------------------------------------------------------ actions

  async goto(input) {
    const url = validateUrl(input);
    const page = this._activePage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await this._settle(page, 400);
    await this._emitState();
    return { url: page.url(), title: await page.title().catch(() => '') };
  }

  _locator(target = {}) {
    const page = this._activePage();
    if (target.index !== undefined && target.index !== null && target.index !== '') {
      return page.locator(`[data-agent-idx="${Number(target.index)}"]`).first();
    }
    if (target.selector) return page.locator(String(target.selector)).first();
    if (target.text) return page.getByText(String(target.text), { exact: false }).first();
    return null;
  }

  _describeTarget(target = {}) {
    if (target.index !== undefined && target.index !== null && target.index !== '') {
      return `element #${target.index}`;
    }
    if (target.selector) return `selector ${target.selector}`;
    if (target.text) return `"${String(target.text).slice(0, 50)}"`;
    if (Number.isFinite(target.x) && Number.isFinite(target.y)) return `(${target.x}, ${target.y})`;
    return 'element';
  }

  async click(target = {}) {
    const page = this._activePage();
    let description = this._describeTarget(target);
    if (Number.isFinite(target.x) && Number.isFinite(target.y)) {
      await page.mouse.click(target.x, target.y);
    } else {
      const locator = this._locator(target);
      if (!locator) {
        throw new Error(
          'Provide an element index from read_page, a CSS selector, link/button text, or x/y coordinates.',
        );
      }
      const label = (await locator.innerText({ timeout: 2000 }).catch(() => ''))
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 60);
      if (label) description = `"${label}"`;
      await locator.click({ timeout: 10000 });
    }
    await this._settle(page);
    await this._emitState();
    return { target: description, url: page.url(), title: await page.title().catch(() => '') };
  }

  async type_text(target = {}) {
    const page = this._activePage();
    const text = typeof target.text === 'string' ? target.text : '';
    if (!text) throw new Error('Provide the text to type.');
    const locator = this._locator(target);
    if (locator) {
      await locator.click({ timeout: 10000 }).catch(() => {});
      await locator.fill(text, { timeout: 10000 });
    } else {
      await page.keyboard.type(text, { delay: 12 });
    }
    if (target.submit) await page.keyboard.press('Enter');
    await this._settle(page);
    await this._emitState();
    return { typed: text.length, submitted: Boolean(target.submit), url: page.url() };
  }

  async press_key(key) {
    if (!key) throw new Error('Provide a key, for example "Enter" or "Control+A".');
    const page = this._activePage();
    await page.keyboard.press(String(key));
    await this._settle(page, 200);
    await this._emitState();
    return { key: String(key), url: page.url() };
  }

  async scroll(target = {}) {
    const page = this._activePage();
    const amount = Math.min(Math.max(Number(target.amount) || 600, 50), 5000);
    const direction = target.direction || 'down';
    const delta = { up: [0, -amount], down: [0, amount], left: [-amount, 0], right: [amount, 0] }[direction];
    if (!delta) throw new Error('direction must be one of: up, down, left, right.');
    await page.mouse.wheel(delta[0], delta[1]);
    await page.waitForTimeout(250).catch(() => {});
    await this._emitState();
    return { direction, amount };
  }

  async hover(target = {}) {
    const locator = this._locator(target);
    if (!locator) throw new Error('Provide an element index, selector, or text to hover.');
    await locator.hover({ timeout: 10000 });
    return { target: this._describeTarget(target) };
  }

  async select_option(target = {}) {
    const locator = this._locator(target);
    if (!locator) throw new Error('Provide the select element index or selector.');
    if (target.value === undefined || target.value === null) {
      throw new Error('Provide the option value to select.');
    }
    await locator.selectOption(String(target.value), { timeout: 10000 });
    await this._settle(this._activePage(), 200);
    return { value: String(target.value) };
  }

  async go_back() {
    const page = this._activePage();
    await page.goBack({ timeout: 30000, waitUntil: 'domcontentloaded' }).catch(() => {});
    await this._settle(page, 300);
    await this._emitState();
    return { url: page.url(), title: await page.title().catch(() => '') };
  }

  async go_forward() {
    const page = this._activePage();
    await page.goForward({ timeout: 30000, waitUntil: 'domcontentloaded' }).catch(() => {});
    await this._settle(page, 300);
    await this._emitState();
    return { url: page.url(), title: await page.title().catch(() => '') };
  }

  async reload() {
    const page = this._activePage();
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    await this._settle(page, 300);
    await this._emitState();
    return { url: page.url(), title: await page.title().catch(() => '') };
  }

  async wait(ms) {
    const duration = Math.min(Math.max(Number(ms) || 1000, 100), 10000);
    await this._activePage().waitForTimeout(duration);
    return { waited: duration };
  }

  /**
   * Visible text plus a numbered list of interactive elements. The numbers are
   * written to `data-agent-idx` in the page so click/type_text can target them.
   */
  async read_page() {
    const page = this._activePage();
    const data = await page.evaluate(() => {
      const isVisible = (element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        if (rect.width < 2 || rect.height < 2) return false;
        if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) {
          return false;
        }
        return rect.bottom > -2000 && rect.top < window.innerHeight + 2000;
      };
      const selector =
        'a[href], button, input, textarea, select, summary, [role="button"], [role="link"], ' +
        '[role="tab"], [role="checkbox"], [role="menuitem"], [role="option"], [contenteditable="true"]';
      document.querySelectorAll('[data-agent-idx]').forEach((element) => element.removeAttribute('data-agent-idx'));
      const elements = [];
      let index = 0;
      for (const element of document.querySelectorAll(selector)) {
        if (!isVisible(element)) continue;
        element.setAttribute('data-agent-idx', String(index));
        const label = (
          element.innerText ||
          element.value ||
          element.getAttribute('aria-label') ||
          element.getAttribute('placeholder') ||
          element.getAttribute('name') ||
          element.getAttribute('title') ||
          ''
        )
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 90);
        elements.push({
          index,
          tag: element.tagName.toLowerCase(),
          type: element.getAttribute('type') || undefined,
          text: label,
        });
        index += 1;
        if (index >= 140) break;
      }
      return {
        url: location.href,
        title: document.title,
        text: document.body ? document.body.innerText : '',
        elements,
        scroll: {
          y: window.scrollY,
          pageHeight: document.documentElement.scrollHeight,
          viewport: window.innerHeight,
        },
      };
    });
    await this._emitState();
    return {
      url: data.url,
      title: data.title,
      text: data.text.slice(0, 12000),
      truncated: data.text.length > 12000,
      scroll: data.scroll,
      elements: data.elements,
    };
  }
}

module.exports = { BrowserController, VIEWPORT };
