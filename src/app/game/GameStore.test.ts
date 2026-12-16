import { describe, expect, it, vi } from 'vitest';
import { defaultContent } from '../../data/content.ts';
import { advance, serializeGame } from '../../engine/index.ts';
import { createMemoryStore } from '../persistence/documentStore.ts';
import { SessionSaves } from '../persistence/gameSaves.ts';
import { PlayerRepository } from '../persistence/PlayerRepository.ts';
import { sessionGame } from '../../components/journal/archive.ts';
import { GameStore } from './GameStore.ts';

function setup() {
  const repo = new PlayerRepository(createMemoryStore());
  const open = () => new GameStore(defaultContent, new SessionSaves(repo));
  return { repo, open };
}

describe('GameStore save and restore', () => {
  it('saves a game and restores it after a reload', async () => {
    const { open } = setup();
    const first = open();
    await first.init();
    first.startNewGame(99, ['rainCollector', 'waterLittle']);
    first.updateDecisions({ foodRation: 0.5 });
    first.stepDay();
    first.stepDay();
    await first.save();
    const before = first.getSnapshot().game;

    const reloaded = open();
    await reloaded.init();
    const after = reloaded.getSnapshot().game;
    expect(after).toEqual(before);
    expect(after?.decisions.foodRation).toBe(0.5);
  });

  it('saves player decisions right away, without waiting for the next day', async () => {
    const { open } = setup();
    const store = open();
    await store.init();
    store.startNewGame(4, []);
    store.updateDecisions({ foodRation: 0.75 });
    await store.save();
    const reloaded = open();
    await reloaded.init();
    expect(reloaded.getSnapshot().game?.decisions.foodRation).toBe(0.75);
  });

  it('starts empty when there is no save; an abandoned game stays in the saved games', async () => {
    const { repo, open } = setup();
    const store = open();
    await store.init();
    expect(store.getSnapshot().game).toBeNull();
    store.startNewGame(1, []);
    await store.save();
    await store.abandonGame();
    expect(await repo.currentSessionId()).toBeNull();
    const sessions = await repo.listSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.summary.status).toBe('abandoned');
    const reloaded = open();
    await reloaded.init();
    expect(reloaded.getSnapshot().game).toBeNull();
  });

  it('keeps every game: a new game does not replace the previous one', async () => {
    const { repo, open } = setup();
    const store = open();
    await store.init();
    store.startNewGame(1, []);
    store.stepDay();
    await store.save();
    const firstId = await repo.currentSessionId();
    store.startNewGame(2, []);
    await store.save();
    const sessions = await repo.listSessions();
    expect(sessions).toHaveLength(2);
    expect(await repo.currentSessionId()).not.toBe(firstId);
    expect(sessions.find((s) => s.sessionId === firstId)?.summary.day).toBe(2);
  });

  it('falls back to the previous save when the last one is damaged', async () => {
    const { repo, open } = setup();
    const store = open();
    await store.init();
    store.startNewGame(8, []);
    await store.save();
    store.stepDay();
    await store.save();
    const id = (await repo.currentSessionId())!;
    await repo.store.transact('write', async (tx) => {
      const s = await tx.get<Record<string, unknown>>('sessions', id);
      await tx.put('sessions', id, { ...s, saveData: '{"broken' });
    });
    const reloaded = open();
    await reloaded.init();
    expect(reloaded.getSnapshot().game?.seed).toBe(8);
    expect(reloaded.getSnapshot().saveError).toMatch(/damaged/);
  });

  it('reports an unreadable save instead of crashing', async () => {
    const { repo, open } = setup();
    await repo.saveGame({
      sessionId: null,
      expectedVersion: null,
      data: 'garbage',
      summary: {
        scenarioId: 'earthquake',
        difficulty: 1,
        status: 'running',
        day: 1,
        health: 100,
        trips: 0,
      },
    });
    const store = open();
    await store.init();
    expect(store.getSnapshot().game).toBeNull();
    expect(store.getSnapshot().saveError).toMatch(/could not be loaded/);
  });

  it('restored games continue identically', async () => {
    const { repo, open } = setup();
    const store = open();
    await store.init();
    store.startNewGame(5, ['batteryStorage', 'waterLittle']);
    await store.save();
    const saved = (await repo.getSession((await repo.currentSessionId())!))!.saveData;
    const reference = store.getSnapshot().game!;
    expect(saved).toBe(
      serializeGame(reference, (JSON.parse(saved) as { savedAt: string }).savedAt),
    );
    const reloaded = open();
    await reloaded.init();
    expect(advance(reloaded.getSnapshot().game!, 72, defaultContent).state).toEqual(
      advance(reference, 72, defaultContent).state,
    );
  });
});

describe('GameStore story beats', () => {
  it('shows the intro once per new game', async () => {
    const store = setup().open();
    await store.init();
    store.startNewGame(3, []);
    expect(store.getSnapshot().introPending).toBe(true);
    store.finishIntro();
    expect(store.getSnapshot().introPending).toBe(false);
  });

  it('pauses for story popups and resumes the speed it had', async () => {
    const g = globalThis as Record<string, unknown>;
    const raf = g.requestAnimationFrame;
    const caf = g.cancelAnimationFrame;
    g.requestAnimationFrame = () => 1;
    g.cancelAnimationFrame = () => undefined;
    try {
      const store = setup().open();
      await store.init();
      store.startNewGame(3, []);
      store.setSpeed('normal');
      store.holdForStory();
      expect(store.getSnapshot().playback.speed).toBe('paused');
      store.releaseStory();
      expect(store.getSnapshot().playback.speed).toBe('normal');

      // A phone turned upright stops the clock until it is back sideways.
      store.holdForRotation();
      expect(store.getSnapshot().playback.speed).toBe('paused');
      store.releaseRotation();
      expect(store.getSnapshot().playback.speed).toBe('normal');

      // Not playing when the popup arrived: stays paused.
      store.setSpeed('paused');
      store.holdForStory();
      store.releaseStory();
      expect(store.getSnapshot().playback.speed).toBe('paused');
    } finally {
      g.requestAnimationFrame = raf;
      g.cancelAnimationFrame = caf;
    }
  });
});

describe('GameStore event pauses', () => {
  it('restarts the clock on its own a few seconds after an event paused it', async () => {
    const g = globalThis as Record<string, unknown>;
    const raf = g.requestAnimationFrame;
    const caf = g.cancelAnimationFrame;
    g.requestAnimationFrame = () => 1;
    g.cancelAnimationFrame = () => undefined;
    vi.useFakeTimers();
    try {
      const store = setup().open();
      await store.init();
      store.startNewGame(7, []);
      store.setSpeed('normal');
      for (let i = 0; i < 60 && !store.getSnapshot().pauseReason; i++) {
        if (store.getSnapshot().journal) store.closeJournal();
        store.stepDay();
      }
      expect(store.getSnapshot().pauseReason).toMatch(/7/);
      expect(store.getSnapshot().playback.speed).toBe('paused');
      vi.advanceTimersByTime(6900);
      expect(store.getSnapshot().playback.speed).toBe('paused');
      vi.advanceTimersByTime(200);
      expect(store.getSnapshot().playback.speed).toBe('normal');
      expect(store.getSnapshot().pauseReason).toBeNull();
    } finally {
      vi.useRealTimers();
      g.requestAnimationFrame = raf;
      g.cancelAnimationFrame = caf;
    }
  });
});

describe('GameStore journal', () => {
  /** A fake animation frame: frames run only when the test calls `frame`. */
  function frames() {
    let pending: FrameRequestCallback | null = null;
    let now = performance.now();
    globalThis.requestAnimationFrame = (cb) => {
      pending = cb;
      return 1;
    };
    globalThis.cancelAnimationFrame = () => {
      pending = null;
    };
    return {
      /** Runs the next frame after `ms` of real time; false if the loop has stopped. */
      frame(ms: number): boolean {
        const cb = pending;
        if (!cb) return false;
        pending = null;
        now += ms;
        cb(now);
        return true;
      },
    };
  }

  it('opens on its own as the survivor lies down on day 3 and pauses until closed', async () => {
    const raf = frames();
    const { open } = setup();
    const store = open();
    await store.init();
    store.startNewGame(5, ['foodLittle', 'waterLittle']);
    store.finishIntro();
    // First thing after the intro: the survivor counts the supplies, on the journal's first page.
    expect(store.getSnapshot().journal).toEqual({ entryId: 'journal-supplies' });
    store.closeJournal();
    store.setSpeed('normal');
    // Play until something stops the clock; dismiss anything but the journal.
    for (let i = 0; i < 2000 && !store.getSnapshot().journal; i++) {
      if (!raf.frame(1000)) store.setSpeed('normal');
    }
    const snap = store.getSnapshot();
    expect(snap.journal).toEqual({ entryId: 'journal-0' });
    expect(snap.playback.speed).toBe('paused');
    expect(snap.game?.human.asleep).toBe(true);
    // Reading costs nothing: no frames run, no hour passes.
    const tick = snap.game?.tick;
    expect(raf.frame(60_000)).toBe(false);
    expect(store.getSnapshot().game?.tick).toBe(tick);
    // Closing resumes the night where it was.
    store.closeJournal();
    expect(store.getSnapshot().journal).toBeNull();
    expect(store.getSnapshot().playback.speed).toBe('normal');
    raf.frame(1000);
    expect(store.getSnapshot().game?.tick).toBeGreaterThan(tick ?? 0);
  });

  it('opened by the player: pauses, and resumes only what was running', async () => {
    frames();
    const { open } = setup();
    const store = open();
    await store.init();
    store.startNewGame(6, []);
    store.setSpeed('normal');
    store.openJournal();
    expect(store.getSnapshot().playback.speed).toBe('paused');
    store.closeJournal();
    expect(store.getSnapshot().playback.speed).toBe('normal');
    // Already paused: it stays paused after reading.
    store.setSpeed('paused');
    store.openJournal();
    store.closeJournal();
    expect(store.getSnapshot().playback.speed).toBe('paused');
    // A story popup and the journal together: time waits for both.
    store.setSpeed('normal');
    store.holdForStory();
    store.openJournal();
    store.releaseStory();
    expect(store.getSnapshot().playback.speed).toBe('paused');
    store.closeJournal();
    expect(store.getSnapshot().playback.speed).toBe('normal');
  });

  it('saves the player reflection and keeps the pages across reloads', async () => {
    frames();
    const { open } = setup();
    const store = open();
    await store.init();
    store.startNewGame(7, ['foodLittle', 'waterLittle']);
    for (let i = 0; i < 20 && !store.getSnapshot().journal; i++) store.stepDay();
    expect(store.getSnapshot().journal?.entryId).toBe('journal-0');
    store.saveJournalEntry('journal-0', 'tired', 'Long night.');
    store.closeJournal();
    await store.save();
    const reloaded = open();
    await reloaded.init();
    const entries = reloaded.getSnapshot().game?.journal?.entries ?? [];
    expect(entries.map((e) => e.id)).toEqual(['journal-supplies', 'journal-0']);
    expect(entries[1]).toMatchObject({ mood: 'tired', reflection: 'Long night.' });
    expect(entries[1]?.editedAt).toMatch(/^\d{4}-/);
    expect(reloaded.getSnapshot().journal).toBeNull();
  });
});

describe('GameStore journal of a finished game', () => {
  it('abandoning writes the last page into the saved game, readable from the saves', async () => {
    const { repo, open } = setup();
    const store = open();
    await store.init();
    store.startNewGame(8, ['foodLittle', 'waterLittle'], 'female');
    for (let i = 0; i < 20 && !store.getSnapshot().journal; i++) store.stepDay();
    store.closeJournal();
    await store.abandonGame();
    const [session] = await repo.listSessions();
    expect(session?.summary.status).toBe('abandoned');
    const game = session ? sessionGame(session) : null;
    expect(game?.character).toEqual({ gender: 'female' });
    const pages = game?.journal?.entries ?? [];
    expect(pages.length).toBeGreaterThanOrEqual(2);
    expect(pages.at(-1)?.ending).toBe('abandoned');
  });
});
