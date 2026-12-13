import { useState } from 'react';
import { Button } from '@/components/common/Button';
import { pct, setPlayerExcluded, type Players as PlayersReport } from './analytics';
import styles from './StudioPage.module.css';

/**
 * Who plays: games played signed in (with the account) or anonymously, and the accounts left
 * out of every figure on this page (the studio's own players, so their testing does not
 * inflate the statistics).
 */
export function Players({ players, onChanged }: { players: PlayersReport; onChanged: () => void }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const all = players.signedInGames + players.anonymousGames;

  const change = async (who: string, excluded: boolean) => {
    setBusy(true);
    setError(null);
    const problem = await setPlayerExcluded(who, excluded);
    setBusy(false);
    if (problem) setError(problem);
    else {
      if (excluded) setEmail('');
      onChanged();
    }
  };

  return (
    <section className={styles.extra}>
      <h2>Players</h2>
      <p className={styles.muted}>
        {players.signedInGames} of {all} games ({pct(players.signedInGames, all)}) were played
        signed in, by {players.signedInPlayers}{' '}
        {players.signedInPlayers === 1 ? 'account' : 'accounts'}; {players.anonymousGames}{' '}
        anonymously. Games sent before accounts were recorded (December 2026) count as anonymous
        until their device signs in again.
      </p>
      <h3>Left out of the statistics</h3>
      <p className={styles.muted}>
        These accounts&apos; visits and games are not counted anywhere on this page, and their
        devices stop sending statistics once signed in.
      </p>
      {players.excluded.length > 0 && (
        <ul className={styles.excludedList}>
          {players.excluded.map((x) => (
            <li key={x.email}>
              <span>
                <strong>{x.email}</strong>{' '}
                <span className={styles.muted}>
                  · since {new Date(x.since).toLocaleDateString()} · {x.games}{' '}
                  {x.games === 1 ? 'game' : 'games'} left out
                </span>
              </span>
              <Button variant="ghost" disabled={busy} onClick={() => void change(x.email, false)}>
                Count again
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className={styles.excludeForm}
        onSubmit={(e) => {
          e.preventDefault();
          if (email.trim()) void change(email.trim(), true);
        }}
      >
        <input
          type="text"
          inputMode="email"
          autoComplete="off"
          placeholder="Account email"
          aria-label="Account email to leave out"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button type="submit" disabled={busy || !email.trim()}>
          Leave out
        </Button>
      </form>
      {error && <p className={styles.error}>{error}</p>}
    </section>
  );
}
