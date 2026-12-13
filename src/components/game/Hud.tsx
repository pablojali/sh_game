import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  crankBlocker,
  lanternCharge,
  levelHigherBetter,
  maintenanceSuggestions,
  resourceView,
  salvageOf,
  type Level,
  type PlaybackSpeed,
} from '@/engine';
import type {
  DailyDecisions,
  MaintenanceTarget,
  SimulationContent,
  SimulationState,
} from '@/types/simulation.types';
import { useGameStore } from '@/app/game/gameContext';
import { formatDays, formatEnergy, formatKcal, formatLiters, formatPercent } from '@/app/format';
import { Icon, type IconName } from '@/components/icons/Icon';
import { useT } from '@/i18n/useT';
import type { Gauge } from './hudGauges';
import styles from './Hud.module.css';

type Translate = ReturnType<typeof useT>;

const tri = (x: number) => `M${String(x)} 3 L${String(x + 7)} 8 L${String(x)} 13 Z`;

/** Pause (two bars) or play (a triangle). */
export function SpeedIcon({ speed }: { speed: PlaybackSpeed }) {
  const paths = speed === 'paused' ? ['M4 3h3v10H4z', 'M9 3h3v10H9z'] : [tri(5)];
  return (
    <svg viewBox="-2 0 20 16" width="18" height="14" aria-hidden="true" fill="currentColor">
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/* ------------------------------------------------------------ gauges */

const R = 15.5;
const CIRC = 2 * Math.PI * R;

/** A small icon in a ring that fills, coloured by how well it is going. */
function GaugeIcon({ gauge }: { gauge: Gauge }) {
  const fill = Math.max(0, Math.min(100, gauge.fill)) / 100;
  return (
    <span
      className={styles.gauge}
      data-level={gauge.level}
      title={`${gauge.label} ${gauge.display}`}
    >
      <svg className={styles.ring} viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r={R} className={styles.ringTrack} />
        <circle
          cx="18"
          cy="18"
          r={R}
          className={styles.ringFill}
          strokeDasharray={`${(CIRC * fill).toFixed(1)} ${CIRC.toFixed(1)}`}
          transform="rotate(-90 18 18)"
        />
      </svg>
      <Icon name={gauge.icon} size={18} />
    </span>
  );
}

/** A row of gauges that opens the full panel. */
export function GaugeGroup({
  label,
  gauges,
  open,
  onOpen,
}: {
  label: string;
  gauges: Gauge[];
  open: boolean;
  onOpen: () => void;
}) {
  const worst = gauges.some((g) => g.level === 'critical')
    ? 'critical'
    : gauges.some((g) => g.level === 'poor')
      ? 'poor'
      : undefined;
  return (
    <button
      type="button"
      className={`${styles.glass} ${styles.gauges}`}
      data-alert={worst}
      aria-expanded={open}
      aria-label={`${label}: ${gauges.map((g) => `${g.label} ${g.display}`).join(', ')}`}
      onClick={onOpen}
    >
      {gauges.map((g) => (
        <GaugeIcon key={g.icon} gauge={g} />
      ))}
    </button>
  );
}

/* --------------------------------------------------------- resources */

interface Tile {
  icon: IconName;
  label: string;
  value: string;
  sub: string;
  fill: number;
  level: Level;
  hint?: string;
}

function resourceTiles(game: SimulationState, content: SimulationContent, t: Translate): Tile[] {
  const r = resourceView(game, content);
  const daysLeft = content.scenario.durationDays - game.tick / 24;
  const coverage = (days: number) => Math.min(100, (days / Math.max(1, daysLeft)) * 100);
  return [
    {
      icon: 'food',
      label: t('resources.food'),
      value: formatKcal(r.foodKcal),
      sub: formatDays(r.foodDays),
      fill: coverage(r.foodDays),
      level: levelHigherBetter(coverage(r.foodDays), 90, 60, 25),
      hint: t('resources.foodHint'),
    },
    {
      icon: 'water',
      label: t('resources.water'),
      value: formatLiters(r.potableWaterL),
      sub: formatDays(r.waterDays),
      fill: coverage(r.waterDays),
      level: levelHigherBetter(coverage(r.waterDays), 90, 60, 25),
      hint: t('resources.waterHint'),
    },
    {
      icon: 'battery',
      label: t('resources.battery'),
      value: formatPercent(r.batteryPercent),
      sub: formatEnergy(r.batteryWh),
      fill: r.batteryPercent,
      level: levelHigherBetter(r.batteryPercent, 50, 25, 8),
    },
    {
      icon: 'fuel',
      label: t('resources.fuel'),
      value: formatLiters(r.fuelL),
      sub: t('resources.generator'),
      fill: Math.min(100, r.fuelL),
      level: r.fuelL > 10 ? 'good' : r.fuelL > 0 ? 'poor' : 'fair',
    },
    {
      icon: 'medical',
      label: t('resources.medical'),
      value: String(r.medicalUnits),
      sub: t('resources.units'),
      fill: Math.min(100, r.medicalUnits * 10),
      level: r.medicalUnits > 2 ? 'good' : r.medicalUnits > 0 ? 'fair' : 'poor',
    },
  ];
}

/** Supplies, always in view. */
export function ResourceChips({
  game,
  content,
}: {
  game: SimulationState;
  content: SimulationContent;
}) {
  const t = useT();
  return (
    <ul className={styles.chips} aria-label={t('resources.label')}>
      {resourceTiles(game, content, t).map((tile) => (
        <li
          key={tile.icon}
          className={`${styles.glass} ${styles.chip}`}
          data-level={tile.level}
          title={`${tile.label}: ${tile.value} · ${tile.sub}${tile.hint ? `\n${tile.hint}` : ''}`}
        >
          <Icon name={tile.icon} size={16} className={styles.chipIcon} />
          <span className={styles.chipText}>
            <small>{tile.label}</small>
            <strong>{tile.value}</strong> <span className={styles.chipSub}>· {tile.sub}</span>
            <span className={styles.bar}>
              <i style={{ width: `${Math.max(0, Math.min(100, tile.fill))}%` }} />
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------ orders */

/** One order as a compact drop-down, its list opening upwards over the picture. */
function Order<T extends string | number>({
  icon,
  label,
  value,
  options,
  onChange,
  disabled,
  hint,
}: {
  icon: IconName;
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled: boolean;
  hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const index = options.findIndex((o) => o.value === value);
  const current = options[index]?.label ?? String(value);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const show = () => {
    setActive(Math.max(0, index));
    setOpen(true);
  };
  const pick = (i: number) => {
    const picked = options[i];
    if (picked) onChange(picked.value);
    setOpen(false);
    button.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    if (!open) {
      if (['ArrowUp', 'ArrowDown', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(active);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div className={styles.orderWrap} ref={root}>
      <button
        ref={button}
        type="button"
        className={`${styles.glass} ${styles.order}`}
        title={hint ?? label}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label}: ${current}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
      >
        <Icon name={icon} size={16} className={styles.orderIcon} />
        <span className={styles.orderText}>
          <small>{label}</small>
          <span className={styles.orderValue}>{current}</span>
        </span>
        <svg className={styles.chevron} viewBox="0 0 10 6" aria-hidden="true">
          <path d="M1 1l4 4 4-4" />
        </svg>
      </button>
      {open && (
        <ul id={listId} role="listbox" aria-label={label} className={styles.menu}>
          <li className={styles.menuHead} aria-hidden="true">
            <Icon name={icon} size={13} /> {label}
          </li>
          {options.map((o, i) => (
            <li
              key={String(o.value)}
              role="option"
              aria-selected={i === index}
              data-active={i === active ? 'yes' : undefined}
              onPointerEnter={() => setActive(i)}
              onClick={() => pick(i)}
            >
              <span>{o.label}</span>
              {i === index && <Icon name="check" size={14} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The day's orders, always in view. */
export function OrderBar({ game, content }: { game: SimulationState; content: SimulationContent }) {
  const store = useGameStore();
  const t = useT();
  const d = game.decisions;
  const opts = content.config.decisionOptions;
  const disabled = game.status !== 'running';
  const set = (patch: Partial<DailyDecisions>) => store.updateDecisions(patch);
  const suggestion = maintenanceSuggestions(game, content)[0];
  const targets: { value: MaintenanceTarget; label: string }[] = [
    { value: 'none', label: t('orders.noMaintenance') },
    { value: 'structure', label: t('orders.shoreUp') },
    ...content.catalog
      .filter((def) => def.maintainable && game.shelter.equipment[def.id].installed)
      .map((def) => ({ value: def.id as MaintenanceTarget, label: def.name })),
  ];
  const suggested =
    suggestion && suggestion.target !== d.maintenanceTarget
      ? `${suggestion.reason} → ${targets.find((o) => o.value === suggestion.target)?.label ?? suggestion.target}`
      : undefined;
  const lantern = salvageOf(game.shelter).lantern;
  const cannotCrank = crankBlocker(game, content);
  return (
    <div className={styles.orders} role="group" aria-label={t('orders.title')}>
      <Order
        icon="food"
        label={t('orders.foodRation')}
        value={d.foodRation}
        options={opts.foodRation}
        onChange={(foodRation) => set({ foodRation })}
        disabled={disabled}
      />
      <Order
        icon="water"
        label={t('orders.waterPerDay')}
        value={d.waterRationL}
        options={opts.waterRationL}
        onChange={(waterRationL) => set({ waterRationL })}
        disabled={disabled}
      />
      <Order
        icon="activity"
        label={t('orders.activity')}
        value={d.activity}
        options={opts.activity}
        onChange={(activity) => set({ activity })}
        disabled={disabled}
      />
      <Order
        icon="heating"
        label={t('orders.heating')}
        value={d.heating}
        options={opts.heating}
        onChange={(heating) => set({ heating })}
        disabled={disabled}
      />
      {game.shelter.equipment.ventilation.installed && (
        <Order
          icon="fan"
          label={t('orders.ventilation')}
          value={d.ventilation}
          options={opts.ventilation}
          onChange={(ventilation) => set({ ventilation })}
          disabled={disabled}
        />
      )}
      {lantern && (
        <span className={styles.lantern}>
          <Order
            icon="power"
            label={t('orders.lantern', { hours: Math.ceil(lanternCharge(game.shelter, content)) })}
            value={d.lantern === false ? 'off' : 'on'}
            options={[
              { value: 'on', label: t('orders.lit') },
              { value: 'off', label: t('orders.out') },
            ]}
            onChange={(v) => set({ lantern: v === 'on' })}
            disabled={disabled}
          />
          <button
            type="button"
            className={`${styles.glass} ${styles.crank}`}
            disabled={disabled || cannotCrank !== null}
            title={
              cannotCrank ??
              t('orders.crankHint', { hours: content.config.shelter.lantern.chargeHours })
            }
            onClick={() => store.crankLantern()}
          >
            {t('orders.crank')}
          </button>
        </span>
      )}
      <span className={styles.maintenance} data-suggest={suggested ? 'yes' : undefined}>
        <Order
          icon="wrench"
          label={t('orders.maintenance')}
          value={d.maintenanceTarget}
          options={targets}
          onChange={(maintenanceTarget) => set({ maintenanceTarget })}
          disabled={disabled}
          hint={suggested ?? t('orders.maintenanceHint')}
        />
      </span>
    </div>
  );
}
