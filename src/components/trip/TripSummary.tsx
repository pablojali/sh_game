import type { ReactNode } from 'react';
import { logTimestamp } from '@/engine';
import type { SimulationContent, TripReport } from '@/types/simulation.types';
import { Meter } from './TripPlanner';
import { OBJECTIVES, kcal, kg, liters } from './tripText';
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

const supplyLine = (p: { waterL: number; foodKcal: number }) =>
  [p.waterL > 0 ? `${liters(p.waterL)} water` : '', p.foodKcal > 0 ? kcal(p.foodKcal) : '']
    .filter(Boolean)
    .join(' · ') || 'Nothing';

/** What a trip came to: shown with the popup when the survivor is back (or is not). */
export function TripSummary({
  report,
  content,
}: {
  report: TripReport;
  content: SimulationContent;
}) {
  const from = logTimestamp(report.departedTick, content).time;
  const to = logTimestamp(report.departedTick + report.hours, content).time;
  const home = report.outcome !== 'killed' && report.outcome !== 'rescued';
  const returned = supplyLine(report.returned);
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
        <List items={report.found.map((f) => `${f.label} · ${kg(f.kg)}`)} empty="Nothing" />
      </Row>
      <Row label="Consumed">{supplyLine(report.consumed)}</Row>
      <Row label="Injuries">
        <List items={report.incidents} empty="None along the way" />
      </Row>
      <Row label="Condition">
        Health {report.health} · Energy {report.energy} · Fatigue {report.fatigue}
      </Row>
      {home && (
        <Row label="Backpack">
          <Meter value={report.packKg} max={report.capacityKg} />
          <span className={returned === 'Nothing' ? styles.none : undefined}>
            {report.found.length > 0 ? 'What you found, and ' : ''}
            supplies left over: {returned === 'Nothing' ? 'none' : returned}
          </span>
        </Row>
      )}
      {report.discoveries.length > 0 && (
        <Row label="Discoveries">
          <List items={report.discoveries} empty="" />
        </Row>
      )}
    </dl>
  );
}
