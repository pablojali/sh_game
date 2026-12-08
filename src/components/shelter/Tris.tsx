import { memo } from 'react';
import type { Tri } from './lowpoly';

/** Renders triangles; each one stroked in its own colour so no seams show between them. */
export const Tris = memo(function Tris({ tris }: { tris: readonly Tri[] }) {
  return (
    <>
      {tris.map(([p, f], i) => (
        <polygon key={i} points={p} fill={f} stroke={f} strokeWidth=".7" strokeLinejoin="round" />
      ))}
    </>
  );
});
