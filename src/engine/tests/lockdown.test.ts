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
  it('lasts the first fifth of the scenario (12 of 60 days)', () => {
    expect(lockdownDays(earthquake)).toBe(12);
    expect(lockdownDays(content)).toBe(12);
  });

  it('keeps the hatch shut even when food and water run out', () => {
    let s = newGame([], {}, content, 4);
    s.resources.foodKcal = 0;
    s.resources.potableWaterL = 0;
    s = run(s, 3 * 24, content);
    expect(s.trips.count).toBe(0);
    expect(s.expedition).toBeNull();
  });

  it('lets the player out in the lockdown, but the trip ends in a severe injury or death', () => {
    const hour = (t: number) => getTimeInfo(t, content.scenario).hourOfDay;
    const cfg = content.config.expedition.lockdownTrip;
    const endings = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      let s = run(
        newGame(['radio', 'foodLittle', 'waterLittle'], {}, content, seed),
        4 * 24,
        content,
      );
      while (hour(s.tick) !== 10) s = run(s, 1, content);
      expect(goOutsideBlocker(s, content)).toBeNull();
      s = goOutside(s, content, { hours: 2, objective: 'supplies' });
      expect(s.expedition?.sealed).toBe(true);
      const before = s.human.health;
      s = run(s, 3, content);
      const last = s.events.filter((e) => e.category === 'expedition').at(-1)!;
      if (s.human.alive) {
        expect(last.title).toBe('Too soon');
        // Health −75 (or all that was left).
        const lost = Number(/Health −(\d+)/.exec(last.message)?.[1]);
        expect(lost).toBeGreaterThanOrEqual(Math.min(cfg.healthLoss, Math.floor(before) - 5));
        endings.add('hurt');
      } else endings.add('dead');
    }
    expect(endings).toEqual(new Set(['hurt', 'dead']));
  });

  it('allows going out after the lockdown with the usual odds', () => {
    const later = run(
      newGame(['radio', 'foodLittle', 'waterLittle'], {}, content, 4),
      12 * 24 + 4,
      content,
    );
    expect(goOutsideBlocker(later, content)).toBeNull();
    expect(goOutside(later, content).expedition?.sealed).toBeUndefined();
    expect(later.events.some((e) => e.eventId === 'lockdown-over')).toBe(true);
  });

  it('rests after a bad trip, unless water or food is gone', () => {
    const hour = (t: number) => getTimeInfo(t, content.scenario).hourOfDay;
    let s = run(newGame(['radio', 'foodLittle', 'waterLittle'], {}, content, 4), 13 * 24, content);
    while (hour(s.tick) !== 12) s = run(s, 1, content);
    expect(content.config.expedition.retryAfterHours).toBe(10);
    s.trips.nextAllowedTick = s.tick + 10;
    expect(goOutsideBlocker(s, content)).toMatch(/exhausted/);
    s.resources.potableWaterL = 0.3;
    expect(goOutsideBlocker(s, content)).toBeNull();
  });

  it('warns when the trip would end after dark, and a late trip is more dangerous', () => {
    const hour = (t: number) => getTimeInfo(t, content.scenario).hourOfDay;
    let s = run(newGame(['radio', 'foodLittle', 'waterLittle'], {}, content, 4), 13 * 24, content);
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
    s = run(s, 11 * 24, content);
    s.resources.foodKcal = 0;
    s = run(s, 24 + 6, content);
    expect(s.trips.count).toBe(1);
  });

  it('schedules rescues and drops only after the lockdown, and the general announces its end', () => {
    for (const w of [...rescueSweeps(4, content), ...supplyDrops(4, content)])
      expect(w.fromDay).toBeGreaterThanOrEqual(12);
    const s = run(
      newGame(['radio', 'foodLittle', 'waterLittle'], {}, content, 4),
      11 * 24 + 15,
      content,
    );
    const lifted = s.events.find((e) => e.title === 'Radio: lockdown lifted');
    expect(lifted?.speaker).toBe('general');
    // Every voice that could be made out has a speaker (static has none).
    const heard = s.events.filter(
      (e) => e.category === 'radio' && e.reception !== 'unintelligible' && e.reception !== 'lost',
    );
    expect(heard.every((e) => e.speaker)).toBe(true);
  });

  it('lets the radio script choose who reads each message', () => {
    const custom = {
      ...content,
      radio: { ...content.radio, voices: { ...content.radio.voices, lockdownLifted: 'mayor' } },
    };
    const s = run(
      newGame(['radio', 'foodLittle', 'waterLittle'], {}, custom, 4),
      11 * 24 + 15,
      custom,
    );
    const lifted = s.events.find((e) => e.title === 'Radio: lockdown lifted');
    expect(lifted?.speaker).toBe('mayor');
  });
});
