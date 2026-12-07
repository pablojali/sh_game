import { useEffect, useState, type ReactNode } from 'react';
import { defaultContent } from '@/data/content';
import { createBrowserStorage } from '@/app/persistence/saveStorage';
import { GameStore } from './GameStore';
import { GameStoreContext } from './gameContext';

export function GameProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => new GameStore(defaultContent, createBrowserStorage()));

  useEffect(() => {
    void store.init();
    const flush = () => {
      if (document.visibilityState === 'hidden') void store.save();
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
    };
  }, [store]);

  return <GameStoreContext value={store}>{children}</GameStoreContext>;
}
