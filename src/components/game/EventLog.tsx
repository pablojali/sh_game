import { useEffect, useRef } from 'react';
import { logTimestamp } from '@/engine';
import type { EventLogEntry } from '@/types/event.types';
import type { SimulationContent } from '@/types/simulation.types';
import { Panel } from '@/components/common/Panel';
import { useT } from '@/i18n/useT';
import styles from './EventLog.module.css';

export function EventLog({
  events,
  content,
}: {
  events: EventLogEntry[];
  content: SimulationContent;
}) {
  const t = useT();
  const listRef = useRef<HTMLOListElement>(null);
  // Radio traffic has its own panel and popups; the log keeps what happened in the shelter.
  const entries = events.filter((e) => e.category !== 'radio');
  const last = entries.at(-1)?.seq;

  // Follow the newest entry unless the player scrolled up to read older ones; also when the panel
  // changes size (layout settling, window resize).
  const stick = useRef(true);
  useEffect(() => {
    const list = listRef.current;
    if (list && stick.current) list.scrollTop = list.scrollHeight;
  }, [last]);
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (stick.current) list.scrollTop = list.scrollHeight;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  return (
    <Panel label={t('game.eventLog')} className={styles.panel}>
      <ol
        ref={listRef}
        className={styles.list}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 8;
        }}
      >
        {entries.map((entry) => {
          const ts = logTimestamp(entry.tick, content);
          return (
            <li key={entry.seq} className={styles.entry} data-severity={entry.severity}>
              <span className={styles.time}>
                {ts.date}
                <br />
                {ts.time}
              </span>
              <span className={styles.body}>
                <strong>{entry.title}</strong>
                <span>{entry.message}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
