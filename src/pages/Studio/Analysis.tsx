import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/common/Button';
import { fetchAnalytics, minutes, pct, totals, type Load } from './analytics';
import { DailyChart } from './DailyChart';
import { Players } from './Players';
import { Choices, LatestGames, Trips } from './GameDetails';
import styles from './StudioPage.module.css';

export function Tile({
  label,
  value,
  note,
}: {
  label: string;
  value: number | string;
  note?: string;
}) {
  return (
    <div className={styles.tile}>
      <span className={styles.tileLabel}>{label}</span>
      <strong className={styles.tileValue}>{value}</strong>
      {note && <span className={styles.tileNote}>{note}</span>}
    </div>
  );
}

const REFRESH_MS = 30_000;

/** Studio → Analysis: how the public game is being played. Read-only. */
export function Analysis({
  scenarioName,
  itemName,
}: {
  scenarioName: (id: string) => string;
  itemName: (id: string) => string;
}) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const refresh = useCallback(() => {
    void fetchAnalytics().then(setLoad);
  }, []);
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const head = (
    <header className={styles.head}>
      <div>
        <p className={styles.kicker}>Analysis · public game</p>
        <h1>Players &amp; games</h1>
        <p className={styles.help}>
          Statistics from the public game (not the dev server or this studio): visits, games started
          and played right now, how they end and how long they last, and who plays (signed in or
          anonymous). Refreshes every 30 seconds.
        </p>
      </div>
      <div className={styles.actions}>
        <Button variant="ghost" onClick={refresh}>
          Refresh
        </Button>
      </div>
    </header>
  );

  if (load.kind === 'loading')
    return (
      <>
        {head}
        <p className={styles.muted}>Loading…</p>
      </>
    );
  if (load.kind === 'error')
    return (
      <>
        {head}
        <div className={styles.extra}>
          <h2>{load.setup ? 'Not set up yet' : 'Could not load the statistics'}</h2>
          <p className={styles.muted}>{load.text}</p>
          {load.setup && (
            <p className={styles.muted}>
              In Supabase: Project Settings → API Keys → create a <strong>secret key</strong>. In
              Cloudflare, project <code>sh-studio</code> → Settings → Variables and Secrets: add{' '}
              <code>SUPABASE_SECRET_KEY</code> (type Secret) with that key and{' '}
              <code>SUPABASE_URL</code> with the project URL, then redeploy. Never put the secret
              key in the public game (<code>sh-game</code>). On the dev server, put both in a local{' '}
              <code>.env.local</code> file instead.
            </p>
          )}
        </div>
      </>
    );

  const r = load.report;
  const t = totals(r.scenarios);
  const finished = t.rescued + t.deceased + t.survived + t.abandoned;
  const daily = r.daily ?? [];
  const ret = r.retention;
  const play = r.play;
  const maxBucket = Math.max(1, ...(play?.buckets ?? []).map((b) => b.games));
  const retTile = (label: string, m: { base: number; back: number } | undefined, when: string) => (
    <Tile
      label={label}
      value={m && m.base > 0 ? pct(m.back, m.base) : '–'}
      note={
        m && m.base > 0
          ? `${String(m.back)} of ${String(m.base)} new players ${when}`
          : `no new players old enough yet`
      }
    />
  );

  return (
    <>
      {head}
      <section className={styles.tiles} aria-label="Totals">
        <Tile
          label="Visits"
          value={r.visits.total}
          note={`${String(r.visits.last24h)} today · ${String(r.visits.last7d)} in 7 days`}
        />
        <Tile
          label="New visitors"
          value={r.visits.firstVisits}
          note={`${String(r.visits.firstVisits7d)} in 7 days`}
        />
        <Tile
          label="Games started"
          value={r.games.total}
          note={`${String(r.games.last24h)} today · ${String(r.games.last7d)} in 7 days`}
        />
        <Tile label="Playing now" value={r.games.playingNow} note="seen in the last 5 minutes" />
        <Tile label="Left mid-game" value={r.games.unfinished} note="still running, not playing" />
      </section>

      <div className={styles.cols}>
        <section className={styles.extra}>
          <h2>Retention</h2>
          <p className={styles.muted}>
            Of the new players whose first visit was long enough ago, how many came back. Counted
            per browser with no id: each browser only remembers when it first came. Days are UTC
            days.
            {r.visits.returning7d !== undefined &&
              ` ${String(r.visits.returning7d)} return visits in the last 7 days.`}
          </p>
          <div className={styles.tiles}>
            {retTile('Came back', ret?.cameBack, 'on a later day')}
            {retTile('Day 1', ret?.day1, 'the next day')}
            {retTile('Day 7', ret?.day7, '7 days later')}
            {retTile('Day 30', ret?.day30, '30 days later')}
          </div>
        </section>
        <section className={styles.extra}>
          <h2>Play time</h2>
          <p className={styles.muted}>
            Active time: the game on screen and the player tapping, clicking or typing in the last 3
            minutes (idle time is left out).
          </p>
          {play ? (
            <>
              <div className={styles.tiles}>
                <Tile
                  label="Total played"
                  value={
                    play.totalMinutes >= 60
                      ? `${(play.totalMinutes / 60).toFixed(1)} h`
                      : minutes(play.totalMinutes)
                  }
                  note="every game"
                />
                <Tile label="Per game" value={minutes(play.avgMinutes)} note="average" />
                <Tile label="Typical game" value={minutes(play.medianMinutes)} note="median" />
                <Tile
                  label="Per player"
                  value={minutes(play.perPlayerMinutes)}
                  note="total ÷ new visitors"
                />
              </div>
              <table className={styles.table}>
                <tbody>
                  {play.buckets.map((b) => (
                    <tr key={b.label}>
                      <td>{b.label}</td>
                      <td>{b.games}</td>
                      <td>
                        <span
                          className={styles.bar}
                          title={`${b.label}: ${String(b.games)} games`}
                          style={{ width: `${String((b.games / maxBucket) * 100)}%` }}
                        />
                      </td>
                      <td>{pct(b.games, t.games)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p className={styles.muted}>Needs the latest database update.</p>
          )}
        </section>
      </div>

      {r.profiles && r.profiles.games > 0 && (
        <div className={styles.cols}>
          <Choices p={r.profiles} itemName={itemName} />
          <Trips p={r.profiles} />
        </div>
      )}

      <div className={styles.cols}>
        <section className={styles.extra}>
          <h2>Results</h2>
          <p className={styles.muted}>
            Every finished game, all scenarios ({finished} finished of {t.games} started).
          </p>
          <table className={styles.table}>
            <tbody>
              {(
                [
                  ['Rescued early', t.rescued],
                  ['Died', t.deceased],
                  ['Reached the end', t.survived],
                  ['Abandoned', t.abandoned],
                ] as const
              ).map(([label, n]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{n}</td>
                  <td>
                    <span
                      className={styles.bar}
                      title={`${label}: ${String(n)} (${pct(n, finished)})`}
                      style={{ width: `${String(finished > 0 ? (n / finished) * 100 : 0)}%` }}
                    />
                  </td>
                  <td>{pct(n, finished)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className={styles.extra}>
          <h2>Last 14 days</h2>
          <p className={styles.muted}>Hover a day for its numbers.</p>
          <DailyChart daily={daily} />
        </section>
      </div>

      <section className={styles.extra}>
        <h2>By scenario</h2>
        <p className={styles.muted}>
          Time is active play time (see Play time); “finished” leaves out the games still running.
          Avg day is the survival day finished games reached.
        </p>
        {r.scenarios.length === 0 ? (
          <p className={styles.muted}>No games yet.</p>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.grid}>
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th>Games</th>
                  <th>Now</th>
                  <th>Avg time (finished)</th>
                  <th>Avg time (all)</th>
                  <th>Avg day</th>
                  <th>Rescued</th>
                  <th>Died</th>
                  <th>Reached end</th>
                  <th>Abandoned</th>
                  <th>Left mid-game</th>
                </tr>
              </thead>
              <tbody>
                {r.scenarios.map((s) => (
                  <tr key={s.scenarioId}>
                    <td>{scenarioName(s.scenarioId)}</td>
                    <td>{s.games}</td>
                    <td>{s.playingNow}</td>
                    <td>{minutes(s.avgPlayedMinutes)}</td>
                    <td>{minutes(s.avgPlayedMinutesAll)}</td>
                    <td>{s.avgDays ?? '–'}</td>
                    <td>{s.rescued}</td>
                    <td>{s.deceased}</td>
                    <td>{s.survived}</td>
                    <td>{s.abandoned}</td>
                    <td>{s.unfinished}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {r.players && <Players players={r.players} onChanged={refresh} />}

      {r.recentGames && (
        <LatestGames games={r.recentGames} scenarioName={scenarioName} itemName={itemName} />
      )}

      <p className={styles.muted}>
        Updated {new Date(r.generatedAt).toLocaleString()}. Players can turn the statistics off on
        their account page; visits from automated browsers are not counted.
      </p>
    </>
  );
}
