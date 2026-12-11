import { describe, expect, it } from 'vitest';
import { advance } from '../SimulationEngine.ts';
import { stepHuman } from '../HumanEngine.ts';
import { checkInvariants } from '../invariants.ts';
import { stepStress, stressKindOf } from '../StressEngine.ts';
import type { LogDraft } from '../log.ts';
import type { SimulationState } from '../../types/simulation.types.ts';
import { defaultContent, FULL_KIT, newGame, quietContent } from './helpers.ts';

const content = defaultContent;
const cfg = content.config.human.fatigue.stress!;

const log = (eventId: string, extra: Partial<LogDraft> = {}): LogDraft => ({
  eventId,
  title: eventId,
  message: '',
  severity: 'warning',
  category: 'equipment',
  origin: 'random',
  ...extra,
});

/** A game with the lights on (or off), and a radio broadcast just heard. */
function game(lit = true): SimulationState {
  const s = newGame(FULL_KIT);
  s.shelter.power.loads.lights = lit ? 1 : 0;
  s.human.fatigue = 30;
  s.stress = { strain: 0, darkHours: 0, lastNewsTick: s.tick, lastBadTick: null, recent: {} };
  return s;
}

const awake = { awakeAtHome: true, asleep: false };
const hours = (s: SimulationState, n: number, logs: LogDraft[] = [], hour = awake) => {
  for (let i = 0; i < n; i++) {
    stepStress(s, content, i === 0 ? logs : [], hour);
    s.tick += 1;
  }
};

describe('Psychological fatigue', () => {
  it('adds a little for one bad moment, once, and less each time it repeats', () => {
    const s = game();
    const first = stepStress(s, content, [log('power-outage')], awake);
    expect(first).toBeCloseTo(cfg.events.outage);
    expect(s.human.fatigue).toBeCloseTo(30 + cfg.events.outage);
    // The next hour, with nothing new: no more for the same outage.
    s.tick += 1;
    expect(stepStress(s, content, [], awake)).toBe(0);
    // Another outage soon after counts half.
    s.tick += 1;
    expect(stepStress(s, content, [log('power-outage')], awake)).toBeCloseTo(cfg.events.outage / 2);
  });

  it('counts the catastrophe in any scenario, and not the body’s own crises', () => {
    const quake = stressKindOf(
      log('earthquake', { category: 'disaster', severity: 'critical' }),
      content,
    );
    expect(quake).toEqual({ kind: 'trauma', weight: 1 });
    const flood = stressKindOf(log('flood', { category: 'disaster', severity: 'info' }), content);
    expect(flood?.kind).toBe('trauma');
    for (const id of ['dehydrated', 'starving', 'exhausted', 'hypothermia', 'health-critical'])
      expect(stressKindOf(log(id, { category: 'health' }), content)).toBeNull();
    // Everyday radio is not news that matters; good news and grim bulletins are.
    expect(stressKindOf(log('radio', { category: 'radio', title: 'Radio' }), content)).toBeNull();
    expect(
      stressKindOf(log('radio', { category: 'radio', title: 'Radio: supply drop' }), content)?.kind,
    ).toBe('hope');
  });

  it('does not grow just because time passes', () => {
    const s = game(true);
    // Lights on, and the evening radio every day.
    for (let d = 0; d < 10; d++)
      hours(s, 24, [log('radio', { category: 'radio', title: 'Radio: weather' })]);
    expect(s.stress?.strain).toBe(0);
    expect(s.human.fatigue).toBe(30);
  });

  it('builds slowly in long darkness, and never past its ceiling', () => {
    const s = game(false);
    hours(s, cfg.dark.graceHours);
    expect(s.stress?.strain).toBe(0);
    hours(s, 24);
    const day = s.stress?.strain ?? 0;
    expect(day).toBeGreaterThan(0);
    expect(day).toBeLessThan(5);
    hours(s, 24 * 60);
    expect(s.stress?.strain).toBeLessThanOrEqual(cfg.dark.target);
    expect(s.stress?.strain).toBeGreaterThan(cfg.dark.target * 0.8);
  });

  it('builds slowly without radio news, and two conditions do not add up', () => {
    const s = game(false);
    hours(s, 24 * 60);
    // Dark and silent: the stronger pull alone.
    expect(s.stress?.strain).toBeLessThanOrEqual(Math.max(cfg.dark.target, cfg.silence.target));
    const quiet = game(true);
    hours(quiet, cfg.silence.graceHours + 24 * 30);
    expect(quiet.stress?.strain).toBeGreaterThan(0);
    expect(quiet.stress?.strain).toBeLessThanOrEqual(cfg.silence.target);
  });

  it('eases with light, good news and good trips, and the lights coming back', () => {
    const s = game(false);
    hours(s, 24 * 10);
    const dark = s.stress?.strain ?? 0;
    s.shelter.power.loads.lights = 1;
    const back = stepStress(s, content, [], awake);
    expect(back).toBeLessThan(0);
    s.tick += 1;
    const good = stepStress(
      s,
      content,
      [
        log('radio', { category: 'radio', title: 'Radio: rescue team coming' }),
        log('expedition-cache', { category: 'expedition' }),
      ],
      awake,
    );
    // Both moments, plus the hour's quiet easing.
    expect(good).toBeLessThanOrEqual(cfg.events.hope + cfg.events.tripSuccess);
    expect(good).toBeGreaterThan(cfg.events.hope + cfg.events.tripSuccess - 0.2);
    s.tick += 1;
    const after = s.stress?.strain ?? 0;
    hours(s, 24 * 5);
    expect(s.stress?.strain).toBeLessThan(after);
    expect(after).toBeLessThan(dark);
    expect(s.human.fatigue).toBeGreaterThanOrEqual(s.stress?.strain ?? 0);
  });

  it('waits for calm before easing after something bad', () => {
    const s = game(true);
    s.stress!.strain = 10;
    s.human.fatigue = 40;
    stepStress(s, content, [log('power-outage')], awake);
    const after = s.stress!.strain;
    s.tick += 1;
    hours(s, cfg.recovery.calmHours - 2);
    expect(s.stress!.strain).toBe(after);
    hours(s, 24);
    expect(s.stress!.strain).toBeLessThan(after);
  });

  it('is not wiped by sleep: the body rests down to it, and energy comes back a little slower', () => {
    const run = (strain: number) => {
      const s = newGame(FULL_KIT);
      const h = s.human;
      h.fatigue = 60;
      h.energy = 20;
      for (let i = 0; i < 24; i++)
        stepHuman(
          h,
          {
            asleep: true,
            working: false,
            activity: 'rest',
            kcalEaten: 100,
            waterDrunkL: 0.1,
            shelterTemperatureC: 20,
            airQuality: 90,
            tick: i,
            strain,
          },
          content,
        );
      return h;
    };
    const calm = run(0);
    const stressed = run(20);
    expect(calm.fatigue).toBeLessThan(20);
    expect(stressed.fatigue).toBeCloseTo(20);
    // Six hours of sleep: energy comes back, a little less when stressed.
    const restOf = (strain: number) => {
      const s = newGame(FULL_KIT);
      s.human.energy = 20;
      for (let i = 0; i < 6; i++)
        stepHuman(
          s.human,
          {
            asleep: true,
            working: false,
            activity: 'rest',
            kcalEaten: 100,
            waterDrunkL: 0.1,
            shelterTemperatureC: 20,
            airQuality: 90,
            tick: i,
            strain,
          },
          content,
        );
      return s.human.energy;
    };
    expect(restOf(20)).toBeLessThan(restOf(0));
    expect(restOf(20)).toBeGreaterThan(restOf(0) * 0.85);
  });

  it('runs in whole games: fatigue stays in range and above its stress share', () => {
    let s = newGame([] as never, {}, quietContent());
    for (let d = 0; d < 40 && s.status === 'running'; d++) {
      s = advance(s, 24, quietContent()).state;
      expect(checkInvariants(s, quietContent())).toEqual([]);
    }
    expect(s.stress).toBeDefined();
  });

  it('reads older saves without any stress bookkeeping', () => {
    const s = newGame(FULL_KIT);
    const old = structuredClone(s) as SimulationState;
    delete old.stress;
    const next = advance(old, 48, content).state;
    expect(next.stress).toBeDefined();
    expect(checkInvariants(next, content)).toEqual([]);
  });

  it('can be switched off: without its settings, nothing changes', () => {
    const plain = quietContent((c) => {
      delete c.config.human.fatigue.stress;
    });
    const s = advance(newGame(FULL_KIT, {}, plain), 24 * 5, plain).state;
    expect(s.stress).toBeUndefined();
  });
});

describe('The journal and the state of mind', () => {
  const minds = (s: SimulationState) => (s.journal?.entries ?? []).map((e) => e.mind);
  const darkKit = ['foodMedium', 'waterMedium'] as never;

  it('speaks of the dark only in a dark shelter, and never repeats itself within three pages', () => {
    const c = content;
    const dark = advance(newGame(darkKit, {}, c, 7), 24 * 60, c).state;
    const keys = minds(dark);
    expect(keys).toContain('mind-dark');
    keys.forEach((k, i) => {
      if (k) expect(keys.slice(Math.max(0, i - 3), i)).not.toContain(k);
    });
    // Not on every page.
    expect(keys.filter(Boolean).length).toBeLessThan(keys.length / 2);

    // The full kit keeps the lights on for the first days (then its battery runs flat).
    const lit = advance(newGame(FULL_KIT, {}, c, 7), 24 * 11, c).state;
    expect(lit.shelter.power.loads.lights).toBe(1);
    expect(minds(lit)).not.toContain('mind-dark');
  });

  it('leaves the first page and the last page alone', () => {
    const s = advance(newGame(darkKit, {}, content, 3), 24 * 60, content).state;
    const pages = s.journal?.entries ?? [];
    expect(pages[0]?.mind).toBeUndefined();
    for (const p of pages.filter((e) => e.ending)) expect(p.mind).toBeUndefined();
  });
});
