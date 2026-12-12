import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { InterferenceConfig } from '../../types/config.types.ts';
import type { EventLogEntry } from '../../types/event.types.ts';
import type { SimulationContent, SimulationState } from '../../types/simulation.types.ts';
import {
  airConditions,
  COMMS_DEFAULTS,
  fragment,
  heardText,
  INTERFERENCE_DEFAULTS,
  receive,
} from '../interference.ts';
import {
  commsOf,
  commsRescueWeight,
  hatchRescueChance,
  replyable,
  transmit,
} from '../RadioComms.ts';
import { dateLabel, rescueSweeps } from '../RadioEngine.ts';
import { radioKind } from '../radioKind.ts';
import { deserializeGame, serializeGame } from '../SaveSerializer.ts';
import { replay } from '../SimulationEngine.ts';
import { say } from '../text.ts';
import { CLEAR_AIR, newGame, quietContent, run } from './helpers.ts';

const KIT = ['solarPanels', 'batteryStorage', 'radio', 'foodLots', 'waterLots'] as const;
const SEED = 7;

type Band = 'clear' | 'partial' | 'garbled' | 'unintelligible' | 'lost';

/** Incoming bands that make every message come through as `band`. */
function incoming(band: Band): InterferenceConfig['incoming'] {
  const none = {
    clear: 0,
    partial: 0,
    garbled: 0,
    garbledWeak: 0,
    unintelligible: 0,
    unintelligibleWeak: 0,
  };
  if (band === 'lost') return none;
  return { ...none, [band]: 100 };
}

/** Outgoing bands that make every call picked up understood `how`. */
function outgoing(how: 'full' | 'partial' | 'none'): InterferenceConfig['outgoing'] {
  if (how === 'full') return { full: 1, fullPerClarity: 0, partial: 0 };
  if (how === 'partial') return { full: 0, fullPerClarity: 0, partial: 1 };
  return { full: 0, fullPerClarity: 0, partial: 0 };
}

const always = {
  sos: { detect: 1, answer: 1 },
  location: { detect: 1, answer: 1 },
  survivors: { detect: 1, answer: 1 },
  reply: { detect: 1, answer: 1 },
};

/** Content where the air is forced: incoming messages as `rx`, calls understood `heard`. */
function air(
  rx: Band = 'clear',
  heard: 'full' | 'partial' | 'none' = 'full',
  more?: Partial<typeof COMMS_DEFAULTS>,
): SimulationContent {
  return quietContent((c) => {
    c.config.radio.comms = {
      ...COMMS_DEFAULTS,
      chances: always,
      crowded: { days: 0, factor: 1 },
      listening: { lockdown: 1, open: 1, sweepSoon: 1, sweepNow: 1 },
      ...more,
      interference: { ...CLEAR_AIR, incoming: incoming(rx), outgoing: outgoing(heard) },
    };
  });
}

/** The real interference (shipped bands), with the calls themselves always picked up. */
const realAir = quietContent((c) => {
  c.config.radio.comms = { ...COMMS_DEFAULTS, chances: always };
});

const sweep = rescueSweeps(SEED, air()).at(0)!;
/** The evening a sweep is announced (its first notice), at 21:00. */
const announceTick = (content: SimulationContent) =>
  (sweep.fromDay - content.config.radio.sweeps.noticeDays) * 24 + 15;

function toAnnouncement(content: SimulationContent): SimulationState {
  return run(newGame([...KIT], {}, content, SEED), announceTick(content), content);
}

const lastBroadcast = (s: SimulationState): EventLogEntry =>
  [...s.events].reverse().find((e) => e.eventId === 'radio')!;
const answers = (s: SimulationState) => s.events.filter((e) => e.eventId === 'radio-answer');
const game = (content: SimulationContent) => run(newGame([...KIT], {}, content, SEED), 30, content);

describe('Signal quality', () => {
  it('follows the radio, the power and the static of the hour, not luck', () => {
    const content = quietContent();
    const s = run(newGame([...KIT], {}, content, SEED), 24 * 8, content);
    const fine = airConditions(s, content);
    expect(fine.quality).toBe('clear');
    expect(airConditions(s, content)).toEqual(fine);

    const worn = structuredClone(s);
    worn.shelter.equipment.radio.condition = 30;
    worn.resources.batteryWh = 0;
    worn.shelter.power.solarW = 0;
    expect(['weak', 'veryWeak']).toContain(airConditions(worn, content).quality);
    expect(airConditions(worn, content).clarity).toBeLessThan(fine.clarity);

    // The first days the channels are jammed; an aftershock adds static.
    const jammed = run(newGame([...KIT], {}, content, SEED), 2, content);
    expect(airConditions(jammed, content).static).toBeGreaterThan(0);
    const shaken = structuredClone(s);
    shaken.events.push({ ...s.events[0]!, eventId: 'aftershock', tick: s.tick, seq: 999 });
    expect(airConditions(shaken, content).static).toBeGreaterThan(fine.static);

    const broken = structuredClone(s);
    broken.shelter.equipment.radio.failed = true;
    expect(airConditions(broken, content).quality).toBe('lost');
  });
});

describe('Incoming transmissions', () => {
  it('a clear broadcast carries everything: the dates are learned', () => {
    const content = air('clear');
    const s = toAnnouncement(content);
    const b = lastBroadcast(s);
    expect(b.radio).toBe('sweep');
    expect(b.reception).toBeUndefined();
    expect(b.message).toContain(dateLabel(sweep.fromDay, content));
    expect(s.radio.knownSweeps).toContainEqual(sweep);
  });

  it('a weak signal brings fewer clear messages (same rolls, worse air)', () => {
    const content = quietContent();
    const s = run(newGame([...KIT], {}, content, SEED), 24 * 8, content);
    const weak = structuredClone(s);
    weak.shelter.equipment.radio.condition = 30;
    weak.resources.batteryWh = 0;
    weak.shelter.power.solarW = 0;
    const share = (state: SimulationState, band: Band) =>
      Array.from({ length: 400 }, (_, i) => receive(state, content, 'test', i)).filter(
        (r) => r === band,
      ).length;
    expect(share(weak, 'clear')).toBeLessThan(share(s, 'clear'));
    expect(share(weak, 'lost') + share(weak, 'unintelligible')).toBeGreaterThan(
      share(s, 'lost') + share(s, 'unintelligible'),
    );
    // Clear transmissions stay possible, and most are clear on a good radio.
    expect(share(weak, 'clear')).toBeGreaterThan(0);
    expect(share(s, 'clear')).toBeGreaterThan(300);
  });

  it('a partial message loses exactly the facts, and can be recovered later', () => {
    const partial = air('partial');
    const s = toAnnouncement(partial);
    const b = lastBroadcast(s);
    expect(b.reception).toBe('partial');
    expect(b.message).toContain(say('log.rxGap'));
    expect(b.message).not.toContain(dateLabel(sweep.fromDay, partial));
    // The rest of the words came through: it is not a full message with a label.
    expect(b.message).not.toBe(say('log.rxUnintelligible'));
    expect(s.radio.knownSweeps).not.toContainEqual(sweep);
    // An unclear message can still be answered.
    expect(replyable(s, partial)?.entry.seq).toBe(b.seq);
    // The announcement is repeated the next evening: heard clearly, the dates are learned.
    const clear = air('clear');
    const next = run(s, 24, clear);
    expect(next.radio.knownSweeps).toContainEqual(sweep);
  });

  it('heavy interference leaves only fragments', () => {
    const content = air('garbled');
    const b = lastBroadcast(toAnnouncement(content));
    expect(b.reception).toBe('garbled');
    expect(b.message).toContain(say('log.rxGap'));
    expect(b.message).not.toContain(dateLabel(sweep.fromDay, content));
  });

  it('an unintelligible message is only a voice: no news, no speaker, no reply', () => {
    const content = air('unintelligible');
    const s = toAnnouncement(content);
    const b = lastBroadcast(s);
    expect(b.reception).toBe('unintelligible');
    expect(b.message).toBe(say('log.rxUnintelligible'));
    expect(b.speaker).toBeUndefined();
    expect(b.title).toBe(say('log.radioPlain'));
    expect(radioKind(b)).toBe('chatter');
    expect(s.radio.knownSweeps).not.toContainEqual(sweep);
    expect(replyable(s, content)).toBeNull();
    // A situation report nobody could make out is not counted as heard: it goes out again.
    expect(s.radio.reportsHeard ?? 0).toBe(0);
  });

  it('a lost broadcast is only static; a lost answer is sent again', () => {
    const lost = air('lost');
    const s = toAnnouncement(lost);
    const b = lastBroadcast(s);
    expect(b.reception).toBe('lost');
    expect(b.message).toBe(say('log.rxNothing'));
    expect(s.radio.messagesHeard).toBe(0); // nothing came through any evening

    const s1 = transmit(game(lost), lost, { action: 'sos' });
    const s2 = run(s1, 4 + 2 * INTERFERENCE_DEFAULTS.retryHours, lost);
    // Tried twice more, then it comes in as noise once: never twice, never dropped silently.
    const got = answers(s2);
    expect(got).toHaveLength(1);
    expect(got[0]!.reception).toBe('unintelligible');
    expect(commsOf(s2).pending).toHaveLength(0);
    expect(answers(run(s2, 24, lost))).toHaveLength(1);
  });
});

describe('Outgoing transmissions', () => {
  it('understood in full: answered, and the call counts', () => {
    const content = air('clear', 'full');
    const s1 = transmit(game(content), content, { action: 'sos' });
    expect(commsOf(s1).records.at(-1)).toMatchObject({ result: 'awaiting', understood: 'full' });
    expect(commsOf(s1).sosHeard).toBe(1);
    const s2 = run(s1, 6, content);
    expect(content.radio.comms!.answers.sos).toContain(answers(s2)[0]!.message);
  });

  it('understood in part: they ask to repeat, and nothing counts', () => {
    const content = air('clear', 'partial');
    const s1 = transmit(game(content), content, { action: 'sos' });
    const record = commsOf(s1).records.at(-1)!;
    expect(record.understood).toBe('partial');
    expect(commsOf(s1).sosHeard).toBe(0);
    expect(commsOf(s1).pending[0]!.topic).toBe('sosPartial');
    expect(s1.events.at(-1)!.message).toContain(say('log.commsResultPartial'));
    const s2 = run(s1, 6, content);
    expect(content.radio.comms!.answers.sosPartial).toContain(answers(s2)[0]!.message);
    expect(commsOf(s2).sosHeard).toBe(0);

    // A position understood in part is not a position: no team can come.
    const s3 = run(transmit(game(content), content, { action: 'location' }), 6, content);
    expect(commsOf(s3).located).toBe(false);
    expect(content.radio.comms!.answers.locationPartial).toContain(answers(s3)[0]!.message);
  });

  it('picked up but not understood: no answer, no effect', () => {
    const content = air('clear', 'none');
    const s1 = transmit(game(content), content, { action: 'sos' });
    expect(commsOf(s1).records.at(-1)).toMatchObject({ result: 'garbled', understood: 'none' });
    expect(commsOf(s1).pending).toHaveLength(0);
    expect(commsOf(s1).sosHeard).toBe(0);
    expect(s1.events.at(-1)!.message).toContain(say('log.commsResultGarbled'));
  });

  it('not picked up at all', () => {
    const content = air('clear', 'full', {
      chances: { ...always, sos: { detect: 0, answer: 1 } },
    });
    const s1 = transmit(game(content), content, { action: 'sos' });
    const record = commsOf(s1).records.at(-1)!;
    expect(record.result).toBe('lost');
    expect(record.understood).toBeUndefined();
  });

  it('only what was understood feeds the rescue', () => {
    const full = air('clear', 'full');
    const half = air('clear', 'partial');
    const sFull = run(transmit(game(full), full, { action: 'sos' }), 6, full);
    const sHalf = run(transmit(game(half), half, { action: 'sos' }), 6, half);
    expect(commsRescueWeight(sFull, full)).toBeGreaterThan(0);
    expect(commsRescueWeight(sHalf, half)).toBe(0);

    // During a sweep: a confirmed position may bring a team; a broken one never does.
    const atSweep = (content: SimulationContent) =>
      run(newGame([...KIT], {}, content, SEED), (sweep.fromDay - 1) * 24, content);
    const located = run(transmit(atSweep(full), full, { action: 'location' }), 6, full);
    const broken = run(transmit(atSweep(half), half, { action: 'location' }), 6, half);
    const onSweep = (s: SimulationState, c: SimulationContent) =>
      run(s, sweep.fromDay * 24 - s.tick, c);
    expect(hatchRescueChance(onSweep(located, full), full)).toBeGreaterThan(0);
    expect(hatchRescueChance(onSweep(broken, half), half)).toBe(0);
  });

  it('a garbled scan registers nothing; a partly heard group can still be answered', () => {
    const noise = air('unintelligible', 'full', { scan: { group: 1, relay: 0 } });
    const s1 = transmit(game(noise), noise, { action: 'scan' });
    expect(commsOf(s1).records.at(-1)!.result).toBe('garbled');
    expect(commsOf(s1).groups).toEqual([]);

    const part = air('partial', 'full', { scan: { group: 1, relay: 0 } });
    const s2 = transmit(game(part), part, { action: 'scan' });
    const heard = s2.events.at(-1)!;
    expect(heard.reception).toBe('partial');
    expect(heard.message).toContain(say('log.rxGap'));
    expect(replyable(s2, part)?.replies.length).toBeGreaterThan(0);

    // The relay heard in part: the next sweep's dates are not learned.
    const relay = air('partial', 'full', { scan: { group: 0, relay: 1 } });
    const s0 = run(newGame([...KIT], {}, relay, SEED), (sweep.fromDay - 5) * 24, relay);
    const s3 = transmit(s0, relay, { action: 'scan' });
    expect(s3.radio.knownSweeps).not.toContainEqual(sweep);
    expect(s3.events.at(-1)!.message).not.toContain(dateLabel(sweep.fromDay, relay));
  });
});

describe('Partial messages: words', () => {
  it('drops pieces in every script, always keeping and losing something', () => {
    const gap = say('log.rxGap');
    for (const text of [
      'Search and Rescue, team four. We will sweep your district tomorrow. Get to the surface.',
      '搜救队第四组。我们明天将搜索你所在的地区，请到地面上来。',
      '捜索救助隊第四班。明日、あなたの地区を捜索する。地上に出てください。',
    ]) {
      for (const heavy of [false, true]) {
        const out = fragment(text, SEED, heavy, 'x');
        expect(out).toContain(gap);
        expect(out).not.toBe(text);
        expect(out.replaceAll(gap, '').trim().length).toBeGreaterThan(0);
        expect(fragment(text, SEED, heavy, 'x')).toBe(out);
      }
    }
  });

  it('a partial message with facts loses the facts, keeps the rest', () => {
    const text = heardText('partial', 'Drop at {place} at dawn.', { place: 'the stadium' }, 1, 'a');
    expect(text).not.toContain('stadium');
    expect(text).toContain('at dawn.');
    expect(heardText('clear', 'Drop at {place}.', { place: 'the stadium' }, 1, 'a')).toBe(
      'Drop at the stadium.',
    );
  });
});

describe('Determinism, saves and replay', () => {
  /** A game with real interference and calls of every kind, over a couple of weeks. */
  function busyGame(): SimulationState {
    let s = run(newGame([...KIT], {}, realAir, SEED), 30, realAir);
    for (let day = 0; day < 14; day++) {
      for (const action of ['sos', 'survivors', 'scan', 'location'] as const)
        s = transmit(s, realAir, { action });
      const target = replyable(s, realAir);
      if (target)
        s = transmit(s, realAir, {
          action: 'reply',
          reply: target.replies[0]!,
          replyTo: target.entry.seq,
        });
      s = run(s, 24, realAir);
    }
    return s;
  }
  const busy = busyGame();

  it('has every kind of reception in a real game', () => {
    const seen = new Set(busy.events.filter((e) => e.category === 'radio').map((e) => e.reception));
    expect(seen.has(undefined)).toBe(true);
    expect(seen.size).toBeGreaterThan(1);
  });

  it('a reload changes nothing: partial messages keep their gaps, outcomes stay', () => {
    const loaded = deserializeGame(serializeGame(busy, '2026-01-01T00:00:00Z')).state;
    expect(loaded.events).toEqual(busy.events);
    expect(loaded.radio).toEqual(busy.radio);
    // Going on from the save is the same as going on from the game.
    const a = run(transmit(busy, realAir, { action: 'sos' }), 48, realAir);
    const b = run(transmit(loaded, realAir, { action: 'sos' }), 48, realAir);
    expect(b.events).toEqual(a.events);
    expect(b.radio).toEqual(a.radio);
  });

  it('replaying the decisions gives the same game, word for word', () => {
    const rebuilt = replay(
      { seed: SEED, purchased: [...KIT] },
      busy.decisionHistory,
      busy.tick,
      realAir,
    );
    expect(rebuilt.events).toEqual(busy.events);
    expect(rebuilt.radio).toEqual(busy.radio);
    expect(rebuilt.resources).toEqual(busy.resources);
  });

  it('never processes anything twice', () => {
    // One answer per call at most, and every gift once.
    const ids = commsOf(busy).records.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    const answered = commsOf(busy).records.filter((r) => r.answerSeq !== undefined);
    expect(new Set(answered.map((r) => r.answerSeq)).size).toBe(answered.length);
    expect(new Set(commsOf(busy).gifts).size).toBe(commsOf(busy).gifts.length);
    const seqs = busy.events.map((e) => e.seq);
    expect(new Set(seqs).size).toBe(seqs.length);
    // Sending again at once is refused (cooldowns are unchanged).
    const sent = transmit(busy, realAir, { action: 'sos' });
    expect(sent).not.toBe(busy);
    expect(transmit(sent, realAir, { action: 'sos' })).toBe(sent);
  });
});

describe('The rest of the radio', () => {
  it('keeps the 20:00 schedule: the same evenings, only the words differ', () => {
    const clear = air('clear');
    const days = 60;
    const evenings = (content: SimulationContent) =>
      run(newGame([...KIT], {}, content, SEED), days * 24, content)
        .events.filter((e) => e.eventId === 'radio')
        .map((e) => [e.tick, e.radio]);
    const withStatic = evenings(realAir);
    expect(withStatic).toEqual(evenings(clear));
    const hour = clear.config.radio.broadcastHour;
    for (const [tick] of withStatic) expect(((tick as number) + 6) % 24).toBe(hour);
  });

  it('leaves the advertising alone', () => {
    const s0 = game(realAir);
    const s1 = transmit(s0, realAir, { action: 'sos' });
    const strip = (s: SimulationState) => ({
      ...s,
      radio: null,
      events: null,
      nextEventSeq: null,
      decisionHistory: null,
    });
    expect(strip(s1)).toEqual(strip(s0));
    expect(s1.decisionHistory.some((r) => r.tripBonus)).toBe(false);
  });

  it('has every new text in all seven languages', () => {
    const LOG = [
      'rxGap',
      'rxStatic',
      'rxBreaking',
      'rxFragments',
      'rxVoiceLost',
      'rxInterrupted',
      'rxUnintelligible',
      'rxNothing',
      'commsResultPartial',
      'commsResultGarbled',
      'commsResultScanGarbled',
    ];
    const UI = [
      'qualityClear',
      'qualityWeak',
      'qualityVeryWeak',
      'qualityInterference',
      'qualityLost',
      'rxPartial',
      'rxGarbled',
      'rxUnintelligible',
      'rxLost',
      'rxMissing',
      'statusPartial',
      'statusGarbled',
    ];
    const TOPICS = ['sosPartial', 'locationPartial', 'sayAgain'];
    const read = (path: string) =>
      JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as Record<
        string,
        Record<string, string>
      >;
    const script = read('../../data/radio/earthquake-radio.json') as unknown as {
      comms: { answers: Record<string, string[]> };
    };
    for (const locale of ['en', 'es', 'de', 'fr', 'pt', 'zh', 'ja']) {
      const texts = read(`../../data/i18n/${locale}.json`);
      for (const k of LOG) expect(texts.log?.[k], `${locale} log.${k}`).toBeTruthy();
      for (const k of UI) expect(texts.comms?.[k], `${locale} comms.${k}`).toBeTruthy();
      for (const topic of TOPICS) {
        const lines = script.comms.answers[topic] ?? [];
        expect(lines.length, topic).toBeGreaterThan(0);
        if (locale === 'en') continue;
        const local = read(`../../data/i18n/earthquake/${locale}.json`).earthquakeRadio ?? {};
        lines.forEach((_, i) =>
          expect(local[`comms.answers.${topic}.${i}`], `${locale} ${topic}.${i}`).toBeTruthy(),
        );
      }
    }
  });
});
