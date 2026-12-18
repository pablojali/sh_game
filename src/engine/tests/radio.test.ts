import { describe, expect, it } from 'vitest';
import { outcomeWeights } from '../ExpeditionEngine.ts';
import { rescueSweeps, supplyDrops } from '../RadioEngine.ts';
import { claimTripBonus, goOutside, goOutsideBlocker, replay } from '../SimulationEngine.ts';
import { clearAir, newGame, quietContent, run } from './helpers.ts';

const content = quietContent();
const KIT = ['solarPanels', 'batteryStorage', 'radio', 'foodLots', 'waterLots'] as const;

/** Runs to `hour` o'clock on survival day `day` (days roll over at 06:00). */
function runTo(state: ReturnType<typeof newGame>, day: number, hour: number) {
  const target = day * 24 + ((hour - 6 + 24) % 24);
  return run(state, target - state.tick, content);
}

describe('World schedule', () => {
  it('is derived from the seed and spread over the year', () => {
    const a = rescueSweeps(7, content);
    expect(rescueSweeps(7, content)).toEqual(a);
    expect(rescueSweeps(8, content)).not.toEqual(a);
    expect(a.length).toBeGreaterThanOrEqual(3);
    for (const w of [...a, ...supplyDrops(7, content)]) {
      expect(w.toDay).toBeGreaterThanOrEqual(w.fromDay);
      expect(w.toDay).toBeLessThan(content.scenario.durationDays);
    }
  });
});

describe('Radio broadcasts', () => {
  it('announces a rescue sweep in advance', () => {
    const s0 = newGame([...KIT], {}, content, 7);
    const sweep = rescueSweeps(7, content)[0]!;
    const s = runTo(s0, sweep.fromDay - 1, 21);
    expect(s.radio.knownSweeps).toContainEqual(sweep);
    expect(s.events.some((e) => e.title === 'Radio: rescue team coming')).toBe(true);
  });

  it('announces supply drops and plays chatter', () => {
    const s0 = newGame([...KIT], {}, content, 7);
    const drop = supplyDrops(7, content)[0]!;
    const s = runTo(s0, drop.fromDay, 21);
    expect(s.radio.knownDrops).toContainEqual(drop);
    expect(s.events.filter((e) => e.category === 'radio').length).toBeGreaterThan(3);
  });

  it('plays chatter and family messages without repeats, a different mix every game', () => {
    const heard = (seed: number) =>
      runTo(newGame([...KIT], {}, content, seed), 59, 21)
        .events.filter((e) => e.title === 'Radio' || e.title === 'Radio: looking for someone')
        .map((e) => e.message);
    const a = heard(7);
    const b = heard(8);
    const total = content.radio.chatter.length + content.radio.personal.length;
    expect(new Set(a).size).toBe(a.length);
    expect(a.length).toBeLessThan(total);
    expect(a.some((m) => content.radio.personal.includes(m))).toBe(true);
    expect(a).not.toEqual(b);
  });

  it('stays silent without a working radio', () => {
    // Every shelter has a radio: take it out to hear nothing.
    const bare = newGame(['foodLots', 'waterLots'], {}, content, 7);
    bare.shelter.equipment.radio.installed = false;
    const none = runTo(bare, 40, 21);
    expect(none.events.some((e) => e.category === 'radio')).toBe(false);
    expect(none.radio.knownSweeps).toEqual([]);

    const broken = newGame([...KIT], {}, content, 7);
    broken.shelter.equipment.radio.failed = true;
    expect(runTo(broken, 20, 21).events.some((e) => e.category === 'radio')).toBe(false);
  });
});

describe('Going outside by choice', () => {
  it('starts a trip and records it for replay', () => {
    const s0 = runTo(newGame([...KIT], {}, content, 3), 2, 10);
    expect(goOutsideBlocker(s0, content)).toBeNull();
    const out = goOutside(s0, content);
    expect(out.expedition).toMatchObject({ reason: 'voluntary' });
    const later = run(out, 30, content);
    expect(later.expedition).toBeNull();
    const replayed = replay(
      { seed: 3, purchased: [...KIT] },
      later.decisionHistory,
      later.tick,
      content,
    );
    expect(replayed).toEqual(later);
  });

  it('replays a trip with the relief crate claimed', () => {
    const s0 = runTo(newGame([...KIT], {}, content, 3), 2, 10);
    const out = run(claimTripBonus(goOutside(s0, content)), 30, content);
    expect(out.events.some((e) => e.message.includes('relief crate'))).toBe(true);
    const replayed = replay(
      { seed: 3, purchased: [...KIT] },
      out.decisionHistory,
      out.tick,
      content,
    );
    expect(replayed).toEqual(out);
  });

  it('is not allowed at night or while already outside', () => {
    const night = runTo(newGame([...KIT], {}, content, 3), 2, 2);
    expect(goOutsideBlocker(night, content)).toMatch(/night/);
    expect(goOutside(night, content)).toBe(night);
    const day = runTo(newGame([...KIT], {}, content, 3), 2, 10);
    expect(goOutsideBlocker(goOutside(day, content), content)).toMatch(/outside/i);
  });

  it('meeting the rescue team makes rescue far more likely', () => {
    const sweep = rescueSweeps(3, content)[0]!;
    const before = runTo(newGame([...KIT], {}, content, 3), sweep.fromDay - 3, 12);
    const during = runTo(newGame([...KIT], {}, content, 3), sweep.fromDay, 12);
    expect(outcomeWeights(during, content).rescued).toBeGreaterThan(
      outcomeWeights(before, content).rescued + 15,
    );
  });
});

describe('Situation reports', () => {
  it('are each read once, in order, over the scenario', () => {
    // Enough food and water to hear every report (the kit alone runs out before the last ones).
    const wet = quietContent((c) => {
      c.scenario.baseShelter.potableWaterL = c.scenario.baseShelter.potableCapacityL;
      c.scenario.baseShelter.foodKcal = 1_000_000;
      // The schedule is what is tested here: every report heard in full.
      clearAir(c);
    });
    const s = run(newGame([...KIT], {}, wet, 7), 364 * 24 + 21, wet);
    const reports = s.events
      .filter((e) => /^Radio: (situation report|emergency bulletin)$/.test(e.title))
      .map((e) => ({
        speaker: e.speaker,
        bulletin: e.title === 'Radio: emergency bulletin',
        text: e.message,
      }));
    const { early, middle, late } = content.radio.situation;
    // Each report keeps the speaker and kind the content gives it.
    expect(reports).toEqual([...early, ...middle, ...late]);
  });
});
