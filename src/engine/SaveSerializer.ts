import type { SimulationState } from '../types/simulation.types.ts';
import { SAVE_SCHEMA_VERSION } from './SimulationEngine.ts';

/**
 * Save format. The whole simulation state is plain JSON (seed, RNG position, decisions and
 * event history included), so restoring it resumes the exact same game.
 */

export const SAVE_FORMAT = 'shelter-save';

export interface SaveFile {
  format: typeof SAVE_FORMAT;
  schemaVersion: number;
  /** ISO timestamp supplied by the caller (the engine never reads the clock). */
  savedAt: string;
  state: SimulationState;
}

export class SaveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SaveError';
  }
}

export function serializeGame(state: SimulationState, savedAt: string): string {
  const file: SaveFile = {
    format: SAVE_FORMAT,
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt,
    state,
  };
  return JSON.stringify(file);
}

const REQUIRED_KEYS: (keyof SimulationState)[] = [
  'seed',
  'rngState',
  'tick',
  'status',
  'setup',
  'human',
  'shelter',
  'resources',
  'decisions',
  'decisionHistory',
  'weather',
  'events',
];

export function deserializeGame(json: string): SaveFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new SaveError('The save file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object') throw new SaveError('The save file is empty.');
  const file = parsed as Partial<SaveFile>;
  if (file.format !== SAVE_FORMAT) throw new SaveError('This is not a SHELTER save file.');
  if (file.schemaVersion !== SAVE_SCHEMA_VERSION) {
    throw new SaveError(
      `Save version ${String(file.schemaVersion)} is not supported by this version of the game.`,
    );
  }
  const state = file.state;
  if (!state || typeof state !== 'object') throw new SaveError('The save file has no game state.');
  for (const key of REQUIRED_KEYS) {
    if (!(key in state)) throw new SaveError(`The save file is missing "${key}".`);
  }
  if (!Number.isInteger(state.tick) || state.tick < 0)
    throw new SaveError('The save file has an invalid time.');
  return file as SaveFile;
}
