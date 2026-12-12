/** Plain JSON values and immutable path helpers for the Studio editors. */

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonPath = readonly (string | number)[];

export function getIn(value: Json, path: JsonPath): Json | undefined {
  let v: Json | undefined = value;
  for (const key of path) {
    if (v === null || typeof v !== 'object') return undefined;
    v = Array.isArray(v) ? v[key as number] : v[key as string];
  }
  return v;
}

export function setIn(value: Json, path: JsonPath, next: Json): Json {
  const [key, ...rest] = path;
  if (key === undefined) return next;
  if (Array.isArray(value)) {
    const copy = value.slice();
    copy[key as number] = setIn(value[key as number] ?? null, rest, next);
    return copy;
  }
  if (value !== null && typeof value === 'object') {
    return { ...value, [key]: setIn(value[key as string] ?? null, rest, next) };
  }
  return value;
}

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** "rewardedUnitId" → "Rewarded unit id". */
export function humanize(key: string | number): string {
  if (typeof key === 'number') return `#${String(key + 1)}`;
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A short title for an array item: its title, name, id or opening text. */
export function itemLabel(item: Json, index: number): string {
  if (typeof item === 'string') return item;
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    for (const k of ['title', 'name', 'id', 'label', 'text', 'message', 'scene']) {
      const v = item[k];
      if (typeof v === 'string' && v.trim()) return v;
    }
  }
  return `Item ${String(index + 1)}`;
}

/** Every string inside a value, with its path. */
export function stringLeaves(value: Json, path: JsonPath = []): { path: JsonPath; text: string }[] {
  if (typeof value === 'string') return [{ path, text: value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => stringLeaves(v, [...path, i]));
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => stringLeaves(v, [...path, k]));
  return [];
}

/** A new array item shaped like the last one: strings emptied, ids made unique. */
export function blankLike(item: Json | undefined): Json {
  if (item === undefined) return '';
  if (typeof item === 'string') return '';
  if (Array.isArray(item)) return [];
  if (item && typeof item === 'object') {
    const copy = structuredClone(item);
    if (typeof copy.id === 'string') copy.id = `${copy.id}-new`;
    return copy;
  }
  return item;
}
