import { createContext, useContext, useSyncExternalStore } from 'react';
import type { GameSnapshot, GameStore } from './GameStore';

export const GameStoreContext = createContext<GameStore | null>(null);

export function useGameStore(): GameStore {
  const store = useContext(GameStoreContext);
  if (!store) throw new Error('useGameStore must be used inside <GameProvider>');
  return store;
}

/** Subscribes to the game snapshot; re-renders when the game or playback changes. */
export function useGame(): GameSnapshot {
  const store = useGameStore();
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
