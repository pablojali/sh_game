# Scenarios (one disaster each)

Every disaster plays with the same rules (shelter, supplies, radio, trips outside, journal,
rescue). What changes per scenario is data and pictures. The earthquake is the only one today;
the others in `src/data/scenarios/index.json` are listed as coming soon.

A saved game carries its `scenarioId`, and everything it reads comes from that scenario's
content (`contentFor(id)` in `src/data/content.ts`, `GameStore.contentOf(id)`).

## Adding a disaster

1. **Data files** (copy the earthquake ones and rewrite):
   - `src/data/scenarios/<id>.json`: duration, budget, base shelter, starting stock, ending, and optionally:
     - `config`: overrides laid over `config/simulation-config.json`, key by key (for example
       `{ "expedition": { "lockdownFraction": 0.1 } }` or the sectors' weights).
     - `equipment`: the catalogue ids on sale in this scenario (all of them when left out;
       items marked `included`, like the radio, come with every shelter and are never sold).
   - `events/<id>-events.json`, `radio/<id>-radio.json`, `story/<id>-story.json`,
     `story/<id>-scenery.json`, `intro/<id>.json`.
   - Register them in `src/data/files.ts` and in `SCENARIO_FILES` in `src/data/content.ts`.
   - Set `available: true` in `scenarios/index.json` (duration and budget must match).
2. **Disaster module** (`src/engine/`, registered in `DisasterRegistry.ts`): how the disaster
   hits (its events) and `shakes`, the events that shake the shelter picture.
3. **Pictures**:
   - Shelter: a pack in `src/components/shelter/packs/<id>.ts`, added to `PACKS` in
     `packs/index.ts`. Same frame as the earthquake painting (1376×768 view units, surface at
     `GROUND_Y`, floor at `FLOOR`), the same layer names (cut with `scripts/shelter-layers.py`),
     and its own marks, hotspots, standing spots, hatch and wardrobe.
   - Town map: a pack in `src/components/trip/mapPacks.ts` (picture, sector outlines, captions,
     close-ups with their places to search).
   - Card illustration in `components/illustrations/disasterImages.ts`, intro pictures in
     `introImages.ts`.
     Until a scenario has its own shelter or map it borrows the earthquake ones, so it can be
     played before the art is done.
4. **Texts**: the scenario's keys in `src/data/i18n/*.json` (all seven languages).
5. **Check**: `npm run check` validates every scenario's content (also in Studio).

Still earthquake-only, to generalise with the second disaster: the journal's narrative
(`engine/journal.ts`, the quake pages) and Studio's per-scenario file tabs.
