/**
 * Advertising during trips outside. Only the house provider exists for now: our own banner and a
 * stand-in video, so the flow can be played and tuned. A real network plugs in here later
 * (AdMob through Capacitor in the app, Google's H5 games ads or a portal SDK on the web): the
 * screen only asks for a banner and for a rewarded video that resolves to whether it was watched.
 */
export const ADS = {
  provider: 'house' as const,
  /** How long the trip screen holds the game, so the banner is actually seen. */
  waitMs: 9000,
  /** Length of the stand-in rewarded video. */
  rewardedMs: 6000,
};

export interface HousePromo {
  title: string;
  text: string;
  cta: string;
}

/** Our own promos, shown in the banner slot until a network is connected. */
export const HOUSE_PROMOS: HousePromo[] = [
  {
    title: 'Tsunami',
    text: 'A new scenario is on its way. Higher ground or deeper shelter?',
    cta: 'Coming soon',
  },
  {
    title: 'Enjoying the shelter?',
    text: 'Tell a friend who would last 60 days underground.',
    cta: 'Share',
  },
  {
    title: 'Your ad here',
    text: 'This space can host a 320×100 banner during every trip outside.',
    cta: 'Ad slot',
  },
];
