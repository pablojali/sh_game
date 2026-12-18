// Android → entitlements. The game sends the Play purchase token right after buying (and on
// "Restore purchases"); this checks it with Google and unlocks the game for the signed-in account.
// Secrets (Edge Functions → Secrets): GOOGLE_SERVICE_ACCOUNT (the service account's JSON key),
// PLAY_PACKAGE (com.sheltersurvival.game), PLAY_PRODUCT_ID (the in-app product id).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { playVerdict, serviceAccountJwt, type PlayPurchase } from '../_shared/googlePlay.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: CORS });

async function googleToken(): Promise<string> {
  const sa = JSON.parse(Deno.env.get('GOOGLE_SERVICE_ACCOUNT') ?? '{}');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: await serviceAccountJwt(sa, Math.floor(Date.now() / 1000)),
    }),
  });
  if (!res.ok) throw new Error(`Google token: ${res.status}`);
  return (await res.json()).access_token;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'Method not allowed' });

  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: who } = await db.auth.getUser(jwt);
  const userId = who.user?.id;
  if (!userId) return reply(401, { error: 'Sign in first.' });

  const { purchaseToken, productId } = await req.json().catch(() => ({}));
  const pkg = Deno.env.get('PLAY_PACKAGE') ?? 'com.sheltersurvival.game';
  if (typeof purchaseToken !== 'string' || productId !== Deno.env.get('PLAY_PRODUCT_ID'))
    return reply(400, { error: 'Unknown product.' });

  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${pkg}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`;
  const auth = { authorization: `Bearer ${await googleToken()}` };
  const res = await fetch(base, { headers: auth });
  if (!res.ok) return reply(402, { error: 'Google Play does not know this purchase.' });
  const verdict = playVerdict((await res.json()) as PlayPurchase, userId);
  if (!verdict.ok) return reply(402, { error: verdict.reason });

  const { error } = await db
    .from('entitlements')
    .upsert(
      { user_id: userId, product: 'full_game', source: 'google_play', external_id: purchaseToken },
      { onConflict: 'source,external_id', ignoreDuplicates: true },
    );
  if (error) return reply(500, { error: error.message });
  // Unacknowledged purchases are refunded by Google after 3 days.
  if (verdict.acknowledge)
    await fetch(`${base}:acknowledge`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: '{}',
    });
  return reply(200, { ok: true });
});
