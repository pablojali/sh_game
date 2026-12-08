import { describe, expect, it } from 'vitest';
import { medicalBlocker } from '../HumanEngine.ts';
import { takeMedicalUnit } from '../SimulationEngine.ts';
import { newGame, quietContent, run } from './helpers.ts';

const content = quietContent();

describe('Medical units used by hand', () => {
  it('is refused when there is nothing to treat', () => {
    const s0 = newGame(['medicalSupplies'], {}, content);
    const s = { ...s0, human: { ...s0.human, health: 100, injury: 0, illness: null } };
    expect(medicalBlocker(s, content)).toMatch(/good health/);
    expect(takeMedicalUnit(s, content)).toBe(s);
  });

  it('treats wounds and illness and restores a little health', () => {
    let s = run(newGame(['medicalSupplies'], {}, content), 2, content);
    s = structuredClone(s);
    s.human.health = 60;
    s.human.injury = 20;
    s.human.injuryTreated = false;
    const units = s.resources.medicalUnits;
    const t = takeMedicalUnit(s, content);
    expect(t.resources.medicalUnits).toBe(units - 1);
    expect(t.human.injuryTreated).toBe(true);
    expect(t.human.health).toBe(60 + content.config.human.medical.manualHealthGain);
    expect(t.events.at(-1)).toMatchObject({ eventId: 'manual-care', origin: 'player' });
  });

  it('needs a unit and is recorded for replays', () => {
    let s = newGame([], {}, content);
    s = { ...s, resources: { ...s.resources, medicalUnits: 0 } };
    s.human = { ...s.human, health: 50 };
    expect(medicalBlocker(s, content)).toMatch(/No medical units/);

    let g = run(newGame(['medicalSupplies'], {}, content), 5, content);
    g = { ...g, human: { ...g.human, health: 70 } };
    g = takeMedicalUnit(g, content);
    expect(g.decisionHistory.at(-1)?.useMedical).toBe(1);
  });
});
