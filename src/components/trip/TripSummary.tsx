import type { ReactNode } from 'react';
import { logTimestamp } from '@/engine';
import type { SimulationContent, TripReport } from '@/types/simulation.types';
import { OBJECTIVES } from './tripText';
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
  const from = logTimestamp(report.departedTick, content).time;
  const to = logTimestamp(report.departedTick + report.hours, content).time;
  return (
    <dl className={styles.summary}>
      <Row label="Objective">
        {report.reason === 'voluntary'
          ? OBJECTIVES[report.objective].label
          : `${OBJECTIVES[report.objective].label} (forced: ${report.reason === 'both' ? 'food and water' : report.reason} ran out)`}
      </Row>
      <Row label="Time outside">
        {report.hours} h · {from} – {to}
      </Row>
      <Row label="Found">
        <List items={report.found.map((f) => f.label)} empty="Nothing" />
      </Row>
      <Row label="Injuries">
        <List items={report.incidents} empty="None along the way" />
      </Row>
      <Row label="Condition">
        Health {report.health} · Energy {report.energy} · Fatigue {report.fatigue}
      </Row>
      {report.discoveries.length > 0 && (
        <Row label="Discoveries">
          <List items={report.discoveries} empty="" />
        </Row>
      )}
    </dl>
  );
}
