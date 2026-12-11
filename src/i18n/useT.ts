import { useSyncExternalStore } from 'react';
import { getLocale, snapshot, subscribe, t } from './i18n';

/**
 * The translate function, for components: they render again when the language changes.
 * (`t` itself always reads the current language; this hook only subscribes.)
 */
export function useT(): typeof t {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return t;
}

export function useLocale() {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return getLocale();
}
