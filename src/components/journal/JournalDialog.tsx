import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '@/app/game/gameContext';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/icons/Icon';
import { journalDateLabel, journalEntries, REFLECTION_MAX } from '@/engine';
import {
  JOURNAL_MOODS,
  type JournalCondition,
  type JournalEntry,
  type JournalMood,
} from '@/types/journal.types';
import type { SimulationState } from '@/types/simulation.types';
import styles from './JournalDialog.module.css';

const MOOD_LABEL: Record<JournalMood, string> = {
  hopeful: 'Hopeful',
  concerned: 'Concerned',
  tired: 'Tired',
  determined: 'Determined',
  fearful: 'Fearful',
  calm: 'Calm',
};

const CONDITION_LABEL: Record<JournalCondition, string> = {
  steady: 'Steady',
  strained: 'Strained',
  weak: 'Weak',
  critical: 'Critical',
};

/** Eyes and mouth of a small face for each mood (24×24, drawn in currentColor). */
const FACES: Record<JournalMood | JournalCondition, string> = {
  hopeful: 'M8 14.5c1 1.6 2.4 2.4 4 2.4s3-.8 4-2.4',
  calm: 'M8.5 15c1 .8 2.2 1.2 3.5 1.2s2.5-.4 3.5-1.2',
  determined: 'M8.5 15.5h7M7.5 8.5l2.5 1M16.5 8.5l-2.5 1',
  tired: 'M9 16h6M7.5 10.5h3M13.5 10.5h3',
  concerned: 'M8.5 16.5c1-1.2 2.2-1.8 3.5-1.8s2.5.6 3.5 1.8M8 8.5l2-.8M16 8.5l-2-.8',
  fearful: 'M10 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M8 8l2 1M16 8l-2 1',
  steady: 'M8.5 15c1 .8 2.2 1.2 3.5 1.2s2.5-.4 3.5-1.2',
  strained: 'M9 15.5h6',
  weak: 'M8.5 16.5c1-1 2.2-1.5 3.5-1.5s2.5.5 3.5 1.5',
  critical: 'M8.5 17c1-1.4 2.2-2 3.5-2s2.5.6 3.5 2M8 9l2.5 1M16 9l-2.5 1',
};

function Face({ of }: { of: JournalMood | JournalCondition }) {
  const closedEyes = of === 'tired';
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className={styles.face}>
      <circle cx="12" cy="12" r="9.5" />
      {!closedEyes && (
        <>
          <circle cx="9" cy="10.5" r="1" className={styles.eye} />
          <circle cx="15" cy="10.5" r="1" className={styles.eye} />
        </>
      )}
      <path d={FACES[of]} />
    </svg>
  );
}

const range = (e: JournalEntry) =>
  e.fromDay === e.toDay ? `Day ${String(e.toDay)}` : `Days ${String(e.fromDay)}–${String(e.toDay)}`;

/**
 * The journal of the game being played: time stands still while it is open (the store holds
 * playback), and the player can add their mood and reflection to any page.
 */
export function JournalDialog({
  game,
  entryId,
}: {
  game: SimulationState;
  entryId: string | null;
}) {
  const store = useGameStore();
  return (
    <JournalBook
      game={game}
      entryId={entryId}
      closeTitle="Close (time resumes)"
      onClose={() => store.closeJournal()}
      onSave={(id, mood, note) => store.saveJournalEntry(id, mood, note)}
    />
  );
}

/**
 * The personal journal: pages written every third day, newest first, each with the player's
 * optional mood and reflection. Without `onSave` it is read-only (a finished game's chronicle).
 */
export function JournalBook({
  game,
  entryId,
  onClose,
  onSave,
  closeTitle = 'Close',
  subtitle = 'My thoughts. My story. My survival.',
}: {
  game: SimulationState;
  entryId: string | null;
  onClose: () => void;
  onSave?: ((entryId: string, mood: JournalMood | null, reflection: string) => void) | undefined;
  closeTitle?: string;
  subtitle?: string;
}) {
  const entries = journalEntries(game);
  const newestFirst = [...entries].reverse();
  const [selected, setSelected] = useState(entryId ?? newestFirst[0]?.id ?? null);
  const entry = entries.find((e) => e.id === selected) ?? newestFirst[0] ?? null;
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const nextPageDay = (game.journal?.dueDay ?? 2) + 1;

  return (
    <div className={styles.backdrop}>
      <div className={styles.card} role="dialog" aria-modal="true" aria-label="Personal journal">
        <header className={styles.header}>
          <span className={styles.bookIcon}>
            <Icon name="book" size={30} />
          </span>
          <div className={styles.heading}>
            <h2>Personal journal</h2>
            <p>{subtitle}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className={styles.close}
            aria-label="Close the journal"
            title={closeTitle}
            onClick={onClose}
          >
            <Icon name="close" size={22} />
          </button>
        </header>

        {entry ? (
          <div className={styles.body}>
            <nav className={styles.list} aria-label="Journal pages">
              <ol>
                {newestFirst.map((e) => (
                  <li key={e.id}>
                    <button
                      type="button"
                      aria-current={e.id === entry.id ? 'page' : undefined}
                      onClick={() => setSelected(e.id)}
                    >
                      <span className={styles.when}>
                        {range(e)} · {journalDateLabel(e)}
                      </span>
                      <span className={styles.preview}>
                        {e.ending ? `The end · ${e.title}` : e.title}
                      </span>
                      {(e.mood ?? e.reflection) && (
                        <span className={styles.annotated} title="You added your thoughts">
                          ✎
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ol>
              <p className={styles.next}>
                {game.status === 'running'
                  ? `Next page: as you go to sleep on day ${String(nextPageDay)}.`
                  : 'The journal is complete.'}
              </p>
            </nav>
            <JournalPage key={entry.id} entry={entry} onSave={onSave} />
          </div>
        ) : (
          <div className={styles.empty}>
            <p>The journal is still blank.</p>
            <p>
              Every third day, as you lie down to sleep, you write about the days behind you. The
              first page comes on day {nextPageDay}.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function JournalPage({
  entry,
  onSave,
}: {
  entry: JournalEntry;
  onSave: ((entryId: string, mood: JournalMood | null, reflection: string) => void) | undefined;
}) {
  const [mood, setMood] = useState<JournalMood | null>(entry.mood);
  const [note, setNote] = useState(entry.reflection);
  const changed = mood !== entry.mood || note.trim() !== entry.reflection;
  const [saved, setSaved] = useState(false);

  const save = () => {
    onSave?.(entry.id, mood, note);
    setSaved(true);
  };

  return (
    <article className={styles.page}>
      <header className={styles.pageHead}>
        <h3>
          Day {entry.toDay} – {journalDateLabel(entry)}
        </h3>
        <p className={styles.condition} data-condition={entry.condition}>
          <span>Condition:</span>
          <Face of={entry.condition} />
          <strong>{CONDITION_LABEL[entry.condition]}</strong>
        </p>
      </header>
      <p className={styles.pageTitle}>
        {range(entry)} · {entry.title}
      </p>
      <div className={styles.narrative}>
        {entry.paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>

      {entry.moments.length > 0 && (
        <details className={styles.moments}>
          <summary>What happened ({entry.moments.length})</summary>
          <ul>
            {entry.moments.map((m, i) => (
              <li key={i} data-severity={m.severity}>
                <span>Day {Math.floor(m.tick / 24) + 1}</span> {m.title}
              </li>
            ))}
          </ul>
        </details>
      )}

      {!onSave ? (
        (entry.mood ?? entry.reflection) && (
          <section className={styles.thoughts} aria-label="My thoughts">
            <h4>My thoughts…</h4>
            {entry.mood && (
              <p className={styles.chosenMood}>
                <Face of={entry.mood} />
                {MOOD_LABEL[entry.mood]}
              </p>
            )}
            {entry.reflection && <p className={styles.reflection}>{entry.reflection}</p>}
          </section>
        )
      ) : (
        <section className={styles.thoughts} aria-label="My thoughts">
          <h4>My thoughts today…</h4>
          <div className={styles.moods} role="radiogroup" aria-label="Mood">
            {JOURNAL_MOODS.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mood === m}
                onClick={() => {
                  setMood(mood === m ? null : m);
                  setSaved(false);
                }}
              >
                <Face of={m} />
                {MOOD_LABEL[m]}
              </button>
            ))}
          </div>
          <div className={styles.write}>
            <textarea
              value={note}
              maxLength={REFLECTION_MAX}
              rows={2}
              placeholder="Add a personal note… (optional)"
              aria-label="Personal note"
              onChange={(e) => {
                setNote(e.target.value);
                setSaved(false);
              }}
            />
            <Button onClick={save} disabled={!changed}>
              <Icon name="pencil" size={16} />
              {saved && !changed ? 'Saved' : 'Save entry'}
            </Button>
          </div>
          {entry.editedAt && (
            <p className={styles.edited}>
              Last written{' '}
              {new Date(entry.editedAt).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
          )}
        </section>
      )}
    </article>
  );
}
