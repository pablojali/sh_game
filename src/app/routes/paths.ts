/** Central list of route paths, so links never hardcode URL strings. */
export const ROUTES = {
  home: '/',
  newGame: '/new',
  prepare: '/prepare',
  play: '/play',
  account: '/account',
  studio: '/studio',
} as const;
