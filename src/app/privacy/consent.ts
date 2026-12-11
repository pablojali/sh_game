/**
 * The player's privacy choices, kept on the device. Nothing here is needed to play: with no
 * choice made, ads are not personalised. (Anonymous play statistics, which hold nothing
 * personal, have their own switch: see app/analytics/telemetry.ts.)
 */
export interface Consent {
  /** Allow ad networks to personalise ads (for the future AdMob / web ad integration). */
  personalisedAds: boolean;
  decidedAt: string | null;
}

const KEY = 'shelter.consent.v1';
const DEFAULT: Consent = { personalisedAds: false, decidedAt: null };

export function readConsent(): Consent {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT, ...(JSON.parse(raw) as Partial<Consent>) } : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function writeConsent(consent: Omit<Consent, 'decidedAt'>): Consent {
  const next = { ...consent, decidedAt: new Date().toISOString() };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage disabled: the choice holds for this visit only.
  }
  return next;
}
