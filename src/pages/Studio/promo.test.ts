import { describe, expect, it } from 'vitest';
import { inboxExtension, INBOX_FILE, PROMO_FILE } from '../../../studio-server/inbox';
import { promoName, uploadsOf } from './promo';

const head = (s: string, ...bytes: number[]) =>
  Uint8Array.from([...bytes, ...[...s].map((c) => c.charCodeAt(0))]);

describe('Studio promo videos', () => {
  it('takes voice-overs as well as videos', () => {
    expect(inboxExtension(head('ID3\x04\x00\x00\x00\x00\x00\x00\x00\x00'))).toBe('mp3');
    expect(inboxExtension(head('\x00\x00\x00\x00', 0xff, 0xfb))).toBe('mp3');
    expect(inboxExtension(head('RIFF\x00\x00\x00\x00WAVEfmt '))).toBe('wav');
    expect(inboxExtension(head('OggS\x00\x02\x00\x00\x00\x00\x00\x00'))).toBe('ogg');
    expect(inboxExtension(head('\x00\x00\x00\x20ftypM4A \x00\x00'))).toBe('m4a');
    expect(inboxExtension(head('\x00\x00\x00\x20ftypisom\x00\x00'))).toBe('mp4');
    expect(INBOX_FILE.test('promo-exploration-voice-es.mp3')).toBe(true);
    expect(PROMO_FILE.test('exploration-9x16-es.mp4')).toBe(true);
    expect(PROMO_FILE.test('../secret.mp4')).toBe(false);
  });

  it('names the uploads and finds them in the inbox', () => {
    expect(promoName(' Exploration ')).toBe('exploration');
    expect(promoName('two words')).toBeNull();
    expect(promoName('a'.repeat(21))).toBeNull();
    const files = [
      { name: 'promo-x-video.mp4', size: 1 },
      { name: 'man-walk.webm', size: 1 },
    ];
    expect(uploadsOf(files).map((f) => f.name)).toEqual(['promo-x-video.mp4']);
  });
});
