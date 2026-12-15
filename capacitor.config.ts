import type { CapacitorConfig } from '@capacitor/cli';

/** The published game the app opens: every merge to main reaches the app without a new APK. */
export const GAME_URL = 'https://sh-game.pages.dev';

/**
 * The Android app (Capacitor): the whole game inside the APK. The public web build
 * (`npm run build` → dist) is packaged and runs from the phone, offline, in a WebView; nothing is
 * loaded from the website. See docs/ANDROID.md.
 */
const config: CapacitorConfig = {
  appId: 'com.sheltersurvival.game',
  appName: 'SHELTER',
  webDir: 'android-shell',
  backgroundColor: '#111214',
};

export default config;
