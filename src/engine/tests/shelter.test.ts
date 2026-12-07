import { describe, expect, it } from 'vitest';
import { newGame, quietContent, run } from './helpers.ts';

const content = quietContent();

describe('Equipment degradation', () => {
  it('wears equipment over time', () => {
    const s = run(
      newGame(['ventilation', 'batteryStorage', 'solarPanels'], { ventilation: 'high' }, content),
      24 * 30,
      content,
    );
    expect(s.shelter.equipment.ventilation.condition).toBeLessThan(100);
    expect(s.shelter.equipment.solarPanels.condition).toBeLessThan(100);
  });

  it('wears humidity-sensitive equipment faster in damp air', () => {
    const dry = newGame(['ventilation'], { ventilation: 'low' }, content);
    const damp = newGame(['ventilation'], { ventilation: 'low' }, content);
    damp.shelter.seepage = 3;
    const a = run(dry, 24 * 20, content);
    const b = run(damp, 24 * 20, content);
    expect(b.shelter.humidity).toBeGreaterThan(a.shelter.humidity);
    expect(b.shelter.equipment.ventilation.condition).toBeLessThan(
      a.shelter.equipment.ventilation.condition,
    );
  });

  it('does not wear fans that are switched off', () => {
    const s = run(newGame(['ventilation'], { ventilation: 'off' }, content), 24 * 10, content);
    expect(s.shelter.equipment.ventilation.condition).toBe(100);
  });

  it('breaks down at zero condition and logs it', () => {
    const s0 = newGame(['ventilation'], { ventilation: 'high' }, content);
    s0.shelter.equipment.ventilation.condition = 0.005;
    const s = run(s0, 2, content);
    expect(s.shelter.equipment.ventilation.failed).toBe(true);
    expect(s.events.some((e) => e.eventId === 'breakdown-ventilation')).toBe(true);
  });

  it('battery capacity fades with condition', () => {
    const s = newGame(['batteryStorage'], {}, content);
    const fresh = run(s, 1, content);
    const worn = structuredClone(s);
    worn.shelter.equipment.batteryStorage.condition = 10;
    worn.resources.batteryWh = 20000;
    const after = run(worn, 1, content);
    expect(after.resources.batteryWh).toBeLessThan(fresh.resources.batteryWh);
  });
});

describe('Maintenance', () => {
  it('restores condition and resets the overdue counter', () => {
    const s0 = newGame(['ventilation'], { maintenanceTarget: 'ventilation' }, content);
    s0.shelter.equipment.ventilation.condition = 50;
    s0.shelter.equipment.ventilation.hoursSinceMaintenance = 500;
    const s = run(s0, 24, content);
    expect(s.shelter.equipment.ventilation.condition).toBeGreaterThan(55);
    expect(s.shelter.equipment.ventilation.hoursSinceMaintenance).toBeLessThan(24);
  });

  it('puts failed equipment back in service', () => {
    const s0 = newGame(['waterFiltration'], { maintenanceTarget: 'waterFiltration' }, content);
    s0.shelter.equipment.waterFiltration.failed = true;
    s0.shelter.equipment.waterFiltration.condition = 15;
    const s = run(s0, 24, content);
    expect(s.shelter.equipment.waterFiltration.failed).toBe(false);
    expect(s.events.some((e) => e.eventId === 'repaired-waterFiltration')).toBe(true);
  });

  it('seals a leaking tank', () => {
    const s0 = newGame(['waterTank'], { maintenanceTarget: 'waterTank' }, content);
    s0.shelter.leakRateLph = 2;
    const s = run(s0, 24, content);
    expect(s.shelter.leakRateLph).toBe(0);
  });

  it('can only partly restore the structure', () => {
    const s0 = newGame([], { maintenanceTarget: 'structure' }, content);
    s0.shelter.structural = 60;
    const s = run(s0, 24 * 30, content);
    expect(s.shelter.structural).toBeGreaterThan(60);
    expect(s.shelter.structural).toBeLessThanOrEqual(
      content.config.shelter.equipment.structureRepairCap,
    );
  });

  it('costs extra energy (calories) on work days', () => {
    const idle = run(newGame(['ventilation'], { maintenanceTarget: 'none' }, content), 24, content);
    const work = run(
      newGame(['ventilation'], { maintenanceTarget: 'ventilation' }, content),
      24,
      content,
    );
    expect(work.human.calorieDebtKcal).toBeGreaterThan(idle.human.calorieDebtKcal);
  });
});

describe('Indoor air', () => {
  it('ventilation keeps air fresher than a sealed, insulated shelter', () => {
    const sealed = run(
      newGame(['thermalInsulation'], { ventilation: 'off' }, content),
      24 * 5,
      content,
    );
    const vented = run(
      newGame(
        ['thermalInsulation', 'ventilation', 'batteryStorage'],
        { ventilation: 'low' },
        content,
      ),
      24 * 5,
      content,
    );
    expect(vented.shelter.airQuality).toBeGreaterThan(sealed.shelter.airQuality + 15);
    expect(vented.shelter.humidity).toBeLessThan(sealed.shelter.humidity);
  });

  it('generator exhaust degrades air quality', () => {
    const a = newGame(['backupGenerator'], { heating: 'high' }, content);
    const b = newGame([], { heating: 'high' }, content);
    const withGen = run(a, 24, content);
    const without = run(b, 24, content);
    expect(withGen.shelter.airQuality).toBeLessThan(without.shelter.airQuality);
  });
});
