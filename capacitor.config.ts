import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The Android app (Capacitor): the public web build (`npm run build` → dist) inside a WebView.
 * Build it with `npm run android:build` or the "Android app" GitHub workflow; see docs/ANDROID.md.
 */
const config: CapacitorConfig = {
  appId: 'com.sheltersurvival.game',
  appName: 'SHELTER',
  webDir: 'dist',
  backgroundColor: '#111214',
  android: {
    // Phones send the game's own taps and keys; no zoom, no text selection outside fields.
    allowMixedContent: false,
  },
};

export default config;
