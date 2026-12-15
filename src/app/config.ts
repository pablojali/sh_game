/**
 * Static application metadata (branding, copy).
 * Not game rules — gameplay data will live in `src/data` and logic in `src/engine`.
 */
export const APP_CONFIG = {
  title: 'SHELTER SURVIVAL',
  subtitle: 'SURVIVE UNDERGROUND UNTIL IT IS SAFE',
  version: __APP_VERSION__,
  /** The latest Android app, built by CI (.github/workflows/android.yml; see docs/ANDROID.md). */
  androidApk:
    'https://github.com/pablojali/sh_game/releases/download/android-latest/shelter-debug.apk',
} as const;
