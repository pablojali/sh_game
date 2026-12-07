# Data

Static, declarative game content for future phases: scenario definitions (e.g. earthquake),
item and equipment catalogues, shelter module definitions, tuning constants.

## Rules

- Data only: plain typed objects or JSON. No functions with side effects, no React.
- The engine reads from here; the UI should go through the engine (or thin selectors) rather
  than interpreting game data itself.
- Values here are tuning, not rules — rules live in `src/engine`.

Empty by design in this phase.
