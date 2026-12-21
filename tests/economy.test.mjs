// Does money only arrive when the player does something?
//
// Alec's rule since v1.1.3: growth has to come from the player's actions.
// Nothing is earned while the player does nothing, and nothing is paid for
// time away. Nothing a player already owns is ever taken away either.
//
// If one of these fails, an idle income or a "welcome back" payout has come
// back. Fix the game, not the test.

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

test('a new player who does nothing earns nothing', async () => {
  const { page, context, problems } = await openAsPlayer(browser, server.url);
  try {
    await dismissPopups(page);
    await leavePage(page);
    const start = readProgress(await readStorage(page));
    assert.ok(start, 'a new player has no save after the page is hidden');

    await page.waitForTimeout(HANDS_OFF_MS);
    await leavePage(page);
    const later = readProgress(await readStorage(page));
    assert.equal(later.cash, start.cash, `cash changed from ${start.cash} to ${later.cash} with no input`);
    assert.equal(later.served, start.served, 'guests were served with no input');
    assert.deepEqual(problems.errors, [], 'the page logged errors while idle');
  } finally {
    await context.close();
  }
});

for (const file of fixtureFiles) {
  test(`time away pays nothing and takes nothing: ${file}`, async () => {
    const fixture = JSON.parse(await readFile(path.join(FIXTURE_DIR, file), 'utf8'));
    // Every fixture was saved hours or days ago, so loading it is a return after time away.
    const saved = readProgress(fixture.storage);
    const { page, context } = await openAsPlayer(browser, server.url, { storage: fixture.storage });
    try {
      await page.waitForTimeout(600);
      await leavePage(page);
      const loaded = readProgress(await readStorage(page));
      assert.deepEqual(findLosses(saved, loaded), [], 'the returning player lost something');
      assert.ok(
        Math.abs(loaded.cash - saved.cash) < 0.01,
        `a returning player was paid for time away: cash went from ${saved.cash} to ${loaded.cash}`,
      );

      await dismissPopups(page);
      await page.waitForTimeout(HANDS_OFF_MS);
      await leavePage(page);
      const idle = readProgress(await readStorage(page));
      assert.ok(
        Math.abs(idle.cash - loaded.cash) < 0.01,
        `cash changed from ${loaded.cash} to ${idle.cash} with no input`,
      );
    } finally {
      await context.close();
    }
  });
}

test('the save key the economy tests rely on is unchanged', () => {
  assert.equal(SAVE_KEY, 'keyWestKringleSave-v1');
});
