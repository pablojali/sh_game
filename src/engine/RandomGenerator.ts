/**
 * Seeded pseudo-random number generation.
 *
 * - `RandomGenerator` is a sequential stream (mulberry32). Its 32-bit state is stored in the
 *   simulation state, so a saved game resumes the exact same sequence.
 * - `hashRandom` derives independent values from (seed, labels…) without consuming the stream.
 *   It is used for things that must not depend on player decisions, such as daily weather.
 *
 * Never use Math.random() inside the engine.
 */

const UINT32 = 4294967296;

export class RandomGenerator {
  #state: number;

  constructor(state: number) {
    this.#state = state >>> 0;
  }

  /** Current internal state; store it to resume the sequence later. */
  get state(): number {
    return this.#state;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    this.#state = (this.#state + 0x6d2b79f5) >>> 0;
    let t = this.#state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / UINT32;
  }

  /** Uniform float in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Uniform integer in [min, max] (inclusive). */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** True with the given probability (always draws exactly one number). */
  chance(probability: number): boolean {
    return this.next() < probability;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Cannot pick from an empty list');
    return items[Math.floor(this.next() * items.length)] as T;
  }
}

/** 32-bit FNV-1a style hash of the seed and labels. */
export function hashSeed(seed: number, ...labels: (string | number)[]): number {
  let h = (0x811c9dc5 ^ (seed >>> 0)) >>> 0;
  const text = labels.join('|');
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Final avalanche so close inputs give unrelated outputs.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Deterministic uniform float in [0, 1) derived from the seed and labels. */
export function hashRandom(seed: number, ...labels: (string | number)[]): number {
  return new RandomGenerator(hashSeed(seed, ...labels)).next();
}

/** Initial state of the event stream for a given game seed. */
export function initialStreamState(seed: number): number {
  return hashSeed(seed, 'events');
}

/** Normalises any number into a valid 32-bit seed. */
export function normalizeSeed(seed: number): number {
  return (Math.abs(Math.trunc(seed)) % UINT32) >>> 0;
}
