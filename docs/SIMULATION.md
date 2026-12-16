# SHELTER — Simulation model

This document describes the **simplified, transparent** model used by the first playable
prototype. The formulas are game approximations chosen for clarity and tunability — **they are not
scientifically or medically accurate**. Every number lives in `src/data`; the formulas live in
`src/engine` and can be refined without changing the engine's structure.

## Time

- One tick = **one simulated hour**. Tick 0 is the moment of the earthquake (06:00, 15 Oct 2027).
- A survival day is 24 ticks and rolls over at 06:00. The game is won at tick `durationDays × 24`
  (earthquake: 60 days; each disaster in `data/scenarios/index.json` has its own length and
  difficulty, from 60 to 365 days).
- Each hour is processed in a fixed order (see `SimulationEngine.ts`): day rollover (weather,
  structural decay); aftershocks; random events; leaving for a forced trip if food or water ran
  out; electricity; rain collection; the radio broadcast; meals and drinking; maintenance; indoor
  environment; then physiology, medical care, wear, trip return, threshold notices and end check.
- **Decisions** are standing orders. `setDecisions` stores them immediately, so they apply from the
  next processed hour — never retroactively. Every change is recorded with its tick
  (`decisionHistory`) for replay.
- Playback speeds (pause / play) only change how many hours the UI asks the
  engine to process per real second (`config.playback`: `normal` while asleep or outside,
  `awake`, slower, while the survivor is awake in the shelter). Playback auto-pauses on critical events.

## Randomness and reproducibility

- `RandomGenerator` (mulberry32) is the only source of randomness. Its 32-bit state is stored in
  the game state (`rngState`) and saved, so a restored game continues identically.
- Weather is derived by hashing `(seed, day)` and does **not** consume the event stream, so player
  decisions never change the weather.
- Same seed + same configuration + same decisions ⇒ identical game (tested, including `replay`).

## Human physiology (`HumanEngine.ts`)

All stats are 0–100 except body temperature.

| Variable             | Model                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Calorie burn         | `basal/24 × activity factor × metabolic adaptation × (1 + cold stress)`; sleep and maintenance have their own factors.                                                                                                                                                                                                                                                                                                 |
| Hunger               | Calorie debt ÷ `hungerScaleKcal`. Above a threshold, **body reserves** (80,000 kcal) cover the debt at up to 60 kcal/h.                                                                                                                                                                                                                                                                                                |
| Metabolic adaptation | Burn falls linearly to 70 % as body reserves run out.                                                                                                                                                                                                                                                                                                                                                                  |
| Hydration            | Water deficit ÷ 4 L. Need = 2.4 L/day × activity × heat × **conservation** (need drops as hydration falls). Illness can add fluid loss.                                                                                                                                                                                                                                                                                |
| Energy               | Short-term stamina: drains while awake (by activity), recovers in sleep; capped by hunger, hydration, health and illness.                                                                                                                                                                                                                                                                                              |
| Fatigue              | Sleep debt: +≈1/h awake, −2.2/h × sleep quality asleep. 8 h sleep roughly balances; 6 h accumulates, 10 h recovers.                                                                                                                                                                                                                                                                                                    |
| Sleep quality        | Lowered by cold/heat, stale air, illness and hunger (0.3–1).                                                                                                                                                                                                                                                                                                                                                           |
| Body temperature     | Drifts towards 37 °C, lower below 12 °C indoors, higher above 31 °C, plus fever.                                                                                                                                                                                                                                                                                                                                       |
| Health               | Sum of capped hourly losses: dehydration (< 30), starvation (reserves < 5 % and hunger > 80), body temperature deviation > 1 °C, poor air (< 35), illness, injury, exhaustion (fatigue ≥ 90). **Total loss ≤ 1.5/h**, so decline is always progressive. Slow regeneration when no harm is present. A **new wound** also takes 0.8 health per injury point at once (`injure`), on top of the slow drain while it heals. |
| Physical condition   | Slow (per day): −0.2 resting, +0.15 moderate, +0.3 intense (only if not hungry); −malnutrition when reserves < 40 %; −illness, −dehydration.                                                                                                                                                                                                                                                                           |
| Medical care         | Automatic: one unit treats a new illness (halves its duration, reduces drain), one treats an injury > 10, one gives +5 health when health < 35 (max every 72 h). By hand ("Use medical unit" in the survivor panel), whenever something needs it: treats any untreated illness or wound and gives +8 health (`manualHealthGain`).                                                                                      |

Death occurs only when health reaches 0; the cause is the largest contributor in that hour.

### Psychological fatigue (`StressEngine.ts`)

Fatigue also carries the weight of isolation and hardship. There is no separate meter: a hidden
share of the same Fatigue value (`state.stress.strain`, at most `human.fatigue.stress.max` = 35)
comes from the mind, and every change to that share moves Fatigue by the same amount.

- **Moments, once each.** This hour's log entries, read once as they happen: the disaster itself
  in any scenario (category `disaster`, by severity) +3, an injury +3, a power outage +2, running
  out of food or water +2, a breakdown +1, a new crack +1, a grim bulletin +1; good radio news
  (rescue team, supply drop, lockdown lifted) −4, a good trip (cache or supplies; scraps half)
  −3, a recovery −2, the lights coming back after a long dark −2, a repair −1.5. The same kind
  again within 72 h counts half as much as the time before. The body's own crises (thirst,
  hunger, cold, exhaustion) are not counted: they already weigh on health.
- **Conditions, only while they last.** Awake at home with no power to the lights and no lit
  lantern for more than 12 h pulls the share toward 20, closing 1 % of the gap per hour; no radio
  broadcast heard for more than 72 h (no radio, or a broken one) pulls toward 15 at 0.5 %/h. Both
  at once count once (the stronger). Time alone adds nothing.
- **Recovery.** With nothing bad for 24 h and no condition pulling, the share fades 0.08/h awake
  with light and 0.1/h asleep (≈ 2 a day). Sleep rests the body as before, but only down to the
  share: it cannot wipe what stress added. A high share also restores a little less energy in
  sleep (× 1 − 0.5 × share/100, at most −17.5 %).
- **Effects.** Only through Fatigue itself (work efficiency, the fatigue factor of random events,
  exhaustion at 90) and the small sleep-energy cut above. The player sees Fatigue, nothing else.
- **Journal.** A page may carry one line about the survivor's state of mind (`entry.mind`): the
  dark, the silent radio, one setback after another, missing other people; or relief after a
  good trip, the lights back, good news, a repair. Only when the share rose, eased clearly, or
  stays high after two pages without a word, only about causes the simulation saw, never the
  same line within three pages, never on the first or last page.
- Older saves start with no stress; without `human.fatigue.stress` in the config, none applies.

## Shelter (`ShelterEngine.ts`)

- **Temperature**: one thermal mass (1,800 Wh/°C). Heat in = body heat + heater + electronics +
  generator waste heat. Heat out = ground loss (22 W/°C) × (T − ground) +
  air exchange × 150 W/°C × (T − outside air).
- **Air quality**: `+ exchange × (100 − AQ) − occupant load − generator fumes`.
- **Humidity**: `+ occupant moisture + seepage − exchange × (RH − 55)`.
- **Air exchange** = passive 0.02/h + cracks (up to 0.05/h as structure
  falls) + ventilation (0.06 low / 0.15 high, × power × condition).
- **Structure**: reduced by the quake, aftershocks and crack events; below 70 % it decays
  0.05 %/day. Maintenance can restore it to at most 85 %.

### Electricity

Hourly balance. Loads are served in priority order: lights (15 W, off while the survivor sleeps or
is outside) → the other essentials (25 W) → ventilation → heating (150/300/600 W; off while the
survivor is outside). Lights first means a small panel or a nearly flat battery still keeps the
shelter lit. Supply = solar + generator, then the battery covers the rest. Surplus charges the
battery at 90 % efficiency. Either the lights or the other essentials short means an outage.

- **Solar**: `peak × daylight curve(day of year, hour) × (0.25 + 0.75 × sunlight) × efficiency`.
- **Generator**: starts below 20 % battery, stops at 80 %; 1.5 kW for 0.6 L/h; exhaust degrades air.
- **Battery**: 1.5 kWh base + 10 kWh option; option capacity fades to 50 % as condition falls;
  0.3 %/day self-discharge.

### Equipment

- Efficiency = `0.4 + 0.6 × condition/100` (0 when failed or at 0 condition).
- Wear per hour in service plus wear per use (litres of rain filtered, kWh cycled, generator hours);
  humidity above 65 % multiplies wear for sensitive equipment.
- At 0 condition the item breaks down. **Maintenance** (2 h/day, 10:00–11:00, needs energy ≥ 20)
  restores `6 × work efficiency` per hour; work efficiency depends on physical condition, fatigue,
  injury and lighting. A failed item returns to service at ≥ 20 % condition.

## Resources (`ResourceEngine.ts`)

Food (kcal), drinking water (L, storage 1,000 L + 300 L with the rain cistern), battery (Wh),
medical units, fuel (L). All water is drinkable. Stock is always clamped to `[0, capacity]`;
shortages reduce intake instead of going negative.

- **Emergency rations** (always included): 30,000 kcal and 40 L — about two weeks.
- **Food packs** (choose one): little 120,000 kcal · medium 300,000 · lots 600,000.
- **Water packs** (choose one): little 180 L · medium 450 L · lots 900 L.
- **Rain collector**: on days whose sunlight share is below 0.4 it is raining; it collects
  `30 L/day × (0.4 − sunlight)/0.4 × efficiency`, spread over the hours. Surface equipment, so
  quakes hit it hard; the filter wears 0.08 % per litre.

## Lockdown (`lockdown.ts`)

The first fifth of every scenario (`expedition.lockdownFraction`; 12 of the earthquake's 60 days)
is spent in lockdown: outside is not survivable yet. No trip is forced, and when food or water
runs out the survivor goes hungry or thirsty. The player may still open the hatch, but such a trip
(`sealed`) never goes well: the survivor is killed (`expedition.lockdownTrip.deathChance`, 30%) or
crawls back badly hurt and empty-handed (health −`healthLoss`, 75). The evening before it
ends, a radio hears the general lift the lockdown; on the day itself a notice says the hatch can
open.

## Trips outside (`ExpeditionEngine.ts`)

After the lockdown, nobody starves quietly underground. When food (< 300 kcal) or water (< 0.3 L) runs out, the
survivor leaves at the next waking hour for a **6-hour trip** (`expedition.durationHours`) for
supplies: heating off, exposed to the outside temperature. On return one outcome is drawn:

| Outcome  | Base weight | Effect                                                                 |
| -------- | ----------- | ---------------------------------------------------------------------- |
| cache    | 10          | 75–90 % of the free room in the pack, in food and water                |
| supplies | 26          | 40–65 % of the free room, in food and water                            |
| scraps   | 22          | 12–30 % of the free room, in whatever ran out                          |
| nothing  | 18          | empty-handed; must rest 16 h before the next trip                      |
| injured  | 14          | +12–30 injury (−0.8 health per point at once), empty-handed; rest 16 h |
| rescued  | 1.5         | **game won** — evacuated by a rescue convoy                            |
| killed   | 3           | **game lost** — an accident in the ruins                               |

The pack holds at most **8 kg** (`expedition.carryKg`; 1 L of water = 1 kg, 1 kg of food =
3,000 kcal). The load is split half and half, or 75 % towards
whatever ran out. A trip buys a day or two of water, never weeks: the shelter has to be stocked
before the disaster.

**Supplies** (`expedition.supplies`, now 0 L and 0 kcal). A trip takes nothing from the
shelter's stores: outside the survivor neither eats nor drinks, and the whole pack is free for
what is found. Weakness (energy below 20) keeps the survivor in, unless water (< 0.5 L) or food
is gone.

**Planning a voluntary trip.** Before opening the hatch the player chooses:

- **How long** — the lengths in `expedition.durations` (2, 4 or 6 hours; the engine handles up to 8). Fixed once the trip starts: no turning
  back early. The weights are tuned for `referenceHours` (6). With `share = hours / 6`, finds
  (cache, supplies, scraps) scale by `share^0.6` and the pack fills by `√share` — more ground
  covered finds more, but less than in proportion — while injury, death and rescue scale by
  `share`: every hour outside is exposure. Each hour also has a 4 % chance of a small mishap
  (`expedition.incidents`: a cut, a twisted ankle; +2–6 injury).
- **What for** (`expedition.objectives`) — _Food, water & materials_ (equipment found 1.2× as
  often), or _Rescue signals_: finds drop (cache ×0.25, supplies ×0.35, scraps ×0.8, nothing
  ×1.2), the base rescue weight is ×1.8, radios are 4× as likely among the finds, and each hour has
  a 12 % chance (2 % for supplies) of coming across signs of the rescue teams: the next sweep the
  survivor did not know about is learned (it shows on the radio panel). A signal trip that comes
  back leaves **signals** (`trips.signals`, +`share` each, at most 6): every later trip gains
  +0.4 × signals × `share` rescue weight. Nothing is guaranteed: the objective shifts the odds.

On return a **summary** pops up with the outcome (`trips.last`): objective, time outside, what was
found, mishaps, health / energy / fatigue, and discoveries (rescue signs, signals left, the relief
crate). The same details go into the outcome's log entry, and from there into the **journal**:
the next page tells the trip in the first person (what it was for, what was found, the mishaps on
the way, the army markers or old tracks seen, the SOS left in the rubble).

A good trip may also turn up **equipment** (`expedition.salvage`): 60 % of caches, 35 % of supplies,
12 % of scraps. Its weight goes in the pack first and leaves less room for food and water, and
only what would help right now is picked up:

| Item                   | kg  | Effect                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| first-aid kit          | 1   | +2 medical units                                                                                                                                                                                                                                                                                                                                                      |
| crank lantern          | 0.5 | light without power, lit or put out from Orders; it runs down while lit (`shelter.lantern.chargeHours`) and is cranked back by hand (a little fatigue). It is put out while the survivor sleeps or is outside, like the ceiling lights (`shelter.power.lightsW`, part of the essentials and served first). Lit, repairs keep their pace in a blackout. No heat (once) |
| crank radio            | 1   | installs a radio, or replaces a broken or worn one                                                                                                                                                                                                                                                                                                                    |
| tools and spare parts  | 2   | +40 condition to the most worn equipment (below 75 %)                                                                                                                                                                                                                                                                                                                 |
| folding solar panel    | 3   | +200 W peak solar, even without installed panels; with a battery (a power station), the noon surplus keeps the lights on into the evening                                                                                                                                                                                                                             |
| portable power station | 3.5 | +500 Wh battery capacity                                                                                                                                                                                                                                                                                                                                              |
| jerrycan of diesel     | 4.5 | +5 L fuel (only with a generator)                                                                                                                                                                                                                                                                                                                                     |

Lasting finds (lantern, panels, power stations) are kept in `shelter.salvage` and shown in the
shelter panel.

Adjustments: finds shrink 6 % per previous trip (areas get picked over); rescue gains +0.015 per
survival day; death gains +0.1 per missing health point; injury gains with existing injuries and
low physical condition. A trip that would end after `expedition.returnByHour` (20:00) is allowed
with a warning: it runs into the dark and the share of injury and death outcomes is multiplied by
`expedition.lateRiskMultiplier` (1.5). Departure and return pause playback and open a popup with an
illustration of what happened.

The player can also **go outside by choice** (daytime, awake, not too weak, not
in the 10 hours after an empty-handed or injured trip unless water or food is gone), after choosing the
length and the objective in a dialog that spells out the risks and shows the pack.
Voluntary trips are recorded in the decision history with their plan (`goOutside: {hours,
objective}`; `true` in older saves means the default 6-hour supply trip) so replays stay exact.
The hourly rolls outside (mishaps, rescue signs) are hashed by tick, so the game's random stream
is not touched.

### Exploration map and sectors (`sectors.ts`, `components/trip/ExplorationMap.tsx`)

A trip the player chooses starts on the **exploration map** (the "Go outside" button): the town
around the shelter, split into four sectors. The player picks a sector (on the map or its label),
then the length and the objective, and confirms; the engine plays the trip out as before. Time
stands still while the map is open (a `'map'` hold in `GameStore`). There is no roaming and no
pathfinding: the sector only shifts the trip's odds (`expedition.sectors`):

| Sector      | On the way | Odds (× base weight)                                          | Food share | Equipment                               | Aftershock |
| ----------- | ---------- | ------------------------------------------------------------- | ---------- | --------------------------------------- | ---------- |
| residential | 0.5 h      | supplies, scraps ×1.1; injured ×0.9, killed ×0.9              | 50 %       | ×1; crank radio ×2, lantern ×1.5        | ×1.2       |
| commercial  | 1 h        | cache ×1.3, supplies ×1.2, nothing ×0.9; injured, killed ×1.1 | 65 %       | ×0.8; lantern ×2, power station ×1.5    | ×1.25      |
| industrial  | 0.5 h      | cache, supplies ×0.8; injured ×1.4, killed ×1.3, rescued ×0.7 | 40 %       | ×1.8; tools, diesel ×3; solar, power ×2 | ×1.5       |
| medical     | 1.5 h      | cache, supplies ×0.9; injured, killed ×0.9; rescued ×1.8      | 40 %       | ×1.5; first-aid kit ×5                  | ×1.15      |

- **On the way** (`travelHours`): getting there and back takes part of the trip, so finds use the
  search time only: `search = max(min(hours, 0.5), hours − travel)`, `reach = (search / 6)^0.6`,
  pack fill `√(search / 6)`. The dangers and the rescue chance still count every hour outside.
- **Food share**: how a voluntary trip's load splits between food and water (a forced trip still
  leans towards whatever ran out).
- **Equipment**: the chance of finding some (× `salvageChance`) and which items are likelier.
- **Picked over** (`sectorRules`): each visit in the last 20 days (`trips.visits`, departure ticks
  per sector) leaves the sector's finds ×0.88; it recovers as the visits age. The old 6 % per
  trip still applies to every trip.
- **Unstable**: for a day after an aftershock (`disaster.lastAftershockTick`), injury and death in
  every sector are × its `aftershockDanger`.
- **Supply drops** fall in one sector (hashed from the seed and the drop's first day). A trip
  there gets the full `radio.drops.findMultiplier`; elsewhere only a quarter of the bonus
  (`dropElsewhere`). The map marks the sector once the radio announced the drop.

The map shows each sector's danger (low / medium / high, from its odds and the aftershocks), whether
it was searched recently or picked over, unstable, or where the crates fell, and the hours on the
way and searching for the chosen length. Nothing is guaranteed in any sector. Forced trips (food or
water ran out) and trips from older saves have no sector and play exactly as before. The plan,
sector included, is in the decision history (`goOutside: {hours, objective, sector}`), so replays
stay exact; the trip summary and the departure log name the sector.

### The trip screen and the relief crate (`TripScreen.tsx`, `components/ads/`)

While the survivor is outside, the game holds for ~9 s on a "Searching the ruins" screen with a
banner slot, then lets the trip play out. The screen offers an optional rewarded video; watching it
to the end marks a **relief crate** on the way back (`claimTripBonus`, recorded as `tripBonus` in
the decision history so replays match). On return — unless the trip ended in rescue or death — the
crate holds one sure find on top of the pack, picked by hash (the game's random stream is not
touched) among the salvage that would help right now (lantern, crank radio, tools, folding solar
panel, power station, fuel, first-aid kit) or a box of field rations and water
(`expedition.reliefCrate`). Ads are house stand-ins for now (`ADS.provider = 'house'`): a real
network (AdMob in the Capacitor app, H5 games ads or a portal SDK on the web) plugs in behind the
same banner and rewarded-video components.

## Radio (`RadioEngine.ts`, `data/radio/earthquake-radio.json`)

The world outside runs on a schedule derived from the seed, whether or not you own a radio:

- **Rescue sweeps** — a search team combs the district for 2 days, the first one 3–9 days after the
  lockdown and then every 12–18 days. A trip made during a sweep adds +18 to the _rescued_ weight.
- **Supply drops** — aid is dropped for 4 days, the first 0–4 days after the lockdown and then
  every 8–12 days.
  During a drop, finding a cache or supplies is 2.5 times as likely (the pack still holds 8 kg).

The radio (900 cr, hand-cranked so it needs no power, wears and can break) only _tells_ you about them. Every evening at
20:00, if it works and you are inside, it announces a sweep 2 days ahead, the sweep itself, a new
drop on its first day, or a **situation report** — the anchor's news of the damage (hospitals,
bridges, schools, fires, water, power), 8 reports per third of the scenario, spread evenly and read
once each in order (`radio.situation` in the script; a report pushed back by an announcement goes
out the next evening). Otherwise, every 2 days, a weather forecast (30 %) or survivor chatter.
Chatter comes from a deck of 16 survivor and relief lines plus 14 family messages (missing people,
families looking for each other), shuffled by the seed: nothing repeats within a game, and with
fewer chatter evenings than cards, each game hears a different selection.
News and army messages open a radio popup (radio icon, blinking "On air" light) with the
speaker's portrait (`speaker` on the log entry). The army general (Inés Duarte) speaks for
emergencies and damage: emergency bulletins (collapsed hospitals and bridges, fires, curfews),
rescues, drops and the end of the lockdown. The news anchor (Tomás Ferro) reads the everyday and
good news (water and power coming back, schools reopening) and the intro. Each situation report
in the script names its speaker.
Weather, chatter and family messages come up as small radio toasts that close on their own and don't pause play.
Radio traffic is kept out of the event log; the radio panel shows the last message. Every other
log entry without a story popup comes up as a small toast with an exclamation mark (top centre,
over the shelter view, up to four, gone after 6 s). Announced windows are kept in `state.radio` and shown in the radio panel. Without a radio the
same sweeps and drops happen; you just have to be lucky to be outside at the right time.

### Transmitting (`RadioComms.ts`, `components/radio/RadioDialog.tsx`)

The radio also sends. The **Transmit** button in the radio panel opens the transmitter (time
stands still while it is open). Messages are predefined (keys under `log.comms*` in
`src/data/i18n`), there is no free text:

- **Send SOS** and **Report location** (once confirmed, the rescue command has the shelter's
  position: no detailed geography), **Ask for survivors**, each once every 24 h;
- **Scan frequencies** (every 6 h): may find a survivor group (school, metro, bakery in the
  earthquake script) or the rescue relay, which can tell the dates of the next sweep;
- **Replies** to the last message heard, within 24 h and once each: _We are alive. We need
  assistance._ / _We are safe for now._ / _We need medical supplies._ / _Do you know of any other
  survivors?_ / _We are preparing to move._ Each message type offers only the replies that fit it.

Each call ends **answered** (the answer comes 1–4 h later, never at the 20:00 broadcast hour),
**heard without answer**, or **not picked up**. Detection = base chance × signal × listening:
signal is the radio's condition (60 % range on the hand crank when there is no battery, sun or
generator); listening depends on the scenario: reduced during the lockdown and on the first days
(channels jammed), higher when a sweep is announced and highest during one. Rolls are derived from
the seed and the call (`hashRandom`), so reloading never changes an outcome, and every call is
stored in the decision history so `replay` repeats it.

Consequences, with no new resources: heard distress calls (up to 3) and a confirmed position raise
the _rescued_ weight of trips outside; a group that asked for medicine leaves one medical unit at
the hatch (once per group); asking for survivors can reveal the next supply drop; and with the
position known, during a sweep, a team may come to the hatch at 11:00 (35 % + 10 % per heard SOS,
up to 65 %) — the game ends **rescued**. Answers come as radio popups, calls as toasts; the
transmitter keeps a log of what was heard and sent with each call's status. The journal tells one
radio beat per page (position confirmed, a group answered, an answer, or silence after several
calls) and its own last page for a radio rescue. Tuning: `radio.comms` in
`simulation-config.json`; texts: `comms` in `earthquake-radio.json`.

### Interference (`interference.ts`)

The air is not always clear. Each hour has a **clarity** (0–1): the signal (the radio's
condition; 60 % on the hand crank with no power) less the **static** — channels jammed with calls
the first 5 days (+0.2), rain (+0.15), an aftershock in the last 3 hours (+0.2), at most 0.5.
The transmitter shows it as _clear_, _weak_, _very weak_, _heavy interference_ or _signal lost_.

**Incoming** messages (the 20:00 broadcast, answers, what a scan picks up) get one roll each, a hash
of the seed and the message: _clear_ (85 % × clarity), _partial_ (10 %), _garbled_ (heavy
interference), _unintelligible_ (a voice, not one word) or _lost_. With clear air almost everything
is clear. A partial message loses exactly its facts — the sweep's dates, the drop's place, a
group's name — or, with no facts, some of its words (at least half are kept); garbled keeps only
fragments. Both start with a short cue ("Signal breaking up.", "Heavy static."…) and show the gaps
as "[…]". Only what was understood is learned: a sweep or drop heard partly is not added to the
known windows. Nothing important is lost for good: a sweep is announced on two evenings and
every day it lasts, the relay found by scanning repeats the dates, asking for survivors can reveal
a drop, a report nobody could make out is read again the next evening, and an answer lost
entirely is sent again (twice, 2 h apart). The order lifting the lockdown always comes through.
An unintelligible or lost broadcast keeps its evening slot (the schedule never changes) but says
only that: no news, no speaker, no popup, no reply.

**Outgoing** calls: picked up (as before) is not understood. A call that was picked up is
understood in full (10 % + 80 % × clarity), in part (15 %) or not at all. Only a call understood
in full counts: heard distress calls and a confirmed position (rescue odds, the team at the hatch),
a group's medical kit, a drop tip. A call understood in part gets "say again" (`sosPartial`,
`locationPartial`, `sayAgain`) and changes nothing; one not understood gets no answer. The
transmitter's log shows _not picked up_, _picked up, not understood_, _only partly understood_,
_heard, no answer_, _answered_. Cooldowns are unchanged, so scanning or calling again cannot be
spammed for perfect information. Everything heard is written into the log entry, so saves and
replays keep the same words and gaps. Tuning: `radio.comms.interference` in
`simulation-config.json`.

### Radio voice (`src/audio/`, UI only)

Everything that comes in over the radio (broadcasts, answers, what scanning picks up; never the
survivor's own calls) is read aloud with the device's own text-to-speech voice in the game's
language, framed by receiver sounds made with Web Audio: squelch clicks, a hiss under the voice
that grows with interference, a burst of static at every lost word (`[…]`), the interference cue
played as static rather than read, and only static for a message nobody could make out. Each
speaker has a voice and tone of their own (the general, the anchor, the rescuer; survivors share
one). Browsers cannot filter the speech voice itself, so the effect is the static around it.
Off/on with the voice tag in the radio panel (saved on the device); with no voice for the
language the radio stays text only. Nothing in the simulation depends on it.

## Personal journal (`journal.ts`, `components/journal/`)

Every third survival day (days 3, 6, 9…), in the hour the survivor lies down to sleep, a page is
written about the days since the last one. Same rule in every scenario and difficulty, and the
narrative is first person with no gendered words, so it fits any character. A night outside or
awake only delays the page to the next sleep; the following page stays on the calendar.

- **From real events.** The page reads the event log of its period (copied into the page as
  `moments`, so it outlives the trimmed log) and the survivor's state: the quake and aftershocks,
  trips out and what they brought back, injuries, illness and treatment, shortages, breakdowns and
  repairs, outages, important radio news (lockdown lifted, rescue team, supply drop, bulletins;
  chatter, weather and routine reports are left out). The four most important beats are told,
  hard news first, then a summary of the survivor (condition, change over the three days, food
  and water left) and a closing thought from what lies ahead (thirst, a coming rescue team, the
  lockdown, the days to go). A quiet period gets a short page about the routine.
- **Deterministic.** Wording is picked by hashes of the seed and the page number; replays and
  reloads write the same pages. The next period (`journal.sinceTick`, `fromDay`, `dueDay`) is
  part of the saved state, so a page is written exactly once, whatever the player saves, reloads
  or does in the night.
- **The player's part.** Each page takes an optional mood (hopeful, concerned, tired, determined,
  fearful, calm) and a reflection of up to 1,000 characters, editable at any time
  (`writeReflection`; not a simulation decision, so not in `decisionHistory`).
- **Time.** On the game screen a new page stops playback (`advance(..., { stopOnCritical })`
  returns `interruptedBy: 'journal'`) and the journal opens after any popups of the same hour.
  That new page writes itself (`components/journal/Handwriting.tsx`): letter by letter, with a
  hand writing at the end of the line (`assets/journal-hand.webp`, its pen's tip on the last letter)
  and the scratch of a pen (`audio/pencil.ts`, made on the device); a tap writes the rest at once, and with reduced motion the page is simply there.
  Nothing is simulated while it is open; closing it resumes the night at the previous speed. The
  notebook on the table in the shelter picture (or the menu) opens it any time (the count is the number of pages), and the end
  screen offers it to read the whole story.
- **Last page.** A game that ends gets a final page (`ending` on the entry): 'Out of the shelter'
  when the army comes (`survived`), 'Rescued' when a trip outside ends in rescue (`rescued`), and
  'The last page' when the player abandons the game (`abandonJournal`, applied by the store before
  the summary is saved). It covers the days since the previous page and closes with a tally (days
  underground, trips, pages). No page follows it. Death gets no last page: the journal stops
  where the survivor stopped writing.
- **Past games.** Finished games keep their journal in the save. The home page lists the
  journals of the last finished games ("Journals of past games") and the account page offers a
  "Journal" button on each finished session; both open the journal read-only, with the moods and
  reflections the player wrote.
- **Survivor.** The player picks a man or a woman next to the disaster (`createGame({ gender })`,
  stored in `state.character`). It changes the avatar only: the pages are the same for both.

## The end

The game ends one of three ways. Alive at the end of the last hour of the scenario (day 60 for the
earthquake): the army reaches the shelter, General Duarte knocks on the hatch and asks you to come
out (log entry `survived`, popup with the extraction scene and a "Leave the shelter" button), and
the end screen reads "You made it out". Rescued earlier on a trip outside (`rescued`), or dead
(`deceased`). The day counter stops at the scenario length.

## Balance (earthquake, 60 days, 5,000 cr; `npm run simulate -- --games 100 --preset …`)

| Preset    | Kit                                                      | Survived | Rescued | Died |
| --------- | -------------------------------------------------------- | -------- | ------- | ---- |
| none      | nothing                                                  | 0        | 1       | 99   |
| scavenger | battery only — no food or water bought                   | 0        | 2       | 98   |
| balanced  | medical, little food, little water                       | 100      | 0       | 0    |
| stocked   | medium food, medium water                                | 100      | 0       | 0    |
| careless  | balanced kit, full rations, heating on, little sleep     | 98       | 1       | 1    |
| listener  | balanced kit + radio, goes out on announced sweeps/drops | 35       | 53      | 12   |

Length and budget grow with the difficulty (`data/scenarios/index.json`): earthquake 60 days /
5,000 cr, tsunami 180 / 9,000, volcanic eruption 270 / 14,000, nuclear fallout 365 / 20,000,
asteroid impact 365 / 26,000.
The earthquake is the easiest disaster (difficulty 1 of 5): a sensible kit is enough, but the
20-day lockdown means food and water must be bought — the free emergency rations do not last. Going
outside is a gamble even when the radio says help is near.

## Earthquake (`EarthquakeEngine.ts`)

- Main shock (severity 0.75): structural damage 15–35 × severity, equipment damage 10–40 ×
  severity × vulnerability, chance of outright failure, lost supplies and injury. Surface
  equipment (solar panels, rain collector) is the most vulnerable.
- Aftershocks follow a modified Omori law: `rate(t) = 2 / (t + 0.5)^1.1` per day, with smaller
  damage (5–30 % of the main shock) and at least 6 h apart.
- New disasters plug in through `DisasterRegistry.ts` without engine changes.

## Events (`EventEngine.ts`, `data/events/earthquake-events.json`)

1. **Deterministic consequences**: breakdowns, repairs, recoveries, and threshold notices
   (power outage, low water/food, dehydration, hypothermia, stale air…), each logged once per crossing.
2. **Probability-based events** with a base daily chance.
3. **State-conditioned**: `chance/day = min(max, base × (1 + Σ weight × factor))`, factors in 0–1
   (equipment wear, overdue maintenance, structural damage, humidity, air quality,
   weak condition, fatigue, cold, warmth).

Fairness: minimum day, per-event cooldown, at most 2 random events per day, and requirements
(equipment events need that equipment installed and working).

## Known simplifications

- No psychology/morale, hygiene, sanitation or waste.
- One room, well mixed; no per-room temperatures.
- Food has no nutrients or expiry; spoilage is event-driven.
- Medical care is generic: automatic for illness, injury and low health, or by hand.
- Balance has been checked with the batch runner (`npm run simulate`), not with player testing.
