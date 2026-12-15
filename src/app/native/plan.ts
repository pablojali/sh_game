/**
 * What an update of the Android app needs (no Capacitor here, so it is testable and loads anywhere).
 *
 * CI publishes `update.json` next to the APK (see .github/workflows/android.yml): the id of the
 * latest web bundle (the game: code, data and pictures, Studio changes included) with its zip, and
 * the fingerprint of the native app with its APK. The app compares them with its own at start:
 * - same native app, other bundle: the new bundle downloads and applies by itself (`content`);
 * - other native app: a new APK is needed, so the player gets an Update button (`app`).
 */

export interface LocalVersion {
  /** Id of the web bundle running now (`VITE_APP_BUNDLE`; `dev` outside CI). */
  bundle: string;
  /** Fingerprint of the installed native app (`NATIVE_HASH`; `dev` outside CI). */
  nativeHash: string;
}

export interface UpdateManifest {
  bundle: string;
  bundleUrl: string;
  /** SHA-256 (hex) of the zip: the updater refuses a download that does not match. */
  bundleSha256?: string;
  nativeHash: string;
  apkUrl: string;
}

export type UpdatePlan =
  | { kind: 'none' }
  | { kind: 'content'; bundle: string; url: string; sha256?: string }
  | { kind: 'app'; url: string };

const NONE: UpdatePlan = { kind: 'none' };

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isHttps = (v: unknown): v is string => isText(v) && v.startsWith('https://');

/** The manifest, if it is one (as parsed JSON, or the raw text of it). */
export function readManifest(raw: unknown): UpdateManifest | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;
  const m = value as Record<string, unknown>;
  if (!isText(m.bundle) || !isText(m.nativeHash) || !isHttps(m.bundleUrl) || !isHttps(m.apkUrl)) {
    return null;
  }
  const manifest: UpdateManifest = {
    bundle: m.bundle,
    bundleUrl: m.bundleUrl,
    nativeHash: m.nativeHash,
    apkUrl: m.apkUrl,
  };
  if (typeof m.bundleSha256 === 'string' && /^[0-9a-f]{64}$/.test(m.bundleSha256)) {
    manifest.bundleSha256 = m.bundleSha256;
  }
  return manifest;
}

/**
 * What to do with the published manifest. `lastTried` is the bundle this phone last tried to apply:
 * if the app still runs another one after trying it, it is not tried again (no download loop).
 */
export function planUpdate(
  manifest: UpdateManifest | null,
  local: LocalVersion,
  lastTried: string | null = null,
): UpdatePlan {
  // A local build (no CI ids) never updates itself.
  if (!manifest || local.bundle === 'dev' || local.nativeHash === 'dev') return NONE;
  if (manifest.nativeHash !== local.nativeHash) return { kind: 'app', url: manifest.apkUrl };
  if (manifest.bundle === local.bundle || manifest.bundle === lastTried) return NONE;
  return {
    kind: 'content',
    bundle: manifest.bundle,
    url: manifest.bundleUrl,
    ...(manifest.bundleSha256 ? { sha256: manifest.bundleSha256 } : {}),
  };
}
