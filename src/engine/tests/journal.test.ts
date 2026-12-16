import { describe, expect, it } from 'vitest';
import type { ExpeditionOutcome } from '../../types/config.types.ts';
import type { SimulationContent, SimulationState } from '../../types/simulation.types.ts';
import {
  abandonJournal,
  journalEntries as allEntries,
  journalOf,
  SUPPLIES_PAGE_ID,
  writeReflection,
} from '../journal.ts';
import { deserializeGame, serializeGame } from '../SaveSerializer.ts';
import { advance, createGame, goOutside, replay } from '../SimulationEngine.ts';
import { getTimeInfo } from '../TimeEngine.ts';
import { defaultContent, newGame, quietContent, run } from './helpers.ts';

/** The three-day pages (and last pages): the stocktaking page of a new game left out. */
const journalEntries = (s: SimulationState) => allEntries(s).filter((e) => !e.kind);
const pages = (s: SimulationState) => journalEntries(s).length;

/** Advances hour by hour until a page is written (or `limit` hours pass). */
function untilPage(s: SimulationState, content: SimulationContent, limit = 24 * 4) {
  const before = pages(s);
  for (let i = 0; i < limit && pages(s) === before; i++) s = run(s, 1, content);
  return s;
}

/** Content where every trip outside comes back with supplies. */
const tripsFind = quietContent((c) => {
  for (const key of Object.keys(c.config.expedition.weights) as ExpeditionOutcome[])
    c.config.expedition.weights[key] = key === 'supplies' ? 1e6 : 0;
  c.config.expedition.rescuePerDay = 0;
  c.config.expedition.deathPerMissingHealth = 0;
  c.config.expedition.salvage.chance = { cache: 0, supplies: 0, scraps: 0 };
});

describe('Personal journal', () => {
  const content = quietContent();
  const bedtime = content.config.schedule.bedtimeHour;

  it('starts with a stocktaking page: food and water days eating and drinking little or well', () => {
    const s = newGame(['foodMedium', 'waterMedium', 'radio'], {}, content);
    const [page, ...rest] = allEntries(s);
    expect(rest).toEqual([]);
    expect(page).toMatchObject({ id: SUPPLIES_PAGE_ID, kind: 'supplies', fromDay: 1, toDay: 1 });
    const text = page?.paragraphs.join(' ') ?? '';
    const { config } = content;
    const kcal = s.resources.foodKcal;
    const perDay = config.human.nutrition.fullRationKcalPerDay;
    expect(text).toContain(`${String(Math.floor(kcal / (perDay * 0.5)))} days eating little`);
    expect(text).toContain(`${String(Math.floor(kcal / perDay))} days eating well`);
    const water = s.resources.potableWaterL;
    expect(text).toContain(`${String(Math.floor(water / 1.5))} days drinking 1.5 liters`);
    expect(text).toContain(`${String(Math.floor(water / 2.5))} days drinking 2.5 liters`);
    expect(text).toMatch(/Installed: .*radio/i);
    // The three-day pages keep their own numbering.
    const later = untilPage(s, content);
    expect(journalEntries(later)[0]).toMatchObject({ id: 'journal-0', period: 0, fromDay: 1 });
  });

  it('writes the first page as the survivor lies down on day 3, about days 1–3', () => {
    const start = newGame(undefined, {}, content);
    expect(pages(start)).toBe(0);
    const s = untilPage(start, content);
    const time = getTimeInfo(s.tick - 1, content.scenario);
    expect(time.dayNumber).toBe(3);
    expect(time.hourOfDay).toBe(bedtime);
    expect(s.human.asleep).toBe(true);
    const [entry] = journalEntries(s);
    expect(entry).toMatchObject({ id: 'journal-0', period: 0, fromDay: 1, toDay: 3, mood: null });
    expect(entry?.reflection).toBe('');
    expect(entry?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(entry?.paragraphs.join(' ').length).toBeGreaterThan(80);
    expect(entry?.title.length).toBeGreaterThan(0);
  });

  it('writes nothing before the third day, even through two nights of sleep', () => {
    const s = newGame(undefined, {}, content);
    // Day 3, the hour before bedtime: two nights slept already.
    const beforeBed = run(s, 2 * 24 + (bedtime - content.scenario.startHour), content);
    expect(getTimeInfo(beforeBed.tick, content.scenario).dayNumber).toBe(3);
    expect(pages(beforeBed)).toBe(0);
  });

  it('writes one page per three days: days 4–6 next, nothing in between', () => {
    let s = untilPage(newGame(undefined, {}, content), content);
    s = run(s, 2 * 24, content); // Into day 5's night.
    expect(pages(s)).toBe(1);
    s = untilPage(s, content);
    expect(pages(s)).toBe(2);
    expect(journalEntries(s)[1]).toMatchObject({ id: 'journal-1', fromDay: 4, toDay: 6 });
    s = run(s, 9 * 24, content);
    expect(journalEntries(s).map((e) => [e.fromDay, e.toDay])).toEqual([
      [1, 3],
      [4, 6],
      [7, 9],
      [10, 12],
      [13, 15],
    ]);
    expect(new Set(journalEntries(s).map((e) => e.id)).size).toBe(5);
  });

  it('never writes the same page twice: waking and lying down again, saving and reloading', () => {
    const s = untilPage(newGame(undefined, {}, content), content);
    // Woken in the night, back to sleep the next hour: still one page.
    const woken = { ...s, human: { ...s.human, asleep: false } };
    expect(pages(run(woken, 3, content))).toBe(1);
    // Saved mid-sleep and reloaded: the page is not written again.
    const reloaded = deserializeGame(serializeGame(s, '2026-01-01T00:00:00Z')).state;
    expect(pages(run(reloaded, 24, content))).toBe(1);
    // A replay of the same game writes exactly the same pages.
    const later = run(s, 4 * 24, content);
    const again = replay(
      { seed: later.seed, purchased: later.setup.purchased },
      later.decisionHistory,
      later.tick,
      content,
    );
    expect(journalEntries(again)).toEqual(journalEntries(later));
  });

  it('stops playback for a new page when asked to (the game screen opens the journal)', () => {
    const s = run(newGame(undefined, {}, content), 2 * 24, content);
    const result = advance(s, 24, content, { stopOnCritical: true });
    expect(result.interruptedBy).toBe('journal');
    expect(pages(result.state)).toBe(1);
    expect(result.state.human.asleep).toBe(true);
    // Without the option (tests, the simulator), time runs straight through.
    expect(advance(s, 24, content).interruptedBy).toBeNull();
  });

  it('tells the period from its real events: a trip outside, the aftershocks', () => {
    // The second period, past the quake of the first: out the next morning.
    let s = untilPage(newGame(undefined, {}, tripsFind), tripsFind);
    s = run(s, 12, tripsFind);
    s = goOutside(s, tripsFind);
    expect(s.expedition).not.toBeNull();
    s = untilPage(s, tripsFind);
    const entry = journalEntries(s)[1];
    const ids = entry?.moments.map((m) => m.eventId) ?? [];
    expect(ids).toContain('expedition-depart');
    expect(ids).toContain('expedition-supplies');
    // Routine notes stay out of the story.
    expect(ids).not.toContain('milestone');
    const text = entry?.paragraphs.join(' ') ?? '';
    expect(text).toMatch(/ruins/);
    expect(text).toMatch(/came back with (a good load of food|a little food)/);
    expect(entry?.title).toBe('Out into the ruins');
  });

  it('writes the details of a signal trip: mishaps, rescue signs, signals left', () => {
    const signals = quietContent((c) => {
      const e = c.config.expedition;
      for (const key of Object.keys(e.weights) as ExpeditionOutcome[])
        e.weights[key] = key === 'nothing' ? 1e6 : 0;
      e.rescuePerDay = 0;
      e.deathPerMissingHealth = 0;
      e.incidents.chancePerHour = 1;
      e.objectives.signals.evidencePerHour = 1;
      c.config.radio.sweeps.rescueWeight = 0;
    });
    let s = untilPage(newGame(undefined, {}, signals), signals);
    s = run(s, 12, signals);
    s = goOutside(s, signals, { hours: 2, objective: 'signals' });
    expect(s.expedition).not.toBeNull();
    s = untilPage(s, signals);
    const text = journalEntries(s)[1]?.paragraphs.join(' ') ?? '';
    expect(text).toMatch(/look for the rescue teams/);
    expect(text).toMatch(/On the way, /);
    expect(text).not.toMatch(/\bi \w/);
    expect(text).toMatch(/army marker/);
    expect(text).toMatch(/SOS in the rubble/);

    // The shipped earthquake: the first page tells of the quake itself.
    const quake = untilPage(newGame(undefined, {}, defaultContent, 7), defaultContent);
    const first = journalEntries(quake)[0];
    expect(first?.moments.map((m) => m.eventId)).toContain('earthquake');
    expect(first?.paragraphs.join(' ')).toMatch(/quake|shock/);
  });

  it('a quiet period still gets a short page about the routine', () => {
    let s = untilPage(newGame(undefined, {}, content), content);
    s = untilPage(s, content);
    const second = journalEntries(s)[1];
    expect(second?.moments.every((m) => m.category !== 'expedition')).toBe(true);
    expect(second?.paragraphs.length).toBeGreaterThanOrEqual(2);
  });

  it('survives a save and reload with every page, mood and reflection', () => {
    let s = untilPage(newGame(undefined, {}, content), content);
    s = writeReflection(s, 'journal-0', 'hopeful', '  Still here.  ', '2026-03-01T10:00:00.000Z');
    const back = deserializeGame(serializeGame(s, '2026-03-01T10:00:00.000Z')).state;
    expect(journalEntries(back)).toEqual(journalEntries(s));
    expect(journalEntries(back)[0]).toMatchObject({
      mood: 'hopeful',
      reflection: 'Still here.',
      editedAt: '2026-03-01T10:00:00.000Z',
    });
  });

  it('loads saves from before the journal: empty, then the next page on the calendar', () => {
    const old = run(newGame(undefined, {}, content), 4 * 24 + 2, content); // Day 5, morning.
    delete old.journal;
    const file = deserializeGame(serializeGame(old, '2026-01-01T00:00:00Z'));
    expect(journalEntries(file.state)).toEqual([]);
    expect(journalOf(file.state).dueDay).toBe(5); // Day 6 (0-based 5).
    const s = untilPage(file.state, content);
    expect(journalEntries(s)[0]).toMatchObject({ fromDay: 5, toDay: 6, period: 0 });
    expect(getTimeInfo(s.tick - 1, content.scenario).dayNumber).toBe(6);
  });

  it('keeps the player reflection and mood, optional and editable', () => {
    const s = untilPage(newGame(undefined, {}, content), content);
    const written = writeReflection(s, 'journal-0', 'determined', 'One day at a time.', 'T1');
    expect(journalEntries(written)[0]).toMatchObject({
      mood: 'determined',
      reflection: 'One day at a time.',
      editedAt: 'T1',
    });
    // The page itself is untouched by the player's note.
    expect(journalEntries(written)[0]?.paragraphs).toEqual(journalEntries(s)[0]?.paragraphs);
    const cleared = writeReflection(written, 'journal-0', null, '', 'T2');
    expect(journalEntries(cleared)[0]).toMatchObject({ mood: null, reflection: '' });
    const long = writeReflection(s, 'journal-0', 'calm', 'x'.repeat(5000), 'T3');
    expect(journalEntries(long)[0]?.reflection).toHaveLength(1000);
    const bogus = writeReflection(s, 'journal-0', 'ecstatic' as never, 'hm', 'T4');
    expect(journalEntries(bogus)[0]?.mood).toBeNull();
    expect(writeReflection(s, 'journal-9', 'calm', 'x', 'T5')).toBe(s);
    // The original state is not mutated.
    expect(journalEntries(s)[0]?.reflection).toBe('');
  });

  it('follows the same rule in every mode: easier or harder scenarios, longer or shorter', () => {
    const dayPairs = (c: SimulationContent) => {
      let s = newGame(['foodLittle', 'waterLittle'], {}, c);
      s = run(s, 10 * 24, c);
      return journalEntries(s).map((e) => [e.fromDay, e.toDay]);
    };
    const easy = quietContent((c) => {
      c.scenario.durationDays = 30;
      c.scenario.defaultBudget = 20000;
    });
    const hard = quietContent((c) => {
      c.scenario.durationDays = 120;
      c.scenario.defaultBudget = 3000;
      c.config.expedition.lockdownFraction = 1 / 3;
    });
    expect(dayPairs(easy)).toEqual([
      [1, 3],
      [4, 6],
      [7, 9],
    ]);
    expect(dayPairs(hard)).toEqual(dayPairs(easy));
  });

  it('is written in a voice that fits any character: first person, no gendered words', () => {
    const gendered = /\b(he|she|him|his|her|hers|himself|herself|man|woman)\b/i;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      let s = newGame(
        ['medicalSupplies', 'foodLittle', 'waterLittle', 'radio'],
        {},
        defaultContent,
        seed,
      );
      s = run(s, 30 * 24, defaultContent);
      for (const entry of journalEntries(s)) {
        const text = [entry.title, ...entry.paragraphs].join(' ');
        expect(text).not.toMatch(gendered);
        expect(text).toMatch(/\b(I|me|my)\b/);
      }
    }
  });

  it('ends with a last page when the survivor is rescued at the hatch', () => {
    const short = quietContent((c) => {
      c.scenario.durationDays = 5;
    });
    const s = run(newGame(undefined, {}, short), 6 * 24, short);
    expect(s.status).toBe('survived');
    const last = journalEntries(s).at(-1);
    expect(last).toMatchObject({ ending: 'survived', title: 'Out of the shelter', toDay: 5 });
    expect(last?.fromDay).toBe(4);
    expect(last?.paragraphs.join(' ')).toMatch(/five days underground/i);
    expect(journalEntries(s).filter((e) => e.ending)).toHaveLength(1);
  });

  it('ends with a last page when a trip outside ends in a rescue', () => {
    const rescue = quietContent((c) => {
      for (const key of Object.keys(c.config.expedition.weights) as ExpeditionOutcome[])
        c.config.expedition.weights[key] = key === 'rescued' ? 1e6 : 0;
      c.config.expedition.rescuePerDay = 0;
    });
    let s = untilPage(newGame(undefined, {}, rescue), rescue);
    s = goOutside(run(s, 12, rescue), rescue);
    s = run(s, 24, rescue);
    expect(s.status).toBe('rescued');
    const last = journalEntries(s).at(-1);
    expect(last).toMatchObject({ ending: 'rescued', title: 'Rescued', period: 1 });
    expect(last?.moments.map((m) => m.eventId)).toContain('expedition-rescued');
  });

  it('ends with a last page when the player abandons the game, only once', () => {
    const s = run(untilPage(newGame(undefined, {}, content), content), 30, content);
    const left = abandonJournal(s, content);
    const last = journalEntries(left).at(-1);
    expect(last).toMatchObject({ ending: 'abandoned', title: 'The last page', period: 1 });
    expect(last?.fromDay).toBe(4);
    expect(last?.toDay).toBe(getTimeInfo(s.tick - 1, content.scenario).dayNumber);
    expect(abandonJournal(left, content)).toBe(left);
    expect(journalEntries(s)).toHaveLength(1); // Not mutated.
    // A finished game is not abandoned.
    expect(abandonJournal({ ...s, status: 'deceased' }, content).journal).toBe(s.journal);
    // No regular page after the last one.
    expect(journalEntries(run(left, 6 * 24, content)).at(-1)?.ending).toBe('abandoned');
  });

  it('records the survivor chosen at the start, a man by default', () => {
    const woman = createGame({ seed: 3, purchased: [], gender: 'female' }, content);
    expect(woman.character).toEqual({ gender: 'female' });
    expect(createGame({ seed: 3, purchased: [] }, content).character).toEqual({ gender: 'male' });
    // Same rules, same story either way.
    const pagesOf = (g: SimulationState) => journalEntries(run(g, 7 * 24, content));
    const man = createGame({ seed: 3, purchased: [], gender: 'male' }, content);
    expect(pagesOf(woman)).toEqual(pagesOf(man));
  });
});
