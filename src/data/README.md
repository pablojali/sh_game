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

`/studio` edits every file above with forms, a JSON view and a search across all texts. It exists
only on the dev server and on the private studio site (see the root README), never in the public
game. **Apply to game** checks the content (engine validation plus a two-week run) and applies it
in that browser for play-testing. **Save to project** writes the JSON file on the dev server; on the
private site, **Commit to main** commits it to GitHub. **Download JSON** works everywhere.
