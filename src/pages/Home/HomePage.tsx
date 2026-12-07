import { APP_CONFIG } from '@/app/config';
import { Button } from '@/components/common/Button';
import { Panel } from '@/components/common/Panel';
import styles from './HomePage.module.css';

export function HomePage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{APP_CONFIG.title}</h1>
        <p className={styles.subtitle}>{APP_CONFIG.subtitle}</p>
      </header>

      <Panel
        label="Shelter view"
        className={styles.stage}
        aria-label="Game environment placeholder"
      >
        <div className={styles.stageInner}>
          <span className={styles.stageStatus}>Environment offline</span>
          <span className={styles.stageHint}>The shelter view will appear here.</span>
        </div>
      </Panel>

      <div className={styles.actions}>
        <Button disabled aria-describedby="new-game-note">
          New Game
        </Button>
        <span id="new-game-note" className={styles.note}>
          Coming soon
        </span>
      </div>
    </div>
  );
}
