import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { accountPitch, syncLabel } from '@/app/cloud/syncLabel';
import { useGame } from '@/app/game/gameContext';
import { usePlayer, useOnline, useSync } from '@/app/player/playerContext';
import { ACHIEVEMENTS } from '@/app/persistence/statistics';
import type { PlayerProfile, PlayerStatistics, SessionRecord } from '@/app/persistence/types';
import { readConsent, writeConsent } from '@/app/privacy/consent';
import { admobBannerAvailable, admobRewardedAvailable, loadAdMob } from '@/components/ads/useAdMob';
import { setStatisticsOff, statisticsOff } from '@/app/analytics/telemetry';
import { passwordResetRedirect } from '@/app/player/services';
import { ROUTES } from '@/app/routes/paths';
import { Button } from '@/components/common/Button';
import { Panel } from '@/components/common/Panel';
import { ReadJournalButton } from '@/components/journal/JournalArchive';
import { gameValues } from '@/data/files';
import { getLocale, t } from '@/i18n/i18n';
import { useT } from '@/i18n/useT';
import styles from './AccountPage.module.css';

const SCENARIO_NAMES = Object.fromEntries(
  (gameValues().scenarioIndex as { id: string; name: string }[]).map((s) => [s.id, s.name]),
);

const OUTCOME: Record<SessionRecord['summary']['status'], string> = {
  running: 'account.inProgress',
  survived: 'account.survived',
  rescued: 'account.rescued',
  deceased: 'account.deceased',
  abandoned: 'account.abandoned',
};

/** `first-night` → `achievements.firstNight` (and its `…Text`). */
const achievementKey = (id: string) =>
  `achievements.${id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())}`;

function syncBadge(s: SessionRecord, signedInAs: string | null): string {
  if (!s.ownerId) return t('account.deviceOnly');
  if (s.ownerId !== signedInAs) return t('account.otherAccount');
  if (s.syncStatus === 'synced') return t('account.backedUp');
  if (s.syncStatus === 'error') return t('account.backupFailed');
  return t('account.waitingBackup');
}

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString(getLocale() === 'zh' ? 'zh-Hans' : getLocale(), {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
}

/** Saved games, optional cloud backup, statistics and privacy. Playing never needs any of it. */
export function AccountPage() {
  const { repo, sync, saves, openSession, game: store } = usePlayer();
  const syncState = useSync();
  const online = useOnline();
  const { ready } = useGame();
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT();
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [stats, setStats] = useState<PlayerStatistics | null>(null);

  // Reload the lists whenever the games or the account change.
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const load = async () => {
      const [p, list, st] = await Promise.all([
        repo.getPlayer(),
        repo.listSessions(),
        repo.statistics(),
      ]);
      if (!live) return;
      setPlayer(p);
      setSessions(list);
      setStats(st);
    };
    void load();
    const offRepo = repo.onChange(() => void load());
    const offSync = sync.subscribe(() => void load());
    return () => {
      live = false;
      offRepo();
      offSync();
    };
  }, [ready, repo, sync]);

  const status = syncLabel(online, syncState);
  const confirmed = new URLSearchParams(location.search).has('confirmed');
  const user = syncState.user;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <Link to={ROUTES.home} className={styles.back}>
            {t('account.back')}
          </Link>
          <h1>{t('account.title')}</h1>
          <p className={styles.status} data-tone={status.tone}>
            ● {status.text}
            {player && (
              <span className={styles.muted}>
                {' '}
                · {t('account.survivorId', { id: player.playerId.slice(0, 8) })}
              </span>
            )}
          </p>
        </div>
        <p className={styles.lead}>{t('account.lead')}</p>
        {confirmed && syncState.user && <p className={styles.note}>{t('account.confirmed')}</p>}
      </header>

      {/* Wide screens: games and privacy on the left, the account and its numbers on the right. */}
      <div className={styles.columns}>
        <div className={styles.column}>
          <Panel label={t('account.savedGames')} className={styles.panel}>
            {sessions.length === 0 ? (
              <p className={styles.muted}>{t('account.noGames')}</p>
            ) : (
              <ul className={styles.list}>
                {sessions.map((s) => (
                  <li key={s.sessionId} className={styles.session}>
                    <div>
                      <strong>
                        {SCENARIO_NAMES[s.summary.scenarioId] ?? s.summary.scenarioId}
                      </strong>
                      <span className={styles.muted}>
                        {' '}
                        · {t('common.day', { day: s.summary.day })} · {t(OUTCOME[s.summary.status])}
                      </span>
                      <div className={styles.small}>
                        {when(s.updatedAt)} · {syncBadge(s, user?.id ?? null)}
                        {s.conflictOf && ` · ${t('account.conflictCopy')}`}
                      </div>
                    </div>
                    {s.summary.status === 'running' && (
                      <Button
                        variant={s.sessionId === saves.sessionId ? 'primary' : 'ghost'}
                        onClick={() =>
                          void (async () => {
                            if (s.sessionId !== saves.sessionId) await openSession(s.sessionId);
                            void navigate(ROUTES.play);
                          })()
                        }
                      >
                        {t('common.continue')}
                      </Button>
                    )}
                    {s.summary.status !== 'running' && <ReadJournalButton record={s} />}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <PrivacyPanel
            onErase={async () => {
              // Signed in, the next sync would bring the backups straight back: sign out first.
              if (sync.getSnapshot().user) await sync.signOut();
              await repo.eraseDevice();
              await store.reload();
            }}
          />
        </div>
        <div className={styles.column}>
          <CloudPanel
            player={player}
            localGames={sessions.filter((s) => !s.ownerId).length}
            status={status.text}
          />
          {stats && stats.gamesStarted > 0 && (
            <Panel label={t('account.statistics')} className={styles.panel}>
              <dl className={styles.stats}>
                <div>
                  <dt>{t('account.games')}</dt>
                  <dd>{stats.gamesStarted}</dd>
                </div>
                <div>
                  <dt>{t('account.survived')}</dt>
                  <dd>{stats.survived + stats.rescued}</dd>
                </div>
                <div>
                  <dt>{t('account.deceased')}</dt>
                  <dd>{stats.died}</dd>
                </div>
                <div>
                  <dt>{t('account.bestDay')}</dt>
                  <dd>{stats.bestDay}</dd>
                </div>
                <div>
                  <dt>{t('account.daysUnderground')}</dt>
                  <dd>{stats.totalDays}</dd>
                </div>
                <div>
                  <dt>{t('account.tripsOutside')}</dt>
                  <dd>{stats.totalTrips}</dd>
                </div>
              </dl>
              <ul className={styles.achievements}>
                {ACHIEVEMENTS.map((a) => (
                  <li key={a.id} data-earned={stats.achievements.includes(a.id)}>
                    <strong>{t(achievementKey(a.id))}</strong>{' '}
                    <span>{t(`${achievementKey(a.id)}Text`)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function CloudPanel({
  player,
  localGames,
  status,
}: {
  player: PlayerProfile | null;
  localGames: number;
  status: string;
}) {
  const { sync } = usePlayer();
  const t = useT();
  const syncState = useSync();
  const online = useOnline();
  const location = useLocation();
  const navigate = useNavigate();
  // Back from an expired reset link (not signed in): straight to asking for a new one.
  const [mode, setMode] = useState<'signup' | 'signin' | 'forgot'>(() =>
    new URLSearchParams(location.search).has('reset') ? 'forgot' : 'signup',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const resetting = new URLSearchParams(location.search).has('reset');

  if (!sync.enabled)
    return (
      <Panel label={t('cloud.title')} className={styles.panel}>
        <p className={styles.muted}>{t('cloud.unavailable')}</p>
      </Panel>
    );

  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setNote(null);
    try {
      const text = await fn();
      if (text) setNote({ kind: 'ok', text });
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      setNote({
        kind: 'error',
        text: /fetch|network/i.test(text) ? t('cloud.unreachable') : text,
      });
    } finally {
      setBusy(false);
    }
  };

  const user = syncState.user;
  if (user)
    return (
      <Panel label={t('cloud.title')} className={styles.panel}>
        <p>
          {t('cloud.signedInAs')} <strong>{user.email ?? t('cloud.yourAccount')}</strong>. {status}
          {syncState.lastSyncedAt && (
            <span className={styles.muted}>
              {' '}
              · {t('cloud.lastBackup', { when: when(syncState.lastSyncedAt) })}
            </span>
          )}
        </p>
        {resetting && (
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await sync.updatePassword(newPassword);
                setNewPassword('');
                void navigate(ROUTES.account, { replace: true });
                return t('cloud.passwordChanged');
              });
            }}
          >
            <p>{t('cloud.choosePassword')}</p>
            <div className={styles.fields}>
              <label>
                {t('cloud.newPassword')}
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  autoFocus
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </label>
            </div>
            <Button type="submit" disabled={busy || !online}>
              {t('cloud.savePassword')}
            </Button>
          </form>
        )}
        {syncState.state === 'error' && syncState.error && (
          <p className={styles.small}>{t('cloud.errorRetry', { error: syncState.error })}</p>
        )}
        {syncState.conflicts > 0 && <p className={styles.small}>{t('cloud.conflicts')}</p>}
        <div className={styles.row}>
          <Button
            variant="ghost"
            disabled={busy || !online}
            onClick={() => void run(async () => (await sync.syncNow(), null))}
          >
            {t('cloud.syncNow')}
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await sync.signOut();
                return t('cloud.signedOut');
              })
            }
          >
            {t('cloud.signOut')}
          </Button>
        </div>
        <details className={styles.danger}>
          <summary>{t('cloud.deleteAccount')}</summary>
          <p className={styles.small}>{t('cloud.deleteHelp')}</p>
          <div className={styles.row}>
            <input
              aria-label={t('cloud.typeDelete')}
              value={confirmDelete}
              onChange={(e) => setConfirmDelete(e.target.value)}
            />
            <Button
              disabled={busy || !online || confirmDelete !== 'DELETE'}
              onClick={() =>
                void run(async () => {
                  await sync.deleteAccount();
                  setConfirmDelete('');
                  return t('cloud.deleted');
                })
              }
            >
              {t('cloud.deleteAccount')}
            </Button>
          </div>
        </details>
        {note && (
          <p className={styles.note} data-kind={note.kind}>
            {note.text}
          </p>
        )}
      </Panel>
    );

  const otherAccount = player?.lastAccountEmail;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (
      mode === 'signup' &&
      otherAccount &&
      otherAccount !== email.trim() &&
      !window.confirm(t('cloud.otherDevice', { email: otherAccount }))
    )
      return;
    void run(async () => {
      if (mode === 'forgot') {
        await sync.requestPasswordReset(email.trim(), passwordResetRedirect());
        setMode('signin');
        return t('cloud.resetSent');
      }
      if (mode === 'signin') {
        await sync.signIn(email.trim(), password);
        return t('cloud.signedIn');
      }
      const result = await sync.signUp(email.trim(), password);
      if (result.confirmEmail) {
        setMode('signin');
        return t('cloud.checkEmail');
      }
      return t('cloud.created');
    });
  };

  return (
    <Panel label={t('cloud.title')} className={styles.panel}>
      <p>{accountPitch()}</p>
      <form className={styles.form} onSubmit={submit}>
        <div className={styles.tabs} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => setMode('signup')}
          >
            {t('cloud.createAccount')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode !== 'signup'}
            onClick={() => setMode('signin')}
          >
            {t('cloud.signIn')}
          </button>
        </div>
        <div className={styles.fields}>
          <label>
            {t('cloud.email')}
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {mode !== 'forgot' && (
            <label>
              {t('cloud.password')}
              <input
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
        </div>
        {mode === 'signin' && (
          <button type="button" className={styles.linkButton} onClick={() => setMode('forgot')}>
            {t('cloud.forgotPassword')}
          </button>
        )}
        {mode === 'forgot' && <p className={styles.small}>{t('cloud.forgotHelp')}</p>}
        {mode !== 'forgot' && localGames > 0 && (
          <p className={styles.small}>
            {localGames === 1 ? t('cloud.localOne') : t('cloud.localMany', { count: localGames })}
          </p>
        )}
        <Button type="submit" disabled={busy || !online}>
          {mode === 'signup'
            ? t('cloud.createFree')
            : mode === 'forgot'
              ? t('cloud.sendResetLink')
              : t('cloud.signIn')}
        </Button>
        {mode === 'forgot' && (
          <button type="button" className={styles.linkButton} onClick={() => setMode('signin')}>
            {t('cloud.backToSignIn')}
          </button>
        )}
        {!online && <p className={styles.small}>{t('cloud.needInternet')}</p>}
      </form>
      {note && (
        <p className={styles.note} data-kind={note.kind}>
          {note.text}
        </p>
      )}
    </Panel>
  );
}

function PrivacyPanel({ onErase }: { onErase: () => Promise<void> }) {
  const [consent, setConsent] = useState(readConsent);
  const [erased, setErased] = useState(false);
  const [shareStats, setShareStats] = useState(() => !statisticsOff());
  // In the Android app: Google's consent form for AdMob, opened again on demand.
  const adChoices = admobBannerAvailable() || admobRewardedAvailable();
  const t = useT();
  return (
    <Panel label={t('privacy.title')} className={`${styles.panel} ${styles.privacy}`}>
      {/* Paragraphs are separated by a blank line in the text. */}
      {t('privacy.text')
        .split(/\n\s*\n/)
        .map((paragraph) => (
          <p key={paragraph} className={styles.small}>
            {paragraph}
          </p>
        ))}
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={shareStats}
          onChange={(e) => {
            setStatisticsOff(!e.target.checked);
            setShareStats(e.target.checked);
          }}
        />
        {t('privacy.shareStats')}
      </label>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={consent.personalisedAds}
          onChange={(e) => setConsent(writeConsent({ personalisedAds: e.target.checked }))}
        />
        {t('privacy.personalisedAds')}
      </label>
      {adChoices && (
        <Button
          variant="ghost"
          onClick={() => {
            void loadAdMob().then(({ openAdPrivacyForm }) => openAdPrivacyForm());
          }}
        >
          {t('privacy.adChoices')}
        </Button>
      )}
      <details className={styles.danger}>
        <summary>{t('privacy.erase')}</summary>
        <p className={styles.small}>{t('privacy.eraseHelp')}</p>
        <Button
          variant="ghost"
          onClick={() =>
            void (async () => {
              if (!window.confirm(t('privacy.eraseConfirm'))) return;
              await onErase();
              setErased(true);
            })()
          }
        >
          {t('privacy.erase')}
        </Button>
        {erased && <p className={styles.small}>{t('privacy.erased')}</p>}
      </details>
    </Panel>
  );
}
