import { describe, expect, it } from 'vitest';
import { serializeGame } from '@/engine';
import { newGame } from '@/engine/tests/helpers';
import type { SimulationState } from '@/types/simulation.types';
import { profileOf, profileOfSave } from './profile';

describe('Game profile for the play statistics', () => {
  it('reads the survivor, the equipment and the trips from a game', () => {
    const base = newGame(['solarPanels', 'waterMedium']);
    const state: SimulationState = {
      ...base,
      character: { gender: 'female' },
      trips: { ...base.trips, count: 3, signals: 2 },
      decisionHistory: [
        ...base.decisionHistory,
        { tick: 10, decisions: base.decisions, goOutside: { hours: 2, objective: 'signals' } },
        { tick: 40, decisions: base.decisions, goOutside: true, useMedical: 1 },
      ],
    };
    const p = profileOf(state);
    expect(p).toMatchObject({
      gender: 'female',
      purchased: ['solarPanels', 'waterMedium'],
      trips: 3,
      voluntaryTrips: 2,
      objectives: { signals: 1, supplies: 1 },
      hours: { '2': 1, '6': 1 },
      signals: 2,
      medicalUses: 1,
      cause: null,
    });
    expect(JSON.stringify(p).length).toBeLessThan(4000);
    expect(profileOfSave(serializeGame(state, '2026-12-11T00:00:00Z'))?.gender).toBe('female');
    expect(profileOfSave('not a save')).toBeNull();
  });
});
