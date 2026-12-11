import { describe, expect, it } from 'vitest';
import { getCapacities } from '../ResourceEngine.ts';
import { solarFactor } from '../ShelterEngine.ts';
import { newGame, quietContent, run, runHourly } from './helpers.ts';

const content = quietContent();
/** Same, but the survivor never leaves the shelter (expeditions disabled). */
const stayInside = quietContent((c) => {
  c.config.expedition.foodTriggerKcal = -1;
  c.config.expedition.waterTriggerL = -1;
});
const fullRation = content.config.human.nutrition.fullRationKcalPerDay;

describe('Resource consumption', () => {
  it('eats the chosen ration each day', () => {
    const s0 = newGame(['foodLittle'], { foodRation: 0.75 }, content);
    const s1 = run(s0, 24, content);
    expect(s0.resources.foodKcal - s1.resources.foodKcal).toBeCloseTo(0.75 * fullRation, 5);
  });

  it('drinks the chosen water ration each day', () => {
    const s0 = newGame(['waterLittle'], { waterRationL: 2 }, content);
    const s1 = run(s0, 24, content);
    expect(s0.resources.potableWaterL - s1.resources.potableWaterL).toBeCloseTo(2, 5);
  });

  it('adds the chosen food and water packs to the emergency rations', () => {
    const base = content.scenario.baseShelter;
    const s = newGame(['foodMedium', 'waterLots'], {}, content);
    const kcal = content.catalog.find((c) => c.id === 'foodMedium')!.params.kcal!;
    expect(s.resources.foodKcal).toBe(base.foodKcal + kcal);
    const liters = content.catalog.find((c) => c.id === 'waterLots')!.params.liters!;
    expect(s.resources.potableWaterL).toBe(base.potableWaterL + liters);
  });

  it('never lets stock go negative and reduces intake when stock runs out', () => {
    let s = newGame([], { waterRationL: 3, foodRation: 1 }, stayInside);
    s = { ...s, resources: { ...s.resources, foodKcal: 1000, potableWaterL: 1 } };
    s = run(s, 48, stayInside);
    expect(s.resources.foodKcal).toBe(0);
    expect(s.resources.potableWaterL).toBe(0);
  });
});

describe('Rain collector', () => {
  const withWeather = (sunlight: number) => {
    // Step past the day rollover first, which would recompute the weather.
    const s = run(newGame(['rainCollector'], { waterRationL: 1.5 }, content), 1, content);
    return { ...s, weather: { ...s.weather, sunlight } };
  };

  it('collects drinking water while it rains', () => {
    const s0 = withWeather(0.1);
    const s1 = run(s0, 1, content);
    expect(s1.resources.potableWaterL).toBeGreaterThan(s0.resources.potableWaterL);
    expect(s1.shelter.equipment.rainCollector.condition).toBeLessThan(100);
  });

  it('collects nothing on a dry day', () => {
    const s0 = withWeather(0.9);
    const s1 = run(s0, 1, content);
    expect(s1.resources.potableWaterL).toBeLessThanOrEqual(s0.resources.potableWaterL);
  });

  it('collects nothing when broken', () => {
    const s0 = withWeather(0.1);
    s0.shelter.equipment.rainCollector.failed = true;
    const s1 = run(s0, 1, content);
    expect(s1.resources.potableWaterL).toBeLessThanOrEqual(s0.resources.potableWaterL);
  });

  it('adds cistern storage', () => {
    const plain = getCapacities(newGame([], {}, content).shelter.equipment, content);
    const rain = getCapacities(newGame(['rainCollector'], {}, content).shelter.equipment, content);
    expect(rain.potableWaterL).toBeGreaterThan(plain.potableWaterL);
  });
});

describe('Electricity generation and storage', () => {
  it('produces solar power by day and none at night', () => {
    const doy = 172;
    expect(solarFactor(doy, 0, content.scenario)).toBe(0);
    expect(solarFactor(doy, 12, content.scenario)).toBeGreaterThan(0.8);
    expect(solarFactor(355, 12, content.scenario)).toBeLessThan(
      solarFactor(172, 12, content.scenario),
    );
  });

  it('charges the battery from solar panels and drains it at night', () => {
    let s = newGame(['solarPanels', 'batteryStorage'], { ventilation: 'off' }, content);
    s = { ...s, resources: { ...s.resources, batteryWh: 2000 } };
    let maxSolar = 0;
    let nightDrain = false;
    s = runHourly(s, 24, content, (next, prev) => {
      maxSolar = Math.max(maxSolar, next.shelter.power.solarW);
      if (next.shelter.power.solarW === 0 && next.resources.batteryWh < prev.resources.batteryWh)
        nightDrain = true;
    });
    expect(maxSolar).toBeGreaterThan(100);
    expect(nightDrain).toBe(true);
    expect(s.resources.batteryWh).toBeGreaterThan(2000);
  });

  it('never stores more than the battery capacity', () => {
    let s = newGame(['solarPanels'], { ventilation: 'off' }, content);
    s = run(s, 24 * 5, content);
    expect(s.resources.batteryWh).toBeLessThanOrEqual(
      getCapacities(s.shelter.equipment, content).batteryWh,
    );
  });

  it('runs out of power without generation and reports an outage', () => {
    let s = newGame([], { heating: 'high' }, content);
    s = run(s, 24, content);
    expect(s.resources.batteryWh).toBe(0);
    expect(s.shelter.power.status).toBe('outage');
    expect(s.events.some((e) => e.eventId === 'power-outage')).toBe(true);
  });

  it('starts the generator on low battery and burns fuel', () => {
    let s = newGame(['backupGenerator'], { heating: 'medium' }, content);
    const fuel0 = s.resources.fuelL;
    s = run(s, 24, content);
    expect(s.resources.fuelL).toBeLessThan(fuel0);
    expect(s.shelter.power.status).not.toBe('outage');
  });

  it('gets nothing from failed solar panels', () => {
    const s = newGame(['solarPanels'], {}, content);
    s.shelter.equipment.solarPanels.failed = true;
    runHourly(s, 24, content, (next) => expect(next.shelter.power.solarW).toBe(0));
  });

  it('serves loads in priority order when power is short', () => {
    let s = newGame(['ventilation'], { ventilation: 'low', heating: 'high' }, content);
    s = { ...s, resources: { ...s.resources, batteryWh: 100 } };
    s = run(s, 1, content);
    expect(s.shelter.power.loads.essentials).toBe(1);
    expect(s.shelter.power.loads.ventilation).toBe(1);
    expect(s.shelter.power.loads.heating).toBeLessThan(1);
    expect(s.shelter.power.status).toBe('limited');
  });
});
