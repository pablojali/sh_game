# Android app (Capacitor)

The Android app is the public web build (`npm run build` → `dist`) inside a WebView, packaged with
[Capacitor](https://capacitorjs.com) (`capacitor.config.ts`, project in `android/`). The game itself
does not change: saves use IndexedDB in the WebView, the service worker is skipped (the app already
holds every file), and the screen stays in landscape, full screen, with the system bars hidden (a
swipe from the edge shows them; `MainActivity.java`).

## Getting the APK

The **Android app** workflow (`.github/workflows/android.yml`) builds a debug APK:

- on every push to `main`, it replaces `shelter-debug.apk` on the **android-latest** release
  (GitHub → Releases). On the phone: open that page, download the APK, open it and allow installs
  from that source. A newer APK installs over the old one and keeps the saved games;
- on pull requests that touch the app, and on demand (Actions → Android app → Run workflow), the
  APK is attached to the run as an artifact.

## Building locally

Needs Node 24, JDK 21 and the Android SDK (Android Studio):

```bash
npm run android:apk
```

The APK is at `android/app/build/outputs/apk/debug/app-debug.apk`. `npm run android:sync` only
rebuilds the web part and copies it into `android/` (then open the folder in Android Studio).

## Not yet

- A signed release build for Google Play (needs an upload key, kept as a CI secret).
- Cloud saves and play statistics: on only when the build has the `VITE_SUPABASE_*` variables
  (the CI build has none, so the app plays fully offline).
- AdMob (the ad ids are reserved in `components/ads`, not wired).
- iOS: needs a Mac with Xcode and an Apple developer account (`npx cap add ios`).
