/**
 * Content edited in the Studio and applied in this browser. Each entry replaces one data file
 * wholesale; the game reads them when it loads, so a change shows up on the next page load.
 * Saving to the project (dev server only) writes the JSON file itself and drops the override.
 */

const KEY = 'shelter.studio.overrides.v1';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readOverrides(): Record<string, unknown> {
  const raw = storage()?.getItem(KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Sets (or, with `undefined`, clears) the override of one data file. */
export function writeOverride(id: string, value: unknown): void {
  const s = storage();
  if (!s) return;
  const all = Object.fromEntries(Object.entries(readOverrides()).filter(([k]) => k !== id));
  if (value !== undefined) all[id] = value;
  if (Object.keys(all).length === 0) s.removeItem(KEY);
  else s.setItem(KEY, JSON.stringify(all));
}
