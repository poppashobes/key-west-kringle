# Ground rules for changing Key West Kringle

For anyone working in this repository, human or AI.

## Who does what

- **Game design, code, art, balance:** ChatGPT, with Alec.
- **Deployment and infrastructure:** Claude, with Alec. That covers `.github/`, `firebase.json`, `.firebaserc`, `infra/` and `tests/support/harness.mjs`. Ask Alec before changing those.
- **Publishing to players:** Alec, by merging a pull request into `main`.

## Where things are

- The game is one file: `public/index.html`. There is no build step. Anything in `public/` is served as-is.
- Live: https://key-west-kringle.web.app (branch `main`)
- Preview: https://key-west-kringle-preview.web.app (branch `preview`)

## How to ship a change

1. Commit to the `preview` branch, directly or through a pull request into `preview`.
2. Wait for the **Test and deploy** workflow to go green. It publishes to the preview site.
3. Tell Alec what changed and what to try on the preview site.
4. Alec opens and merges a pull request from `preview` into `main`. That publishes to players.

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
- tapping earns money, and a reload keeps it;
- saves from every released build still load with nothing lost;
- nothing is loaded from other websites.

The tests rely on a few hooks in the page. Keep them, or update the tests in the same change:

- `#serve`: the main tap button.
- `#modal`: the pop-up container, closed with the Escape key.
- The game saves when the page is hidden (`pagehide`).

## Things that need Alec's OK first

- Loading anything from another website (fonts, scripts, analytics, ads). The game is self-contained on purpose. If approved, add the origin to `ALLOWED_EXTERNAL_ORIGINS` in `tests/boot.test.mjs`.
- Accounts, sign-in, a backend, or collecting any player data.
- Anything that costs money. The project is on Firebase's free plan with no billing account.

## Credentials

There are none in this repository and none are needed. Deploys sign in to Google without keys. Never commit keys, tokens or service-account files, and never paste them into issues, pull requests or workflow logs.
