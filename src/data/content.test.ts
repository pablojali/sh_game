import { describe, expect, it } from 'vitest';
import { contentByScenario, scenarioList } from './content.ts';

describe('Disaster list', () => {
  it('lasts at least as long, and comes with a bigger budget, as it gets harder', () => {
    const sorted = [...scenarioList].sort((a, b) => a.difficulty - b.difficulty);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i]!.durationDays).toBeGreaterThanOrEqual(sorted[i - 1]!.durationDays);
      expect(sorted[i]!.budget).toBeGreaterThan(sorted[i - 1]!.budget);
    }
  });

  it('has an illustration for every disaster', async () => {
    const { DISASTER_IMAGES } = await import('../components/illustrations/disasterImages.ts');
    for (const s of scenarioList) expect(DISASTER_IMAGES[s.id], s.id).toBeTruthy();
  });

  it('matches the playable content', () => {
    for (const s of scenarioList.filter((x) => x.available)) {
      expect(contentByScenario[s.id]?.scenario.durationDays).toBe(s.durationDays);
      expect(contentByScenario[s.id]?.scenario.defaultBudget).toBe(s.budget);
    }
    expect(contentByScenario.earthquake?.scenario.durationDays).toBe(60);
  });
});
