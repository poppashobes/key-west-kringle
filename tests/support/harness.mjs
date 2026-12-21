// Shared test helpers: serve public/ on a local port and open it the way a
// phone would. No build step, no network access needed.

import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
};

/** Serve public/ on a free local port. */
export async function startServer() {
  const server = http.createServer(async (req, res) => {
    try {
      let rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (rel.endsWith('/')) rel += 'index.html';
      const file = path.join(PUBLIC_DIR, rel);
      if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) {
        res.writeHead(403).end('forbidden');
        return;
      }
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export function launchBrowser() {
  return chromium.launch();
}

/**
 * Open the game as one player on a phone. Each call is a separate player with
 * their own empty storage, unless `storage` seeds a save from an older build.
 *
 * @param {import('playwright').Browser} browser
 * @param {string} url
 * @param {{ storage?: Record<string, string>, device?: string }} [options]
 */
export async function openAsPlayer(browser, url, { storage, device = 'iPhone 14' } = {}) {
  const context = await browser.newContext({ ...devices[device] });

  if (storage) {
    // Runs before the game's own script. Seeds once per tab, so a later reload
    // sees whatever the game itself saved, not the fixture again.
    await context.addInitScript((entries) => {
      if (sessionStorage.getItem('__seeded')) return;
      for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
      sessionStorage.setItem('__seeded', '1');
    }, storage);
  }

  const page = await context.newPage();
  const origin = new URL(url).origin;
  const problems = { errors: [], externalRequests: [], failedRequests: [] };

  page.on('pageerror', (error) => problems.errors.push(`uncaught: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.errors.push(`console.error: ${message.text()}`);
  });
  page.on('request', (request) => {
    const target = request.url();
    if (target.startsWith('data:') || target.startsWith('blob:')) return;
    if (new URL(target).origin !== origin) problems.externalRequests.push(target);
  });
  page.on('requestfailed', (request) => problems.failedRequests.push(request.url()));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.failedRequests.push(`${response.status()} ${response.url()}`);
  });

  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(800);

  return { page, context, problems };
}

/** Everything in the page's localStorage, as plain strings. */
export function readStorage(page) {
  return page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
}

/**
 * Tell the game the player is leaving, the way a phone browser does when you
 * switch apps or close the tab. A well-behaved build saves at this moment.
 */
export async function leavePage(page) {
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForTimeout(200);
}

/** Close any pop-up (welcome back, level up) that is covering the game. */
export async function dismissPopups(page) {
  for (let i = 0; i < 3; i++) {
    const modal = page.locator('#modal');
    if (!(await modal.isVisible().catch(() => false))) return;
    // The game closes pop-ups on Escape. Fall back to the last enabled button
    // (the "close" style button) if a future build stops listening for it.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    if (await modal.isVisible().catch(() => false)) {
      const button = modal.locator('button:not([disabled])').last();
      if (await button.isVisible().catch(() => false)) await button.tap();
      await page.waitForTimeout(250);
    }
  }
}
