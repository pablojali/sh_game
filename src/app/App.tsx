import { RouterProvider } from 'react-router';
import { GameProvider } from '@/app/game/GameProvider';
import { router } from '@/app/routes/router';

export function App() {
  return (
    <GameProvider>
      <RouterProvider router={router} />
    </GameProvider>
  );
}
