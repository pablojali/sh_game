import { useCallback, useEffect, useRef, useState } from 'react';
import { logTimestamp } from '@/engine';
import { Icon } from '@/components/icons/Icon';
import { t } from '@/i18n/i18n';
import type { EventLogEntry } from '@/types/event.types';
import type { SimulationContent, SimulationState } from '@/types/simulation.types';
import { storyFor } from './eventStory';
import styles from './EventToasts.module.css';

/** How long a toast stays up, in milliseconds. */
const LIFETIME = 6000;
/** Toasts shown at once; older ones give way to newer. */
const MAX_VISIBLE = 4;

const lastSeq = (game: SimulationState) => game.events.at(-1)?.seq ?? 0;

/**
 * Small popups for log entries that don't get a story popup: shelter events with an exclamation
 * mark, radio chatter with a radio. They never pause the game and close on their own.
 */
export function EventToasts({
  game,
  content,
}: {
  game: SimulationState;
  content: SimulationContent;
}) {
  const seen = useRef({ seed: game.seed, seq: lastSeq(game) });
  const [toasts, setToasts] = useState<EventLogEntry[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const close = useCallback((seq: number) => {
    clearTimeout(timers.current.get(seq));
    timers.current.delete(seq);
    setToasts((list) => list.filter((t) => t.seq !== seq));
  }, []);

  useEffect(() => {
    if (seen.current.seed !== game.seed) {
      seen.current = { seed: game.seed, seq: lastSeq(game) };
      setToasts([]);
      return;
    }
    const fresh = game.events.filter(
      (e) => e.seq > seen.current.seq && storyFor(e, content) === null,
    );
    seen.current.seq = lastSeq(game);
    if (fresh.length === 0) return;
    for (const e of fresh) {
      timers.current.set(
        e.seq,
        setTimeout(() => close(e.seq), LIFETIME),
      );
    }
    setToasts((list) => [...list, ...fresh].slice(-MAX_VISIBLE));
  }, [game, content, close]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const t of pending.values()) clearTimeout(t);
    };
  }, []);

  // The end screen speaks for itself.
  if (game.status !== 'running') return null;

  return (
    <ol className={styles.stack} aria-live="polite">
      {toasts.map((entry) => {
        const radio = entry.category === 'radio';
        const ts = logTimestamp(entry.tick, content);
        const title = radio
          ? entry.title.replace(/^Radio:?\s*/, '') || t('story.radio')
          : entry.title;
        return (
          <li
            key={entry.seq}
            className={styles.toast}
            data-kind={radio ? 'radio' : 'event'}
            data-severity={entry.severity}
          >
            <span className={styles.icon}>
              <Icon name={radio ? 'radio' : 'alert'} size={18} />
            </span>
            <span className={styles.body}>
              <span className={styles.head}>
                <strong>{title}</strong>
                <span className={styles.time}>
                  {ts.date} · {ts.time}
                </span>
              </span>
              <span className={styles.message}>{entry.message}</span>
            </span>
            <button
              type="button"
              className={styles.close}
              aria-label={t('story.dismiss')}
              onClick={() => close(entry.seq)}
            >
              ×
            </button>
          </li>
        );
      })}
    </ol>
  );
}
