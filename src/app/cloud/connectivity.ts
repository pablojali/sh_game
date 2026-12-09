/** Whether the device has a network. Only the cloud and ads look at it; gameplay never does. */
export interface Connectivity {
  online(): boolean;
  subscribe(listener: (online: boolean) => void): () => void;
}

export function browserConnectivity(): Connectivity {
  return {
    online: () => (typeof navigator === 'undefined' ? false : navigator.onLine),
    subscribe(listener) {
      if (typeof window === 'undefined') return () => undefined;
      const on = () => listener(true);
      const off = () => listener(false);
      window.addEventListener('online', on);
      window.addEventListener('offline', off);
      return () => {
        window.removeEventListener('online', on);
        window.removeEventListener('offline', off);
      };
    },
  };
}

/** For tests and tools: a switch. */
export function manualConnectivity(initial = true) {
  let online = initial;
  const listeners = new Set<(online: boolean) => void>();
  return {
    online: () => online,
    subscribe(listener: (online: boolean) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(value: boolean) {
      online = value;
      for (const l of listeners) l(value);
    },
  };
}
