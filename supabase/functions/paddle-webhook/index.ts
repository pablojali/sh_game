// Paddle → entitlements. Set as the destination of a Paddle notification for the events
// transaction.completed, adjustment.created and adjustment.updated. Secrets (Edge Functions →
// Secrets): PADDLE_WEBHOOK_SECRET (the destination's secret key), PADDLE_PRICE_ID (the full game's
// price, pri_…). Deploy with verify_jwt off: Paddle signs its requests instead.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { paddleAction, verifyPaddle } from '../_shared/paddle.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const body = await req.text();
  const ok = await verifyPaddle(
    req.headers.get('paddle-signature'),
    body,
    Deno.env.get('PADDLE_WEBHOOK_SECRET') ?? '',
    Math.floor(Date.now() / 1000),
  );
  if (!ok) return new Response('Bad signature', { status: 401 });

  const action = paddleAction(JSON.parse(body), Deno.env.get('PADDLE_PRICE_ID') ?? '');
  if (action.kind === 'grant') {
    const { error } = await db.from('entitlements').upsert(
      {
        user_id: action.userId,
        product: 'full_game',
        source: 'paddle',
        external_id: action.transactionId,
      },
      { onConflict: 'source,external_id', ignoreDuplicates: true },
    );
    if (error) return new Response(error.message, { status: 500 });
  } else if (action.kind === 'revoke') {
    const { error } = await db
      .from('entitlements')
      .update({ revoked_at: new Date().toISOString() })
      .eq('source', 'paddle')
      .eq('external_id', action.transactionId);
    if (error) return new Response(error.message, { status: 500 });
  }
  // Paddle retries anything but 2xx: ignored events are still answered OK.
  return Response.json({ ok: true, action: action.kind });
});
