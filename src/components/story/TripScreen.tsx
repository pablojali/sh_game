import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '@/app/game/gameContext';
import { Button } from '@/components/common/Button';
import { AdBanner } from '@/components/ads/AdBanner';
import { ADS, rewardedSource } from '@/components/ads/ads';
import { useOnline } from '@/app/player/playerContext';
import { RewardedVideo } from '@/components/ads/RewardedVideo';
import { AdMobRewarded } from '@/components/ads/AdMobRewarded';
import { admobRewardedAvailable, useAdMobBanner } from '@/components/ads/useAdMob';
import { Icon } from '@/components/icons/Icon';
import type { SimulationContent, SimulationState } from '@/types/simulation.types';
import { logTimestamp } from '@/engine';
import { objectiveText, shortageText } from '@/components/trip/tripText';
import { t as translate } from '@/i18n/i18n';
import { sceneryMedia, visual } from '@/components/illustrations/media';
import { Scene } from './Scene';
import styles from './TripScreen.module.css';

/**
 * While the survivor is outside: the game holds for a few seconds on a "searching the ruins"
 * screen with a banner, and offers an optional video whose reward is a relief crate on the way
 * back (tools, batteries, radios, lanterns or rations). Then the trip plays out and its outcome
 * comes up as usual.
 */
export function TripScreen({
  game,
  content,
}: {
  game: SimulationState;
  content: SimulationContent;
}) {
  const store = useGameStore();
  // Ads only online and only real ones: offline or unconfigured, the trip simply plays out.
  const online = useOnline();
  // In the Android app the video and the banner come from AdMob, with the house ones as fallback.
  const admobVideo = admobRewardedAvailable();
  const videoOffered = online && (admobVideo || rewardedSource(ADS) !== null);
  const admobBanner = useAdMobBanner(online);
  const [elapsed, setElapsed] = useState(0);
  const [video, setVideo] = useState(false);
  const released = useRef(false);
  const trip = game.expedition;
  // The scenario's own picture of this moment (Visuals: "outside"), else the drawn scene.
  // A woman survivor gets the "-female" version of the picture when the library has one.
  const media = sceneryMedia(content, 'outside');
  const shown =
    (media && game.character?.gender === 'female' ? visual(`${media}-female`) : null) ??
    visual(media);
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
  const t = ADS.tripScreen;
  const line = t.lines[Math.min(t.lines.length - 1, Math.floor(progress * t.lines.length))] ?? '';
  const reason =
    trip?.reason === 'voluntary'
      ? objectiveText(trip.objective ?? 'supplies').label
      : translate('trip.ranOut', { what: shortageText(trip?.reason ?? 'both') });
  const back = trip
    ? ` · ${translate('trip.backAt', { time: logTimestamp(trip.returnTick, content).time })}`
    : '';

  return (
    <div
      className={styles.backdrop}
      data-native-banner={admobBanner === 'shown' ? 'yes' : undefined}
    >
      <section
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-label={translate('trip.searching')}
      >
        <div className={styles.scene} data-photo={shown ? 'yes' : undefined}>
          {shown ? (
            // Shown whole (the survivor head to boots), over a blurred copy filling the strip.
            shown.video ? (
              <video className={styles.photo} src={shown.url} autoPlay muted loop playsInline />
            ) : (
              <>
                <img className={styles.photoBack} src={shown.url} alt="" />
                <img className={styles.photo} src={shown.url} alt="" />
              </>
            )
          ) : (
            <Scene id="outside" />
          )}
        </div>
        <div className={styles.body}>
          <p className={styles.kicker}>
            {translate('trip.outsideKicker', { reason })}
            {back}
          </p>
          <h2 className={styles.title}>{waiting ? t.title : t.returningTitle}</h2>
          <p key={line} className={styles.line} aria-live="polite">
            {waiting ? line : t.returningText}
          </p>
          <div className={styles.track} aria-hidden="true">
            <div style={{ width: `${String(progress * 100)}%` }} />
          </div>

          {(claimed || videoOffered) && (
            <div className={styles.reward}>
              {claimed ? (
                <p className={styles.claimed}>
                  <Icon name="check" size={16} /> {t.claimedText}
                </p>
              ) : (
                <>
                  <Button onClick={() => setVideo(true)} disabled={!trip}>
                    {t.videoButton}
                  </Button>
                  <p className={styles.rewardText}>{t.rewardText}</p>
                </>
              )}
            </div>
          )}

          {online && (admobBanner === 'off' || admobBanner === 'failed') && (
            <AdBanner seed={game.seed + (trip?.departedTick ?? 0)} />
          )}
        </div>
      </section>
      {video && admobVideo && (
        <AdMobRewarded
          onReward={() => {
            store.claimTripBonus();
            setVideo(false);
          }}
          onClose={() => setVideo(false)}
        />
      )}
      {video && !admobVideo && (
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
