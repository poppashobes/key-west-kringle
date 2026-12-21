// The choices added in v1.1.6: town projects, a district plan, local discoveries.
//
// They are saved in three new fields (attractions, districtPlan, discoveries).
// These tests check that:
//   - a save from an older build loads with nothing chosen and nothing lost;
//   - what a player has chosen survives leaving and coming back;
//   - a district plan, once chosen, cannot be swapped for the other one.
//
// If one of these fails, players would lose a choice they paid for, or an old
// save would be given something its player never chose. Fix the game, not the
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

async function progress(page) {
  await leavePage(page);
  return readProgress(await readStorage(page));
}

for (const file of fixtureFiles) {
  test(`an older save loads with no town choices made for it: ${file}`, async () => {
    const fixture = JSON.parse(await readFile(path.join(FIXTURE_DIR, file), 'utf8'));
    const { page, context } = await openAsPlayer(browser, server.url, { storage: fixture.storage });
    try {
      await page.waitForTimeout(600);
      const loaded = await progress(page);
      assert.deepEqual(loaded.attractions, [], 'an old save was given town projects its player never bought');
      assert.equal(loaded.districtPlan, null, 'an old save was given a district plan its player never chose');
      assert.deepEqual(loaded.discoveries, [], 'an old save was given discoveries its player never made');
    } finally {
      await context.close();
    }
  });
}

/** A mid-game save with town choices already made, as a v1.1.6 player would have. */
async function saveWithChoices(choices) {
  const fixture = JSON.parse(await readFile(path.join(FIXTURE_DIR, 'v1.0-mid-game.json'), 'utf8'));
  const save = { ...JSON.parse(fixture.storage[SAVE_KEY]), ...choices };
  return { ...fixture.storage, [SAVE_KEY]: JSON.stringify(save) };
}

test('town projects, a district plan and discoveries survive leaving and coming back', async () => {
  const storage = await saveWithChoices({ attractions: [1, 3], districtPlan: 'harbor', discoveries: [0, 4] });
  const seeded = readProgress(storage);
  const { page, context, problems } = await openAsPlayer(browser, server.url, { storage });
  try {
    await page.waitForTimeout(600);
    const loaded = await progress(page);
    assert.deepEqual(findLosses(seeded, loaded), [], 'choices were lost on loading');

    await dismissPopups(page);
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(600);
    const revisited = await progress(page);
    assert.deepEqual(findLosses(loaded, revisited), [], 'choices were lost on the second visit');
    assert.deepEqual(problems.errors, [], 'the page logged errors with town choices in the save');
  } finally {
    await context.close();
  }
});

test('a chosen district plan cannot be swapped for the other one', async () => {
  const storage = await saveWithChoices({ districtPlan: 'harbor' });
  const { page, context } = await openAsPlayer(browser, server.url, { storage });
  try {
    await page.waitForTimeout(600);
    await dismissPopups(page);
    const start = await progress(page);
    // Press the other plan's button the hard way, even if the game has hidden or disabled it.
    await page.evaluate(() => document.getElementById('plan-street')?.click());
    await page.waitForTimeout(300);
    const later = await progress(page);
    assert.equal(later.districtPlan, 'harbor', 'the district plan was swapped after it had been chosen');
    assert.ok(later.cash >= start.cash, 'the player was charged for a district plan they could not take');
  } finally {
    await context.close();
  }
});
