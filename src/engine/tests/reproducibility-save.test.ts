import { describe, expect, it } from 'vitest';
import { advance, createGame, replay, setDecisions } from '../SimulationEngine.ts';
import { deserializeGame, SaveError, serializeGame } from '../SaveSerializer.ts';
import { defaultContent, FULL_KIT, newGame, run } from './helpers.ts';

const content = defaultContent;

function playScript(seed: number) {
  let s = createGame({ seed, purchased: FULL_KIT }, content);
  s = setDecisions(s, { foodRation: 0.75, waterRationL: 2 }, content);
  s = run(s, 24 * 20, content);
  s = setDecisions(s, { maintenanceTarget: 'waterFiltration', heating: 'low' }, content);
  s = run(s, 24 * 15 + 7, content);
  s = setDecisions(s, { activity: 'moderate', sleep: 'high' }, content);
  return run(s, 24 * 25, content);
}

describe('Seed reproducibility', () => {
  it('same seed, configuration and decisions give identical results', () => {
    expect(playScript(2024)).toEqual(playScript(2024));
  });

  it('different seeds give different games', () => {
    const a = playScript(1);
    const b = playScript(2);
    expect(a.events.map((e) => e.eventId)).not.toEqual(b.events.map((e) => e.eventId));
  });

  it('stores the seed in the state', () => {
    expect(createGame({ seed: 777, purchased: [] }, content).seed).toBe(777);
  });

  it('weather does not depend on player decisions', () => {
    const a = run(newGame(FULL_KIT, { heating: 'off' }, content, 9), 24 * 10, content);
    const b = run(
      newGame(FULL_KIT, { heating: 'high', activity: 'intense' }, content, 9),
      24 * 10,
      content,
    );
    expect(a.weather).toEqual(b.weather);
  });

  it('replays a game from its seed and decision history', () => {
    const original = playScript(31);
    const replayed = replay(
      { seed: original.seed, purchased: original.setup.purchased },
      original.decisionHistory,
      original.tick,
      content,
    );
    expect(replayed).toEqual(original);
  });

  it('chunked and single-step advancement give the same result', () => {
    const base = newGame(FULL_KIT, {}, content, 5);
    const once = advance(base, 24 * 10, content).state;
    let stepped = base;
    for (let i = 0; i < 24 * 10; i++) stepped = advance(stepped, 1, content).state;
    expect(stepped).toEqual(once);
  });

  it('does not mutate the input state', () => {
    const base = newGame(FULL_KIT, {}, content, 5);
    const snapshot = structuredClone(base);
    run(base, 48, content);
    expect(base).toEqual(snapshot);
  });
});

describe('Save and restore', () => {
  it('round-trips the full state', () => {
    const s = playScript(8);
    const file = deserializeGame(serializeGame(s, '2026-01-01T00:00:00.000Z'));
    expect(file.state).toEqual(s);
    expect(file.state.seed).toBe(s.seed);
    expect(file.state.decisionHistory).toEqual(s.decisionHistory);
    expect(file.state.events).toEqual(s.events);
  });

  it('a restored game continues exactly like the uninterrupted one', () => {
    const s = playScript(12);
    const restored = deserializeGame(serializeGame(s, 'now')).state;
    expect(run(restored, 24 * 30, content)).toEqual(run(s, 24 * 30, content));
  });

  it('rejects corrupt or foreign save data', () => {
    expect(() => deserializeGame('not json')).toThrow(SaveError);
    expect(() => deserializeGame('{"format":"other"}')).toThrow(SaveError);
    const s = newGame(FULL_KIT, {}, content);
    const wrongVersion = JSON.parse(serializeGame(s, 'now'));
    wrongVersion.schemaVersion = 999;
    expect(() => deserializeGame(JSON.stringify(wrongVersion))).toThrow(SaveError);
    const missing = JSON.parse(serializeGame(s, 'now'));
    delete missing.state.resources;
    expect(() => deserializeGame(JSON.stringify(missing))).toThrow(/resources/);
  });
});
