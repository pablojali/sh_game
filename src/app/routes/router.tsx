import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { HomePage } from '@/pages/Home/HomePage';
import { NewGamePage } from '@/pages/NewGame/NewGamePage';
import { PreparePage } from '@/pages/Prepare/PreparePage';
import { GamePage } from '@/pages/Game/GamePage';
import { NotFoundPage } from '@/pages/NotFound/NotFoundPage';
import { StudioPage } from '@/pages/Studio/StudioPage';
import { ROUTES } from '@/app/routes/paths';

export const router = createBrowserRouter([
  // The content studio has its own full-screen layout.
  { path: ROUTES.studio, element: <StudioPage /> },
  {
    element: <AppShell />,
    children: [
      { path: ROUTES.home, element: <HomePage /> },
      { path: ROUTES.newGame, element: <NewGamePage /> },
      { path: ROUTES.prepare, element: <PreparePage /> },
      { path: ROUTES.play, element: <GamePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
