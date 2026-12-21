/**
 * The studio build's `_headers`: the same as the public game's, except that the studio may be
 * shown inside studio.deuxdrapeaux.eu (the shared studios page), so instead of
 * `X-Frame-Options: DENY` it allows framing by itself and that page only. The public game keeps
 * DENY.
 */
export const STUDIO_FRAME_ANCESTORS =
  "Content-Security-Policy: frame-ancestors 'self' https://studio.deuxdrapeaux.eu";

export function studioHeaders(publicHeaders: string): string {
  const deny = /^(\s*)X-Frame-Options:\s*DENY\s*$/im;
  if (!deny.test(publicHeaders)) throw new Error('_headers: no "X-Frame-Options: DENY" to replace');
  return publicHeaders.replace(
    deny,
    (_line, indent: string) => `${indent}${STUDIO_FRAME_ANCESTORS}`,
  );
}
