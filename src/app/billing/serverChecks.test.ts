/// <reference types="node" />
import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  paddleAction,
  paddleSignature,
  verifyPaddle,
} from '../../../supabase/functions/_shared/paddle.ts';
import { playVerdict, serviceAccountJwt } from '../../../supabase/functions/_shared/googlePlay.ts';

const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PRICE = 'pri_full';

describe('Paddle webhook', () => {
  it('accepts only recent requests signed with the secret', async () => {
    const body = '{"event_type":"transaction.completed"}';
    const h1 = await paddleSignature('1000', body, 'shh');
    expect(await verifyPaddle(`ts=1000;h1=${h1}`, body, 'shh', 1010)).toBe(true);
    expect(await verifyPaddle(`ts=1000;h1=${h1}`, body + ' ', 'shh', 1010)).toBe(false);
    expect(await verifyPaddle(`ts=1000;h1=${h1}`, body, 'other', 1010)).toBe(false);
    expect(await verifyPaddle(`ts=1000;h1=${h1}`, body, 'shh', 2000)).toBe(false);
    expect(await verifyPaddle(null, body, 'shh', 1010)).toBe(false);
    expect(await verifyPaddle(`ts=1000;h1=${h1}`, body, '', 1010)).toBe(false);
  });

  it('grants the full game to the account on the transaction, and takes it back on refund', () => {
    const paid = {
      event_type: 'transaction.completed',
      data: { id: 'txn_1', custom_data: { user_id: USER }, items: [{ price: { id: PRICE } }] },
    };
    expect(paddleAction(paid, PRICE)).toEqual({
      kind: 'grant',
      userId: USER,
      transactionId: 'txn_1',
    });
    expect(paddleAction(paid, 'pri_other').kind).toBe('ignore');
    expect(paddleAction({ ...paid, data: { ...paid.data, custom_data: null } }, PRICE).kind).toBe(
      'ignore',
    );
    expect(
      paddleAction(
        {
          event_type: 'adjustment.updated',
          data: { action: 'refund', status: 'approved', transaction_id: 'txn_1' },
        },
        PRICE,
      ),
    ).toEqual({ kind: 'revoke', transactionId: 'txn_1' });
    expect(
      paddleAction(
        {
          event_type: 'adjustment.created',
          data: { action: 'refund', status: 'pending_approval', transaction_id: 'txn_1' },
        },
        PRICE,
      ).kind,
    ).toBe('ignore');
  });
});

describe('Google Play check', () => {
  it('unlocks only paid purchases made by the same account', () => {
    expect(playVerdict({ purchaseState: 0, acknowledgementState: 0 }, USER)).toEqual({
      ok: true,
      acknowledge: true,
    });
    expect(
      playVerdict(
        { purchaseState: 0, acknowledgementState: 1, obfuscatedExternalAccountId: USER },
        USER,
      ),
    ).toEqual({ ok: true, acknowledge: false });
    expect(playVerdict({ purchaseState: 2 }, USER).ok).toBe(false);
    expect(playVerdict({ purchaseState: 0, obfuscatedExternalAccountId: 'someone' }, USER).ok).toBe(
      false,
    );
  });

  it('signs the service account token so Google can check it', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const jwt = await serviceAccountJwt({ client_email: 'sa@x.iam', private_key: pem }, 1000);
    const [h, c, s] = jwt.split('.') as [string, string, string];
    const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
    expect(claims).toMatchObject({ iss: 'sa@x.iam', iat: 1000, exp: 4600 });
    expect(verify('sha256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url'))).toBe(
      true,
    );
  });
});
