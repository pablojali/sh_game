# Data

All tunable content. Changing these files changes the game without touching engine code.

| File                            | Contents                                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `scenarios/earthquake.json`     | Start date, duration, budget, climate, base shelter stock, earthquake damage and aftershock parameters.            |
| `equipment/catalog.json`        | Purchasable items: price, description, effects, limitations, technical parameters, wear, quake vulnerability.      |
| `events/earthquake-events.json` | Random events: base chance, cap, cooldown, requirements, state modifiers, effect.                                  |
| `config/simulation-config.json` | Decision options, schedule, physiology, shelter physics, power, wear, thresholds, playback speeds.                 |
| `intro/earthquake.json`         | The narrated opening slides.                                                                                       |
| `radio/earthquake-radio.json`   | Broadcasts, chatter and family messages.                                                                           |
| `ads/ads.json`                  | Trip waiting screen texts, banner (house promos or HTML), rewarded video (stand-in, video URL or HTML), AdMob ids. |
| `files.ts`                      | Registry of the editable files and this browser's Studio overrides on top of them.                                 |
| `content.ts`                    | Bundles the JSON into the typed `SimulationContent` the engine consumes.                                           |

Types for every file are in `src/types/`. The engine validates the bundle when a game starts.

## Studio

`/studio` (linked from the home page footer) edits every file above with forms, a JSON view and a
search across all texts. **Apply to game** checks the content (engine validation plus a two-week
run) and stores it in this browser, so the next game uses it. **Save to project** (dev server only)
writes the JSON file back into `src/data`, formatted with Prettier; commit it to keep it. On a
deployed build, use **Download JSON** and commit the file.
