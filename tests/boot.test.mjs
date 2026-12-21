// Does the game start and play on a phone, for a brand-new player?

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launchBrowser, openAsPlayer, readStorage, leavePage, dismissPopups } from './support/harness.mjs';
import { readProgress, findLosses } from './support/save-format.mjs';

// The game is self-contained: nothing is loaded from other websites, so there
// is no tracking and it works on a weak connection. To add an outside service,
// get Alec's OK and list its origin here, e.g. 'https://fonts.gstatic.com'.
const ALLOWED_EXTERNAL_ORIGINS = [];

let server;
let browser;

before(async () => {
  server = await startServer();
  browser = await launchBrowser();
});

after(async () => {
  await browser?.close();
  await server?.close();
});

test('starts for a new player with no errors and nothing loaded from other sites', async () => {
  const { page, context, problems } = await openAsPlayer(browser, server.url);
  try {
    await page.waitForTimeout(1200);

    assert.deepEqual(problems.errors, [], 'the page logged errors while starting');
    assert.deepEqual(problems.failedRequests, [], 'some files failed to load');

    const unexpected = problems.externalRequests.filter(
      (url) => !ALLOWED_EXTERNAL_ORIGINS.includes(new URL(url).origin),
    );
    assert.deepEqual(unexpected, [], 'the game loaded something from another website');

    assert.ok((await page.title()).trim().length > 0, 'the page has no title');
  } finally {
    await context.close();
  }
});

test('fits a phone screen and draws the island', async () => {
  const { page, context } = await openAsPlayer(browser, server.url);
  try {
    const layout = await page.evaluate(() => ({
      pageWidth: document.documentElement.scrollWidth,
      screenWidth: window.innerWidth,
      hasViewportTag: !!document.querySelector('meta[name="viewport"]'),
    }));
    assert.ok(layout.hasViewportTag, 'missing <meta name="viewport">, phones would show a tiny desktop page');
    assert.ok(
      layout.pageWidth <= layout.screenWidth + 1,
      `page is ${layout.pageWidth}px wide on a ${layout.screenWidth}px phone, so it scrolls sideways`,
    );

    const drawing = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      if (!canvas) return null;
      const box = canvas.getBoundingClientRect();
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 4 * 997) colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
      return { width: box.width, height: box.height, colors: colors.size };
    });
    assert.ok(drawing, 'no <canvas> found for the island scene');
    assert.ok(drawing.width > 100 && drawing.height > 100, 'the island canvas is too small to see');
    assert.ok(drawing.colors > 20, 'the island canvas looks blank');
  } finally {
    await context.close();
  }
});

test('serving a guest earns money and a reload keeps it', async () => {
  const { page, context, problems } = await openAsPlayer(browser, server.url);
  try {
    await dismissPopups(page);

    const serve = page.locator('#serve');
    assert.ok(await serve.isVisible(), 'expected a visible #serve button (the guest to serve)');

    await leavePage(page);
    const start = readProgress(await readStorage(page));
    assert.ok(start, 'a new player has no save after the page is hidden');

    await serve.tap();
    await leavePage(page);
    const once = readProgress(await readStorage(page));
    assert.ok(once.cash > start.cash, 'serving a guest did not earn any money');
    assert.equal(once.served, start.served + 1, 'one served guest was not counted exactly once');

    // Since v1.1.3 guests arrive one at a time: taps between guests do nothing.
    // Keep tapping, as a player would, until the next guest has been served.
    let played = once;
    for (let attempt = 0; attempt < 40 && played.served < start.served + 2; attempt++) {
      await page.waitForTimeout(300);
      await serve.tap();
      await leavePage(page);
      played = readProgress(await readStorage(page));
    }
    assert.ok(played.served >= start.served + 2, 'a second guest could not be served within 20 seconds');
    assert.ok(played.cash > once.cash, 'the second guest did not pay');

    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(800);
    await leavePage(page);
    const reloaded = readProgress(await readStorage(page));
    assert.deepEqual(findLosses(played, reloaded), [], 'progress was lost by reloading the page');

    assert.deepEqual(problems.errors, [], 'the page logged errors while playing');
  } finally {
    await context.close();
  }
});

test('a second player on another phone starts fresh', async () => {
  const first = await openAsPlayer(browser, server.url);
  const second = await openAsPlayer(browser, server.url, { device: 'Pixel 7' });
  try {
    await dismissPopups(first.page);
    await first.page.locator('#serve').tap();
    await leavePage(first.page);
    await leavePage(second.page);

    const a = readProgress(await readStorage(first.page));
    const b = readProgress(await readStorage(second.page));
    assert.ok(a.served >= 1, 'the first player\'s served guest was not saved');
    assert.equal(b.served, 0, 'second player inherited the first player\'s progress');
  } finally {
    await first.context.close();
    await second.context.close();
  }
});
