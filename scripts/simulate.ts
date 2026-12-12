/**
 * Headless batch runner: plays many seeded games without the UI and reports outcomes and any
 * invariant violations.
 *
 *   npm run simulate -- --games 20 --days 60 --preset balanced --seed 1
 *
 * Presets are fixed shelter configurations and standing decisions. Unless --passive is given, a
 * simple caretaker bot also adjusts two decisions each morning: the maintenance target (most
 * urgent suggestion) and the food ration (as much as the remaining food allows).
 */
import { parseArgs } from 'node:util';
import { defaultContent } from '../src/data/content.ts';
import {
  advance,
  createGame,
  goOutside,
  goOutsideBlocker,
  setDecisions,
} from '../src/engine/SimulationEngine.ts';
import { checkInvariants } from '../src/engine/invariants.ts';
import { dropSector } from '../src/engine/sectors.ts';
import { maintenanceSuggestions } from '../src/engine/selectors.ts';
import { getTimeInfo } from '../src/engine/TimeEngine.ts';
import type { EquipmentId } from '../src/types/shelter.types.ts';
import type { DailyDecisions, SimulationState } from '../src/types/simulation.types.ts';

interface Preset {
  purchased: EquipmentId[];
  decisions: Partial<DailyDecisions>;
  /** Acts on the radio: goes out to meet rescue sweeps and supply drops it has heard about. */
  listens?: boolean;
}

// Kits fit the earthquake budget (5,000 cr).
const BALANCED_KIT: EquipmentId[] = ['medicalSupplies', 'foodLittle', 'waterLittle'];

const PRESETS: Record<string, Preset> = {
  none: { purchased: [], decisions: {} },
  balanced: {
    purchased: BALANCED_KIT,
    decisions: {
      foodRation: 0.75,
      waterRationL: 2,
      activity: 'light',
      ventilation: 'off',
      heating: 'off',
    },
  },
  stocked: {
    purchased: ['foodMedium', 'waterMedium'],
    decisions: { foodRation: 0.75, waterRationL: 2, activity: 'light', ventilation: 'low' },
  },
  scavenger: {
    purchased: ['batteryStorage'],
    decisions: { foodRation: 0.75, waterRationL: 2, activity: 'light', ventilation: 'off' },
  },
  listener: {
    purchased: [...BALANCED_KIT, 'radio'],
    decisions: {
      foodRation: 0.75,
      waterRationL: 2,
      activity: 'light',
      ventilation: 'off',
      heating: 'off',
    },
    listens: true,
  },
  careless: {
    purchased: BALANCED_KIT,
    decisions: {
      foodRation: 1,
      waterRationL: 3,
      activity: 'moderate',
      sleep: 'low',
      ventilation: 'off',
      heating: 'medium',
    },
  },
};

const { values } = parseArgs({
  options: {
    games: { type: 'string', default: '10' },
    days: { type: 'string', default: '0' },
    seed: { type: 'string', default: '1' },
    preset: { type: 'string', default: 'balanced' },
    verbose: { type: 'boolean', default: false },
    passive: { type: 'boolean', default: false },
  },
});

const selectedPreset = PRESETS[values.preset];
if (!selectedPreset) {
  console.error(`Unknown preset "${values.preset}". Available: ${Object.keys(PRESETS).join(', ')}`);
  process.exit(1);
}
const preset: Preset = selectedPreset;
const games = Number(values.games);
const days = Number(values.days) || defaultContent.scenario.durationDays;
const firstSeed = Number(values.seed);
const content = defaultContent;

interface Outcome {
  seed: number;
  state: SimulationState;
  violations: string[];
}

function play(seed: number): Outcome {
  let state = createGame({ seed, purchased: preset.purchased }, content);
  state = setDecisions(state, preset.decisions, content);
  const violations = new Set<string>();
  for (let day = 0; day < days && state.status === 'running'; day++) {
    if (!values.passive) {
      // Ration planner: eat as much as the remaining food allows for the remaining days.
      const daysLeft = content.scenario.durationDays - state.tick / 24;
      const affordable =
        state.resources.foodKcal / (daysLeft * content.config.human.nutrition.fullRationKcalPerDay);
      const options = content.config.decisionOptions.foodRation
        .map((o) => o.value)
        .sort((a, b) => a - b);
      // Never below "Reduced": hunger kills faster than an empty store (which forces a trip out).
      const ration = Math.max(0.75, options.filter((v) => v <= affordable).pop() ?? 0.75);
      if (ration !== state.decisions.foodRation)
        state = setDecisions(state, { foodRation: ration }, content);
      const target = maintenanceSuggestions(state, content)[0]?.target ?? 'none';
      if (target !== state.decisions.maintenanceTarget)
        state = setDecisions(state, { maintenanceTarget: target }, content);
    }
    if (preset.listens) {
      // Wait until 08:00, then go out if the radio told us where help will be today.
      state = advance(state, 2, content).state;
      const today = Math.floor(state.tick / 24);
      const within = (w: { fromDay: number; toDay: number }) =>
        today >= w.fromDay && today <= w.toDay;
      const lowOnFood = state.resources.foodKcal < 60_000;
      const sweep = state.radio.knownSweeps.some(within);
      const drop = lowOnFood ? state.radio.knownDrops.find(within) : undefined;
      const worthIt = sweep || drop !== undefined;
      // A full-length trip: to the hospital to be found on a sweep day, to where the crates fell
      // on a drop day.
      const sector = sweep ? 'medical' : drop ? dropSector(state.seed, drop, content) : null;
      if (worthIt && goOutsideBlocker(state, content) === null)
        state = goOutside(state, content, {
          hours: 6,
          objective: sweep ? 'signals' : 'supplies',
          ...(sector ? { sector } : {}),
        });
      state = advance(state, 22, content).state;
    } else {
      state = advance(state, 24, content).state;
    }
    for (const v of checkInvariants(state, content)) violations.add(`day ${day + 1}: ${v}`);
  }
  return { seed, state, violations: [...violations] };
}

const started = performance.now();
const outcomes = Array.from({ length: games }, (_, i) => play(firstSeed + i));
const elapsed = ((performance.now() - started) / 1000).toFixed(1);

const pct = (n: number) => `${Math.round(n)}`.padStart(3);
console.log(
  `SHELTER batch run — preset "${values.preset}", ${games} games × ${days} days (${elapsed}s)\n`,
);
console.log(
  'seed      result     day  health hydr hunger phys  food(kcal) water(L) batt%  trips events',
);
for (const { seed, state } of outcomes) {
  const t = getTimeInfo(Math.max(0, state.tick - 1), content.scenario);
  const h = state.human;
  const r = state.resources;
  const result =
    state.status === 'deceased' ? `died:${(h.causeOfDeath ?? '?').slice(0, 10)}` : state.status;
  console.log(
    `${String(seed).padEnd(9)} ${result.padEnd(16)} ${String(t.dayNumber).padStart(3)}   ${pct(h.health)}   ${pct(h.hydration)}  ${pct(h.hunger)}   ${pct(h.physicalCondition)}  ${String(Math.round(r.foodKcal)).padStart(9)}  ${String(Math.round(r.potableWaterL)).padStart(7)}  ${pct((r.batteryWh / 1000) * 10)}   ${String(state.trips.count).padStart(4)}  ${state.events.length}`,
  );
  if (values.verbose)
    for (const e of state.events)
      console.log(`   [d${Math.floor(e.tick / 24) + 1}] ${e.severity.padEnd(8)} ${e.title}`);
}

const survived = outcomes.filter((o) => o.state.status === 'survived').length;
const running = outcomes.filter((o) => o.state.status === 'running').length;
const rescued = outcomes.filter((o) => o.state.status === 'rescued').length;
const violations = outcomes.flatMap((o) => o.violations.map((v) => `seed ${o.seed} ${v}`));
console.log(
  `\nSurvived: ${survived}/${games}   Rescued: ${rescued}   Still running: ${running}   Died: ${games - survived - rescued - running}`,
);
if (violations.length > 0) {
  console.log(`\nInvariant violations (${violations.length}):`);
  for (const v of violations.slice(0, 30)) console.log(`  - ${v}`);
  process.exitCode = 1;
} else {
  console.log('Invariant violations: none');
}
