# Payments: the full game

The earthquake is free. One purchase, the **full game**, opens every other disaster, on the web
and on Android, for the account that bought it. Buying needs an account, so the purchase follows
the player to every device.

|                      | Web                                                                | Android                                                       |
| -------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------- |
| Checkout             | Paddle (overlay, Paddle is the merchant of record and handles VAT) | Google Play Billing                                           |
| Who tells the server | Paddle's webhook → `paddle-webhook`                                | The app sends the token → `play-verify` checks it with Google |
| Refunds              | `adjustment.*` webhook marks the row revoked                       | (manual: set `revoked_at` in `entitlements`)                  |

Code:

- `supabase/migrations/*_entitlements.sql`: the `entitlements` table. Players read their own rows
  and nobody writes from the game; only the two Edge Functions (service role) write.
- `supabase/functions/paddle-webhook`, `supabase/functions/play-verify`: deployed on the
  `shelter-game` project.
- `src/app/billing`: config (`VITE_BILLING_LIVE`), the `Billing` store, Paddle.js and Google
  Play adapters. `components/billing/UnlockDialog.tsx`: the offer, shown when continuing with a
  paid disaster.

While `VITE_BILLING_LIVE` is not `true`, nothing is locked or sold (as today: the other
disasters are "coming soon").

## Setting it up

### 1. Paddle (web)

1. Create a Paddle account (start with **sandbox**: sandbox-vendors.paddle.com) and complete the
   business verification for live.
2. Catalog → Products: create **Shelter Survival: full game**, with one one-time price (pri_…).
3. Developer tools → Authentication: create a **client-side token** (test_… in sandbox, live_… in live).
4. Developer tools → Notifications: new destination
   - URL: `https://xqjfevawgdmpfgdjptwc.supabase.co/functions/v1/paddle-webhook`
   - Events: `transaction.completed`, `adjustment.created`, `adjustment.updated`.
   - Copy its **secret key**.
5. Checkout settings: add the game's domain(s) to the approved domains.
6. Supabase → Edge Functions → Secrets (only there, never in the game or in chat):
   `PADDLE_WEBHOOK_SECRET` (the destination's secret key), `PADDLE_PRICE_ID` (pri_…).
7. Cloudflare Pages, project **sh-game** → build variables, then redeploy:
   `VITE_PADDLE_CLIENT_TOKEN` (client-side token, public by design), `VITE_PADDLE_PRICE_ID`,
   and `VITE_BILLING_LIVE=true` when ready to sell.

### 2. Google Play (Android)

1. Play Console: the app must be uploaded (an internal-testing release is enough) with the
   billing library, which this build includes.
2. Monetize → Products → In-app products: create `full_game` (one-time), set the price, activate it.
3. Google Cloud: create a service account, enable the **Google Play Android Developer API**,
   create a JSON key. Play Console → Users and permissions: invite the service account with
   **View financial data** and **Manage orders and subscriptions**.
4. Supabase → Edge Functions → Secrets: `GOOGLE_SERVICE_ACCOUNT` (the whole JSON key),
   `PLAY_PACKAGE` = `com.sheltersurvival.game`, `PLAY_PRODUCT_ID` = `full_game`.
5. Add testers as **license testers** (Play Console → Settings) to buy without being charged.
6. The Android build reads `VITE_BILLING_LIVE` too (GitHub Actions variable for the APK workflow).

### 3. Check

- Sandbox card on the web, license tester on Android: the paid disasters open, and the row is in
  `entitlements` (Supabase → Table editor).
- Sign in on the other platform: they are open there too.
- Refund in Paddle: the row gets `revoked_at` and the disasters lock again at the next start.
