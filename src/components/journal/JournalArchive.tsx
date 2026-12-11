import { useEffect, useMemo, useState } from 'react';
import { usePlayer } from '@/app/player/playerContext';
import type { SessionRecord } from '@/app/persistence/types';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/icons/Icon';
import { journalEntries } from '@/engine';
import type { SimulationState } from '@/types/simulation.types';
import { JournalBook } from './JournalDialog';
import styles from './JournalArchive.module.css';
import { t } from '@/i18n/i18n';
import { isFinished, outcomeLabel, SCENARIO_NAMES, sessionGame } from './archive';

/** A finished game's journal, read-only, over the current page. */
export function ArchivedJournal({
  record,
  game,
  onClose,
}: {
  record: SessionRecord;
  game: SimulationState;
  onClose: () => void;
}) {
  const scenario = SCENARIO_NAMES[record.summary.scenarioId] ?? record.summary.scenarioId;
  return (
    <JournalBook
      game={game}
      entryId={null}
      onClose={onClose}
      subtitle={t('journal.archiveSubtitle', {
        scenario,
        outcome: outcomeLabel(record.summary.status),
        day: record.summary.day,
      })}
    />
  );
}

/** "Read journal" for one saved game; nothing if its journal has no pages. */
export function ReadJournalButton({ record }: { record: SessionRecord }) {
  const game = useMemo(() => sessionGame(record), [record]);
  const [open, setOpen] = useState(false);
  if (!game || journalEntries(game).length === 0) return null;
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        <Icon name="book" size={16} /> {t('journal.button')}
      </Button>
      {open && <ArchivedJournal record={record} game={game} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * Journals of finished games (survived, rescued, died or abandoned), newest first, to read again.
 * Hidden when there are none.
 */
export function PastJournals({ limit = 5 }: { limit?: number }) {
  const { repo } = usePlayer();
  const [books, setBooks] = useState<{ record: SessionRecord; game: SimulationState }[]>([]);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const load = async () => {
      const sessions = await repo.listSessions();
      const list = sessions
        .filter(isFinished)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((record) => ({ record, game: sessionGame(record) }))
        .filter(
          (b): b is { record: SessionRecord; game: SimulationState } =>
            b.game !== null && journalEntries(b.game).length > 0,
        );
      if (live) setBooks(list);
    };
    void load();
    const off = repo.onChange(() => void load());
    return () => {
      live = false;
      off();
    };
  }, [repo]);

  if (books.length === 0) return null;
  const shown = books.slice(0, limit);
  const current = books.find((b) => b.record.sessionId === open);
  return (
    <section className={styles.archive} aria-label={t('journal.pastJournals')}>
      <h2>
        <Icon name="book" size={16} /> {t('journal.pastJournals')}
      </h2>
      <ul>
        {shown.map(({ record, game }) => {
          const pages = journalEntries(game);
          const last = pages.at(-1);
          return (
            <li key={record.sessionId}>
              <button type="button" onClick={() => setOpen(record.sessionId)}>
                <span className={styles.name}>
                  {SCENARIO_NAMES[record.summary.scenarioId] ?? record.summary.scenarioId}
                </span>
                <span className={styles.meta} data-status={record.summary.status}>
                  {t(pages.length === 1 ? 'journal.archiveMeta' : 'journal.archiveMetaMany', {
                    outcome: outcomeLabel(record.summary.status),
                    day: record.summary.day,
                    count: pages.length,
                  })}
                </span>
                {last && <span className={styles.last}>“{last.title}”</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {current && (
        <ArchivedJournal
          record={current.record}
          game={current.game}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}
