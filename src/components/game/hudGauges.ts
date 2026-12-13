import {
  bodyTemperatureLevel,
  levelHigherBetter,
  levelLowerBetter,
  temperatureLevel,
  type Level,
} from '@/engine';
import type { SimulationState } from '@/types/simulation.types';
import { formatPercent, formatTemperature } from '@/app/format';
import type { IconName } from '@/components/icons/Icon';
import type { useT } from '@/i18n/useT';

type Translate = ReturnType<typeof useT>;

/** One reading shown as a ring gauge over the picture. */
export interface Gauge {
  icon: IconName;
  label: string;
  display: string;
  fill: number;
  level: Level;
}

/* Same thresholds as the survivor and shelter panels. */

export function survivorGauges(game: SimulationState, t: Translate): Gauge[] {
  const h = game.human;
  return [
    {
      icon: 'health',
      label: t('survivor.health'),
      display: formatPercent(h.health),
      fill: h.health,
      level: levelHigherBetter(h.health, 70, 45, 25),
    },
    {
      icon: 'water',
      label: t('survivor.hydration'),
      display: formatPercent(h.hydration),
      fill: h.hydration,
      level: levelHigherBetter(h.hydration, 60, 40, 25),
    },
    {
      icon: 'hunger',
      label: t('survivor.hunger'),
      display: formatPercent(h.hunger),
      fill: h.hunger,
      level: levelLowerBetter(h.hunger, 45, 70, 90),
    },
    {
      icon: 'energy',
      label: t('survivor.energy'),
      display: formatPercent(h.energy),
      fill: h.energy,
      level: levelHigherBetter(h.energy, 50, 25, 10),
    },
    {
      icon: 'fatigue',
      label: t('survivor.fatigue'),
      display: formatPercent(h.fatigue),
      fill: h.fatigue,
      level: levelLowerBetter(h.fatigue, 50, 70, 88),
    },
    {
      icon: 'thermometer',
      label: t('survivor.bodyTemp'),
      display: formatTemperature(h.bodyTemperature),
      fill: ((h.bodyTemperature - 33) / 8) * 100,
      level: bodyTemperatureLevel(h.bodyTemperature),
    },
  ];
}

function humidityLevel(h: number): Level {
  return h >= 30 && h <= 65 ? 'good' : h <= 75 ? 'fair' : h <= 85 ? 'poor' : 'critical';
}

export function shelterGauges(game: SimulationState, t: Translate): Gauge[] {
  const sh = game.shelter;
  return [
    {
      icon: 'structure',
      label: t('shelter.structure'),
      display: formatPercent(sh.structural),
      fill: sh.structural,
      level: levelHigherBetter(sh.structural, 75, 55, 35),
    },
    {
      icon: 'air',
      label: t('shelter.airQuality'),
      display: formatPercent(sh.airQuality),
      fill: sh.airQuality,
      level: levelHigherBetter(sh.airQuality, 65, 45, 30),
    },
    {
      icon: 'humidity',
      label: t('shelter.humidity'),
      display: formatPercent(sh.humidity),
      fill: sh.humidity,
      level: humidityLevel(sh.humidity),
    },
    {
      icon: 'heating',
      label: t('shelter.temperature'),
      display: formatTemperature(sh.temperatureC),
      fill: (sh.temperatureC / 35) * 100,
      level: temperatureLevel(sh.temperatureC),
    },
  ];
}
