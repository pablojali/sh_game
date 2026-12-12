import { describe, expect, it } from 'vitest';
import { defaultContent } from '@/data/content';
import type { EventLogEntry } from '@/types/event.types';
import { storyFor } from './eventStory';

const entry = (patch: Partial<EventLogEntry>): EventLogEntry => ({
  seq: 1,
  tick: 60 * 24 - 1,
  eventId: 'x',
  title: 'Title',
  message: 'Message',
  severity: 'info',
  category: 'milestone',
  origin: 'consequence',
  ...patch,
});

describe('storyFor', () => {
  it('ends the game with the rescue team at the hatch', () => {
    const story = storyFor(entry({ eventId: 'survived', speaker: 'general' }), defaultContent);
    expect(story).toMatchObject({
      scene: 'extraction',
      speaker: 'general',
      inPerson: true,
      tone: 'good',
      action: 'Leave the shelter',
    });
  });

  it('shows the haul on the street when a trip brings something back', () => {
    for (const outcome of ['cache', 'supplies', 'scraps']) {
      const story = storyFor(entry({ eventId: `expedition-${outcome}` }), defaultContent);
      expect(story?.image).toMatch(/loot/);
    }
    const empty = storyFor(entry({ eventId: 'expedition-nothing' }), defaultContent);
    expect(empty?.image).toBeUndefined();
    expect(empty?.scene).toBe('nothing');
  });

  it('leaves ordinary shelter events to the toasts', () => {
    expect(storyFor(entry({ eventId: 'power-outage' }), defaultContent)).toBeNull();
  });
});
