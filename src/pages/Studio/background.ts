/**
 * Avatars sit on the game's backgrounds, so they need a transparent one. Pictures often come
 * with a plain white (or any plain) background instead: this removes it, working from the edges
 * inwards (a flood fill), so the same colour inside the figure (a white collar) is kept. The
 * outline is softened over a few shades so it does not look cut out.
 */

/** How far a colour may be from the background's and still count as background. */
const TOLERANCE = 38;
/** Beyond the tolerance, colours up to this far fade from transparent to opaque (the outline). */
const FEATHER = 60;

const dist = (d: Uint8ClampedArray, i: number, c: readonly number[]) =>
  Math.max(
    Math.abs((d[i] ?? 0) - (c[0] ?? 0)),
    Math.abs((d[i + 1] ?? 0) - (c[1] ?? 0)),
    Math.abs((d[i + 2] ?? 0) - (c[2] ?? 0)),
  );

/**
 * Makes a plain background transparent, in place (RGBA pixels, `w` × `h`). Leaves the picture
 * alone and returns false when it already has transparency or its edges are not one plain
 * colour.
 */
export function removePlainBackground(d: Uint8ClampedArray, w: number, h: number): boolean {
  for (let i = 3; i < d.length; i += 4) if ((d[i] ?? 255) < 250) return false;

  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);

  // The most common edge colour (in coarse steps) is the background candidate.
  const counts = new Map<number, number>();
  for (const p of edge) {
    const i = p * 4;
    const key = (((d[i] ?? 0) >> 4) << 8) | (((d[i + 1] ?? 0) >> 4) << 4) | ((d[i + 2] ?? 0) >> 4);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = 0;
  let bestCount = 0;
  for (const [key, n] of counts) if (n > bestCount) [best, bestCount] = [key, n];
  const sample = edge.filter((p) => {
    const i = p * 4;
    const key = (((d[i] ?? 0) >> 4) << 8) | (((d[i + 1] ?? 0) >> 4) << 4) | ((d[i + 2] ?? 0) >> 4);
    return key === best;
  });
  const bg = [0, 1, 2].map(
    (c) => sample.reduce((sum, p) => sum + (d[p * 4 + c] ?? 0), 0) / Math.max(1, sample.length),
  );
  // A plain background covers most of the edge; a photo or a scene does not.
  const plain = edge.filter((p) => dist(d, p * 4, bg) <= TOLERANCE).length;
  if (plain < edge.length * 0.5) return false;

  // Flood fill from the edges through background-coloured pixels.
  const removed = new Uint8Array(w * h);
  const queue: number[] = [];
  for (const p of edge)
    if (!removed[p] && dist(d, p * 4, bg) <= TOLERANCE) {
      removed[p] = 1;
      queue.push(p);
    }
  for (let q = 0; q < queue.length; q++) {
    const p = queue[q] ?? 0;
    const x = p % w;
    const y = (p - x) / w;
    for (const n of [
      x > 0 ? p - 1 : -1,
      x < w - 1 ? p + 1 : -1,
      y > 0 ? p - w : -1,
      y < h - 1 ? p + w : -1,
    ]) {
      if (n < 0 || removed[n] || dist(d, n * 4, bg) > TOLERANCE) continue;
      removed[n] = 1;
      queue.push(n);
    }
  }

  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    if (removed[p]) {
      d[i + 3] = 0;
      continue;
    }
    // Soften the outline: pixels next to the background, close to its colour, fade out.
    const x = p % w;
    const touching =
      (x > 0 && removed[p - 1]) ||
      (x < w - 1 && removed[p + 1]) ||
      (p >= w && removed[p - w]) ||
      (p < w * (h - 1) && removed[p + w]);
    if (!touching) continue;
    const k = Math.min(1, Math.max(0, (dist(d, i, bg) - TOLERANCE) / FEATHER));
    d[i + 3] = Math.round(255 * (0.35 + 0.65 * k));
  }
  return true;
}
