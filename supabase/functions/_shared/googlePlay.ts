/**
 * Google Play purchase checks with the Android Publisher API, through a service account that has
 * "View financial data" and "Manage orders" in Play Console. Web Crypto only.
 */

export interface ServiceAccount {
  client_email: string;
  private_key: string;
}

const b64url = (bytes: Uint8Array | string): string => {
  const raw = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let s = '';
  for (const b of raw) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** A signed JWT asking Google for an access token to the Android Publisher API. */
export async function serviceAccountJwt(sa: ServiceAccount, nowSeconds: number): Promise<string> {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(`${header}.${claims}`),
  );
  return `${header}.${claims}.${b64url(new Uint8Array(sig))}`;
}

/** The parts of a Play one-time purchase (purchases.products.get) that matter here. */
export interface PlayPurchase {
  purchaseState?: number;
  acknowledgementState?: number;
  orderId?: string;
  obfuscatedExternalAccountId?: string;
}

export type PlayVerdict = { ok: true; acknowledge: boolean } | { ok: false; reason: string };

/** Whether a Play purchase unlocks the game for this account. */
export function playVerdict(p: PlayPurchase, userId: string): PlayVerdict {
  // 0 purchased, 1 cancelled, 2 pending (cash at a shop: not paid yet).
  if (p.purchaseState !== 0) return { ok: false, reason: 'not paid' };
  // The app ties each purchase to the account that made it; another account cannot claim it.
  if (p.obfuscatedExternalAccountId && p.obfuscatedExternalAccountId !== userId)
    return { ok: false, reason: 'bought by another account' };
  return { ok: true, acknowledge: p.acknowledgementState !== 1 };
}
