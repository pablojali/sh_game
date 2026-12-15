import { useEffect, useState } from 'react';
import city from '@/assets/boot-city.webp';
import logo from '@/assets/logo.webp';
import { Button } from '@/components/common/Button';
import { useT } from '@/i18n/useT';
import { installMessage } from './installMessage';
import { setPendingApp } from './pending';
import { useAppInstall } from './useAppInstall';
import styles from './BootScreen.module.css';

type Step =
  | { kind: 'checking' }
  | { kind: 'downloading'; percent: number }
  | { kind: 'applying' }
  | { kind: 'app'; url: string }
  | { kind: 'done' };

/** The logo on screen at least this long, so the start never flickers. */
const MIN_MS = 900;

/**
 * The start screen, over the ruined city: the game logo and a loading bar while the game loads.
 * In the Android app (`checkUpdates`) it also looks for news: new content (the game, its data and
 * pictures) downloads and applies right here, by itself; a new version of the app itself gets an
 * Update button (or "Later": the home screen offers it again).
 */
export function BootScreen({
  onDone,
  ready,
  checkUpdates,
}: {
  onDone: () => void;
  /** Settles when the game is loaded and can show. */
  ready: Promise<unknown>;
  checkUpdates: boolean;
}) {
  const t = useT();
  const [step, setStep] = useState<Step>({ kind: 'checking' });
  const install = useAppInstall(step.kind === 'app' ? step.url : null);

  useEffect(() => {
    let cancelled = false;
    const startedAt = Date.now();
    const finish = () => {
      if (cancelled) return;
      setStep({ kind: 'done' });
      setTimeout(onDone, Math.max(250, MIN_MS - (Date.now() - startedAt)));
    };
    void (async () => {
      if (!checkUpdates) {
        await ready.catch(() => undefined);
        finish();
        return;
      }
      try {
        const { applyContent, checkForUpdate, markStarted } = await import('./appUpdate');
        markStarted();
        const plan = await checkForUpdate();
        if (cancelled) return;
        if (plan.kind === 'content') {
          setStep({ kind: 'downloading', percent: 0 });
          await applyContent(plan, (percent) => {
            if (!cancelled) setStep({ kind: 'downloading', percent });
          });
          // The page reloads on the new bundle; this only shows if that takes a moment.
          if (!cancelled) setStep({ kind: 'applying' });
          return;
        }
        if (plan.kind === 'app') {
          setStep({ kind: 'app', url: plan.url });
          return;
        }
      } catch {
        // Offline, or the download failed: play what is installed.
      }
      await ready.catch(() => undefined);
      finish();
    })();
    return () => {
      cancelled = true;
    };
  }, [onDone, ready, checkUpdates]);

  const later = (url: string) => {
    setPendingApp(url);
    onDone();
  };

  let fill = 0.35;
  let status = checkUpdates ? t('boot.checking') : t('boot.loading');
  if (step.kind === 'downloading') {
    fill = 0.05 + (0.95 * step.percent) / 100;
    status = t('boot.downloading', { percent: step.percent });
  } else if (step.kind === 'applying') {
    fill = 1;
    status = t('boot.applying');
  } else if (step.kind === 'done') {
    fill = 1;
    status = t('boot.ready');
  } else if (step.kind === 'app') {
    fill = install.phase === 'downloading' ? install.percent / 100 : 1;
    status = installMessage(t, install.phase, install.percent) || t('boot.appUpdate');
  }

  return (
    <div
      className={styles.screen}
      style={{ backgroundImage: `url(${city})` }}
      role="status"
      aria-live="polite"
    >
      <h1 className={styles.brand}>
        <img className={styles.logo} src={logo} alt={t('app.title')} />
      </h1>
      <div className={styles.bar} data-busy={step.kind === 'checking' || undefined}>
        <div className={styles.fill} style={{ transform: `scaleX(${fill})` }} />
      </div>
      <p className={styles.status}>{status}</p>
      {step.kind === 'app' && (
        <div className={styles.actions}>
          <Button onClick={() => void install.start()} disabled={install.phase === 'downloading'}>
            {t('boot.update')}
          </Button>
          <Button variant="ghost" onClick={() => later(step.url)}>
            {t('boot.later')}
          </Button>
        </div>
      )}
    </div>
  );
}
