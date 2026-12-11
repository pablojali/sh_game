import { describe, expect, it } from 'vitest';
import { defaultContent as earthquake } from '../../data/content.ts';
import { lockdownDays } from '../lockdown.ts';
import { rescueSweeps, supplyDrops } from '../RadioEngine.ts';
import { goOutside, goOutsideBlocker } from '../SimulationEngine.ts';
import { getTimeInfo } from '../TimeEngine.ts';
import { lateDeparture, outcomeWeights } from '../ExpeditionEngine.ts';
import { newGame, quietContent, run } from './helpers.ts';

/** The shipped earthquake (60 days), without random events. */
const content = quietContent((c) => {
  c.scenario.durationDays = earthquake.scenario.durationDays;
  c.config.expedition.lockdownFraction = earthquake.config.expedition.lockdownFraction;
  c.config.radio = structuredClone(earthquake.config.radio);
});

describe('Lockdown', () => {
  it('lasts the first third of the scenario', () => {
    expect(lockdownDays(earthquake)).toBe(20);
    expect(lockdownDays(content)).toBe(20);
  });

  it('keeps the hatch shut even when food and water run out', () => {
    let s = newGame([], {}, content, 4);
    s.resources.foodKcal = 0;
    s.resources.potableWaterL = 0;
    s = run(s, 3 * 24, content);
    expect(s.trips.count).toBe(0);
    expect(s.expedition).toBeNull();
  });

  it('opens the hatch by choice when water or food is gone, even in the lockdown', () => {
    const hour = (t: number) => getTimeInfo(t, content.scenario).hourOfDay;
    let s = run(newGame(['radio'], {}, content, 4), 4 * 24, content);
    while (hour(s.tick) !== 12) s = run(s, 1, content);
    s.resources.potableWaterL = 0.3;
    expect(goOutsideBlocker(s, content)).toBeNull();
    expect(goOutside(s, content).expedition).not.toBeNull();
    // Nor does the rest after a bad trip keep a survivor with no water inside.
    s.trips.nextAllowedTick = s.tick + 16;
    expect(goOutsideBlocker(s, content)).toBeNull();
    s.resources.potableWaterL = 5;
    expect(goOutsideBlocker(s, content)).toMatch(/sealed until day 21/);
  });

  it('blocks going out by choice, then allows it', () => {
    const early = run(newGame(['radio'], {}, content, 4), 4, content);
    expect(goOutsideBlocker(early, content)).toMatch(/sealed until day 21/);
    expect(goOutside(early, content)).toBe(early);

    const later = run(
      newGame(['radio', 'foodLittle', 'waterLittle'], {}, content, 4),
      20 * 24 + 4,
      content,
    );
    expect(goOutsideBlocker(later, content)).toBeNull();
    expect(later.events.some((e) => e.eventId === 'lockdown-over')).toBe(true);
  });

  it('warns when the trip would end after dark, and a late trip is more dangerous', () => {
    const hour = (t: number) => getTimeInfo(t, content.scenario).hourOfDay;
    let s = run(newGame(['radio', 'foodLittle', 'waterLittle'], {}, content, 4), 21 * 24, content);
    while (hour(s.tick) !== 14) s = run(s, 1, content);
    // Back by 20:00 from a 6-hour trip, but not from a longer one.
    expect(lateDeparture(s.tick, content, 6)).toBe(false);
    expect(lateDeparture(s.tick, content, 2)).toBe(false);
    while (hour(s.tick) !== 15) s = run(s, 1, content);
    expect(lateDeparture(s.tick, content, 4)).toBe(false);
    expect(lateDeparture(s.tick, content, 6)).toBe(true);
    // Still allowed, at a cost.
    expect(goOutsideBlocker(s, content)).toBeNull();
    const out = goOutside(s, content);
    expect(out.expedition?.late).toBe(true);

    const share = (w: Record<string, number>) =>
      (w.injured! + w.killed!) / Object.values(w).reduce((a, b) => a + b, 0);
    const safe = share(
      outcomeWeights({ ...out, expedition: { ...out.expedition!, late: false } }, content),
    );
    const late = share(outcomeWeights(out, content));
    expect(late).toBeCloseTo(safe * content.config.expedition.lateRiskMultiplier, 6);
  });

  it('forces a trip as soon as the lockdown ends if supplies are gone', () => {
    let s = newGame([], {}, content, 4);
    s = run(s, 19 * 24, content);
    s.resources.foodKcal = 0;
    s = run(s, 24 + 6, content);
    expect(s.trips.count).toBe(1);
  });

  it('schedules rescues and drops only after the lockdown, and the general announces its end', () => {
    for (const w of [...rescueSweeps(4, content), ...supplyDrops(4, content)])
      expect(w.fromDay).toBeGreaterThanOrEqual(20);
    const s = run(
      newGame(['radio', 'foodLittle', 'waterLittle'], {}, content, 4),
      19 * 24 + 15,
      content,
    );
    const lifted = s.events.find((e) => e.title === 'Radio: lockdown lifted');
    expect(lifted?.speaker).toBe('general');
    expect(s.events.filter((e) => e.category === 'radio').every((e) => e.speaker)).toBe(true);
  });

  it('lets the radio script choose who reads each message', () => {
    const custom = {
      ...content,
      radio: { ...content.radio, voices: { ...content.radio.voices, lockdownLifted: 'mayor' } },
    };
    const s = run(
      newGame(['radio', 'foodLittle', 'waterLittle'], {}, custom, 4),
      19 * 24 + 15,
      custom,
    );
    const lifted = s.events.find((e) => e.title === 'Radio: lockdown lifted');
    expect(lifted?.speaker).toBe('mayor');
  });
});
