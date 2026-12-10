import { useState } from 'react';
import { useNavigate } from 'react-router';
import { scenarioList } from '@/data/content';
import { ROUTES } from '@/app/routes/paths';
import { formatCredits } from '@/app/format';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/icons/Icon';
import { DISASTER_IMAGES } from '@/components/illustrations/disasterImages';
import { SURVIVOR_AVATARS, SURVIVOR_LABEL } from '@/components/illustrations/survivorAvatars';
import type { Gender } from '@/types/simulation.types';
import styles from './NewGamePage.module.css';

export function NewGamePage() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState<string | null>(null);
  const [survivor, setSurvivor] = useState<Gender | null>(null);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={() => void navigate(ROUTES.home)}
          aria-label="Back"
        >
          <Icon name="back" size={22} />
        </button>
        <div>
          <p className={styles.kicker}>New game · Step 1 of 2</p>
          <h1 className={styles.title}>Choose the disaster</h1>
        </div>
      </header>

      <div className={styles.cards} role="radiogroup" aria-label="Disaster">
        {scenarioList.map((s) => {
          const active = selected === s.id;
          return (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-disabled={!s.available}
              disabled={!s.available}
              className={styles.card}
              data-active={active}
              onClick={() => setSelected(active ? null : s.id)}
            >
              <span className={styles.art}>
                <img src={DISASTER_IMAGES[s.id]} alt="" loading="lazy" />
              </span>
              <span className={styles.body}>
                <span className={styles.nameRow}>
                  <span className={styles.check} aria-hidden="true">
                    {s.available ? (
                      active && <Icon name="check" size={16} />
                    ) : (
                      <Icon name="lock" size={14} />
                    )}
                  </span>
                  <span className={styles.name}>{s.name}</span>
                </span>
                <span className={styles.tagline}>{s.tagline}</span>
                <span className={styles.stats}>
                  <span className={styles.days}>{s.durationDays} days</span>
                  <span
                    className={styles.pips}
                    role="img"
                    aria-label={`Difficulty ${s.difficulty} of 5`}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <span key={n} className={styles.pip} data-on={n <= s.difficulty} />
                    ))}
                  </span>
                  <span className={styles.budget}>{formatCredits(s.budget)}</span>
                </span>
                {!s.available && <span className={styles.soon}>Coming soon</span>}
              </span>
            </button>
          );
        })}
      </div>

      <footer className={styles.footer}>
        <div className={styles.survivors} role="radiogroup" aria-label="Your survivor">
          <span className={styles.survivorLabel}>Your survivor</span>
          {(['male', 'female'] as const).map((g) => (
            <button
              key={g}
              type="button"
              role="radio"
              aria-checked={survivor === g}
              className={styles.survivor}
              onClick={() => setSurvivor(g)}
            >
              <span className={styles.avatar}>
                {SURVIVOR_AVATARS[g] ? (
                  <img src={SURVIVOR_AVATARS[g]} alt="" />
                ) : (
                  <Silhouette gender={g} />
                )}
              </span>
              {SURVIVOR_LABEL[g]}
            </button>
          ))}
        </div>
        <Button
          disabled={!selected || !survivor}
          onClick={() =>
            void navigate(`${ROUTES.prepare}?scenario=${selected ?? ''}&survivor=${survivor ?? ''}`)
          }
        >
          Continue
        </Button>
      </footer>
    </div>
  );
}

/** Placeholder portrait until the survivor pictures are in. */
function Silhouette({ gender }: { gender: Gender }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="17" r="9" fill="currentColor" />
      {gender === 'female' && (
        <path d="M14 20c0-10 4-14 10-14s10 4 10 14l-3 6H17z" fill="currentColor" />
      )}
      <path d="M8 46c0-10 7-16 16-16s16 6 16 16z" fill="currentColor" />
    </svg>
  );
}
