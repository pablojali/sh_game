# Engine

The SHELTER simulation engine: **pure TypeScript, no React, no DOM, no clock, no `Math.random`.**
ESLint blocks React and UI imports here. Model details: [`docs/SIMULATION.md`](../../docs/SIMULATION.md).

## Modules

| File                   | Responsibility                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `SimulationEngine.ts`  | Entry point: `createGame`, `setDecisions`, `advance`/`advanceHour`/`advanceDay`, `replay`. Orchestrates the hourly step. |
| `TimeEngine.ts`        | Tick ↔ day/hour/date, sleep schedule, playback arithmetic (pause / speeds).                                              |
| `HumanEngine.ts`       | Physiology, sleep, health, automatic medical care.                                                                       |
| `ShelterEngine.ts`     | Climate, electricity, indoor environment, wear, maintenance, structure.                                                  |
| `ResourceEngine.ts`    | Capacities, withdrawals, rain collection. Keeps stock in `[0, capacity]`.                                                |
| `lockdown.ts`          | The sealed first third of the scenario: no trips outside.                                                                |
| `ExpeditionEngine.ts`  | Trips outside (forced when food or water runs out, or by choice) and their outcomes.                                     |
| `RadioEngine.ts`       | Seed-derived rescue sweeps and supply drops, and the evening radio broadcasts that announce them.                        |
| `RadioComms.ts`        | Player transmissions (SOS, position, survivors, scan, replies): outcome rolls, answers, hatch rescue.                    |
| `interference.ts`      | Radio air: signal quality, static, how each message comes through, partial and garbled words.                            |
| `EventEngine.ts`       | Random and state-conditioned events, threshold notices.                                                                  |
| `EarthquakeEngine.ts`  | Main shock and aftershocks (a `DisasterModule`).                                                                         |
| `DisasterRegistry.ts`  | Maps a scenario's `disasterType` to its module.                                                                          |
| `RandomGenerator.ts`   | Seeded RNG stream and hash-derived values.                                                                               |
| `PreparationEngine.ts` | Budget rules for the purchase phase.                                                                                     |
| `SaveSerializer.ts`    | Versioned save format.                                                                                                   |
| `selectors.ts`         | Derived values for display (levels, days left, suggestions).                                                             |
| `invariants.ts`        | State consistency checks used by tests and the batch runner.                                                             |
| `index.ts`             | Public API for the UI.                                                                                                   |

## Rules

1. **State in, state out.** Public functions return a new state. Internally each call clones the
   state once and sub-engines mutate that private draft.
2. **Deterministic.** Randomness comes only from the stored RNG state or `hashRandom(seed, …)`.
3. **Content is injected.** Every function takes a `SimulationContent` bundle (scenario, catalogue,
   events, config). No tuning numbers are hard-coded in the engine.
4. **Relative imports with `.ts` extensions**, so the engine also runs directly in Node
   (`npm run simulate`).
5. Tests live in `tests/` and run in Node (`npm test`).
