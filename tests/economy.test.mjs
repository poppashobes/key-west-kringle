// Does money follow the player's decisions?
//
// Alec's rule since v1.1.4: he develops the town, and visitors arrive and pay
// on their own at what he has chosen to build. So:
//   - a town nobody has invested in earns nothing, however long it is watched
//     and wherever it is tapped;
//   - an investment starts or raises the income, and visitors then pay with no
//     taps at all;
//   - the income shown never grows by itself;
//   - coming back after time away pays no lump sum and takes nothing away.
//
// If one of these fails, money has come loose from the player's decisions
// (free money, pay per tap, or a "welcome back" payout). Fix the game, not the
// test.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readdir, readFile } from 'node:fs/promises';
import {
  ROOT, startServer, launchBrowser, openAsPlayer, readStorage, leavePage, dismissPopups,
} from './support/harness.mjs';
import { readProgress, findLosses, SAVE_KEY } from './support/save-format.mjs';

const FIXTURE_DIR = path.join(ROOT, 'tests', 'fixtures', 'saves');
const fixtureFiles = (await readdir(FIXTURE_DIR)).filter((name) => name.endsWith('.json')).sort();
const HANDS_OFF_MS = 12000;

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

/** The town's income as the game shows it, in dollars a minute. */
async function incomePerMinute(page) {
  const raw = await page.locator('#rate').getAttribute('data-income');
  const value = Number(raw);
  assert.ok(Number.isFinite(value), `the income display has no readable data-income (got ${raw})`);
  return value;
}

async function progress(page) {
  await leavePage(page);
  return readProgress(await readStorage(page));
}

test('a town nobody has invested in earns nothing', async () => {
  const { page, context, problems } = await openAsPlayer(browser, server.url);
  try {
    await dismissPopups(page);
    const start = await progress(page);
    assert.ok(start, 'a new player has no save after the page is hidden');
    assert.equal(await incomePerMinute(page), 0, 'a new town shows an income before any investment');

    await page.waitForTimeout(HANDS_OFF_MS);
    const later = await progress(page);
    assert.equal(later.cash, start.cash, `cash changed from ${start.cash} to ${later.cash} with no investment`);
    assert.equal(later.served, start.served, 'visitors paid before any investment');
    assert.deepEqual(problems.errors, [], 'the page logged errors while idle');
  } finally {
    await context.close();
  }
});

test('tapping around a town nobody has invested in pays nothing', async () => {
  const { page, context } = await openAsPlayer(browser, server.url);
  try {
    await dismissPopups(page);
    const start = await progress(page);
    const box = await page.locator('#world').boundingBox();
    for (let i = 0; i < 12; i++) {
      // A sweep across the upper two thirds of the world, buildings and water alike.
      const x = box.x + box.width * (0.12 + 0.07 * i);
      const y = box.y + box.height * (0.18 + 0.045 * ((i * 5) % 9));
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(150);
      // A tap on a building opens its panel. Close it, so the next tap lands on the world again.
      const close = page.locator('#closeContext');
      if (await close.isVisible().catch(() => false)) await close.tap();
    }
    const later = await progress(page);
    assert.equal(later.cash, start.cash, `tapping changed cash from ${start.cash} to ${later.cash}`);
    assert.equal(later.served, start.served, 'tapping counted as serving visitors');
  } finally {
    await context.close();
  }
});

test('an investment starts the income, and it does not grow by itself afterwards', async () => {
  const { page, context } = await openAsPlayer(browser, server.url);
  try {
    await dismissPopups(page);
    await page.locator('#guideAction').tap();
    const buy = page.locator('#worldBuy');
    await buy.waitFor({ state: 'visible', timeout: 8000 });
    await buy.tap();
    await page.waitForTimeout(400);
    const rate = await incomePerMinute(page);
    assert.ok(rate > 0, 'the first investment did not start any income');
    const invested = await progress(page);

    await page.waitForTimeout(HANDS_OFF_MS);
    assert.equal(await incomePerMinute(page), rate, 'the income grew or shrank with no new decision');
    const later = await progress(page);
    assert.ok(later.cash >= invested.cash, 'cash fell while the player watched');
    assert.ok(
      later.cash - invested.cash <= rate + 1,
      `earned ${later.cash - invested.cash} in ${HANDS_OFF_MS / 1000} seconds at a shown income of ${rate} a minute`,
    );
  } finally {
    await context.close();
  }
});

for (const file of fixtureFiles) {
  test(`coming back pays no lump sum and takes nothing: ${file}`, async () => {
    const fixture = JSON.parse(await readFile(path.join(FIXTURE_DIR, file), 'utf8'));
    // Every fixture was saved hours or days ago, so loading it is a return after time away.
    const saved = readProgress(fixture.storage);
    const { page, context } = await openAsPlayer(browser, server.url, { storage: fixture.storage });
    try {
      await page.waitForTimeout(600);
      const loaded = await progress(page);
      const rate = await incomePerMinute(page);
      assert.deepEqual(findLosses(saved, loaded), [], 'the returning player lost something');
      // A second or two of play has passed. Six seconds' worth of income (or $50) is the most that can be honest.
      const allowance = Math.max(50, rate * 0.1);
      assert.ok(
        loaded.cash - saved.cash <= allowance,
        `a returning player was paid for time away: cash went from ${saved.cash} to ${loaded.cash}`,
      );

      await dismissPopups(page);
      await page.waitForTimeout(HANDS_OFF_MS);
      const watched = await progress(page);
      assert.equal(await incomePerMinute(page), rate, 'the income changed with no new decision');
      assert.deepEqual(findLosses(loaded, watched), [], 'something was taken while the player watched');
      assert.ok(
        watched.cash - loaded.cash <= rate + 1,
        `earned ${watched.cash - loaded.cash} in ${HANDS_OFF_MS / 1000} seconds at a shown income of ${rate} a minute`,
      );
    } finally {
      await context.close();
    }
  });
}

test('the save key the economy tests rely on is unchanged', () => {
  assert.equal(SAVE_KEY, 'keyWestKringleSave-v1');
});
