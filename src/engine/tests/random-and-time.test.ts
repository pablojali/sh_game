import { describe, expect, it } from 'vitest';
import { hashRandom, RandomGenerator } from '../RandomGenerator.ts';
import { getTimeInfo, hoursUntilNextDay, isSleepHour, ticksForElapsed } from '../TimeEngine.ts';
import { advanceDay, advanceHour } from '../SimulationEngine.ts';
import { defaultContent, newGame, quietContent, run } from './helpers.ts';

describe('RandomGenerator', () => {
  it('produces the same sequence for the same state', () => {
    const a = new RandomGenerator(123);
    const b = new RandomGenerator(123);
    const seqA = Array.from({ length: 50 }, () => a.next());
    const seqB = Array.from({ length: 50 }, () => b.next());
    expect(seqA).toEqual(seqB);
    expect(a.state).toBe(b.state);
  });

  it('resumes from a stored state', () => {
    const a = new RandomGenerator(7);
    a.next();
    a.next();
    const resumed = new RandomGenerator(a.state);
    expect(resumed.next()).toBe(a.next());
  });

  it('stays within bounds', () => {
    const rng = new RandomGenerator(99);
    for (let i = 0; i < 1000; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = rng.int(2, 5);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(5);
    }
  });

  it('derives stable, label-dependent hash values', () => {
    expect(hashRandom(1, 'sun', 3)).toBe(hashRandom(1, 'sun', 3));
    expect(hashRandom(1, 'sun', 3)).not.toBe(hashRandom(1, 'sun', 4));
    expect(hashRandom(1, 'sun', 3)).not.toBe(hashRandom(2, 'sun', 3));
  });
});

describe('TimeEngine', () => {
  const scenario = defaultContent.scenario;

  it('maps ticks to survival days and clock hours', () => {
    const t0 = getTimeInfo(0, scenario);
    expect(t0).toMatchObject({ dayNumber: 1, hourOfDay: scenario.startHour, isDayStart: true });
    const t23 = getTimeInfo(23, scenario);
    expect(t23).toMatchObject({ dayNumber: 1, isDayStart: false });
    const t24 = getTimeInfo(24, scenario);
    expect(t24).toMatchObject({ dayNumber: 2, hourOfDay: scenario.startHour, isDayStart: true });
    expect(getTimeInfo(18, scenario).hourOfDay).toBe((scenario.startHour + 18) % 24);
  });

  it('crosses calendar dates correctly', () => {
    const start = getTimeInfo(0, scenario);
    const later = getTimeInfo(24 * 100, scenario);
    expect(later.dayOfYear).not.toBe(start.dayOfYear);
    expect(hoursUntilNextDay(0)).toBe(24);
    expect(hoursUntilNextDay(30)).toBe(18);
  });

  it('schedules sleep from bedtime', () => {
    const cfg = defaultContent.config;
    expect(isSleepHour(22, 'normal', cfg)).toBe(true);
    expect(isSleepHour(5, 'normal', cfg)).toBe(true);
    expect(isSleepHour(6, 'normal', cfg)).toBe(false);
    expect(isSleepHour(5, 'low', cfg)).toBe(false);
    expect(isSleepHour(7, 'high', cfg)).toBe(true);
  });

  it('converts real time into ticks for each playback speed', () => {
    const cfg = defaultContent.config;
    expect(ticksForElapsed({ speed: 'paused', accumulatorMs: 0 }, 10_000, cfg).ticks).toBe(0);
    const normal = ticksForElapsed(
      { speed: 'normal', accumulatorMs: 0 },
      cfg.playback.normal * 2.5,
      cfg,
    );
    expect(normal.ticks).toBe(2);
    expect(normal.playback.accumulatorMs).toBeCloseTo(cfg.playback.normal * 0.5);
    expect(ticksForElapsed({ speed: 'normal', accumulatorMs: 0 }, 1e9, cfg, 48).ticks).toBe(48);
    // Awake in the shelter, hours pass more slowly.
    expect(cfg.playback.awake).toBeGreaterThan(cfg.playback.normal);
    const awake = ticksForElapsed(
      { speed: 'normal', accumulatorMs: 0 },
      cfg.playback.normal * 1.2,
      cfg,
      48,
      true,
    );
    expect(awake.ticks).toBe(0);
    expect(
      ticksForElapsed({ speed: 'normal', accumulatorMs: 0 }, cfg.playback.awake, cfg, 48, true)
        .ticks,
    ).toBe(1);
  });

  it('advances exactly one hour or to the next day', () => {
    const content = quietContent();
    let s = newGame(undefined, {}, content);
    s = advanceHour(s, content).state;
    expect(s.tick).toBe(1);
    s = advanceDay(s, content).state;
    expect(s.tick).toBe(24);
    s = advanceDay(s, content).state;
    expect(s.tick).toBe(48);
  });

  it('ends exactly at the scenario duration and never goes beyond', () => {
    const content = quietContent((c) => {
      c.scenario.durationDays = 3;
    });
    let s = newGame(undefined, {}, content);
    s = run(s, 1000, content);
    expect(s.status).toBe('survived');
    expect(s.tick).toBe(72);
    expect(run(s, 10, content).tick).toBe(72);
    // The rescue team comes to the hatch to take the survivor out.
    const last = s.events.at(-1);
    expect(last?.eventId).toBe('survived');
    expect(last?.speaker).toBe(content.radio.voices.rescue);
    expect(last?.message).toContain('3 days');
  });
});
