/**
 * The Studio API, under the build's base: `/api/studio/...` on the dev server, `/shelter/api/studio/...`
 * in the studio build (served under /shelter/ by the hub). Never an absolute `/api` path.
 */
export const studioApi = (path: string): string => `${import.meta.env.BASE_URL}api/studio/${path}`;

/** A page of this build (`studio-logout`, `new`), under its base. */
export const underBase = (path: string): string => `${import.meta.env.BASE_URL}${path}`;
