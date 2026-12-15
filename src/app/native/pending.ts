/**
 * A new APK the start screen found and the player left for later: the home screen offers it.
 * (No Capacitor here: the web game imports this too, where it simply stays empty.)
 */
let apkUrl: string | null = null;
const listeners = new Set<() => void>();

export function setPendingApp(url: string | null): void {
  apkUrl = url;
  listeners.forEach((fn) => fn());
}

export function pendingApp(): string | null {
  return apkUrl;
}

export function subscribePendingApp(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
