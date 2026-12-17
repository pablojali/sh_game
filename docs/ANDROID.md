# Android app (Capacitor)

The Android app carries **the whole game inside the APK**: the public web build (`npm run build`
→ `dist`) packaged with [Capacitor](https://capacitorjs.com) (`capacitor.config.ts`, project in
`android/`) and run from the phone in a WebView. Nothing is loaded from the website: it plays fully
offline. Saves use IndexedDB in the app's own storage; the service worker is skipped (the app
already holds every file). The screen stays in landscape, full screen, with the system bars hidden
(a swipe from the edge shows them; `MainActivity.java`), and stays on while playing.

## Start screen and updates

The app opens on its own start screen (`src/app/native/BootScreen.tsx`): the logo and a loading
bar while it looks for news (at most a few seconds; offline it just starts). Every push to `main`
publishes on the **android-latest** release, next to the APK, the game as a web bundle
(`bundle.zip`) and `update.json` (its id, its SHA-256, and the fingerprint of the native app). At
start the app compares them with its own (`src/app/native/plan.ts`):

- **New content, same native app** (the game's code, data and pictures: everything the Studio
  commits): the bundle downloads behind the loading bar and the game starts on it, with no
  question asked. It is applied with Capgo's updater (`@capgo/capacitor-updater`), self-hosted:
  it reads only our release, sends no statistics, rolls back a bundle that fails to start, and
  goes back to the game built into the APK when a new APK is installed.
- **New native app** (anything in `android/`, `capacitor.config.ts`, or the version of a native
  plugin: the `NATIVE_HASH` fingerprint): an **Update** button appears on the start screen. It
  downloads the new APK in the app and opens Android's installer (`AppInstallerPlugin.java`); the
  player confirms "Install". The first time, Android asks to allow installs from Shelter Survival, and the
  download carries on when the player is back. **Later** starts the game; the home screen then
  offers **Update the app**.

The new APK only installs over the old one with the same signing key: keep the
`ANDROID_DEBUG_KEYSTORE` secret set. A pull request's APK, and a local build, never update
themselves.

## Getting the APK

The **Android app** workflow (`.github/workflows/android.yml`) builds a tester APK:

- on every push to `main`, it replaces `shelter-debug.apk` (with `bundle.zip` and `update.json`,
  above) on the **android-latest** release (GitHub → Releases; reachable while the
  repository is public). On the phone: open that page, download the APK, open it and allow installs
  from that source;
- on pull requests that touch the app, and on demand (Actions → Android app → Run workflow), the
  APK is attached to the run as an artifact.

Every APK is signed with the same tester key, kept as the `ANDROID_DEBUG_KEYSTORE` repository
secret (the keystore in base64; password `android`, alias `androiddebugkey`), and numbered by the
run (`versionCode`), so a new one installs over the last and keeps the saved games. Without the
secret the build still works but is signed with the runner's own key, and the phone must
uninstall the old app first.

Accounts, cloud saves and play statistics work as on the website: the build uses the game's
Supabase project (its URL and publishable key, public by design, in the workflow). The repository
variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` replace them if set. A local
build without them in `.env.local` is local only.

## Building locally

Needs Node 24, JDK 21 and the Android SDK (Android Studio):

```bash
npm run android:apk
```

The APK is at `android/app/build/outputs/apk/debug/app-debug.apk`; `ANDROID_KEYSTORE_PATH` set to
the tester keystore signs it with the same key as CI. `npm run android:sync` only rebuilds the game
and copies it into `android/` (then open the folder in Android Studio).

## Ads (Google AdMob)

The app shows the trip waiting screen's ads through Google AdMob
([`@capacitor-community/admob`](https://github.com/capacitor-community/admob)); the website keeps
its own house ads. The ids are public and ship in the app: the **App ID** in
`android/app/src/main/res/values/strings.xml` (`admob_app_id`, read by the manifest's
`com.google.android.gms.ads.APPLICATION_ID`), the **banner** and **rewarded** ad units in
`src/data/ads/ads.json` (`admob`, editable in Studio → Ads).

- **Consent first.** At start the app asks Google's User Messaging Platform whether consent is
  needed and shows the message set up in AdMob → _Privacy & messaging_ (GDPR). Only when ads may be
  requested does it start the ads SDK. **Saves & account → Privacy** has _Ad privacy choices_ to
  open that form again, and its _Allow personalised ads_ box decides every request: unticked (the
  default), ads are non-personalised (`npa=1`).
- **Banner:** along the bottom of the screen while the trip screen is up (the card moves up above
  it), removed when it closes.
- **Rewarded video:** the relief crate is granted **only** on AdMob's reward event (the video
  watched to the end). Closing it early gives nothing.
- **Never in the way.** Offline nothing is shown. When AdMob has no ad, fails, or takes too long,
  the house banner and the house clip come back; the player can always give up waiting, and a
  trip is never held up.

The code: `src/components/ads/admob.ts` (which units to ask for), `admobNative.ts` (the plugin
calls, loaded only in the app), `useAdMob.ts` and `AdMobRewarded.tsx` (the trip screen).

### Test ads until the app is on Google Play

`admob.live` is **off**: the app asks for Google's sample ad units and flags every request as a
test, so testers only ever see test ads. Leave it off while the app is for testers: AdMob counts
their clicks on real ads as invalid traffic and can limit or close the account.

To turn on real ads once the app is published on Google Play:

1. In AdMob → _Apps_ → Shelter Survival → _App settings_, **link the app to its Google Play
   listing** (package `com.sheltersurvival.game`), and wait for AdMob to review it ("Ready").
2. Check that `app-ads.txt` is found: it is already published at `deuxdrapeaux.eu/app-ads.txt`;
   the Play listing's developer website must be on that domain. AdMob shows its status under
   _Apps → app-ads.txt_.
3. Check the GDPR message in _Privacy & messaging_ is published for the app.
4. In **Studio → Ads**, set `admob` → `live` to on and save. It is game data, not native code: the
   installed apps pick it up with the next web bundle, no new APK needed.

Before that, to try real units on one phone without risk, add the phone as a _test device_ in
AdMob (_Settings → Test devices_).

## Limits

- A signed release build for Google Play (needs a real upload key).
- iOS: needs a Mac with Xcode and an Apple developer account (`npx cap add ios`).
