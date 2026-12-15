# Android app (Capacitor)

The Android app carries **the whole game inside the APK**: the public web build (`npm run build`
→ `dist`) packaged with [Capacitor](https://capacitorjs.com) (`capacitor.config.ts`, project in
`android/`) and run from the phone in a WebView. Nothing is loaded from the website: it plays fully
offline. Saves use IndexedDB in the app's own storage; the service worker is skipped (the app
already holds every file). The screen stays in landscape, full screen, with the system bars hidden
(a swipe from the edge shows them; `MainActivity.java`), and stays on while playing.

## Getting the APK

The **Android app** workflow (`.github/workflows/android.yml`) builds a tester APK:

- on every push to `main` (each change to the game needs a new APK), it replaces
  `shelter-debug.apk` on the **android-latest** release (GitHub → Releases; reachable while the
  repository is public). On the phone: open that page, download the APK, open it and allow installs
  from that source;
- on pull requests that touch the app, and on demand (Actions → Android app → Run workflow), the
  APK is attached to the run as an artifact.

Every APK is signed with the same tester key, kept as the `ANDROID_DEBUG_KEYSTORE` repository
secret (the keystore in base64; password `android`, alias `androiddebugkey`), and numbered by the
run (`versionCode`), so a new one installs over the last and keeps the saved games. Without the
secret the build still works but is signed with the runner's own key, and the phone must
uninstall the old app first.

Accounts, cloud saves and play statistics are on only when the repository variables
`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are set (Settings → Secrets and variables
→ Actions → Variables; the same public values as the website's). Without them the app is local
only.

## Building locally

Needs Node 24, JDK 21 and the Android SDK (Android Studio):

```bash
npm run android:apk
```

The APK is at `android/app/build/outputs/apk/debug/app-debug.apk`; `ANDROID_KEYSTORE_PATH` set to
the tester keystore signs it with the same key as CI. `npm run android:sync` only rebuilds the game
and copies it into `android/` (then open the folder in Android Studio).

## Not yet

- A signed release build for Google Play (needs a real upload key).
- AdMob (the ad ids are reserved in `components/ads`, not wired).
- iOS: needs a Mac with Xcode and an Apple developer account (`npx cap add ios`).
