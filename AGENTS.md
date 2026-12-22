# Ground rules for changing Key West Kringle

For anyone working in this repository, human or AI.

## Who does what

- **Game design, code, art, balance:** Codex, with Alec. Read the local `docs/REVIEW.md` from Claude before editing when available. Keep private studio records out of this public repository.
- **Deployment and infrastructure:** Claude, with Alec. That covers `.github/`, `firebase.json`, `.firebaserc`, `infra/` and `tests/support/harness.mjs`. Ask Alec before changing those.
- **Publishing to players:** Alec, by merging a pull request into `main`.

## Where things are

- The game is one file: `public/index.html`. There is no build step. Anything in `public/` is served as-is.
- Live: https://key-west-kringle.web.app (branch `main`)
- Preview: https://key-west-kringle-preview.web.app (branch `preview`)

## How to ship a change

1. Work locally from `preview`. Pass the phone checks below and run `npm test`. Push the tested commit to `preview` only. Use the existing GitHub Actions workflow for Hosting. Never deploy from the PC.
2. Wait for the **Test and deploy** workflow to go green. It publishes to the preview site.
3. Verify the preview commit at `/version.json` and compare the served HTML hash with the Git blob. Give Alec the preview URL, changes and iPhone checklist.
4. Alec tests the exact build on a physical iPhone. Only Alec approves that revision for production and merges a release pull request.

Do not push to `main`. It is locked, and it only accepts pull requests with passing tests. Do not force-push or delete `preview`.

## Do not break player saves

Players' progress lives in their browser's `localStorage` on the live site, under the key `keyWestKringleSave-v1`. An update must never make an existing player start over.

- Keep reading the existing key. Adding fields is safe, because the loader fills in defaults for missing ones.
- The loader currently rejects any save whose `levels` array is not exactly 5 long. If you add a sixth rental, or change the shape of anything already saved, **migrate** old saves when loading them (for example, pad the arrays). Do not tighten the check so old saves are thrown away.
- If you ever move to a new key, read the old key first and carry the progress over.
- Never ship anything that clears storage outside the player's own "reset" button.
- Do not move the game to a different web address. Storage is per address.

When you change the save format on purpose:

1. Add the migration to the game.
2. Update `SAVE_KEY` and `readProgress` in `tests/support/save-format.mjs` so the tests can read the new format.
3. Add a fixture in `tests/fixtures/saves/` captured from the new build.
4. Leave the old fixtures alone. They stand in for real players, and they must keep passing.

## Tests

Run `npm test` before pushing (`npm ci` and `npx playwright install chromium` once first). GitHub runs the same tests and will not deploy if they fail. They check that:

- the game starts on a phone-sized screen with no errors, fits the screen and draws the island;
- Poppy guides the player to an investment in the world. The price is charged once, visitors pay automatically, and a reload keeps progress.
- Tapping or waiting before investing pays nothing. Income never compounds on its own. Time away pays nothing and takes nothing.
- Prior saves keep progress, town projects, discoveries and the chosen district. Old saves gain no unearned choices.
- The preview reset requires confirmation. Cancelling preserves progress. All game assets load locally.

Keep `#serve` hidden. Tests use `#guideAction`, `#worldBuy`, `#rate[data-income]`, the dismissible `#modal` and `pagehide`. Both views share one save. Never change a real fixture to get a pass.

## Mobile preview checks

- Test 320×568, 390×664 and 664×390 CSS pixels. Check 44 px touch targets, 11 px minimum text, contrast of at least 4.5 to 1, no overlap or side scroll, and drag versus tap. Include the preview-only reset shortcut.
- At 390×664 with DPR 3 and 4× CPU slowdown, compare with a known good build. First picture must arrive within one second. Close-up drags and celebrations in both views must reach 55 fps with no frame above 50 ms. An unhealthy control invalidates timing. Record outstanding checks and obtain an explicit preview exception if a gate remains open.
- Check a single visible town canvas, full resolution at rest, at most 1.5× stretch during motion, reduced motion, muted audio and gestures during celebrations. Check the trolley against the road in both directions, including visual angle within 5 degrees and building occlusion.
- Keep the game HTML within 2,000,000 bytes. Preserve its share metadata, painted art direction, direct camera gestures and in-world vendor choices. Show Alec any new character art before preview. Distinguish emulation from physical play.

## Things that need Alec's OK first

- Loading anything from another website (fonts, scripts, analytics, ads). The game is self-contained on purpose. If approved, add the origin to `ALLOWED_EXTERNAL_ORIGINS` in `tests/boot.test.mjs`.
- Accounts, sign-in, a backend, or collecting any player data.
- Anything that costs money. The project is on Firebase's free plan with no billing account.

## Credentials

There are none in this repository and none are needed. Deploys sign in to Google without keys. Never commit keys, tokens or service-account files, and never paste them into issues, pull requests or workflow logs.
