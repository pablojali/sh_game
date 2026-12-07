import { describe, expect, it } from 'vitest';
import type { EquipmentId } from '../../types/shelter.types.ts';
import type { DailyDecisions } from '../../types/simulation.types.ts';
import { checkInvariants } from '../invariants.ts';
import { maintenanceSuggestions } from '../selectors.ts';
import { advance, setDecisions } from '../SimulationEngine.ts';
import { defaultContent, newGame } from './helpers.ts';

const content = defaultContent;
const maxLoss = content.config.human.health.maxLossPerHour;

const STRATEGIES: {
  name: string;
  purchased: EquipmentId[];
  decisions: Partial<DailyDecisions>;
  caretaker: boolean;
}[] = [
  { name: 'no purchases, passive', purchased: [], decisions: {}, caretaker: false },
  {
    name: 'solar + water, caretaker',
    purchased: ['solarPanels', 'batteryStorage', 'waterTank', 'waterFiltration', 'medicalSupplies'],
    decisions: { foodRation: 0.75, waterRationL: 2 },
    caretaker: true,
  },
  {
    name: 'generator + insulation, extreme settings',
    purchased: [
      'backupGenerator',
      'thermalInsulation',
      'ventilation',
      'waterTank',
      'structuralReinforcement',
    ],
    decisions: {
      foodRation: 1,
      waterRationL: 3,
      activity: 'intense',
      sleep: 'low',
      heating: 'high',
      ventilation: 'high',
    },
    caretaker: false,
  },
];

describe('Multi-day simulation sanity', () => {
  for (const strategy of STRATEGIES) {
    it(`keeps every state valid over a year (${strategy.name})`, () => {
      for (const seed of [1, 2, 3, 4, 5]) {
        let s = newGame(strategy.purchased, strategy.decisions, content, seed);
        let hours = 0;
        while (s.status === 'running') {
          if (strategy.caretaker && s.tick % 24 === 0) {
            const target = maintenanceSuggestions(s, content)[0]?.target ?? 'none';
            s = setDecisions(s, { maintenanceTarget: target }, content);
          }
          const prev = s;
          s = advance(s, 1, content).state;
          hours += 1;

          // Time moves exactly one hour per step.
          expect(s.tick).toBe(prev.tick + 1);
          // No sudden deaths: health never drops faster than the configured cap.
          expect(prev.human.health - s.human.health).toBeLessThanOrEqual(maxLoss + 1e-9);
          if (s.tick % 24 === 0 || s.status !== 'running') {
            expect(checkInvariants(s, content), `seed ${seed}, day ${s.tick / 24}`).toEqual([]);
          }
        }
        expect(hours).toBeLessThanOrEqual(content.scenario.durationDays * 24);
        if (s.status === 'survived') expect(s.tick).toBe(content.scenario.durationDays * 24);
        if (s.status === 'deceased') {
          expect(s.human.causeOfDeath).toBeTruthy();
          // Nobody dies in the first two days from a standing start.
          expect(s.tick).toBeGreaterThan(48);
        }
      }
    }, 60_000);
  }
});
