import { APP_CONFIG } from '@/app/config';
import { AUTH_STORAGE_KEY, cloudConfig } from '@/app/cloud/config';
import { storedSignIn } from '@/app/analytics/telemetry';
import { getLocale } from '@/i18n/i18n';

/**
 * Player feedback (the title screen's Feedback button), stored in the game's Supabase project
 * through `submit_feedback` (supabase/migrations/…_feedback.sql): nobody can read it from the
 * game; the studio reads it in the Supabase dashboard. Signed in, the account goes with it.
 */

export type FeedbackKind = 'bug' | 'idea' | 'other';

export interface FeedbackInput {
  kind: FeedbackKind;
  message: string;
  email: string;
}

/** Whether this build can send feedback (it needs the cloud project). */
export const feedbackAvailable = (): boolean => cloudConfig() !== null;

/** What goes with the message, to understand it: nothing personal. */
export function feedbackContext(): Record<string, string> {
  return {
    version: APP_CONFIG.version,
    platform: typeof window !== 'undefined' && 'Capacitor' in window ? 'android' : 'web',
    locale: getLocale(),
    screen: typeof window === 'undefined' ? '' : `${window.innerWidth}x${window.innerHeight}`,
    path: typeof location === 'undefined' ? '' : location.pathname,
  };
}

export async function sendFeedback(input: FeedbackInput): Promise<void> {
  const config = cloudConfig();
  if (!config) throw new Error('unavailable');
  const signIn = storedSignIn(globalThis.localStorage, AUTH_STORAGE_KEY);
  const response = await fetch(`${config.url.replace(/\/+$/, '')}/rest/v1/rpc/submit_feedback`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: config.publishableKey,
      authorization: `Bearer ${signIn?.accessToken ?? config.publishableKey}`,
    },
    body: JSON.stringify({
      p_kind: input.kind,
      p_message: input.message.trim(),
      p_email: input.email.trim() || null,
      p_context: feedbackContext(),
    }),
  });
  if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
}
