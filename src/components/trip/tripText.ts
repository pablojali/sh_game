import { t } from '@/i18n/i18n';
import type { ExpeditionObjective, SectorId } from '@/types/config.types';

const OBJECTIVE_KEYS: Record<ExpeditionObjective, { label: string; text: string }> = {
  supplies: { label: 'trip.suppliesLabel', text: 'trip.suppliesText' },
  signals: { label: 'trip.signalsLabel', text: 'trip.signalsText' },
};

/** How a trip objective is shown to the player, in the current language. */
export function objectiveText(id: ExpeditionObjective): { label: string; text: string } {
  const keys = OBJECTIVE_KEYS[id];
  return { label: t(keys.label), text: t(keys.text) };
}

/** What ran out, for "forced" trips. */
export function shortageText(reason: 'food' | 'water' | 'both' | string): string {
  return reason === 'both'
    ? t('trip.foodAndWater')
    : reason === 'food'
      ? t('trip.food')
      : reason === 'water'
        ? t('trip.water')
        : reason;
}

const SECTOR_KEYS: Record<SectorId, { name: string; sub: string; text: string }> = {
  residential: {
    name: 'map.residential',
    sub: 'map.residentialSub',
    text: 'map.residentialText',
  },
  commercial: { name: 'map.commercial', sub: 'map.commercialSub', text: 'map.commercialText' },
  industrial: { name: 'map.industrial', sub: 'map.industrialSub', text: 'map.industrialText' },
  medical: { name: 'map.medical', sub: 'map.medicalSub', text: 'map.medicalText' },
};

/** How a sector of the map is shown to the player, in the current language. */
export function sectorText(id: SectorId): { name: string; sub: string; text: string } {
  const keys = SECTOR_KEYS[id];
  return { name: t(keys.name), sub: t(keys.sub), text: t(keys.text) };
}
