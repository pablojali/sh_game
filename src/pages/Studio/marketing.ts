import { studioApi } from './api';
/** What `/api/studio/marketing` returns (the `studio_marketing` database function). */
export interface MarketingReport {
  generatedAt: string;
  totals: {
    pageViews: number;
    pageViews7d: number;
    /** Clicks on a wishlist button. */
    clicks: number;
    /** Wishlist forms sent. */
    submits: number;
    signups: number;
    signups7d: number;
    /** Confirmed and still subscribed. */
    confirmed: number;
    /** Not confirmed yet. */
    pending: number;
    unsubscribed: number;
  };
  /** Last 30 days, oldest first (from marketing_daily). */
  daily: MarketingDay[];
  /** utm_source, else the referrer's site, else "direct". */
  sources: { name: string; views: number; clicks: number; signups: number; confirmed: number }[];
  campaigns: {
    name: string;
    source: string;
    medium: string | null;
    views: number;
    clicks: number;
    submits: number;
  }[];
  pages: { name: string; views: number; clicks: number }[];
  languages: { name: string; signups: number; confirmed: number }[];
  /** Newest first, at most 2000. */
  signups: Signup[];
}

export interface MarketingDay {
  day: string;
  pageViews: number;
  clicks: number;
  submits: number;
  confirmed: number;
  /** Confirmed and subscribed at the end of the day. */
  total: number;
}

export interface Signup {
  email: string;
  lang: string | null;
  source: string;
  game: string | null;
  createdAt: string;
  confirmedAt: string | null;
  unsubscribedAt: string | null;
  emailsSent: number | null;
}

export type MarketingLoad =
  | { kind: 'loading' }
  | { kind: 'ok'; report: MarketingReport }
  | { kind: 'error'; text: string; setup: boolean };

export async function fetchMarketing(): Promise<MarketingLoad> {
  try {
    const res = await fetch(studioApi('marketing'), { cache: 'no-store' });
    const body = (await res.json().catch(() => ({}))) as Partial<MarketingReport> & {
      error?: string;
      setup?: boolean;
    };
    if (!res.ok)
      return {
        kind: 'error',
        text: body.error ?? `The studio answered ${String(res.status)}.`,
        setup: Boolean(body.setup) || res.status === 404,
      };
    return { kind: 'ok', report: body as MarketingReport };
  } catch {
    return { kind: 'error', text: 'Could not reach the studio server.', setup: false };
  }
}

export type SignupStatus = 'confirmed' | 'pending' | 'unsubscribed';

export function signupStatus(s: Signup): SignupStatus {
  if (s.unsubscribedAt) return 'unsubscribed';
  return s.confirmedAt ? 'confirmed' : 'pending';
}

const csvCell = (v: string) => {
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** The signups as CSV (a header row, then one row each). */
export function signupsCsv(list: Signup[], status: SignupStatus | 'all' = 'all'): string {
  const head = ['email', 'status', 'lang', 'source', 'signed_up', 'confirmed', 'unsubscribed'];
  const rows = list
    .filter((s) => status === 'all' || signupStatus(s) === status)
    .map((s) =>
      [
        s.email,
        signupStatus(s),
        s.lang ?? '',
        s.source,
        s.createdAt,
        s.confirmedAt ?? '',
        s.unsubscribedAt ?? '',
      ].map(csvCell),
    );
  return [head, ...rows].map((r) => r.join(',')).join('\n') + '\n';
}
