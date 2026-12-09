import { describe, expect, it } from 'vitest';
import { removePlainBackground } from './background.ts';

/** A w×h picture: white, with a red square in the middle holding a white dot. */
function picture(w = 20, h = 20, bg = [255, 255, 255, 255]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const inside = x >= 5 && x < 15 && y >= 5 && y < 15;
      const dot = x === 10 && y === 10;
      d.set(dot ? [255, 255, 255, 255] : inside ? [200, 30, 30, 255] : bg, (y * w + x) * 4);
    }
  return d;
}
const alpha = (d: Uint8ClampedArray, x: number, y: number, w = 20) => d[(y * w + x) * 4 + 3];

describe('Removing a plain avatar background', () => {
  it('makes the background transparent but keeps the same colour inside the figure', () => {
    const d = picture();
    expect(removePlainBackground(d, 20, 20)).toBe(true);
    expect(alpha(d, 0, 0)).toBe(0);
    expect(alpha(d, 3, 10)).toBe(0);
    expect(alpha(d, 10, 10)).toBe(255); // The white dot inside the red square stays.
    expect(alpha(d, 7, 7)).toBe(255);
  });

  it('works with any plain colour', () => {
    const d = picture(20, 20, [20, 120, 40, 255]);
    expect(removePlainBackground(d, 20, 20)).toBe(true);
    expect(alpha(d, 0, 19)).toBe(0);
  });

  it('leaves pictures that are already transparent alone', () => {
    const d = picture();
    d[3] = 0;
    const before = d.slice();
    expect(removePlainBackground(d, 20, 20)).toBe(false);
    expect(d).toEqual(before);
  });

  it('leaves pictures without a plain background alone (a photo, a scene)', () => {
    const d = new Uint8ClampedArray(20 * 20 * 4);
    for (let i = 0; i < d.length; i += 4)
      d.set([(i * 37) % 256, (i * 91) % 256, (i * 13) % 256, 255], i);
    const before = d.slice();
    expect(removePlainBackground(d, 20, 20)).toBe(false);
    expect(d).toEqual(before);
  });
});
