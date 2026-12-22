// Do saves made by earlier builds still load in THIS build, with nothing lost?
//
// Every file in tests/fixtures/saves/ is a real save written by a released
// build. Each test puts one in the browser exactly as that build left it,
// opens the current game, and checks the player still has everything.
//
// If one of these fails, players would lose progress when this build goes
// live. Fix the game (add a migration), not the fixture.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readdir, readFile } from 'node:fs/promises';
import {
  ROOT, startServer, launchBrowser, openAsPlayer, readStorage, leavePage, dismissPopups,
} from './support/harness.mjs';
import { readProgress, findLosses } from './support/save-format.mjs';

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

test('there is at least one saved game to test against', () => {
  assert.ok(fixtureFiles.length > 0, `no fixtures found in ${FIXTURE_DIR}`);
});

for (const file of fixtureFiles) {
  test(`keeps a player's progress from an older save: ${file}`, async () => {
    const fixture = JSON.parse(await readFile(path.join(FIXTURE_DIR, file), 'utf8'));
    const { page, context, problems } = await openAsPlayer(browser, server.url, { storage: fixture.storage });
    try {
      // Let the game load the old save, then save in its own current format.
      await page.waitForTimeout(600);
      await leavePage(page);
      const loaded = readProgress(await readStorage(page));
      assert.deepEqual(
        findLosses(fixture.progress, loaded),
        [],
        `this build loses progress from a save made with ${fixture.madeWith.version}`,
      );

      // The game should still be playable on top of the old save.
      // Up to v1.1.3 "playable" meant tapping a guest. Since v1.1.4 nobody taps
      // guests: visitors arrive on their own at what the player has invested in,
      // and every fixture here was saved by a player who had already invested.
      await dismissPopups(page);
      let played = loaded;
      for (let attempt = 0; attempt < 60 && played.served <= loaded.served; attempt++) {
        await page.waitForTimeout(500);
        await leavePage(page);
        played = readProgress(await readStorage(page));
      }
      assert.ok(played.served > loaded.served, 'no visitor arrived within 30 seconds of loading the old save');

      // And the progress must survive the next visit too.
      await page.reload({ waitUntil: 'load' });
      await page.waitForTimeout(600);
      await leavePage(page);
      const revisited = readProgress(await readStorage(page));
      assert.deepEqual(findLosses(played, revisited), [], 'progress was lost on the second visit');

      assert.deepEqual(problems.errors, [], 'the page logged errors while loading the old save');
    } finally {
      await context.close();
    }
  });
}
