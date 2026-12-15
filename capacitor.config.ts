import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The Android app (Capacitor): the whole game inside the APK. The public web build
 * (`npm run build` → dist) is packaged and runs from the phone, offline, in a WebView; nothing is
 * loaded from the website. Updates come from the android-latest release (src/app/native): new
 * content applies by itself at start, a new native app gets an Update button. See docs/ANDROID.md.
 */
const config: CapacitorConfig = {
  appId: 'com.sheltersurvival.game',
  appName: 'Shelter Survival',
  webDir: 'dist',
  backgroundColor: '#111214',
  plugins: {
    // Capgo's updater, self-hosted and driven by the app (src/app/native/appUpdate.ts): no checks
    // of its own, no statistics sent anywhere; a new APK goes back to the game built into it.
    CapacitorUpdater: {
      autoUpdate: 'off',
      statsUrl: '',
      resetWhenUpdate: true,
      autoDeletePrevious: true,
      autoDeleteFailed: true,
      appReadyTimeout: 10000,
    },
  },
};

export default config;
