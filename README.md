# Key West Kringle

[![Test and deploy](https://github.com/poppashobes/key-west-kringle/actions/workflows/deploy.yml/badge.svg)](https://github.com/poppashobes/key-west-kringle/actions/workflows/deploy.yml)

A cozy Christmas idle rental tycoon for phones. One HTML file, no accounts, no backend. Progress saves in each player's own browser.

| | |
|---|---|
| **Play (live)** | https://key-west-kringle.web.app |
| **Preview (testing)** | https://key-west-kringle-preview.web.app |
| **Game code** | [`public/index.html`](public/index.html) |

## How an update ships

1. **Change the game on the `preview` branch.** The game is `public/index.html`. Extra images or sounds go in `public/` next to it.
2. **GitHub tests it, then publishes it to the preview site**, usually within a few minutes.
3. **Play the preview on a phone.** Preview saves are separate from real players' saves, so testing can't disturb anyone.
4. **Open a pull request from `preview` into `main` and merge it.** The tests run again and the update goes to the live site.

Nothing reaches the live site any other way. `main` only accepts pull requests whose tests pass.

To undo a release, press **Revert** on the merged pull request and merge the revert. Firebase also keeps a release history with a rollback button (Firebase console, Hosting).

Every deploy writes `/version.json` to the site, so you can always see which commit a site is serving.

## Player save data

Saves live in the browser's storage for `key-west-kringle.web.app`, under the key `keyWestKringleSave-v1`. They survive updates as long as two things stay true:

- **The live address never changes.** A different address is a different storage box, and every player would start over.
- **New builds can read old saves.** If the save format changes, the game must migrate old saves on load instead of discarding them.

The second rule is enforced by a test. `tests/fixtures/saves/` holds saves written by released builds. Before any deploy, each one is loaded into the new build, and the deploy is blocked if the player would lose cash, levels, rentals, managers, perks or quest progress. See [AGENTS.md](AGENTS.md) for what to do when changing the save format.

## Run it yourself

```bash
npm start        # play at http://localhost:3000
npm ci           # once, to install the test tools
npx playwright install chromium
npm test         # the same tests GitHub runs
```

## What's in here

```
public/index.html          the whole game
tests/                     phone tests and saved-game tests
tests/fixtures/saves/      real saves from released builds (never edit or delete)
.github/workflows/         test and deploy automation
firebase.json, .firebaserc hosting config for the live and preview sites
infra/                     the one-time setup scripts that were run, kept as a record
AGENTS.md                  ground rules for anyone, human or AI, changing the game
```

## Hosting and credentials

- Firebase project `key-west-kringle`, free Spark plan, two Hosting sites: `key-west-kringle` (live) and `key-west-kringle-preview`.
- GitHub signs in to Google with workload identity federation. Google only accepts deploys from this repository's `main` and `preview` branches, as a service account that can publish Hosting and nothing else.
- There are no keys, tokens or secrets in this repository or its settings, and none are needed. Please keep it that way.
