/**
 * Cloud backup is optional: it is on only when the build has a Supabase project URL and its
 * publishable (anon) key. Both are public by design: Row Level Security protects the data.
 * The service-role key must never be given to the client.
 */
export interface CloudConfig {
  url: string;
  publishableKey: string;
}

export function cloudConfig(): CloudConfig | null {
  const env = import.meta.env as Record<string, string | undefined>;
  const url = env.VITE_SUPABASE_URL?.trim();
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  return url && publishableKey ? { url, publishableKey } : null;
}

/** Where the cloud client keeps the signed-in session (localStorage). */
export const AUTH_STORAGE_KEY = 'shelter-auth';
