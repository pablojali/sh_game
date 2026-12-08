import { describe, expect, it } from 'vitest';
import { defaultContent } from '../../data/content.ts';
import { advance, serializeGame } from '../../engine/index.ts';
import { createMemoryStorage } from '../persistence/saveStorage.ts';
import { GameStore } from './GameStore.ts';

describe('GameStore save and restore', () => {
  it('saves a game and restores it after a reload', async () => {
    const storage = createMemoryStorage();
    const first = new GameStore(defaultContent, storage);
    await first.init();
    first.startNewGame(99, ['rainCollector', 'waterLittle']);
    first.updateDecisions({ foodRation: 0.5 });
    first.stepDay();
    first.stepDay();
    await first.save();
    const before = first.getSnapshot().game;

    const reloaded = new GameStore(defaultContent, storage);
    await reloaded.init();
    const after = reloaded.getSnapshot().game;
    expect(after).toEqual(before);
    expect(after?.decisions.foodRation).toBe(0.5);
  });

  it('starts empty when there is no save, and clears it when abandoned', async () => {
    const storage = createMemoryStorage();
    const store = new GameStore(defaultContent, storage);
    await store.init();
    expect(store.getSnapshot().game).toBeNull();
    store.startNewGame(1, []);
    await store.save();
    await store.abandonGame();
    expect(await storage.load()).toBeNull();
  });

  it('reports an unreadable save instead of crashing', async () => {
    const storage = createMemoryStorage();
    await storage.save('garbage');
    const store = new GameStore(defaultContent, storage);
    await store.init();
    expect(store.getSnapshot().game).toBeNull();
    expect(store.getSnapshot().saveError).toMatch(/could not be loaded/);
  });

  it('restored games continue identically', async () => {
    const storage = createMemoryStorage();
    const store = new GameStore(defaultContent, storage);
    await store.init();
    store.startNewGame(5, ['batteryStorage', 'waterLittle']);
    await store.save();
    const saved = await storage.load();
    const reference = store.getSnapshot().game!;
    expect(saved).toBe(serializeGame(reference, JSON.parse(saved!).savedAt));
    const reloaded = new GameStore(defaultContent, storage);
    await reloaded.init();
    expect(advance(reloaded.getSnapshot().game!, 72, defaultContent).state).toEqual(
      advance(reference, 72, defaultContent).state,
    );
  });
});

describe('GameStore story beats', () => {
  it('shows the intro once per new game', async () => {
    const store = new GameStore(defaultContent, createMemoryStorage());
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
      const store = new GameStore(defaultContent, createMemoryStorage());
      await store.init();
      store.startNewGame(3, []);
      store.setSpeed('normal');
      store.holdForStory();
      expect(store.getSnapshot().playback.speed).toBe('paused');
      store.releaseStory();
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
