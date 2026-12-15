import { useCallback, useEffect, useRef, useState } from 'react';

export type InstallPhase = 'idle' | 'downloading' | 'permission' | 'installing' | 'failed';

/**
 * The Update button's work: download the new APK and open Android's installer. The first time,
 * Android asks to allow installs from this app; once the player is back from that screen the
 * download starts again by itself.
 */
export function useAppInstall(url: string | null) {
  const [phase, setPhase] = useState<InstallPhase>('idle');
  const [percent, setPercent] = useState(0);
  const askedPermission = useRef(false);

  const start = useCallback(async () => {
    if (!url) return;
    setPhase('downloading');
    setPercent(0);
    try {
      const { installApp } = await import('./appUpdate');
      const status = await installApp(url, (p) => setPercent(Math.max(0, Math.min(100, p))));
      if (status === 'permission') {
        // Asked once already and still not allowed: wait for the player's next tap.
        setPhase(askedPermission.current ? 'idle' : 'permission');
        askedPermission.current = true;
      } else {
        setPhase('installing');
      }
    } catch {
      setPhase('failed');
    }
  }, [url]);

  useEffect(() => {
    if (phase !== 'permission') return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') void start();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [phase, start]);

  return { phase, percent, start };
}
