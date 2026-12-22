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

// Since v1.1.4 nobody taps guests. The player invests in the town; visitors
// arrive and pay on their own at whatever has been invested in.
async function makeFirstInvestment(page) {
  await page.locator('#guideAction').tap();
  const buy = page.locator('#worldBuy');
  await buy.waitFor({ state: 'visible', timeout: 8000 });
  const cost = Number(await buy.getAttribute('data-cost'));
  await buy.tap();
  return cost;
}

test('an investment costs its price, then visitors pay on their own, and a reload keeps it', async () => {
  const { page, context, problems } = await openAsPlayer(browser, server.url);
  try {
    await dismissPopups(page);
    await leavePage(page);
    const start = readProgress(await readStorage(page));
    assert.ok(start, 'a new player has no save after the page is hidden');
    assert.equal(await page.locator('#serve').isVisible(), false, 'the old tap-a-guest button is back');

    const cost = await makeFirstInvestment(page);
    assert.ok(cost > 0 && cost <= start.cash, `the first investment costs ${cost}, which a new player cannot pay`);
    await leavePage(page);
    const invested = readProgress(await readStorage(page));
    assert.ok(Math.abs(invested.cash - (start.cash - cost)) < 0.01, `paid ${start.cash - invested.cash} for an investment priced ${cost}`);
    assert.equal(invested.upgrades, start.upgrades + 1, 'the investment was not counted exactly once');
    assert.ok(invested.levels[0] > start.levels[0], 'the investment did not add to the bike fleet');

    // No taps from here on: the first visitor has to arrive and pay by themselves.
    let paid = invested;
    for (let attempt = 0; attempt < 60 && paid.served <= invested.served; attempt++) {
      await page.waitForTimeout(500);
      await leavePage(page);
      paid = readProgress(await readStorage(page));
    }
    assert.ok(paid.served > invested.served, 'no visitor arrived within 30 seconds of the first investment');
    assert.ok(paid.cash > invested.cash, 'a visitor arrived but did not pay');

    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(800);
    await leavePage(page);
    const reloaded = readProgress(await readStorage(page));
    assert.deepEqual(findLosses(paid, reloaded), [], 'progress was lost by reloading the page');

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
    await makeFirstInvestment(first.page);
    await leavePage(first.page);
    await leavePage(second.page);

    const a = readProgress(await readStorage(first.page));
    const b = readProgress(await readStorage(second.page));
    assert.ok(a.upgrades >= 1, 'the first player\'s investment was not saved');
    assert.equal(b.upgrades, 0, 'second player inherited the first player\'s progress');
    assert.equal(b.served, 0, 'second player inherited the first player\'s visitors');
  } finally {
    await first.context.close();
    await second.context.close();
  }
});
