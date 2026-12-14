# Android app (Capacitor)

The Android app is a thin shell around the **published game**: a WebView (Capacitor,
`capacitor.config.ts`, project in `android/`) that opens `https://sh-game.pages.dev` (`server.url`),
like a browser with no address bar or tabs. It sets the icon, the launch screen, landscape and full
screen with the system bars hidden (a swipe from the edge shows them; `MainActivity.java`), and
keeps the screen on while playing.

The APK carries only `android-shell/`: the **no connection** page (`offline.html`, in the
player's language) that shows when the game cannot load. It retries by itself when the phone is
back online, or with its button.

## Updates

- **The game** (code, texts, pictures, balance): merge to `main` or publish from the Studio. CI
  checks it and Cloudflare publishes the site in a few minutes; the next time the app is opened it
  runs the new version. No new APK. An app left open keeps the old one until it is closed and
  opened again. The service worker is skipped inside the app, so it always loads the latest.
- **The shell** (icon, name, permissions, the game's address, the offline page): needs a new APK.
  The **Android app** workflow (`.github/workflows/android.yml`) builds it only when those files
  change, or on demand (Actions → Android app → Run workflow).

## Getting the APK

On main the workflow replaces `shelter-debug.apk` on the **android-latest** release (GitHub →
Releases; reachable while the repository is public). On the phone: open that page, download the
APK, open it and allow installs from that source.

Every APK is signed with the same tester key, kept as the `ANDROID_DEBUG_KEYSTORE` repository
secret (the keystore in base64; password `android`, alias `androiddebugkey`), so a new one installs
over the last one and keeps the saved games. Without the secret the build still works but is
signed with the runner's own key, and the phone must uninstall the old app first.

Saved games live in the WebView's storage for the game's site, so they survive updates of the
game and of the APK (not an uninstall). Signed in, they are also backed up to the cloud.

## Building locally

Needs Node 24, JDK 21 and the Android SDK (Android Studio):

```bash
npm run android:apk
```

The APK is at `android/app/build/outputs/apk/debug/app-debug.apk`. Set `ANDROID_KEYSTORE_PATH`
to the tester keystore to sign it with the same key as CI.

## Limits

- Needs a connection to start (the offline page shows otherwise).
- A tester ("debug") build: Google Play needs a real upload key.
- AdMob is not wired (the ad ids are reserved in `components/ads`).
- iOS: needs a Mac with Xcode and an Apple developer account (`npx cap add ios`).
