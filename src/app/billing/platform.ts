/** The ways to pay, behind an interface: Google Play in the app, Paddle on the web, fakes in tests. */
export interface PaymentPlatform {
  /**
   * Opens the store's checkout. Resolves with a Google Play token to check on the server, or
   * null when the store tells the server itself (Paddle's webhook). Rejects when cancelled.
   */
  buy(user: { id: string; email: string | null }): Promise<string | null>;
  /** Earlier Google Play purchases of the full game on this phone (none on the web). */
  previousTokens(): Promise<string[]>;
}

/** Thrown when the player closes the checkout: not an error to show. */
export class PurchaseCancelled extends Error {
  constructor() {
    super('Purchase cancelled');
  }
}
