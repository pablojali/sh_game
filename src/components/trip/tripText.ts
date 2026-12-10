import type { ExpeditionObjective } from '@/types/config.types';

/** How each trip objective is shown to the player. */
export const OBJECTIVES: Record<ExpeditionObjective, { label: string; text: string }> = {
  supplies: {
    label: 'Food, water & materials',
    text: 'Search homes and shops for food, drinking water, tools, spare parts and equipment.',
  },
  signals: {
    label: 'Rescue signals',
    text: 'Look for the rescue teams and leave signs that someone is down here. Fewer finds; no rescue is promised.',
  },
};

export const kg = (x: number) => `${x.toFixed(1)} kg`;
export const kcal = (x: number) => `${Math.round(x).toLocaleString('en-US')} kcal`;
export const liters = (x: number) => `${x.toFixed(1)} L`;
