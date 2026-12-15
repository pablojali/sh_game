import { CapacitorHttp, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { planUpdate, readManifest, type UpdatePlan } from './plan';

/**
 * Updates of the Android app (loaded only there; see ./plan.ts for what is decided and why).
 * The new web bundle goes through Capgo's updater, used offline-first and self-hosted: it only
 * downloads the zip CI published, keeps the built-in game as the fallback, and rolls back a
 * bundle that fails to start. A new APK goes through our own AppInstaller plugin
 * (android/…/AppInstallerPlugin.java) and Android's installer.
 */

interface AppInstaller {
  info(): Promise<{ nativeHash: string; versionCode: number }>;
  install(options: { url: string }): Promise<{ status: 'installing' | 'permission' }>;
  addListener(
    event: 'progress',
    fn: (e: { percent: number }) => void,
  ): Promise<PluginListenerHandle>;
}

const AppInstaller = registerPlugin<AppInstaller>('AppInstaller');

/** Where CI publishes update.json (unset outside CI: no updates). */
const UPDATE_URL: string | undefined = import.meta.env.VITE_APP_UPDATE_URL;
/** This web bundle's id, set by CI. */
const BUNDLE: string = import.meta.env.VITE_APP_BUNDLE || 'dev';
const TRIED_KEY = 'shelter.update.tried.v1';

function lastTried(): string | null {
  try {
    return localStorage.getItem(TRIED_KEY);
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([promise, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

/** Tells the updater this bundle started fine (otherwise it rolls back to the previous one). */
export function markStarted(): void {
  CapacitorUpdater.notifyAppReady().catch(() => undefined);
}

/** What the published update.json asks of this phone ('none' when offline or slow). */
export function checkForUpdate(timeoutMs = 6000): Promise<UpdatePlan> {
  const check = async (): Promise<UpdatePlan> => {
    if (!UPDATE_URL) return { kind: 'none' };
    const { nativeHash } = await AppInstaller.info();
    const response = await CapacitorHttp.get({
      url: `${UPDATE_URL}?t=${Date.now()}`,
      responseType: 'text',
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
    });
    if (response.status !== 200) return { kind: 'none' };
    return planUpdate(readManifest(response.data), { bundle: BUNDLE, nativeHash }, lastTried());
  };
  return withTimeout(
    check().catch((): UpdatePlan => ({ kind: 'none' })),
    timeoutMs,
    { kind: 'none' },
  );
}

/** Downloads the new bundle and restarts the game on it (the page reloads). */
export async function applyContent(
  { bundle, url, sha256 }: { bundle: string; url: string; sha256?: string },
  onProgress: (percent: number) => void,
): Promise<void> {
  const listener = await CapacitorUpdater.addListener('updaterEvent', (e) => {
    if (e.type === 'download') onProgress(e.data.percent);
  });
  try {
    const downloaded = await CapacitorUpdater.download({
      url,
      version: bundle,
      ...(sha256 ? { checksum: sha256 } : {}),
    });
    try {
      localStorage.setItem(TRIED_KEY, bundle);
    } catch {
      // (no storage: a failed bundle may be tried again on the next start, nothing worse)
    }
    await CapacitorUpdater.set({ id: downloaded.id });
  } finally {
    void listener.remove();
  }
}

/** Downloads the new APK and opens Android's installer ('permission': allow installs first). */
export async function installApp(
  url: string,
  onProgress: (percent: number) => void,
): Promise<'installing' | 'permission'> {
  const listener = await AppInstaller.addListener('progress', (e) => onProgress(e.percent));
  try {
    return (await AppInstaller.install({ url })).status;
  } finally {
    void listener.remove();
  }
}
