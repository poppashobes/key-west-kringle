// The one place in the tests that knows how the CURRENT game build stores a save.
//
// If you change how the game saves (new key, renamed fields, more rentals):
//   1. Add a migration in the game so saves written by older builds still load.
//   2. Update SAVE_KEY / readProgress below to read the new format.
//   3. Add a new fixture in tests/fixtures/saves/ made with the new build.
//   4. Never delete or edit the old fixtures. They are real players' saves.

export const SAVE_KEY = 'keyWestKringleSave-v1';

/**
 * Turn the browser's localStorage contents into a plain description of what the
 * player has. Returns null when there is no save.
 * @param {Record<string, string>} storage
 */
export function readProgress(storage) {
  const raw = storage[SAVE_KEY];
  if (!raw) return null;
  const v = JSON.parse(raw);
  return {
    cash: v.cash,
    xp: v.xp,
    served: v.served,
    upgrades: v.upgrades,
    quest: v.quest,
    levels: v.levels,
    managers: v.managers,
    perks: v.perks ?? [],
    // Added in v1.1.6. Saves from earlier builds do not have these; nothing chosen is the default.
    attractions: Array.isArray(v.attractions) ? v.attractions : [],
    districtPlan: v.districtPlan ?? null,
    discoveries: Array.isArray(v.discoveries) ? v.discoveries : [],
  };
}

/**
 * List everything the player would have lost between two progress snapshots.
 * An empty list means nothing was lost. Earning more is always fine.
 */
export function findLosses(before, after) {
  const losses = [];
  if (!after) return ['the save is gone'];

  for (const field of ['cash', 'xp', 'served', 'upgrades', 'quest']) {
    const was = before[field];
    const now = after[field];
    if (!Number.isFinite(now) || now + 1e-6 < was) {
      losses.push(`${field} went from ${was} to ${now}`);
    }
  }

  before.levels.forEach((was, i) => {
    const now = after.levels?.[i];
    if (!Number.isFinite(now) || now < was) {
      losses.push(`rental ${i + 1} level went from ${was} to ${now}`);
    }
  });

  before.managers.forEach((was, i) => {
    if (was && !after.managers?.[i]) losses.push(`manager ${i + 1} was un-hired`);
  });

  for (const perk of before.perks) {
    if (!after.perks?.includes(perk)) losses.push(`perk "${perk}" was removed`);
  }

  for (const id of before.attractions ?? []) {
    if (!after.attractions?.includes(id)) losses.push(`town project ${id} was removed`);
  }

  if (before.districtPlan && after.districtPlan !== before.districtPlan) {
    losses.push(`district plan went from "${before.districtPlan}" to "${after.districtPlan}"`);
  }

  for (const id of before.discoveries ?? []) {
    if (!after.discoveries?.includes(id)) losses.push(`discovery ${id} was forgotten`);
  }

  return losses;
}
