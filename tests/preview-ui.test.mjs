import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { devices } from 'playwright';
import { launchBrowser, PUBLIC_DIR, readStorage } from './support/harness.mjs';
import { readProgress, findLosses } from './support/save-format.mjs';

// The reset shortcut is hostname-specific. Intercept every request so the
// browser sees the exact local build without ever contacting either site.
test('preview save panel fits beside Poppy and a fresh playtest requires confirmation', async () => {
  const browser = await launchBrowser();
  const preview = 'https://key-west-kringle-preview.web.app/';
  const errors = [];
  try {
    for (const [width, height] of [[320, 568], [390, 664], [664, 390]]) {
      const context = await browser.newContext({
        ...devices['iPhone 14'], viewport: { width, height }, reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      try {
        await context.route('**/*', route => {
          const url = route.request().url();
          if (url === preview || url === preview + '?fresh=1') {
            return route.fulfill({ path: path.join(PUBLIC_DIR, 'index.html'), contentType: 'text/html; charset=utf-8' });
          }
          errors.push('unexpected request ' + url);
          return route.abort();
        });
        const page = await context.newPage();
        page.on('pageerror', err => errors.push(err.message));
        await page.goto(preview);
        await page.locator('#guideAction').tap();
        await page.locator('#freshRun').waitFor({ state: 'visible' });
        const metrics = await page.evaluate(() => {
          const button = document.querySelector('#freshRun');
          const legend = document.querySelector('.maplegend').getBoundingClientRect();
          const guide = document.querySelector('.objective').getBoundingClientRect();
          const rect = button.getBoundingClientRect();
          return {
            gap: legend.left - guide.right, w: rect.width, h: rect.height,
            font: parseFloat(getComputedStyle(button).fontSize),
            fits: legend.bottom <= innerHeight && legend.right <= innerWidth &&
              button.scrollWidth <= button.clientWidth && document.documentElement.scrollWidth <= innerWidth,
          };
        });
        assert.ok(metrics.font >= 11 && metrics.gap > 0 && metrics.w >= 44 && metrics.h >= 44 && metrics.fits,
          width + 'px preview ' + JSON.stringify(metrics));

        await page.locator('#worldBuy').tap();
        const invested = readProgress(await readStorage(page));
        assert.equal(invested.upgrades, 1);
        await page.locator('#freshRun').tap();
        await page.locator('#cancel').tap();
        await page.reload();
        assert.deepEqual(findLosses(invested, readProgress(await readStorage(page))), []);
        await page.goto(preview + '?fresh=1');
        assert.equal(page.url(), preview);
        assert.deepEqual(findLosses(invested, readProgress(await readStorage(page))), []);
        await page.locator('#confirm').tap();
        await page.reload();
        assert.equal(await page.locator('#modal').isVisible(), false);
        const reset = readProgress(await readStorage(page));
        assert.equal(reset.cash, 75);
        assert.equal(reset.upgrades, 0);
        assert.deepEqual(reset.levels, [1, 0, 0, 0, 0]);
      } finally {
        await context.close();
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
