import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { SyncSnapshot } from '@/app/cloud/SyncService';
import type { BillingSnapshot } from '@/app/billing/Billing';
import type { PlayerServices } from './services';

export const PlayerContext = createContext<PlayerServices | null>(null);

export function usePlayer(): PlayerServices {
  const services = useContext(PlayerContext);
  if (!services) throw new Error('usePlayer must be used inside <GameProvider>');
  return services;
}

export function useSync(): SyncSnapshot {
  const { sync } = usePlayer();
  return useSyncExternalStore(sync.subscribe, sync.getSnapshot);
}

export function useOnline(): boolean {
  const { connectivity } = usePlayer();
  const [online, setOnline] = useState(() => connectivity.online());
  useEffect(() => connectivity.subscribe(setOnline), [connectivity]);
  return online;
}

export function useBilling(): BillingSnapshot & { locked: (scenarioId: string) => boolean } {
  const { billing } = usePlayer();
  const snap = useSyncExternalStore(billing.subscribe, billing.getSnapshot);
  return { ...snap, locked: (id) => billing.locked(id) };
}
