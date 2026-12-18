/**
 * Paddle webhook checks, with Web Crypto only (runs in Deno on Supabase and in Node for tests).
 * Paddle signs `${ts}:${body}` with HMAC-SHA256 and the destination's secret, and sends
 * `Paddle-Signature: ts=<unix seconds>;h1=<hex>`.
 */

const enc = new TextEncoder();

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two hex strings. */
function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function paddleSignature(ts: string, body: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${ts}:${body}`)));
}

/** Whether the request really comes from Paddle, and recently (replays are refused). */
export async function verifyPaddle(
  header: string | null,
  body: string,
  secret: string,
  nowSeconds: number,
  toleranceSeconds = 300,
): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    header.split(';').map((p) => {
      const [k, ...v] = p.split('=');
      return [k?.trim() ?? '', v.join('=').trim()];
    }),
  );
  const ts = parts.ts;
  const h1 = parts.h1;
  if (!ts || !h1 || !/^\d+$/.test(ts)) return false;
  if (Math.abs(nowSeconds - Number(ts)) > toleranceSeconds) return false;
  return sameHex(await paddleSignature(ts, body, secret), h1.toLowerCase());
}

/** What a webhook event means for the entitlements table. */
export type PaddleAction =
  | { kind: 'grant'; userId: string; transactionId: string }
  | { kind: 'revoke'; transactionId: string }
  | { kind: 'ignore'; reason: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PaddleEvent {
  event_type?: string;
  data?: {
    id?: string;
    status?: string;
    action?: string;
    transaction_id?: string;
    custom_data?: { user_id?: unknown } | null;
    items?: { price?: { id?: string } | null }[];
  };
}

export function paddleAction(event: PaddleEvent, priceId: string): PaddleAction {
  const d = event.data ?? {};
  switch (event.event_type) {
    case 'transaction.completed': {
      const userId = d.custom_data?.user_id;
      if (typeof userId !== 'string' || !UUID.test(userId))
        return { kind: 'ignore', reason: 'no account on the transaction' };
      if (!d.id) return { kind: 'ignore', reason: 'no transaction id' };
      if (!d.items?.some((i) => i.price?.id === priceId))
        return { kind: 'ignore', reason: 'not the full game' };
      return { kind: 'grant', userId, transactionId: d.id };
    }
    case 'adjustment.created':
    case 'adjustment.updated':
      if (
        (d.action === 'refund' || d.action === 'chargeback') &&
        d.status === 'approved' &&
        d.transaction_id
      )
        return { kind: 'revoke', transactionId: d.transaction_id };
      return { kind: 'ignore', reason: 'adjustment not approved' };
    default:
      return { kind: 'ignore', reason: `event ${String(event.event_type)}` };
  }
}
