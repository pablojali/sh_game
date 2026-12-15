import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The Android app (Capacitor): the whole game inside the APK. The public web build
 * (`npm run build` → dist) is packaged and runs from the phone, offline, in a WebView; nothing is
 * loaded from the website. See docs/ANDROID.md.
 */
const config: CapacitorConfig = {
  appId: 'com.sheltersurvival.game',
  appName: 'SHELTER',
  webDir: 'dist',
  backgroundColor: '#111214',
};

export default config;
