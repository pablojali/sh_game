import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initialLocale, setLocale } from '@/i18n/i18n';
import '@/styles/variables.css';
import '@/styles/global.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found in index.html');
}

// The language's texts first (a small download), so the first screen is already translated. The
// game itself loads after them: it reads its data (equipment, events, radio…) in that language.
void setLocale(initialLocale())
  .catch(() => undefined)
  .then(() => import('@/app/App'))
  .then(({ App }) => {
    createRoot(rootElement).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });

// The public game works offline as an installable app (see the offlineShell plugin in
// vite.config.ts). Not on the dev server, nor on the private studio site, nor in the Android app
// (Capacitor), which opens the published game afresh each time so it always runs the latest.
const nativeApp = 'Capacitor' in window;
if (import.meta.env.PROD && !__STUDIO__ && !nativeApp && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
