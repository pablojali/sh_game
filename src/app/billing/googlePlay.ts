import { NativePurchases, PURCHASE_TYPE } from '@capgo/native-purchases';
import { PurchaseCancelled, type PaymentPlatform } from './platform';

/** Google Play Billing in the Android app (loaded only there). */
export function googlePlay(productId: string): PaymentPlatform {
  return {
    async buy(user) {
      try {
        const tx = await NativePurchases.purchaseProduct({
          productIdentifier: productId,
          productType: PURCHASE_TYPE.INAPP,
          // Ties the purchase to the account (Play's obfuscated account id): only it can claim it.
          appAccountToken: user.id,
          // The server acknowledges once it has checked the purchase.
          autoAcknowledgePurchases: false,
        });
        if (!tx.purchaseToken) throw new Error('Google Play gave no purchase token');
        return tx.purchaseToken;
      } catch (e) {
        if (/cancel/i.test(String((e as { message?: string }).message ?? e)))
          throw new PurchaseCancelled();
        throw e;
      }
    },
    async previousTokens() {
      const { purchases } = await NativePurchases.getPurchases({
        productType: PURCHASE_TYPE.INAPP,
      });
      return purchases
        .filter((p) => p.productIdentifier === productId && p.purchaseToken)
        .map((p) => p.purchaseToken as string);
    },
  };
}
