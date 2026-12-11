import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { initialLocale, setLocale } from '@/i18n/i18n';
import '@/styles/variables.css';
import '@/styles/global.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found in index.html');
}

// The language's texts first (a small download), so the first screen is already translated.
void setLocale(initialLocale())
  .catch(() => undefined)
  .finally(() => {
    createRoot(rootElement).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });

// The public game works offline as an installable app (see the offlineShell plugin in
// vite.config.ts). Not on the dev server, nor on the private studio site.
if (import.meta.env.PROD && !__STUDIO__ && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
