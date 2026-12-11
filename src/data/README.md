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
| `story/earthquake-story.json`   | What the event log and the journal say about the quake: shocks, damage, injuries, the rescue at the end.           |
| `characters/characters.json`    | Who speaks in popups and on the radio: name, role and avatar (a file in `src/assets/avatars`).                     |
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

Pictures: each intro slide shows its speaker's avatar, its story picture and its drawn scene, and
each can be changed from the slide. **Characters** changes a speaker's name, role and avatar, and **+ Add item** creates a new one
(id, name, role, avatar). Intro slides and radio situation reports pick their speaker; the radio's
`voices` pick who reads every other kind of broadcast and who knocks at the hatch at the end.
**Pictures** uploads new story pictures (`src/assets/intro`, cropped to 560×1003) and avatars
(`src/assets/avatars`, 480×460) as WebP; files in those folders are picked up automatically. On the
private site an upload is a commit; until the redeploy lands the picture shows from that browser.
