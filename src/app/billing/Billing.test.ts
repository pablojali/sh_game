import { describe, expect, it } from 'vitest';
import { FakeCloud } from '../cloud/testing/fakeCloud.ts';
import { Billing } from './Billing.ts';
import { billingConfig, isLocked, storeOf, type BillingConfig } from './config.ts';
import { PurchaseCancelled, type PaymentPlatform } from './platform.ts';

const LIVE: BillingConfig = {
  live: true,
  freeScenarios: ['earthquake'],
  playProductId: 'full_game',
  paddle: { clientToken: 'test_x', priceId: 'pri_x', sandbox: true },
};

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

function setup(platform: PaymentPlatform, native = true, config = LIVE) {
  const cloud = new FakeCloud();
  const device = cloud.device();
  const storage = memory();
  const billing = new Billing({
    config,
    native,
    backend: async () => device,
    platform: async () => platform,
    storage,
    wait: async () => undefined,
  });
  return { cloud, device, billing, storage };
}

describe('Billing config', () => {
  it('locks nothing until sales are live, and never the free disaster', () => {
    expect(isLocked({ ...LIVE, live: false }, 'tsunami', false)).toBe(false);
    expect(isLocked(LIVE, 'earthquake', false)).toBe(false);
    expect(isLocked(LIVE, 'tsunami', false)).toBe(true);
    expect(isLocked(LIVE, 'tsunami', true)).toBe(false);
  });

  it('sells through Google Play in the app and Paddle on the web', () => {
    expect(storeOf(LIVE, true)).toBe('google_play');
    expect(storeOf(LIVE, false)).toBe('paddle');
    expect(storeOf({ ...LIVE, paddle: null }, false)).toBe(null);
    expect(storeOf({ ...LIVE, live: false }, true)).toBe(null);
    const cfg = billingConfig({
      VITE_BILLING_LIVE: 'true',
      VITE_PADDLE_CLIENT_TOKEN: 'live_abc',
      VITE_PADDLE_PRICE_ID: 'pri_1',
    });
    expect(cfg).toMatchObject({ live: true, paddle: { sandbox: false, priceId: 'pri_1' } });
    expect(billingConfig({}).live).toBe(false);
  });
});

describe('Billing', () => {
  it('buys on Google Play, has the server check it, and unlocks', async () => {
    const play: PaymentPlatform = { buy: async () => 'tok-1', previousTokens: async () => [] };
    const { cloud, device, billing } = setup(play);
    cloud.playTokens.add('tok-1');
    const user = cloud.addUser('a@x', 'pw');
    await device.signIn('a@x', 'pw');
    expect(await billing.buy()).toBe(false); // Not signed in to billing yet.
    await billing.setUser(user);
    expect(billing.locked('tsunami')).toBe(true);
    expect(await billing.buy()).toBe(true);
    expect(billing.getSnapshot()).toMatchObject({ owned: true, busy: false, error: null });
    expect(billing.locked('tsunami')).toBe(false);
  });

  it('refuses a purchase the store does not know, and stays quiet on cancel', async () => {
    let cancel = false;
    const play: PaymentPlatform = {
      buy: async () => {
        if (cancel) throw new PurchaseCancelled();
        return 'forged';
      },
      previousTokens: async () => [],
    };
    const { cloud, device, billing } = setup(play);
    const user = cloud.addUser('a@x', 'pw');
    await device.signIn('a@x', 'pw');
    await billing.setUser(user);
    expect(await billing.buy()).toBe(false);
    expect(billing.getSnapshot().error).toMatch(/does not know/);
    cancel = true;
    expect(await billing.buy()).toBe(false);
    expect(billing.getSnapshot()).toMatchObject({ owned: false, error: null });
  });

  it('waits for the Paddle webhook after the web checkout', async () => {
    const { cloud, device, billing } = setup(
      {
        buy: async (u) => {
          cloud.owners.add(u.id); // The webhook, a moment later.
          return null;
        },
        previousTokens: async () => [],
      },
      false,
    );
    const user = cloud.addUser('a@x', 'pw');
    await device.signIn('a@x', 'pw');
    await billing.setUser(user);
    expect(await billing.buy()).toBe(true);
  });

  it('restores Play purchases on a new phone, and remembers them offline', async () => {
    const play: PaymentPlatform = {
      buy: async () => null,
      previousTokens: async () => ['tok-9'],
    };
    const { cloud, device, billing, storage } = setup(play);
    cloud.playTokens.add('tok-9');
    const user = cloud.addUser('a@x', 'pw');
    await device.signIn('a@x', 'pw');
    await billing.setUser(user);
    expect(billing.getSnapshot().owned).toBe(false);
    expect(await billing.restore()).toBe(true);

    // Next start, offline: the cached answer opens the game.
    cloud.down = true;
    const again = new Billing({
      config: LIVE,
      native: true,
      backend: async () => device,
      platform: async () => play,
      storage,
    });
    await again.setUser(user);
    expect(again.getSnapshot().owned).toBe(true);
    await again.setUser(null);
    expect(again.locked('tsunami')).toBe(true);
  });
});
