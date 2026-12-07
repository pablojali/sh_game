import { useEffect, useRef } from 'react';
import { logTimestamp } from '@/engine';
import type { EventLogEntry } from '@/types/event.types';
import type { SimulationContent } from '@/types/simulation.types';
import { Panel } from '@/components/common/Panel';
import styles from './EventLog.module.css';

export function EventLog({
  events,
  content,
}: {
  events: EventLogEntry[];
  content: SimulationContent;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const last = events.at(-1)?.seq;

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [last]);

  return (
    <Panel label="Event log" className={styles.panel}>
      <ol ref={listRef} className={styles.list} aria-live="polite">
        {events.map((entry) => {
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
