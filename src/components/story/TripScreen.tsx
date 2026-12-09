import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '@/app/game/gameContext';
import { Button } from '@/components/common/Button';
import { AdBanner } from '@/components/ads/AdBanner';
import { ADS } from '@/components/ads/ads';
import { RewardedVideo } from '@/components/ads/RewardedVideo';
import { Icon } from '@/components/icons/Icon';
import type { SimulationState } from '@/types/simulation.types';
import { Scene } from './Scene';
import styles from './TripScreen.module.css';

const LINES = [
  'Climbing out through the hatch…',
  'Checking the pharmacy on the corner…',
  'Crossing a street split open by the quake…',
  'Digging through a flattened kiosk…',
  'Listening for aftershocks before going in…',
  'Marking the way back with chalk…',
];

/**
 * While the survivor is outside: the game holds for a few seconds on a "searching the ruins"
 * screen with a banner, and offers an optional video whose reward is a relief crate on the way
 * back (tools, batteries, radios, lanterns or rations). Then the trip plays out and its outcome
 * comes up as usual.
 */
export function TripScreen({ game }: { game: SimulationState }) {
  const store = useGameStore();
  const [elapsed, setElapsed] = useState(0);
  const [video, setVideo] = useState(false);
  const released = useRef(false);
  const trip = game.expedition;
  const claimed = Boolean(trip?.bonus);
  const waiting = elapsed < ADS.waitMs;

  // Hold the game while the screen is up; let the trip run once the wait is over.
  useEffect(() => {
    store.holdForStory();
    return () => {
      if (!released.current) store.releaseStory();
    };
  }, [store]);
  useEffect(() => {
    if (!waiting || video) return;
    const id = setInterval(() => setElapsed((t) => t + 100), 100);
    return () => clearInterval(id);
  }, [waiting, video]);
  useEffect(() => {
    if (waiting || video || released.current) return;
    released.current = true;
    store.resumeTrip();
  }, [waiting, video, store]);

  const progress = Math.min(1, elapsed / ADS.waitMs);
  const line = LINES[Math.min(LINES.length - 1, Math.floor(progress * LINES.length))] ?? '';
  const reason =
    trip?.reason === 'voluntary'
      ? 'You chose to search the ruins.'
      : `You ran out of ${trip?.reason === 'both' ? 'food and water' : (trip?.reason ?? 'supplies')}.`;

  return (
    <div className={styles.backdrop}>
      <section
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-label="Searching the ruins"
      >
        <div className={styles.scene}>
          <Scene id="outside" />
        </div>
        <div className={styles.body}>
          <p className={styles.kicker}>Outside · {reason}</p>
          <h2 className={styles.title}>
            {waiting ? 'Searching the ruins' : 'Heading back to the shelter'}
          </h2>
          <p key={line} className={styles.line} aria-live="polite">
            {waiting ? line : 'The trip plays out: what you found comes up when you are back.'}
          </p>
          <div className={styles.track} aria-hidden="true">
            <div style={{ width: `${String(progress * 100)}%` }} />
          </div>

          <div className={styles.reward}>
            {claimed ? (
              <p className={styles.claimed}>
                <Icon name="check" size={16} /> A relief crate is marked on your way back.
              </p>
            ) : (
              <>
                <Button onClick={() => setVideo(true)} disabled={!trip}>
                  ▶ Watch a video: relief crate
                </Button>
                <p className={styles.rewardText}>
                  One sure find on the way back, on top of your pack: a lantern, a crank radio,
                  batteries, tools, a solar panel or rations, whatever helps you most.
                </p>
              </>
            )}
          </div>

          <AdBanner seed={game.seed + (trip?.departedTick ?? 0)} />
        </div>
      </section>
      {video && (
        <RewardedVideo
          onReward={() => {
            store.claimTripBonus();
            setVideo(false);
          }}
          onClose={() => setVideo(false)}
        />
      )}
    </div>
  );
}
