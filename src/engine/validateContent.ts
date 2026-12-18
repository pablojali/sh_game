import type { SimulationContent } from '../types/simulation.types.ts';
import { EQUIPMENT_IDS } from './equipment.ts';

/** Sanity checks on the JSON content. Throws with every problem found. */
const RADIO_VOICES = [
  'lockdownLifted',
  'sweepAnnounce',
  'sweepToday',
  'dropAnnounce',
  'forecast',
  'chatter',
  'personal',
  'rescue',
] as const;

export function validateContent(content: SimulationContent): void {
  const errors: string[] = [];
  const ids = content.catalog.map((item) => item.id);
  for (const id of EQUIPMENT_IDS) if (!ids.includes(id)) errors.push(`catalog: missing "${id}"`);
  for (const item of content.catalog) {
    if (!EQUIPMENT_IDS.includes(item.id)) errors.push(`catalog: unknown id "${item.id}"`);
    if (item.included ? item.price !== 0 : !(item.price > 0))
      errors.push(`catalog: "${item.id}" needs ${item.included ? 'no' : 'a positive'} price`);
  }
  if (new Set(ids).size !== ids.length) errors.push('catalog: duplicate ids');

  const eventIds = content.events.map((e) => e.id);
  if (new Set(eventIds).size !== eventIds.length) errors.push('events: duplicate ids');
  for (const e of content.events) {
    if (e.baseChancePerDay < 0 || e.maxChancePerDay > 1 || e.baseChancePerDay > e.maxChancePerDay) {
      errors.push(`events: "${e.id}" has invalid probabilities`);
    }
    for (const m of e.modifiers) {
      if (m.equipment && !EQUIPMENT_IDS.includes(m.equipment))
        errors.push(`events: "${e.id}" refers to unknown equipment`);
    }
  }
  if (content.scenario.durationDays <= 0) errors.push('scenario: durationDays must be positive');
  const voices = content.radio.voices as unknown as Partial<Record<string, unknown>> | undefined;
  for (const kind of RADIO_VOICES)
    if (typeof voices?.[kind] !== 'string' || !voices[kind])
      errors.push(`radio: voices needs a speaker for "${kind}"`);
  for (const [phase, list] of Object.entries(content.radio.situation))
    list.forEach((r, i) => {
      if (!r.speaker) errors.push(`radio: situation ${phase} ${String(i + 1)} needs a speaker`);
    });
  if (errors.length > 0) throw new Error(`Invalid simulation content:\n- ${errors.join('\n- ')}`);
}
