/**
 * Paying for the game: the first disaster is free, one purchase ("full game") opens all the others.
 *
 * While `live` is off nothing is sold and nothing is locked (every disaster but the first is still
 * "coming soon"). Turn it on once Paddle and the Google Play product exist (docs/PAYMENTS.md).
 * The Paddle values are public (a client-side token and a price id): build variables of the web
 * game. Keys that can move money live only in Supabase Edge Function secrets.
 */
export interface BillingConfig {
  live: boolean;
  /** Disasters anyone can play. */
  freeScenarios: readonly string[];
  /** The Google Play in-app product (one-time, not consumable). */
  playProductId: string;
  /** Paddle Billing on the web; null when the build has no client token or price. */
  paddle: { clientToken: string; priceId: string; sandbox: boolean } | null;
}

export function billingConfig(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): BillingConfig {
  const clientToken = env.VITE_PADDLE_CLIENT_TOKEN?.trim();
  const priceId = env.VITE_PADDLE_PRICE_ID?.trim();
  return {
    live: env.VITE_BILLING_LIVE === 'true',
    freeScenarios: ['earthquake'],
    playProductId: 'full_game',
    paddle:
      clientToken && priceId
        ? { clientToken, priceId, sandbox: clientToken.startsWith('test_') }
        : null,
  };
}

/** Whether a disaster needs the full game, for this player. */
export function isLocked(config: BillingConfig, scenarioId: string, owned: boolean): boolean {
  return config.live && !owned && !config.freeScenarios.includes(scenarioId);
}

/** How this copy of the game can take a payment. */
export function storeOf(config: BillingConfig, native: boolean): 'google_play' | 'paddle' | null {
  if (!config.live) return null;
  if (native) return 'google_play';
  return config.paddle ? 'paddle' : null;
}
