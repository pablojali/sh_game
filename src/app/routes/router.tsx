import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { HomePage } from '@/pages/Home/HomePage';
import { NewGamePage } from '@/pages/NewGame/NewGamePage';
import { PreparePage } from '@/pages/Prepare/PreparePage';
import { GamePage } from '@/pages/Game/GamePage';
import { NotFoundPage } from '@/pages/NotFound/NotFoundPage';
import { ROUTES } from '@/app/routes/paths';

const studio = {
  lazy: async () => ({
    Component: (await import('@/pages/Studio/StudioPage')).StudioPage,
  }),
};

/** The private studio build opens the Studio at its root (studio.deuxdrapeaux.eu/shelter/). */
const STUDIO_AT_ROOT = import.meta.env.MODE === 'studio';

export const router = createBrowserRouter(
  [
    // The content studio, with its own full-screen layout. Only in the dev server and the private
    // studio build: in the public game this branch is compiled away, Studio code included.
    ...(__STUDIO__
      ? [
          { path: ROUTES.studio, ...studio },
          ...(STUDIO_AT_ROOT ? [{ path: ROUTES.home, ...studio }] : []),
        ]
      : []),
    {
      element: <AppShell />,
      children: [
        { path: ROUTES.home, element: <HomePage /> },
        { path: ROUTES.newGame, element: <NewGamePage /> },
        { path: ROUTES.prepare, element: <PreparePage /> },
        { path: ROUTES.play, element: <GamePage /> },
        {
          path: ROUTES.account,
          lazy: async () => ({
            Component: (await import('@/pages/Account/AccountPage')).AccountPage,
          }),
        },
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ],
  // `/` for the game, `/shelter/` for the studio build (Vite's base).
  { basename: import.meta.env.BASE_URL },
);
