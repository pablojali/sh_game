import { describe, expect, it } from 'vitest';
import type { EventLogEntry } from '@/types/event.types';
import { radioScript, spoken } from './radioScript';

const entry = (over: Partial<EventLogEntry>): EventLogEntry => ({
  eventId: 'radio',
  title: 'Radio',
  message: '',
  severity: 'info',
  category: 'radio',
  origin: 'random',
  seq: 1,
  tick: 14,
  ...over,
});

const GAP = '[…]';
const CUES = ['Heavy static.', 'Signal breaking up.'];

describe('Radio voice: what is read aloud', () => {
  it('reads only what comes in over the air', () => {
    expect(spoken(entry({ radio: 'sweep' }))).toBe(true);
    expect(spoken(entry({ radio: 'answer', eventId: 'radio-answer' }))).toBe(true);
    expect(spoken(entry({ radio: 'scan', eventId: 'radio-scan' }))).toBe(true);
    expect(spoken(entry({ radio: 'outgoing', eventId: 'radio-out' }))).toBe(false);
    expect(spoken(entry({ category: 'health' }))).toBe(false);
  });

  it('reads a clear message whole, by its speaker, without quotation marks', () => {
    const s = radioScript(entry({ message: '“Copy. Stand by.”', speaker: 'rescue' }), GAP, CUES);
    expect(s).toEqual({ pieces: ['Copy. Stand by.'], speaker: 'rescue', air: 'clear' });
  });

  it('plays the interference cue as static and breaks the voice at every gap', () => {
    const s = radioScript(
      entry({
        reception: 'partial',
        message: 'Signal breaking up. We will sweep from […] to […]. Get to the surface.',
      }),
      GAP,
      CUES,
    );
    expect(s.air).toBe('partial');
    expect(s.pieces).toEqual(['We will sweep from', 'to', 'Get to the surface.']);
    expect(s.pieces.join(' ')).not.toContain('breaking up');
  });

  it('works for languages written without spaces', () => {
    const s = radioScript(
      entry({ reception: 'garbled', message: '信号断断续续。 搜救队[……]明天到达。' }),
      '[……]',
      ['信号断断续续。'],
    );
    expect(s.pieces).toEqual(['搜救队', '明天到达。']);
  });

  it('says nothing when nothing could be made out (static only)', () => {
    for (const reception of ['unintelligible', 'lost'] as const) {
      const s = radioScript(
        entry({ reception, message: 'A voice…', speaker: 'anchor' }),
        GAP,
        CUES,
      );
      expect(s.pieces).toEqual([]);
      expect(s.air).toBe(reception);
    }
  });
});
