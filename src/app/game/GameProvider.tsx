import { useEffect, useState, type ReactNode } from 'react';
import { createPlayerServices } from '@/app/player/services';
import { PlayerContext } from '@/app/player/playerContext';
import { GameStoreContext } from './gameContext';

export function GameProvider({ children }: { children: ReactNode }) {
  const [services] = useState(createPlayerServices);
  const store = services.game;

  useEffect(() => {
    void services.start();
    const flush = () => {
      if (document.visibilityState === 'hidden') void store.save();
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
    };
  }, [services, store]);

  return (
    <PlayerContext value={services}>
      <GameStoreContext value={store}>{children}</GameStoreContext>
    </PlayerContext>
  );
}
