import { useCallback, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { scenarioList } from '@/data/content';
import shelterLit from '@/assets/shelter/lit.webp';
import { ROUTES } from '@/app/routes/paths';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/icons/Icon';
import { SURVIVOR_FULL } from '@/components/illustrations/survivorAvatars';
import { t as translate } from '@/i18n/i18n';
import { useT } from '@/i18n/useT';
import type { Gender } from '@/types/simulation.types';
import { DisasterCards } from './DisasterCards';
import { UnlockDialog } from '@/components/billing/UnlockDialog';
import { useBilling } from '@/app/player/playerContext';
import styles from './NewGamePage.module.css';

const GENDERS: Gender[] = ['male', 'female'];

const survivorLabel = (g: Gender) => translate(g === 'male' ? 'newGame.man' : 'newGame.woman');

/**
 * New game, steps 1 and 2: the disaster, then the survivor (step 3 is the shelter, on the
 * prepare page). The step lives in the address (`?scenario=…&step=survivor`), so the browser's
 * back button walks back through them.
 */
export function NewGamePage() {
  const [params] = useSearchParams();
  const { locked } = useBilling();
  const scenario = scenarioList.find((s) => s.id === params.get('scenario') && s.available);
  if (scenario && params.get('step') === 'survivor' && !locked(scenario.id)) {
    const g = params.get('survivor');
    return (
      <SurvivorStep
        key={scenario.id}
        scenarioId={scenario.id}
        scenarioName={scenario.name}
        initial={g === 'male' || g === 'female' ? g : null}
      />
    );
  }
  return <DisasterStep initial={scenario?.id ?? null} />;
}

function DisasterStep({ initial }: { initial: string | null }) {
  const navigate = useNavigate();
  const t = useT();
  const [selected, setSelected] = useState<string | null>(initial);
  const { locked } = useBilling();
  const [asking, setAsking] = useState(false);
  const next = useCallback(
    () => void navigate(`${ROUTES.newGame}?scenario=${selected ?? ''}&step=survivor`),
    [navigate, selected],
  );
  const selectedName = scenarioList.find((s) => s.id === selected)?.name ?? '';

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={() => void navigate(ROUTES.home)}
          aria-label={t('common.back')}
        >
          <Icon name="back" size={22} />
        </button>
        <div>
          <p className={styles.kicker}>{t('newGame.step1')}</p>
          <h1 className={styles.title}>{t('newGame.chooseDisaster')}</h1>
        </div>
      </header>

      <DisasterCards selected={selected} onSelect={setSelected} />

      <footer className={styles.footer}>
        <Button
          disabled={!selected}
          onClick={() => {
            if (selected && locked(selected)) setAsking(true);
            else next();
          }}
        >
          {t('common.continue')}
        </Button>
      </footer>
      {asking && (
        <UnlockDialog
          scenarioName={selectedName}
          onClose={() => setAsking(false)}
          onUnlocked={next}
        />
      )}
    </div>
  );
}

function SurvivorStep({
  scenarioId,
  scenarioName,
  initial,
}: {
  scenarioId: string;
  scenarioName: string;
  initial: Gender | null;
}) {
  const navigate = useNavigate();
  const t = useT();
  const [survivor, setSurvivor] = useState<Gender | null>(initial);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={() => void navigate(`${ROUTES.newGame}?scenario=${scenarioId}`)}
          aria-label={t('common.back')}
        >
          <Icon name="back" size={22} />
        </button>
        <div>
          <p className={styles.kicker}>{t('newGame.step2', { scenario: scenarioName })}</p>
          <h1 className={styles.title}>{t('newGame.chooseSurvivor')}</h1>
        </div>
      </header>

      <div
        className={styles.survivorCards}
        role="radiogroup"
        aria-label={t('newGame.yourSurvivor')}
      >
        {GENDERS.map((g) => {
          const active = survivor === g;
          return (
            <button
              key={g}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={survivorLabel(g)}
              className={`${styles.card} ${styles.survivorCard}`}
              data-active={active}
              onClick={() => setSurvivor(g)}
            >
              <span className={`${styles.art} ${styles.figureArt}`}>
                <img src={shelterLit} alt="" className={styles.backdrop} />
                <img src={SURVIVOR_FULL[g]} alt="" className={styles.figure} />
              </span>
              <span className={styles.body}>
                <span className={styles.nameRow}>
                  <span className={styles.check} aria-hidden="true">
                    {active && <Icon name="check" size={16} />}
                  </span>
                  <span className={styles.name}>{survivorLabel(g)}</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <footer className={styles.footer}>
        <Button
          disabled={!survivor}
          onClick={() =>
            void navigate(`${ROUTES.prepare}?scenario=${scenarioId}&survivor=${survivor ?? ''}`)
          }
        >
          {t('common.continue')}
        </Button>
      </footer>
    </div>
  );
}
