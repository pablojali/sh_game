import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ACCOUNT_PITCH, syncLabel } from '@/app/cloud/syncLabel';
import { useGame } from '@/app/game/gameContext';
import { usePlayer, useOnline, useSync } from '@/app/player/playerContext';
import { ACHIEVEMENTS } from '@/app/persistence/statistics';
import type { PlayerProfile, PlayerStatistics, SessionRecord } from '@/app/persistence/types';
import { readConsent, writeConsent } from '@/app/privacy/consent';
import { setStatisticsOff, statisticsOff } from '@/app/analytics/telemetry';
import { ROUTES } from '@/app/routes/paths';
import { Button } from '@/components/common/Button';
import { Panel } from '@/components/common/Panel';
import { ReadJournalButton } from '@/components/journal/JournalArchive';
import { dataValues } from '@/data/files';
import styles from './AccountPage.module.css';

const SCENARIO_NAMES = Object.fromEntries(
  (dataValues().scenarioIndex as { id: string; name: string }[]).map((s) => [s.id, s.name]),
);

const OUTCOME: Record<SessionRecord['summary']['status'], string> = {
  running: 'In progress',
  survived: 'Survived',
  rescued: 'Rescued',
  deceased: 'Did not survive',
  abandoned: 'Abandoned',
};

function syncBadge(s: SessionRecord, signedInAs: string | null): string {
  if (!s.ownerId) return 'This device only';
  if (s.ownerId !== signedInAs) return 'Another account';
  if (s.syncStatus === 'synced') return 'Backed up';
  if (s.syncStatus === 'error') return 'Backup failed · retrying';
  return 'Waiting to back up';
}

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** Saved games, optional cloud backup, statistics and privacy. Playing never needs any of it. */
export function AccountPage() {
  const { repo, sync, saves, openSession, game: store } = usePlayer();
  const syncState = useSync();
  const online = useOnline();
  const { ready } = useGame();
  const navigate = useNavigate();
  const location = useLocation();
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
        <Link to={ROUTES.home} className={styles.back}>
          ← Back
        </Link>
        <h1>Saves &amp; account</h1>
        <p className={styles.lead}>
          Your progress is saved on this device and the game works fully offline. No account needed.
        </p>
        {confirmed && syncState.user && (
          <p className={styles.note}>
            Email confirmed: you are signed in, and this device’s games are being backed up. Sign in
            on your other devices to back up their games too.
          </p>
        )}
        <p className={styles.status} data-tone={status.tone}>
          ● {status.text}
          {player && (
            <span className={styles.muted}> · Survivor {player.playerId.slice(0, 8)}</span>
          )}
        </p>
      </header>

      <Panel label="Saved games" className={styles.panel}>
        {sessions.length === 0 ? (
          <p className={styles.muted}>No games yet.</p>
        ) : (
          <ul className={styles.list}>
            {sessions.map((s) => (
              <li key={s.sessionId} className={styles.session}>
                <div>
                  <strong>{SCENARIO_NAMES[s.summary.scenarioId] ?? s.summary.scenarioId}</strong>
                  <span className={styles.muted}>
                    {' '}
                    · Day {s.summary.day} · {OUTCOME[s.summary.status]}
                  </span>
                  <div className={styles.small}>
                    {when(s.updatedAt)} · {syncBadge(s, user?.id ?? null)}
                    {s.conflictOf && ' · Copy kept from a sync conflict'}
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
                    Continue
                  </Button>
                )}
                {s.summary.status !== 'running' && <ReadJournalButton record={s} />}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <CloudPanel
        player={player}
        localGames={sessions.filter((s) => !s.ownerId).length}
        status={status.text}
      />

      {stats && stats.gamesStarted > 0 && (
        <Panel label="Statistics" className={styles.panel}>
          <dl className={styles.stats}>
            <div>
              <dt>Games</dt>
              <dd>{stats.gamesStarted}</dd>
            </div>
            <div>
              <dt>Survived</dt>
              <dd>{stats.survived + stats.rescued}</dd>
            </div>
            <div>
              <dt>Did not survive</dt>
              <dd>{stats.died}</dd>
            </div>
            <div>
              <dt>Best day</dt>
              <dd>{stats.bestDay}</dd>
            </div>
            <div>
              <dt>Days underground</dt>
              <dd>{stats.totalDays}</dd>
            </div>
            <div>
              <dt>Trips outside</dt>
              <dd>{stats.totalTrips}</dd>
            </div>
          </dl>
          <ul className={styles.achievements}>
            {ACHIEVEMENTS.map((a) => (
              <li key={a.id} data-earned={stats.achievements.includes(a.id)}>
                <strong>{a.title}</strong> <span>{a.description}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <PrivacyPanel
        onErase={async () => {
          // Signed in, the next sync would bring the backups straight back: sign out first.
          if (sync.getSnapshot().user) await sync.signOut();
          await repo.eraseDevice();
          await store.reload();
        }}
      />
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
  const syncState = useSync();
  const online = useOnline();
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState('');

  if (!sync.enabled)
    return (
      <Panel label="Cloud backup" className={styles.panel}>
        <p className={styles.muted}>
          Cloud backup is not available in this version. Your games are saved on this device.
        </p>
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
        text: /fetch|network/i.test(text)
          ? 'Could not reach the server. Your games are safe on this device; try again later.'
          : text,
      });
    } finally {
      setBusy(false);
    }
  };

  const user = syncState.user;
  if (user)
    return (
      <Panel label="Cloud backup" className={styles.panel}>
        <p>
          Signed in as <strong>{user.email ?? 'your account'}</strong>. {status}
          {syncState.lastSyncedAt && (
            <span className={styles.muted}> · last backup {when(syncState.lastSyncedAt)}</span>
          )}
        </p>
        {syncState.state === 'error' && syncState.error && (
          <p className={styles.small}>
            {syncState.error}. Your games are safe on this device; the backup will retry.
          </p>
        )}
        {syncState.conflicts > 0 && (
          <p className={styles.small}>
            A game was changed on two devices at once: both versions are kept in your saved games.
          </p>
        )}
        <div className={styles.row}>
          <Button
            variant="ghost"
            disabled={busy || !online}
            onClick={() => void run(async () => (await sync.syncNow(), null))}
          >
            Sync now
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await sync.signOut();
                return 'Signed out. Your games stay on this device.';
              })
            }
          >
            Sign out
          </Button>
        </div>
        <details className={styles.danger}>
          <summary>Delete account</summary>
          <p className={styles.small}>
            Deletes your account and every backup in the cloud. The games on this device are kept.
            Type DELETE to confirm.
          </p>
          <div className={styles.row}>
            <input
              aria-label="Type DELETE to confirm"
              value={confirmDelete}
              onChange={(e) => setConfirmDelete(e.target.value)}
            />
            <Button
              disabled={busy || !online || confirmDelete !== 'DELETE'}
              onClick={() =>
                void run(async () => {
                  await sync.deleteAccount();
                  setConfirmDelete('');
                  return 'Account and cloud backups deleted. Your games stay on this device.';
                })
              }
            >
              Delete account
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
      !window.confirm(
        `This device was last linked to ${otherAccount}. Create a different account? Games of ${otherAccount} stay with it.`,
      )
    )
      return;
    void run(async () => {
      if (mode === 'signin') {
        await sync.signIn(email.trim(), password);
        return 'Signed in. Backing up your games…';
      }
      const result = await sync.signUp(email.trim(), password);
      if (result.confirmEmail) {
        setMode('signin');
        return 'Check your email to confirm the account, then sign in here. Your games stay on this device meanwhile.';
      }
      return 'Account created. Backing up your games…';
    });
  };

  return (
    <Panel label="Cloud backup" className={styles.panel}>
      <p>{ACCOUNT_PITCH}</p>
      <form className={styles.form} onSubmit={submit}>
        <div className={styles.tabs} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => setMode('signup')}
          >
            Create account
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => setMode('signin')}
          >
            Sign in
          </button>
        </div>
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {localGames > 0 && (
          <p className={styles.small}>
            The {localGames} game{localGames === 1 ? '' : 's'} on this device will be backed up to
            the account and stay playable here.
          </p>
        )}
        <Button type="submit" disabled={busy || !online}>
          {mode === 'signup' ? 'Create free account' : 'Sign in'}
        </Button>
        {!online && <p className={styles.small}>Connect to the internet to use an account.</p>}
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
  return (
    <Panel label="Privacy" className={styles.panel}>
      <p className={styles.small}>
        Playing needs no personal data. To see how the game is played, it counts visits and games
        anonymously: no account, name, address or device id, only each game&rsquo;s scenario,
        outcome, day reached, minutes played and how it was played (survivor, equipment bought,
        trips outside), and on each visit how many days ago you first came. Ads are never shown
        offline and never change the game.
      </p>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={shareStats}
          onChange={(e) => {
            setStatisticsOff(!e.target.checked);
            setShareStats(e.target.checked);
          }}
        />
        Share anonymous play statistics
      </label>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={consent.personalisedAds}
          onChange={(e) => setConsent(writeConsent({ personalisedAds: e.target.checked }))}
        />
        Allow personalised ads
      </label>
      <details className={styles.danger}>
        <summary>Erase this device’s data</summary>
        <p className={styles.small}>
          Deletes every game and statistic stored on this device. Games backed up to an account can
          be downloaded again by signing in.
        </p>
        <Button
          variant="ghost"
          onClick={() =>
            void (async () => {
              if (!window.confirm('Erase every game on this device?')) return;
              await onErase();
              setErased(true);
            })()
          }
        >
          Erase this device’s data
        </Button>
        {erased && <p className={styles.small}>Erased.</p>}
      </details>
    </Panel>
  );
}
