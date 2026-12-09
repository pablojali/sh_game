/** Injected at build time by Vite (see vite.config.ts `define`). */
declare const __APP_VERSION__: string;
/**
 * True in the private studio build (`npm run build:studio`) and on the dev server: the content
 * Studio and its overrides exist only there. The public game is built with it false, so none of
 * the Studio code ships.
 */
declare const __STUDIO__: boolean;
