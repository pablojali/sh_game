import { describe, expect, it } from 'vitest';
import { newGame, quietContent, run, runHourly } from './helpers.ts';

const content = quietContent();
const maxLoss = content.config.human.health.maxLossPerHour;
const reserve0 = content.config.human.initial.bodyReserveKcal;

describe('Hydration', () => {
  it('stays hydrated on an adequate ration', () => {
    const s = run(newGame(['waterTank'], { waterRationL: 2.5 }, content), 24 * 10, content);
    expect(s.human.hydration).toBeGreaterThan(70);
  });

  it('dehydrates progressively without water and health declines gradually', () => {
    let s = newGame([], {}, content);
    s = { ...s, resources: { ...s.resources, potableWaterL: 0, rawWaterL: 0 } };
    let hoursAlive = 0;
    s = runHourly(s, 24 * 14, content, (next, prev) => {
      expect(prev.human.health - next.human.health).toBeLessThanOrEqual(maxLoss + 1e-9);
      if (next.status === 'running') hoursAlive++;
    });
    expect(s.status).toBe('deceased');
    expect(s.human.causeOfDeath).toBe('dehydration');
    expect(hoursAlive).toBeGreaterThan(24 * 3);
  });

  it('dehydrates faster on a low ration than a high one', () => {
    const low = run(newGame(['waterTank'], { waterRationL: 1.5 }, content), 24 * 5, content);
    const high = run(newGame(['waterTank'], { waterRationL: 3 }, content), 24 * 5, content);
    expect(low.human.hydration).toBeLessThan(high.human.hydration);
  });
});

describe('Food shortage', () => {
  it('burns body reserves on a reduced ration without immediate harm', () => {
    const s0 = newGame(['waterTank'], { foodRation: 0.5 }, content);
    const s = run(s0, 24 * 14, content);
    expect(s.human.bodyReserveKcal).toBeLessThan(s0.human.bodyReserveKcal);
    expect(s.human.hunger).toBeGreaterThan(30);
    expect(s.human.health).toBeGreaterThan(80);
  });

  it('weakens physical condition when reserves run low and eventually starves', () => {
    let s = newGame(['waterTank'], { foodRation: 0.5, waterRationL: 2.5 }, content);
    s = { ...s, resources: { ...s.resources, foodKcal: 0 } };
    const pc0 = s.human.physicalCondition;
    let day = 0;
    while (s.status === 'running' && day < 120) {
      s = run(s, 24, content);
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
    const short = run(newGame(['waterTank'], { sleep: 'low' }, content), 24 * 7, content);
    const long = run(newGame(['waterTank'], { sleep: 'high' }, content), 24 * 7, content);
    expect(short.human.fatigue).toBeGreaterThan(long.human.fatigue + 20);
  });

  it('loses physical condition when inactive and gains it with exercise', () => {
    const rest = run(
      newGame(['waterTank'], { activity: 'rest', foodRation: 1 }, content),
      24 * 20,
      content,
    );
    const train = run(
      newGame(['waterTank'], { activity: 'moderate', foodRation: 1 }, content),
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
    const rest = run(newGame(['waterTank'], { activity: 'rest' }, content), 24 * 3, content);
    const intense = run(newGame(['waterTank'], { activity: 'intense' }, content), 24 * 3, content);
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

  it('insulation keeps the shelter warmer', () => {
    const bare = run(newGame([], {}, cold, 1), 24 * 5, cold);
    const insulated = run(newGame(['thermalInsulation'], {}, cold, 1), 24 * 5, cold);
    expect(insulated.shelter.temperatureC).toBeGreaterThan(bare.shelter.temperatureC + 1);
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
