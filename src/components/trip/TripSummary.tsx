import type { ReactNode } from 'react';
import { logTimestamp } from '@/engine';
import type { SimulationContent, TripReport } from '@/types/simulation.types';
import { useT } from '@/i18n/useT';
import { objectiveText, sectorText, shortageText } from './tripText';
import styles from './Trip.module.css';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function List({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) return <span className={styles.none}>{empty}</span>;
  return (
    <ul>
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

/**
 * What a trip came to: shown with the popup when the survivor is back (or is not). The same
 * details go into the log, and from there into the journal.
 */
export function TripSummary({
  report,
  content,
}: {
  report: TripReport;
  content: SimulationContent;
}) {
  const t = useT();
  const from = logTimestamp(report.departedTick, content).time;
  const to = logTimestamp(report.departedTick + report.hours, content).time;
  return (
    <dl className={styles.summary}>
      <Row label={t('trip.objective')}>
        {report.reason === 'voluntary'
          ? objectiveText(report.objective).label
          : t('trip.forced', {
              objective: objectiveText(report.objective).label,
              what: shortageText(report.reason),
            })}
      </Row>
      {report.sector && <Row label={t('trip.sector')}>{sectorText(report.sector).name}</Row>}
      <Row label={t('trip.timeOutside')}>
        {t('trip.timeRange', { hours: report.hours, from, to })}
      </Row>
      <Row label={t('trip.found')}>
        <List items={report.found.map((f) => f.label)} empty={t('trip.nothing')} />
      </Row>
      <Row label={t('trip.injuries')}>
        <List items={report.incidents} empty={t('trip.noneAlong')} />
      </Row>
      <Row label={t('trip.condition')}>
        {t('trip.conditionLine', {
          health: report.health,
          energy: report.energy,
          fatigue: report.fatigue,
        })}
      </Row>
      {report.discoveries.length > 0 && (
        <Row label={t('trip.discoveries')}>
          <List items={report.discoveries} empty="" />
        </Row>
      )}
    </dl>
  );
}
