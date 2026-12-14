import type { CapacitorConfig } from '@capacitor/cli';

/** The published game the app opens: every merge to main reaches the app without a new APK. */
export const GAME_URL = 'https://sh-game.pages.dev';

/**
 * The Android app (Capacitor) is a thin shell: a WebView that opens the published game, with the
 * icon, the launch screen, landscape and full screen. It carries only `android-shell/` (the
 * "no connection" page). A new APK is needed only when the shell changes; see docs/ANDROID.md.
 */
const config: CapacitorConfig = {
  appId: 'com.sheltersurvival.game',
  appName: 'SHELTER',
  webDir: 'android-shell',
  backgroundColor: '#111214',
  server: {
    url: GAME_URL,
    // Shown when the game cannot load (no connection); it retries by itself when back online.
    errorPath: 'offline.html',
  },
};

export default config;
