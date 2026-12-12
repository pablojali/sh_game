import { describe, expect, it } from 'vitest';
import { defaultContent } from '@/data/content';
import { rememberSessionMedia, sceneryMedia, visual } from './media';

describe('Visuals of a scenario', () => {
  it('has an opening moment, empty until a video is picked', () => {
    expect(defaultContent.scenery?.[0]).toEqual({ scene: 'opening', media: '' });
    expect(sceneryMedia(defaultContent, 'opening')).toBeUndefined();
    expect(sceneryMedia(defaultContent, 'cache')).toBe('loot');
  });

  it('reads the older photo field too', () => {
    expect(sceneryMedia({ scenery: [{ scene: 'hatch', photo: 'old' }] }, 'hatch')).toBe('old');
  });

  it('tells a video from a photo, and nothing from a missing name', () => {
    expect(visual('loot')).toMatchObject({ video: false });
    expect(visual('nope')).toBeNull();
    expect(visual(undefined)).toBeNull();
    rememberSessionMedia('videos', 'quake', 'blob:quake');
    expect(visual('quake')).toEqual({ url: 'blob:quake', video: true });
  });
});
