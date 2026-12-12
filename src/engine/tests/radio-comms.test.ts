import { describe, expect, it } from 'vitest';
import { defaultContent as shipped } from '../../data/content.ts';
import type { SimulationContent, SimulationState } from '../../types/simulation.types.ts';
import { outcomeWeights } from '../ExpeditionEngine.ts';
import {
  COMMS_DEFAULTS,
  commsOf,
  hatchRescueChance,
  listening,
  replyable,
  signalStrength,
  transmit,
  transmitBlocker,
} from '../RadioComms.ts';
import { rescueSweeps, supplyDrops } from '../RadioEngine.ts';
import { deserializeGame, serializeGame } from '../SaveSerializer.ts';
import { advance, createGame, replay, setDecisions } from '../SimulationEngine.ts';
import { say } from '../text.ts';
import { CLEAR_AIR, newGame, quietContent, run } from './helpers.ts';

const KIT = ['solarPanels', 'batteryStorage', 'radio', 'foodLots', 'waterLots'] as const;

/** Content where calls are always (or never) heard and answered, for deterministic checks. */
function withComms(
  patch: Partial<typeof COMMS_DEFAULTS> = {},
  more?: (c: SimulationContent) => void,
): SimulationContent {
  return quietContent((c) => {
    c.config.radio.comms = { ...COMMS_DEFAULTS, ...patch };
    more?.(c);
  });
}

const always = {
  sos: { detect: 1, answer: 1 },
  location: { detect: 1, answer: 1 },
  survivors: { detect: 1, answer: 1 },
  reply: { detect: 1, answer: 1 },
};

/** Lifts the "jammed channels" of the first days, so listening is never scaled down. */
const ALWAYS = {
  chances: always,
  crowded: { days: 0, factor: 1 },
  listening: allEars(),
  // Phase 1 checks the calls themselves: perfect air (interference has its own tests).
  interference: CLEAR_AIR,
};
function allEars() {
  return { lockdown: 1, open: 1, sweepSoon: 1, sweepNow: 1 };
}

function game(content: SimulationContent, seed = 7, hours = 2): SimulationState {
  return run(newGame([...KIT], {}, content, seed), hours, content);
}

const answers = (s: SimulationState) => s.events.filter((e) => e.eventId === 'radio-answer');
const sent = (s: SimulationState) => s.events.filter((e) => e.eventId === 'radio-out');

describe('Radio comms: sending', () => {
  it('sends an SOS: logged at once, answered a few hours later, and counted by rescue', () => {
    const content = withComms(ALWAYS);
    const s0 = game(content);
    const s1 = transmit(s0, content, { action: 'sos' });
    const out = sent(s1).at(-1)!;
    expect(out.radio).toBe('outgoing');
    expect(out.origin).toBe('player');
    expect(out.message).toContain(say('log.commsSaySos'));
    const record = commsOf(s1).records.at(-1)!;
    expect(record).toMatchObject({ action: 'sos', result: 'awaiting', tick: s0.tick });
    expect(commsOf(s1).sosHeard).toBe(1);
    expect(commsOf(s1).pending).toHaveLength(1);

    const s2 = run(s1, 6, content);
    const answer = answers(s2);
    expect(answer).toHaveLength(1);
    expect(answer[0]!.speaker).toBe(content.radio.voices.rescue);
    expect(content.radio.comms!.answers.sos).toContain(answer[0]!.message);
    expect(commsOf(s2).records.at(-1)).toMatchObject({
      result: 'answered',
      answerSeq: answer[0]!.seq,
    });
    expect(commsOf(s2).pending).toHaveLength(0);
  });

  it('reports the location: once confirmed, rescue odds rise and it cannot be sent again', () => {
    const content = withComms(ALWAYS);
    const s0 = game(content);
    const before = outcomeWeights({ ...s0, expedition: null }, content).rescued;
    const s1 = run(transmit(s0, content, { action: 'location' }), 6, content);
    expect(commsOf(s1).located).toBe(true);
    expect(content.radio.comms!.answers.location).toContain(answers(s1)[0]!.message);
    const after = outcomeWeights({ ...s1, tick: s0.tick, expedition: null }, content).rescued;
    expect(after).toBeGreaterThan(before);
    expect(transmitBlocker(s1, content, 'location')).toBe(say('log.commsBlockedLocated'));
    expect(transmit(s1, content, { action: 'location' })).toBe(s1);
  });

  it('asks for survivors: uncertain news, sometimes the next supply drop', () => {
    const content = withComms({ ...ALWAYS, dropTip: 0 });
    const plain = run(transmit(game(content), content, { action: 'survivors' }), 6, content);
    expect(content.radio.comms!.answers.survivors).toContain(answers(plain)[0]!.message);

    // With a tip, the next drop nobody announced yet becomes known (place included).
    const tipped = withComms({ ...ALWAYS, dropTip: 1 });
    const drop = supplyDrops(7, tipped)[0]!;
    const s0 = run(newGame([...KIT], {}, tipped, 7), Math.max(1, (drop.fromDay - 3) * 24), tipped);
    const s1 = run(transmit(s0, tipped, { action: 'survivors' }), 6, tipped);
    expect(s1.radio.knownDrops.some((w) => w.fromDay === drop.fromDay)).toBe(true);
    expect(answers(s1).at(-1)!.message).not.toContain('{place}');
  });

  it('scans: finds a group that can be answered, the relay, or nothing', () => {
    const groups = withComms({ ...ALWAYS, scan: { group: 1, relay: 0 } });
    const s1 = transmit(game(groups), groups, { action: 'scan' });
    const heard = s1.events.at(-1)!;
    expect(heard).toMatchObject({ radio: 'scan', eventId: 'radio-scan' });
    expect(heard.radioGroup).toBeDefined();
    expect(commsOf(s1).records.at(-1)!.result).toBe('found');
    expect(replyable(s1, groups)?.replies).toEqual([
      'alive',
      'safe',
      'medical',
      'survivors',
      'moving',
    ]);

    const relay = withComms({ ...ALWAYS, scan: { group: 0, relay: 1 } });
    const s2 = transmit(game(relay), relay, { action: 'scan' });
    expect(s2.events.at(-1)!.radio).toBe('scan');
    expect(s2.events.at(-1)!.radioGroup).toBeUndefined();

    const silent = withComms({ ...ALWAYS, scan: { group: 0, relay: 0 } });
    const s3 = transmit(game(silent), silent, { action: 'scan' });
    expect(commsOf(s3).records.at(-1)!.result).toBe('nothing');
    expect(s3.events.at(-1)!.radio).toBe('outgoing');
  });
});

describe('Radio comms: answering', () => {
  it('answers a group once: a medical kit at the hatch, never twice', () => {
    const content = withComms({ ...ALWAYS, scan: { group: 1, relay: 0 } });
    const s1 = transmit(game(content), content, { action: 'scan' });
    const target = replyable(s1, content)!;
    const s2 = transmit(s1, content, {
      action: 'reply',
      reply: 'medical',
      replyTo: target.entry.seq,
    });
    expect(commsOf(s2).repliedTo).toContain(target.entry.seq);
    // The same message cannot be answered again.
    expect(replyable(s2, content)).toBeNull();
    expect(
      transmit(s2, content, { action: 'reply', reply: 'safe', replyTo: target.entry.seq }),
    ).toBe(s2);
    const s3 = run(s2, 6, content);
    expect(s3.resources.medicalUnits).toBe(s2.resources.medicalUnits + 1);
    const group = target.entry.radioGroup!;
    expect(commsOf(s3).gifts).toEqual([group]);
    expect(commsOf(s3).contacted).toEqual([group]);
    expect(answers(s3).at(-1)!.speaker).toBeUndefined();
  });

  it('offers replies only to messages that make sense, within the reply window', () => {
    const content = withComms(ALWAYS);
    const sweep = rescueSweeps(7, content)[0]!;
    // The evening a sweep is announced (noticeDays before it), at 21:00.
    const day = sweep.fromDay - content.config.radio.sweeps.noticeDays;
    const s0 = run(newGame([...KIT], {}, content, 7), day * 24 + 15, content);
    const target = replyable(s0, content);
    expect(target?.entry.radio).toBe('sweep');
    expect(target?.replies).toEqual(['alive', 'safe', 'medical']);
    // A reply the message does not take is refused.
    expect(
      transmit(s0, content, { action: 'reply', reply: 'moving', replyTo: target!.entry.seq }),
    ).toBe(s0);
    const s1 = run(
      transmit(s0, content, { action: 'reply', reply: 'alive', replyTo: target!.entry.seq }),
      6,
      content,
    );
    expect(content.radio.comms!.answers.alive).toContain(answers(s1).at(-1)!.message);
    expect(commsOf(s1).sosHeard).toBe(1);
    // Past the reply window this broadcast can no longer be answered (a newer one may be).
    const later = replyable(
      run(s0, content.config.radio.comms!.replyWindowHours + 1, content),
      content,
    );
    expect(later?.entry.seq).not.toBe(target!.entry.seq);
  });
});

describe('Radio comms: outcomes follow the game', () => {
  it('can be heard and answered, heard only, or lost', () => {
    const lost = withComms({ ...ALWAYS, chances: { ...always, sos: { detect: 0, answer: 1 } } });
    expect(commsOf(transmit(game(lost), lost, { action: 'sos' })).records[0]!.result).toBe('lost');
    const heard = withComms({ ...ALWAYS, chances: { ...always, sos: { detect: 1, answer: 0 } } });
    const h = transmit(game(heard), heard, { action: 'sos' });
    expect(commsOf(h).records[0]!.result).toBe('detected');
    expect(commsOf(h).pending).toHaveLength(0);
    expect(answers(run(h, 8, heard))).toHaveLength(0);
  });

  it('depends on the radio and the power, not on luck alone', () => {
    const content = withComms();
    const s = game(content);
    expect(signalStrength(s, content).level).toBe('strong');
    const worn = structuredClone(s);
    worn.shelter.equipment.radio.condition = 10;
    expect(signalStrength(worn, content).value).toBeLessThan(signalStrength(s, content).value);
    const dark = structuredClone(s);
    dark.resources.batteryWh = 0;
    dark.shelter.power.solarW = 0;
    dark.shelter.generatorRunning = false;
    expect(signalStrength(dark, content).powered).toBe(false);
    expect(signalStrength(dark, content).value).toBeCloseTo(COMMS_DEFAULTS.unpoweredRange, 3);
    const broken = structuredClone(s);
    broken.shelter.equipment.radio.failed = true;
    expect(transmitBlocker(broken, content, 'sos')).toBe(say('log.commsBlockedBroken'));
    const away = structuredClone(s);
    away.expedition = { departedTick: 0 } as unknown as SimulationState['expedition'];
    expect(transmitBlocker(away, content, 'sos')).toBe(say('log.commsBlockedAway'));
    // The same call at the same hour always ends the same way (reloading changes nothing).
    expect(transmit(s, content, { action: 'sos' })).toEqual(
      transmit(s, content, { action: 'sos' }),
    );
  });

  it('follows the scenario: nobody comes during the lockdown, teams answer during a sweep', () => {
    // The shipped schedule (lockdown, sweeps), with a harmless quake so the radio survives it.
    const content = quietContent((c) => {
      c.config = structuredClone(shipped.config);
      c.scenario.durationDays = shipped.scenario.durationDays;
      c.config.radio.comms = { ...COMMS_DEFAULTS, ...ALWAYS };
    });
    const sealed = run(newGame([...KIT], {}, content, 7), 30, content);
    expect(listening(sealed, content).phase).toBe('lockdown');
    const s1 = run(transmit(sealed, content, { action: 'sos' }), 6, content);
    expect(content.radio.comms!.answers.sosLockdown).toContain(answers(s1).at(-1)!.message);
    expect(hatchRescueChance(s1, content)).toBe(0);

    // During a sweep, with the position known, the team may come to the hatch.
    const sweep = rescueSweeps(7, content)[0]!;
    const before = run(newGame([...KIT], {}, content, 7), (sweep.fromDay - 1) * 24, content);
    expect(listening(before, content).phase).toBe('sweepSoon');
    const located = run(transmit(before, content, { action: 'location' }), 6, content);
    expect(commsOf(located).located).toBe(true);
    const onSweep = run(located, sweep.fromDay * 24 - located.tick, content);
    expect(listening(onSweep, content).phase).toBe('sweepNow');
    expect(hatchRescueChance(onSweep, content)).toBeGreaterThan(0);
  });

  it('a team comes to the hatch during a sweep once the position is known', () => {
    const content = withComms({
      ...ALWAYS,
      hatchRescue: { hour: 11, chance: 1, perSos: 0, max: 1 },
    });
    const sweep = rescueSweeps(7, content)[0]!;
    const s0 = run(newGame([...KIT], {}, content, 7), (sweep.fromDay - 1) * 24, content);
    const s1 = advance(transmit(s0, content, { action: 'location' }), 72, content).state;
    expect(s1.status).toBe('rescued');
    const rescue = s1.events.filter((e) => e.eventId === 'radio-rescue');
    expect(rescue).toHaveLength(1);
    expect(s1.journal?.entries.at(-1)?.ending).toBe('rescued');
    expect(s1.journal?.entries.at(-1)?.paragraphs[0]).toMatch(/radio/i);
  });
});

describe('Radio comms: history, saves and the rest of the game', () => {
  it('keeps the history through save and load, and older saves still load and play', () => {
    const content = withComms(ALWAYS);
    const s1 = run(transmit(game(content), content, { action: 'sos' }), 6, content);
    const loaded = deserializeGame(serializeGame(s1, '2026-01-01T00:00:00Z')).state;
    expect(loaded.radio.comms).toEqual(s1.radio.comms);

    const old = structuredClone(game(content));
    delete old.radio.comms;
    const legacy = deserializeGame(serializeGame(old, '2026-01-01T00:00:00Z')).state;
    expect(commsOf(legacy).records).toEqual([]);
    expect(run(legacy, 48, content).status).toBe('running');
    expect(commsOf(transmit(legacy, content, { action: 'scan' })).records).toHaveLength(1);
  });

  it('never processes a call twice: cooldowns, one answer per call, replays match', () => {
    const content = withComms(ALWAYS);
    const s0 = game(content);
    const s1 = transmit(s0, content, { action: 'sos' });
    expect(transmit(s1, content, { action: 'sos' })).toBe(s1);
    expect(transmitBlocker(s1, content, 'sos')).toContain('24');
    const s2 = run(s1, 30, content);
    expect(answers(s2)).toHaveLength(1);
    const s3 = run(transmit(s2, content, { action: 'sos' }), 6, content);
    expect(answers(s3)).toHaveLength(2);
    // The decision history replays every call at its hour: the same game.
    const rebuilt = replay(
      { seed: s0.seed, purchased: [...KIT] },
      s3.decisionHistory,
      s3.tick,
      content,
    );
    expect(rebuilt.radio.comms).toEqual(s3.radio.comms);
    expect(rebuilt.events).toEqual(s3.events);
  });

  it('leaves the evening broadcasts and their hour unchanged', () => {
    const content = withComms(ALWAYS);
    const quiet = run(newGame([...KIT], {}, content, 7), 24 * 20, content);
    let busy = newGame([...KIT], {}, content, 7);
    for (let day = 0; day < 20; day++) {
      busy = run(busy, 6, content);
      if (!transmitBlocker(busy, content, 'sos')) busy = transmit(busy, content, { action: 'sos' });
      busy = run(busy, 24 - 6, content);
    }
    const broadcasts = (s: SimulationState) =>
      s.events
        .filter(
          (e) => e.category === 'radio' && !['outgoing', 'answer', 'scan'].includes(e.radio ?? ''),
        )
        .map((e) => [e.tick, e.message]);
    expect(broadcasts(busy)).toEqual(broadcasts(quiet));
    const hour = content.config.radio.broadcastHour;
    for (const e of busy.events.filter(
      (e) => e.category === 'radio' && !e.radio?.match(/out|answer|scan/),
    ))
      expect((e.tick + 6) % 24).toBe(hour);
    // Answers keep off the broadcast hour.
    for (const e of answers(busy)) expect((e.tick + 6) % 24).not.toBe(hour);
  });

  it('leaves the advertising untouched', () => {
    const content = withComms(ALWAYS);
    const s0 = game(content);
    const s1 = transmit(s0, content, { action: 'sos' });
    // Only the radio, the log and the decision history's record of the call change.
    const strip = (s: SimulationState) => ({
      ...s,
      radio: null,
      events: null,
      nextEventSeq: null,
      decisionHistory: null,
    });
    expect(strip(s1)).toEqual(strip(s0));
    expect(s1.decisionHistory.at(-1)).toEqual({
      tick: s0.tick,
      decisions: s0.decisions,
      transmit: [{ action: 'sos' }],
    });
    expect(s1.decisionHistory.some((r) => r.tripBonus)).toBe(false);
  });

  it('works the same with the shipped content (lockdown, earthquake texts)', () => {
    const s = setDecisions(
      createGame({ seed: 3, purchased: ['radio', 'foodMedium', 'waterMedium'] }, shipped),
      {},
      shipped,
    );
    const s1 = transmit(run(s, 3, shipped), shipped, { action: 'survivors' });
    expect(commsOf(s1).records).toHaveLength(1);
    expect(run(s1, 48, shipped).status).toBe('running');
  });
});
