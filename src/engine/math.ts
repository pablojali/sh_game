/** Small numeric helpers shared by the engine. */

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function clampPercent(value: number): number {
  return clamp(value, 0, 100);
}

/** Rounds to a fixed number of decimals to keep saved state compact and stable. */
export function round(value: number, decimals = 4): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}
