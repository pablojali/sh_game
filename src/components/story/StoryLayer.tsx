import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameStore } from '@/app/game/gameContext';
import type { GameSnapshot } from '@/app/game/GameStore';
import { Button } from '@/components/common/Button';
import { t } from '@/i18n/i18n';
import { JournalDialog } from '@/components/journal/JournalDialog';
import { introByScenario } from '@/data/content';
import { sceneryMedia, visual } from '@/components/illustrations/media';
import { lockdownDays } from '@/engine';
import type { EventLogEntry } from '@/types/event.types';
import type { SimulationContent, SimulationState } from '@/types/simulation.types';
import { storyFor } from './eventStory';
import { EventToasts } from './EventToasts';
import { IntroSequence } from './IntroSequence';
import { OpeningVideo } from './OpeningVideo';
import { StoryDialog } from './StoryDialog';
import { TripScreen } from './TripScreen';
import { TripSummary } from '@/components/trip/TripSummary';

/** A video's address, or null if the name is not a video of the library. */
const videoFor = (name: string | undefined) => {
  const shown = visual(name);
  return shown?.video ? shown.url : null;
};

const lastSeq = (game: SimulationState) => game.events.at(-1)?.seq ?? 0;

/** How long the survivor takes to climb the ladder and walk off before the trip popups open. */
const DEPARTURE_MS = 3000;

/**
 * Story popups over the game: the opening of a new game (a video, then the narrated slides), then radio messages and trips
 * outside as they happen. Playback pauses while a popup is open and resumes when the last closes.
 * The journal opens after any popups of the same hour.
 */
export function StoryLayer({
  game,
  content,
  introPending,
  journal,
}: {
  game: SimulationState;
  content: SimulationContent;
  introPending: boolean;
  journal: GameSnapshot['journal'];
}) {
  const store = useGameStore();
  const seen = useRef({ seed: game.seed, seq: lastSeq(game) });
  const [queue, setQueue] = useState<EventLogEntry[]>([]);
  // The scenario's opening video (if its Visuals have one) plays before the narrated intro.
  const opening = videoFor(sceneryMedia(content, 'opening'));
  const [openingDone, setOpeningDone] = useState(false);
  const endOpening = useCallback(() => setOpeningDone(true), []);
  // A trip that starts while watching: the game holds while the survivor climbs out, then the
  // popups open. (Already outside when the page opened: they open right away.)
  const trip = game.expedition?.departedTick ?? null;
  const [walkedOut, setWalkedOut] = useState(trip);
  const walking = trip !== null && walkedOut !== trip;
  useEffect(() => {
    if (!walking) return;
    store.holdForStory();
    const id = setTimeout(() => setWalkedOut(trip), DEPARTURE_MS);
    return () => clearTimeout(id);
  }, [walking, trip, store]);

  useEffect(() => {
    if (seen.current.seed !== game.seed) {
      seen.current = { seed: game.seed, seq: lastSeq(game) };
      return;
    }
    const fresh = game.events.filter(
      (e) => e.seq > seen.current.seq && storyFor(e, content) !== null,
    );
    seen.current.seq = lastSeq(game);
    if (fresh.length === 0) return;
    store.holdForStory();
    setQueue((q) => [...q, ...fresh]);
  }, [game, content, store]);

  if (introPending && opening && !openingDone)
    return <OpeningVideo src={opening} onDone={endOpening} />;

  if (introPending) {
    const slides = introByScenario[content.scenario.id] ?? [];
    return (
      <IntroSequence
        slides={slides}
        values={{ days: content.scenario.durationDays, lockdown: lockdownDays(content) }}
        onDone={() => store.finishIntro()}
      />
    );
  }

  if (walking) return <EventToasts game={game} content={content} />;

  const current = queue[0];
  const story = current ? storyFor(current, content) : null;
  const dismiss = () => {
    const rest = queue.slice(1);
    setQueue(rest);
    if (rest.length === 0) store.releaseStory();
  };
  const more = queue.length - 1;
  const { action, ...dialogProps } = story ?? { text: '' };
  // Back from a trip (or not): the summary of what happened out there.
  const report = game.trips.last;
  const summary =
    current && report && current.eventId === `expedition-${report.outcome}` ? report : null;

  return (
    <>
      <EventToasts game={game} content={content} />
      {!story && game.expedition && game.status === 'running' && (
        <TripScreen key={game.expedition.departedTick} game={game} content={content} />
      )}
      {!story && journal && <JournalDialog game={game} entryId={journal.entryId} />}
      {story && (
        <StoryDialog
          {...dialogProps}
          footer={more > 0 ? t('story.more', { count: more }) : undefined}
          actions={
            <Button data-autofocus onClick={dismiss}>
              {action ?? (story.speaker ? t('story.overAndOut') : t('common.continue'))}
            </Button>
          }
        >
          {summary && <TripSummary report={summary} content={content} />}
        </StoryDialog>
      )}
    </>
  );
}
