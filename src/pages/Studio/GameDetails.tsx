import { Fragment, useState } from 'react';
import { minutes, pct, type GameDetails, type GameRow, type Profiles } from './analytics';
import styles from './StudioPage.module.css';

const GENDER: Record<string, string> = { female: 'Woman', male: 'Man' };
const OBJECTIVE: Record<string, string> = { supplies: 'Supplies', signals: 'Rescue signals' };
const STATUS: Record<string, string> = {
  rescued: 'Rescued',
  deceased: 'Died',
  survived: 'Reached end',
  abandoned: 'Abandoned',
};

const money = (n: number | null | undefined) =>
  n === null || n === undefined ? '–' : `$${n.toLocaleString('en-US')}`;

function Bars({ rows, whole }: { rows: [string, number][]; whole: number }) {
  const max = Math.max(1, ...rows.map(([, n]) => n));
  return (
    <table className={styles.table}>
      <tbody>
        {rows.map(([label, n]) => (
          <tr key={label}>
            <td>{label}</td>
            <td>{n}</td>
            <td>
              <span
                className={styles.bar}
                title={`${label}: ${String(n)}`}
                style={{ width: `${String((n / max) * 100)}%` }}
              />
            </td>
            <td>{pct(n, whole)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const sumOf = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

/** The survivor chosen and the equipment bought before the disaster. */
export function Choices({ p, itemName }: { p: Profiles; itemName: (id: string) => string }) {
  const genders = Object.entries(p.genders).map(
    ([g, n]) => [GENDER[g] ?? g, n] as [string, number],
  );
  return (
    <section className={styles.extra}>
      <h2>Players&rsquo; choices</h2>
      <p className={styles.muted}>
        {p.games} games that report it. Average spent {money(p.avgSpent)} of {money(p.avgBudget)}.
      </p>
      <h3 className={styles.subhead}>Survivor</h3>
      <Bars rows={genders} whole={p.games} />
      <h3 className={styles.subhead}>Equipment bought (share of games)</h3>
      {p.equipment.length === 0 ? (
        <p className={styles.muted}>Nothing yet.</p>
      ) : (
        <Bars rows={p.equipment.map((e) => [itemName(e.id), e.games])} whole={p.games} />
      )}
    </section>
  );
}

/** Trips outside: how many, which objective and length the players pick, and what kills. */
export function Trips({ p }: { p: Profiles }) {
  const objectives = Object.entries(p.objectives).map(
    ([o, n]) => [OBJECTIVE[o] ?? o, n] as [string, number],
  );
  const hours = Object.entries(p.hours)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([h, n]) => [`${h} h`, n] as [string, number]);
  const forced =
    p.avgTrips === null || p.avgVoluntaryTrips === null
      ? null
      : Math.max(0, Math.round((p.avgTrips - p.avgVoluntaryTrips) * 10) / 10);
  return (
    <section className={styles.extra}>
      <h2>Trips outside</h2>
      <div className={styles.tiles}>
        <div className={styles.tile}>
          <span className={styles.tileLabel}>Trips per game</span>
          <strong className={styles.tileValue}>{p.avgTrips ?? '–'}</strong>
          <span className={styles.tileNote}>average</span>
        </div>
        <div className={styles.tile}>
          <span className={styles.tileLabel}>Chosen</span>
          <strong className={styles.tileValue}>{p.avgVoluntaryTrips ?? '–'}</strong>
          <span className={styles.tileNote}>
            {forced === null ? 'per game' : `per game · ${String(forced)} forced`}
          </span>
        </div>
      </div>
      <h3 className={styles.subhead}>Objective of chosen trips</h3>
      {objectives.length === 0 ? (
        <p className={styles.muted}>No trips yet.</p>
      ) : (
        <Bars rows={objectives} whole={sumOf(p.objectives)} />
      )}
      <h3 className={styles.subhead}>Length of chosen trips</h3>
      {hours.length === 0 ? (
        <p className={styles.muted}>No trips yet.</p>
      ) : (
        <Bars rows={hours} whole={sumOf(p.hours)} />
      )}
      <h3 className={styles.subhead}>Causes of death</h3>
      {p.causes.length === 0 ? (
        <p className={styles.muted}>No deaths yet.</p>
      ) : (
        <Bars
          rows={p.causes.map((c) => [c.cause, c.games])}
          whole={p.causes.reduce((a, c) => a + c.games, 0)}
        />
      )}
    </section>
  );
}

function statusText(g: GameRow): string {
  if (g.status === 'running') return g.live ? 'Playing now' : 'Left';
  return STATUS[g.status] ?? g.status;
}

const counts = (r: Record<string, number> | undefined, names: Record<string, string> = {}) =>
  Object.entries(r ?? {})
    .map(([k, n]) => `${names[k] ?? k} ×${String(n)}`)
    .join(', ') || '–';

function Expanded({ d, itemName }: { d: GameDetails; itemName: (id: string) => string }) {
  return (
    <dl className={styles.gameInfo}>
      <dt>Equipment</dt>
      <dd>{(d.purchased ?? []).map(itemName).join(', ') || 'Nothing'}</dd>
      <dt>Spent</dt>
      <dd>
        {money(d.spent)} of {money(d.budget)}
      </dd>
      <dt>Trip objectives</dt>
      <dd>{counts(d.objectives, OBJECTIVE)}</dd>
      <dt>Trip lengths</dt>
      <dd>
        {counts(Object.fromEntries(Object.entries(d.hours ?? {}).map(([h, n]) => [`${h} h`, n])))}
      </dd>
      <dt>Signals left</dt>
      <dd>{d.signals ?? '–'}</dd>
      <dt>Medical uses</dt>
      <dd>{d.medicalUses ?? '–'}</dd>
      <dt>Health</dt>
      <dd>{d.health ?? '–'}</dd>
      {d.cause && (
        <>
          <dt>Cause of death</dt>
          <dd>{d.cause}</dd>
        </>
      )}
    </dl>
  );
}

/** The latest games one by one, by the random id each device gave its game. */
export function LatestGames({
  games,
  scenarioName,
  itemName,
}: {
  games: GameRow[];
  scenarioName: (id: string) => string;
  itemName: (id: string) => string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className={styles.extra}>
      <h2>Latest games</h2>
      <p className={styles.muted}>
        The last {games.length} games, newest first, by their code (the random id the device gave
        the game) and who played it: the account&apos;s email when signed in, or anonymous. Click a
        game for its details. Games from older versions of the game have no details.
      </p>
      {games.length === 0 ? (
        <p className={styles.muted}>No games yet.</p>
      ) : (
        <div className={styles.scroll}>
          <table className={styles.grid}>
            <thead>
              <tr>
                <th>Code</th>
                <th>Player</th>
                <th>Started</th>
                <th>Scenario</th>
                <th>Survivor</th>
                <th>Status</th>
                <th>Day</th>
                <th>Played</th>
                <th>Trips</th>
                <th>Equipment</th>
                <th>Cause of death</th>
              </tr>
            </thead>
            <tbody>
              {games.map((g) => {
                const d = g.details;
                const isOpen = open === g.id;
                return (
                  <Fragment key={g.id}>
                    <tr
                      className={styles.gameRow}
                      aria-expanded={d ? isOpen : undefined}
                      onClick={() => d && setOpen(isOpen ? null : g.id)}
                    >
                      <td title={g.id}>
                        <code>{g.id.slice(0, 8)}</code>
                      </td>
                      <td>
                        {g.player ? g.player : <span className={styles.anonymous}>anonymous</span>}
                      </td>
                      <td>{new Date(g.startedAt).toLocaleString()}</td>
                      <td>{scenarioName(g.scenarioId)}</td>
                      <td>{d?.gender ? (GENDER[d.gender] ?? d.gender) : '–'}</td>
                      <td>{statusText(g)}</td>
                      <td>{g.day}</td>
                      <td>{minutes(g.playedSeconds / 60)}</td>
                      <td>
                        {d?.trips === undefined
                          ? '–'
                          : `${String(d.trips)} (${String(d.voluntaryTrips ?? 0)} chosen)`}
                      </td>
                      <td>
                        {d?.purchased
                          ? `${String(d.purchased.length)} ${d.purchased.length === 1 ? 'item' : 'items'}`
                          : '–'}
                      </td>
                      <td>{d?.cause ?? '–'}</td>
                    </tr>
                    {isOpen && d && (
                      <tr>
                        <td colSpan={11}>
                          <Expanded d={d} itemName={itemName} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
