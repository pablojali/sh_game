# Engine

Home of the future SHELTER simulation engine. **Empty by design in this phase.**

## Rules

1. **Pure TypeScript only.** No React, no DOM, no browser APIs (`window`, `localStorage`, timers).
   ESLint blocks imports of React and UI folders from here.
2. **Deterministic.** Given the same state, input and random seed, the engine must produce the same
   result. Randomness and time are injected, never read from globals (`Math.random`, `Date.now`).
3. **State in, state out.** Engine functions take plain, serialisable data and return new data.
   The UI renders that data and dispatches player intents; it never computes simulation results.
4. **Independently testable.** Every module can be unit-tested in Node with no browser.
5. **Systems are modules.** Each future system (physiology, food & water, energy, infrastructure,
   environment, events, time) gets its own folder with a narrow public API, composed by a
   top-level simulation step. Systems communicate through shared state, not by importing each
   other's internals.

## Dependency direction

```
pages / components  ──►  app (adapters, hooks)  ──►  engine  ──►  data (static definitions)
                                                       ▲
                                     types shared via src/types or engine exports
```

The engine never imports from `app`, `components` or `pages`.

Gameplay rules will be specified in a later phase. Do not add simulation logic until then.
