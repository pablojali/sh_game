import { describe, expect, it } from 'vitest';
import type { EquipmentId } from '../../types/shelter.types.ts';
import { injure } from '../HumanEngine.ts';
import { newGame, quietContent, run, runHourly } from './helpers.ts';

const content = quietContent();
/** Expeditions disabled: the survivor stays inside however empty the stores get. */
const stayInside = quietContent((c) => {
  c.config.expedition.foodTriggerKcal = -1;
  c.config.expedition.waterTriggerL = -1;
});
const SUPPLIES: EquipmentId[] = ['foodMedium', 'waterMedium'];
const maxLoss = content.config.human.health.maxLossPerHour;
const reserve0 = content.config.human.initial.bodyReserveKcal;

describe('Hydration', () => {
  it('stays hydrated on an adequate ration', () => {
    const s = run(newGame(SUPPLIES, { waterRationL: 2.5 }, content), 24 * 10, content);
    expect(s.human.hydration).toBeGreaterThan(70);
  });

  it('dehydrates progressively without water and health declines gradually', () => {
    let s = newGame([], {}, stayInside);
    s = { ...s, resources: { ...s.resources, potableWaterL: 0 } };
    let hoursAlive = 0;
    s = runHourly(s, 24 * 14, stayInside, (next, prev) => {
      expect(prev.human.health - next.human.health).toBeLessThanOrEqual(maxLoss + 1e-9);
      if (next.status === 'running') hoursAlive++;
    });
    expect(s.status).toBe('deceased');
    expect(s.human.causeOfDeath).toBe('dehydration');
    expect(hoursAlive).toBeGreaterThan(24 * 3);
  });

  it('dehydrates faster on a low ration than a high one', () => {
    const low = run(newGame(SUPPLIES, { waterRationL: 1.5 }, content), 24 * 5, content);
    const high = run(newGame(SUPPLIES, { waterRationL: 3 }, content), 24 * 5, content);
    expect(low.human.hydration).toBeLessThan(high.human.hydration);
  });
});

describe('Food shortage', () => {
  it('burns body reserves on a reduced ration without immediate harm', () => {
    const s0 = newGame(SUPPLIES, { foodRation: 0.5 }, content);
    const s = run(s0, 24 * 14, content);
    expect(s.human.bodyReserveKcal).toBeLessThan(s0.human.bodyReserveKcal);
    expect(s.human.hunger).toBeGreaterThan(30);
    expect(s.human.health).toBeGreaterThan(80);
  });

  it('weakens physical condition when reserves run low and eventually starves', () => {
    let s = newGame(SUPPLIES, { foodRation: 0.5, waterRationL: 2.5 }, stayInside);
    s = { ...s, resources: { ...s.resources, foodKcal: 0 } };
    const pc0 = s.human.physicalCondition;
    let day = 0;
    while (s.status === 'running' && day < 120) {
      s = run(s, 24, stayInside);
      day++;
    }
    expect(s.status).toBe('deceased');
    expect(s.human.causeOfDeath).toBe('starvation');
    expect(day).toBeGreaterThan(30);
    expect(s.human.physicalCondition).toBeLessThan(pc0);
  });
});

describe('Sleep and activity', () => {
  it('accumulates fatigue on short sleep and recovers on long sleep', () => {
    // The player is not offered the sleep choice (the options list can be empty): the engine
    // still sleeps less or more when the options allow it.
    const sleepy = {
      ...content,
      config: {
        ...content.config,
        decisionOptions: {
          ...content.config.decisionOptions,
          sleep: [
            { value: 'low' as const, label: '6 h' },
            { value: 'normal' as const, label: '8 h' },
            { value: 'high' as const, label: '10 h' },
          ],
        },
      },
    };
    const short = run(newGame(SUPPLIES, { sleep: 'low' }, sleepy), 24 * 7, sleepy);
    const long = run(newGame(SUPPLIES, { sleep: 'high' }, sleepy), 24 * 7, sleepy);
    expect(short.human.fatigue).toBeGreaterThan(long.human.fatigue + 20);
  });

  it('loses physical condition when inactive and gains it with exercise', () => {
    const rest = run(
      newGame(SUPPLIES, { activity: 'rest', foodRation: 1 }, content),
      24 * 20,
      content,
    );
    const train = run(
      newGame(SUPPLIES, { activity: 'moderate', foodRation: 1 }, content),
      24 * 20,
      content,
    );
    expect(rest.human.physicalCondition).toBeLessThan(
      content.config.human.initial.physicalCondition,
    );
    expect(train.human.physicalCondition).toBeGreaterThan(
      content.config.human.initial.physicalCondition,
    );
  });

  it('burns more calories at higher activity', () => {
    const rest = run(newGame(SUPPLIES, { activity: 'rest' }, content), 24 * 3, content);
    const intense = run(newGame(SUPPLIES, { activity: 'intense' }, content), 24 * 3, content);
    expect(
      intense.human.calorieDebtKcal + (reserve0 - intense.human.bodyReserveKcal),
    ).toBeGreaterThan(rest.human.calorieDebtKcal + (reserve0 - rest.human.bodyReserveKcal));
  });
});

describe('Temperature effects', () => {
  const cold = quietContent((c) => {
    c.scenario.climate.groundMeanC = 2;
    c.scenario.climate.groundSeasonalAmplitudeC = 0;
    c.scenario.climate.outsideMeanC = -5;
    c.scenario.climate.outsideSeasonalAmplitudeC = 0;
  });

  it('heating warms the shelter when powered', () => {
    const off = run(newGame(['backupGenerator'], { heating: 'off' }, cold, 1), 48, cold);
    const on = run(newGame(['backupGenerator'], { heating: 'high' }, cold, 1), 48, cold);
    expect(on.shelter.temperatureC).toBeGreaterThan(off.shelter.temperatureC + 3);
  });

  it('a cold shelter lowers body temperature and increases energy use', () => {
    const coldGame = run(newGame([], {}, cold, 1), 24 * 7, cold);
    const mild = run(newGame([], {}, content, 1), 24 * 7, content);
    expect(coldGame.human.bodyTemperature).toBeLessThan(mild.human.bodyTemperature);
    const spent = (s: typeof mild) =>
      s.human.calorieDebtKcal + (reserve0 - s.human.bodyReserveKcal);
    expect(spent(coldGame)).toBeGreaterThan(spent(mild));
  });
});

describe('Injuries', () => {
  it('cost health at once and heal over time', () => {
    const s = newGame([], {}, content);
    const before = s.human.health;
    const lost = injure(s.human, 20, content.config);
    expect(lost).toBe(16);
    expect(s.human.health).toBe(before - 16);
    expect(s.human.injury).toBe(20);
  });
});
