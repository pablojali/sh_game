import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initialLocale, setLocale } from '@/i18n/i18n';
import '@fontsource-variable/saira';
import '@/styles/variables.css';
import '@/styles/global.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found in index.html');
}

// The Android app (Capacitor).
const nativeApp = 'Capacitor' in window;

// The language's texts first (a small download), so the first screen is already translated. The
// game itself loads after them: it reads its data (equipment, events, radio…) in that language.
const locale = setLocale(initialLocale()).catch(() => undefined);
const app = locale.then(() => import('@/app/App'));
const root = createRoot(rootElement);

function renderGame() {
  void app.then(({ App }) => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    // AdMob in the Android app: Google's consent form at start if it is needed, then the SDK.
    if (nativeApp)
      void import('@/components/ads/admobNative')
        .then(({ startAdMob }) => startAdMob())
        .catch(() => undefined);
  });
}

// The start screen (logo and loading bar over the ruined city) shows while the game loads. In the
// Android app it also checks for updates first (src/app/native).
if (nativeApp) {
  // The keyboard takes the bottom of the screen: keep the field being typed in visible.
  document.addEventListener('focusin', (e) => {
    const field = e.target;
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      setTimeout(() => field.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
    }
  });
}
void locale
  .then(() => import('@/app/native/BootScreen'))
  .then(({ BootScreen }) =>
    root.render(<BootScreen onDone={renderGame} ready={app} checkUpdates={nativeApp} />),
  )
  .catch(renderGame);

// The public game works offline as an installable app (see the offlineShell plugin in
// vite.config.ts). Not on the dev server, nor on the private studio site, nor in the Android app
// (Capacitor), which already holds every file of the game on the phone.
if (import.meta.env.PROD && !__STUDIO__ && !nativeApp && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
