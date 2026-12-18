import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/common/Button';
import { pct, SERIES_COLORS } from './analytics';
import { Tile } from './Analysis';
import { DayBars } from './DailyChart';
import {
  fetchMarketing,
  signupsCsv,
  signupStatus,
  type MarketingLoad,
  type SignupStatus,
} from './marketing';
import { PromoVideos } from './PromoVideos';
import promo from './PromoVideos.module.css';
import styles from './StudioPage.module.css';

const REFRESH_MS = 60_000;
const SHOWN = 200;

const SERIES = [
  { key: 'pageViews', label: 'Visits', color: SERIES_COLORS[0] },
  { key: 'clicks', label: 'Wishlist clicks', color: SERIES_COLORS[1] },
  { key: 'confirmed', label: 'Confirmed', color: SERIES_COLORS[2] },
] as const;

const STATUS_LABEL: Record<SignupStatus, string> = {
  confirmed: 'Confirmed',
  pending: 'Not confirmed',
  unsubscribed: 'Unsubscribed',
};

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : '–');

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One row per name with a bar for its share of `total`. */
function BarTable({
  rows,
  total,
}: {
  rows: { name: string; value: number; note?: string }[];
  total: number;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <table className={styles.table}>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name}>
            <td>{r.name}</td>
            <td>{r.value}</td>
            <td>
              <span
                className={styles.bar}
                title={`${r.name}: ${String(r.value)}`}
                style={{ width: `${String((r.value / max) * 100)}%` }}
              />
            </td>
            <td>{r.note ?? pct(r.value, total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Studio → Marketing: the site's visits and wishlist, and the promo videos. */
export function Marketing() {
  const [tab, setTab] = useState<'site' | 'promo'>('site');
  return (
    <>
      <div className={`${styles.scopes} ${promo.tabs}`} role="tablist" aria-label="Marketing">
        {(
          [
            ['site', 'Visits & wishlist'],
            ['promo', 'Promo videos'],
          ] as const
        ).map(([id, name]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
          >
            {name}
          </button>
        ))}
      </div>
      {tab === 'site' ? <MarketingSite /> : <PromoVideos />}
    </>
  );
}

/** The marketing site's visits and the wishlist. Read-only. */
function MarketingSite() {
  const [load, setLoad] = useState<MarketingLoad>({ kind: 'loading' });
  const [status, setStatus] = useState<SignupStatus | 'all'>('all');
  const refresh = useCallback(() => {
    void fetchMarketing().then(setLoad);
  }, []);
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const head = (
    <header className={styles.head}>
      <div>
        <p className={styles.kicker}>Analysis · marketing site</p>
        <h1>Visits &amp; wishlist</h1>
        <p className={styles.help}>
          The marketing site: its visits, where they come from, and the wishlist (people who left
          their email to hear when the game is out). Staging visits (pages.dev) are left out.
          Refreshes every minute.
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
          <h2>{load.setup ? 'Not set up yet' : 'Could not load the marketing data'}</h2>
          <p className={styles.muted}>{load.text}</p>
          {load.setup && (
            <p className={styles.muted}>
              It uses the same Supabase secret key as Analysis (<code>SUPABASE_SECRET_KEY</code> and{' '}
              <code>SUPABASE_URL</code> on the studio site).
            </p>
          )}
        </div>
      </>
    );

  const r = load.report;
  const t = r.totals;
  const list = r.signups.filter((s) => status === 'all' || signupStatus(s) === status);
  const funnel = [
    { name: 'Visits', value: t.pageViews },
    { name: 'Wishlist clicks', value: t.clicks },
    { name: 'Forms sent', value: t.submits },
    { name: 'Confirmed', value: t.confirmed },
  ].map((x) => ({ ...x, note: pct(x.value, t.pageViews) }));

  return (
    <>
      {head}
      <section className={styles.tiles} aria-label="Totals">
        <Tile label="Visits" value={t.pageViews} note={`${String(t.pageViews7d)} in 7 days`} />
        <Tile
          label="Wishlist clicks"
          value={t.clicks}
          note={`${pct(t.clicks, t.pageViews)} of visits`}
        />
        <Tile label="Signups" value={t.signups} note={`${String(t.signups7d)} in 7 days`} />
        <Tile
          label="On the wishlist"
          value={t.confirmed}
          note={`confirmed · ${String(t.pending)} waiting · ${String(t.unsubscribed)} left`}
        />
        <Tile
          label="Visit → wishlist"
          value={pct(t.confirmed, t.pageViews)}
          note="confirmed ÷ visits"
        />
      </section>

      <div className={styles.cols}>
        <section className={styles.extra}>
          <h2>Last 30 days</h2>
          <p className={styles.muted}>Hover a day for its numbers. Days are UTC days.</p>
          <DayBars
            rows={r.daily}
            series={SERIES}
            label="Visits, wishlist clicks and confirmations per day, last 30 days"
            tip={(d) => [
              <>{d.pageViews} visits</>,
              <>
                {d.clicks} wishlist clicks · {d.submits} forms sent
              </>,
              <>
                {d.confirmed} confirmed · {d.total} on the list
              </>,
            ]}
          />
        </section>
        <section className={styles.extra}>
          <h2>Funnel</h2>
          <p className={styles.muted}>
            From a visit to a confirmed email, all time. The last column is the share of visits.
          </p>
          <BarTable rows={funnel} total={t.pageViews} />
        </section>
      </div>

      <div className={styles.cols}>
        <section className={styles.extra}>
          <h2>Where they come from</h2>
          <p className={styles.muted}>
            The link&apos;s <code>utm_source</code>, else the site they came from, else “direct”.
            Signups are counted by where they signed up from.
          </p>
          {r.sources.length === 0 ? (
            <p className={styles.muted}>No visits yet.</p>
          ) : (
            <div className={styles.scroll}>
              <table className={styles.grid}>
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Visits</th>
                    <th>Clicks</th>
                    <th>Signups</th>
                    <th>Confirmed</th>
                    <th>Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {r.sources.map((s) => (
                    <tr key={s.name}>
                      <td>{s.name}</td>
                      <td>{s.views}</td>
                      <td>{s.clicks}</td>
                      <td>{s.signups}</td>
                      <td>{s.confirmed}</td>
                      <td title="confirmed ÷ visits">{pct(s.confirmed, s.views)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className={styles.extra}>
          <h2>Campaigns</h2>
          <p className={styles.muted}>
            Links with <code>utm_campaign</code>, e.g.{' '}
            <code>?utm_source=reddit&amp;utm_campaign=launch</code>.
          </p>
          {r.campaigns.length === 0 ? (
            <p className={styles.muted}>No campaign links used yet.</p>
          ) : (
            <div className={styles.scroll}>
              <table className={styles.grid}>
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Source</th>
                    <th>Visits</th>
                    <th>Clicks</th>
                    <th>Forms</th>
                  </tr>
                </thead>
                <tbody>
                  {r.campaigns.map((c) => (
                    <tr key={c.name}>
                      <td>{c.name}</td>
                      <td>
                        {c.source}
                        {c.medium ? ` / ${c.medium}` : ''}
                      </td>
                      <td>{c.views}</td>
                      <td>{c.clicks}</td>
                      <td>{c.submits}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <div className={styles.cols}>
        <section className={styles.extra}>
          <h2>Pages</h2>
          <p className={styles.muted}>Visits per page; the last column is wishlist clicks.</p>
          {r.pages.length === 0 ? (
            <p className={styles.muted}>No visits yet.</p>
          ) : (
            <BarTable
              rows={r.pages.map((p) => ({
                name: p.name,
                value: p.views,
                note: `${String(p.clicks)} clicks`,
              }))}
              total={t.pageViews}
            />
          )}
        </section>
        <section className={styles.extra}>
          <h2>Wishlist by language</h2>
          <p className={styles.muted}>Signups per site language; the last column is confirmed.</p>
          {r.languages.length === 0 ? (
            <p className={styles.muted}>No signups yet.</p>
          ) : (
            <BarTable
              rows={r.languages.map((l) => ({
                name: l.name.toUpperCase(),
                value: l.signups,
                note: `${String(l.confirmed)} confirmed`,
              }))}
              total={t.signups}
            />
          )}
        </section>
      </div>

      <section className={styles.extra}>
        <h2>Wishlist</h2>
        <p className={styles.muted}>
          Everyone who signed up, newest first. These are real people&apos;s emails: only write to
          the confirmed ones, and only about the game.
        </p>
        <div className={styles.wishlistBar}>
          <select
            aria-label="Show"
            value={status}
            onChange={(e) => setStatus(e.target.value as SignupStatus | 'all')}
          >
            <option value="all">All ({r.signups.length})</option>
            <option value="confirmed">Confirmed ({t.confirmed})</option>
            <option value="pending">Not confirmed ({t.pending})</option>
            <option value="unsubscribed">Unsubscribed ({t.unsubscribed})</option>
          </select>
          <Button
            variant="ghost"
            disabled={list.length === 0}
            onClick={() =>
              download(
                `wishlist-${status}-${new Date().toISOString().slice(0, 10)}.csv`,
                signupsCsv(r.signups, status),
              )
            }
          >
            Download CSV
          </Button>
        </div>
        {list.length === 0 ? (
          <p className={styles.muted}>No signups yet.</p>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.grid}>
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Status</th>
                  <th>Lang</th>
                  <th>Source</th>
                  <th>Signed up</th>
                  <th>Confirmed</th>
                </tr>
              </thead>
              <tbody>
                {list.slice(0, SHOWN).map((s) => (
                  <tr key={`${s.email}-${s.createdAt}`}>
                    <td>{s.email}</td>
                    <td>{STATUS_LABEL[signupStatus(s)]}</td>
                    <td>{(s.lang ?? '–').toUpperCase()}</td>
                    <td>{s.source}</td>
                    <td>{day(s.createdAt)}</td>
                    <td>{day(s.confirmedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.length > SHOWN && (
          <p className={styles.muted}>
            Showing the newest {SHOWN} of {list.length}; the CSV has them all.
          </p>
        )}
      </section>

      <p className={styles.muted}>Updated {new Date(r.generatedAt).toLocaleString()}.</p>
    </>
  );
}
