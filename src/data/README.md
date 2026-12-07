# Data

All tunable content. Changing these files changes the game without touching engine code.

| File                            | Contents                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `scenarios/earthquake.json`     | Start date, duration, budget, climate, base shelter stock, earthquake damage and aftershock parameters.       |
| `equipment/catalog.json`        | Purchasable items: price, description, effects, limitations, technical parameters, wear, quake vulnerability. |
| `events/earthquake-events.json` | Random events: base chance, cap, cooldown, requirements, state modifiers, effect.                             |
| `config/simulation-config.json` | Decision options, schedule, physiology, shelter physics, power, wear, thresholds, playback speeds.            |
| `content.ts`                    | Bundles the JSON into the typed `SimulationContent` the engine consumes.                                      |

Types for every file are in `src/types/`. The engine validates the bundle when a game starts.
