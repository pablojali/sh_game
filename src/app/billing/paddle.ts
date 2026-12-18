import { PurchaseCancelled, type PaymentPlatform } from './platform';

/** Paddle.js v2, the bits used here. */
interface PaddleJs {
  Environment: { set(env: 'sandbox'): void };
  Initialize(options: { token: string; eventCallback?: (e: { name?: string }) => void }): void;
  Checkout: {
    open(options: {
      items: { priceId: string; quantity: number }[];
      customer?: { email: string };
      customData?: Record<string, string>;
      settings?: { displayMode?: 'overlay'; locale?: string };
    }): void;
    close(): void;
  };
}

const SCRIPT = 'https://cdn.paddle.com/paddle/v2/paddle.js';

function loadPaddle(): Promise<PaddleJs> {
  const w = window as unknown as { Paddle?: PaddleJs };
  if (w.Paddle) return Promise.resolve(w.Paddle);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (w.Paddle ? resolve(w.Paddle) : reject(new Error('Paddle did not load')));
    s.onerror = () => reject(new Error('Paddle did not load'));
    document.head.append(s);
  });
}

/**
 * Paddle's overlay checkout on the web. The account id travels as custom data; Paddle's webhook
 * (supabase/functions/paddle-webhook) unlocks the game once the payment is through.
 */
export function paddle(
  config: { clientToken: string; priceId: string; sandbox: boolean },
  locale: string,
): PaymentPlatform {
  let ready: Promise<PaddleJs> | null = null;
  let settle: ((done: boolean) => void) | null = null;
  return {
    async buy(user) {
      ready ??= loadPaddle().then((p) => {
        if (config.sandbox) p.Environment.set('sandbox');
        p.Initialize({
          token: config.clientToken,
          eventCallback: (e) => {
            if (e.name === 'checkout.completed') settle?.(true);
            if (e.name === 'checkout.closed') settle?.(false);
          },
        });
        return p;
      });
      const p = await ready;
      const done = new Promise<boolean>((resolve) => (settle = resolve));
      p.Checkout.open({
        items: [{ priceId: config.priceId, quantity: 1 }],
        ...(user.email ? { customer: { email: user.email } } : {}),
        customData: { user_id: user.id },
        settings: { displayMode: 'overlay', locale },
      });
      if (!(await done)) throw new PurchaseCancelled();
      return null;
    },
    async previousTokens() {
      return [];
    },
  };
}
