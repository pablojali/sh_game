import { describe, expect, it } from 'vitest';
import { getCapacities } from '../ResourceEngine.ts';
import { solarFactor } from '../ShelterEngine.ts';
import { newGame, quietContent, run, runHourly } from './helpers.ts';

const content = quietContent();
const fullRation = content.config.human.nutrition.fullRationKcalPerDay;

describe('Resource consumption', () => {
  it('eats the chosen ration each day', () => {
    const s0 = newGame(['waterTank'], { foodRation: 0.75 }, content);
    const s1 = run(s0, 24, content);
    expect(s0.resources.foodKcal - s1.resources.foodKcal).toBeCloseTo(0.75 * fullRation, 5);
  });

  it('drinks the chosen water ration each day, safe water first', () => {
    const s0 = newGame(['waterTank'], { waterRationL: 2 }, content);
    const s1 = run(s0, 24, content);
    const drunk = s0.resources.potableWaterL - s1.resources.potableWaterL;
    expect(drunk).toBeCloseTo(2, 5);
    expect(s1.resources.rawWaterL).toBe(s0.resources.rawWaterL);
  });

  it('never lets stock go negative and reduces intake when stock runs out', () => {
    let s = newGame([], { waterRationL: 3, foodRation: 1 }, content);
    s = { ...s, resources: { ...s.resources, foodKcal: 1000, potableWaterL: 1, rawWaterL: 0 } };
    s = run(s, 48, content);
    expect(s.resources.foodKcal).toBe(0);
    expect(s.resources.potableWaterL).toBe(0);
  });

  it('loses stored water through an active leak until it is repaired', () => {
    let s = newGame(['waterTank'], {}, content);
    s = { ...s, shelter: { ...s.shelter, leakRateLph: 2 } };
    const raw0 = s.resources.rawWaterL;
    s = run(s, 10, content);
    expect(raw0 - s.resources.rawWaterL).toBeCloseTo(20, 5);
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

describe('Water filtration', () => {
  const lowPotable = (s: ReturnType<typeof newGame>) => ({
    ...s,
    resources: { ...s.resources, potableWaterL: 5 },
  });

  it('treats stored water when drinking water is low and power is available', () => {
    let s = lowPotable(newGame(['waterTank', 'waterFiltration', 'batteryStorage'], {}, content));
    const raw0 = s.resources.rawWaterL;
    s = run(s, 6, content);
    expect(s.resources.potableWaterL).toBeGreaterThan(5);
    expect(s.resources.rawWaterL).toBeLessThan(raw0);
  });

  it('does not treat water without electricity', () => {
    let s = lowPotable(newGame(['waterTank', 'waterFiltration'], {}, content));
    s = { ...s, resources: { ...s.resources, batteryWh: 0 } };
    const raw0 = s.resources.rawWaterL;
    s = run(s, 6, content);
    expect(s.resources.rawWaterL).toBe(raw0);
  });

  it('does not treat water when the filter has failed', () => {
    let s = lowPotable(newGame(['waterTank', 'waterFiltration', 'batteryStorage'], {}, content));
    s.shelter.equipment.waterFiltration.failed = true;
    const raw0 = s.resources.rawWaterL;
    s = run(s, 6, content);
    expect(s.resources.rawWaterL).toBe(raw0);
  });

  it('wears the filter with every litre treated', () => {
    let s = lowPotable(newGame(['waterTank', 'waterFiltration', 'batteryStorage'], {}, content));
    s = run(s, 6, content);
    expect(s.shelter.equipment.waterFiltration.condition).toBeLessThan(100);
  });

  it('drinks untreated water when safe water is gone, raising illness exposure', () => {
    let s = newGame(['waterTank'], { waterRationL: 2 }, content);
    s = { ...s, resources: { ...s.resources, potableWaterL: 0 } };
    s = run(s, 24, content);
    expect(s.human.untreatedWaterExposureL).toBeGreaterThan(1);
    expect(s.events.some((e) => e.eventId === 'drinking-untreated')).toBe(true);
  });
});
